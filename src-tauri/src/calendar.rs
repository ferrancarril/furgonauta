//! Calendario laboral: festivos, días de la semana que trabaja cada persona y cómo se cuentan las
//! vacaciones (días naturales, como dice la ley por defecto, o días laborables si así lo fija el
//! convenio). Las bajas se cuentan siempre en días naturales, como la Seguridad Social.

use std::collections::HashMap;

use chrono::{Datelike, Duration, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::settings;
use crate::util::{clean, fmt_date, parse_date, DATE_FMT};

pub const SCOPES: &[&str] = &["nacional", "autonomico", "local", "empresa"];
/// Lunes a viernes, en días ISO (1 = lunes … 7 = domingo).
pub const DEFAULT_WORK_DAYS: &str = "12345";

/// Ajuste: cómo se cuentan las vacaciones ("naturales" o "laborables").
pub const VACATION_COUNTING: &str = "vacations.counting";
pub const NATURAL: &str = "naturales";
pub const WORKING: &str = "laborables";

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Holiday {
    pub id: i64,
    pub holiday_date: String,
    pub name: String,
    #[ts(type = "\"nacional\" | \"autonomico\" | \"local\" | \"empresa\"")]
    pub scope: String,
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HolidayInput {
    pub holiday_date: String,
    pub name: String,
    #[ts(type = "\"nacional\" | \"autonomico\" | \"local\" | \"empresa\"")]
    pub scope: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WorkSettings {
    #[ts(type = "\"naturales\" | \"laborables\"")]
    pub vacation_counting: &'static str,
    /// Sitio con el que se propusieron los festivos la última vez.
    pub holiday_place: &'static str,
}

/// Días de una ausencia (o de cualquier periodo) para una persona.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DayCount {
    /// Días de calendario.
    pub natural: i64,
    /// Días que esa persona habría trabajado: sin sus días libres ni festivos.
    pub working: i64,
    /// Lo que gastaría de vacaciones, según cómo se cuenten.
    pub vacation: i64,
    /// Festivos que caen en días que trabaja (no gastan vacaciones si se cuentan laborables).
    pub holidays: Vec<Holiday>,
}

fn from_row(r: &Row) -> rusqlite::Result<Holiday> {
    Ok(Holiday { id: r.get(0)?, holiday_date: r.get(1)?, name: r.get(2)?, scope: r.get(3)? })
}

/// ¿Trabaja ese día de la semana?
pub fn works_on(work_days: &str, d: NaiveDate) -> bool {
    char::from_digit(d.weekday().number_from_monday(), 10).is_some_and(|c| work_days.contains(c))
}

/// "7 1 3 3" -> "137". Error si no hay ningún día válido.
pub fn normalize_work_days(value: &str) -> AppResult<String> {
    let mut days: Vec<char> = value.chars().filter(|c| ('1'..='7').contains(c)).collect();
    days.sort_unstable();
    days.dedup();
    if days.is_empty() {
        return Err(AppError::validation("Marca al menos un día de trabajo a la semana"));
    }
    Ok(days.into_iter().collect())
}

/// Festivos de un periodo, para contar días sin ir a la base de datos en cada uno.
pub struct Calendar {
    holidays: HashMap<NaiveDate, Holiday>,
}

impl Calendar {
    pub fn load(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<Self> {
        let mut stmt = conn.prepare(
            "SELECT id, holiday_date, name, scope FROM holidays WHERE holiday_date BETWEEN ?1 AND ?2",
        )?;
        let rows = stmt
            .query_map(params![from.format(DATE_FMT).to_string(), to.format(DATE_FMT).to_string()], from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut holidays = HashMap::new();
        for h in rows {
            if let Ok(d) = NaiveDate::parse_from_str(&h.holiday_date, DATE_FMT) {
                holidays.insert(d, h);
            }
        }
        Ok(Self { holidays })
    }

    pub fn count(&self, work_days: &str, from: NaiveDate, to: NaiveDate, counting: &str) -> DayCount {
        let mut working = 0;
        let mut holidays = Vec::new();
        let mut d = from;
        while d <= to {
            if works_on(work_days, d) {
                match self.holidays.get(&d) {
                    Some(h) => holidays.push(h.clone()),
                    None => working += 1,
                }
            }
            d += Duration::days(1);
        }
        let natural = if to >= from { (to - from).num_days() + 1 } else { 0 };
        DayCount { natural, working, vacation: if counting == WORKING { working } else { natural }, holidays }
    }
}

pub fn vacation_counting(conn: &Connection) -> AppResult<&'static str> {
    Ok(match settings::get(conn, VACATION_COUNTING)?.as_deref() {
        Some(WORKING) => WORKING,
        _ => NATURAL,
    })
}

pub fn work_settings(conn: &Connection) -> AppResult<WorkSettings> {
    Ok(WorkSettings { vacation_counting: vacation_counting(conn)?, holiday_place: holiday_place(conn)? })
}

/// Cambia cómo cuenta la empresa las vacaciones. No toca los días al año de nadie (cada ficha
/// tiene los suyos) ni a quien tenga su propia forma de contar.
pub fn set_vacation_counting(conn: &Connection, mode: &str) -> AppResult<()> {
    if mode != NATURAL && mode != WORKING {
        return Err(AppError::validation("Forma de contar las vacaciones no válida"));
    }
    settings::set(conn, VACATION_COUNTING, mode)
}

/// Cómo se cuentan las vacaciones de una persona: su opción en la ficha o, si no tiene, la de la empresa.
pub fn vacation_counting_for(conn: &Connection, employee_id: i64) -> AppResult<&'static str> {
    let own: Option<String> = conn
        .query_row("SELECT vacation_counting FROM employees WHERE id = ?1", [employee_id], |r| r.get(0))
        .optional()?
        .flatten();
    match own.as_deref() {
        Some(WORKING) => Ok(WORKING),
        Some(NATURAL) => Ok(NATURAL),
        _ => vacation_counting(conn),
    }
}

/// Días naturales, laborables y de vacaciones de una persona entre dos fechas.
pub fn count_days(conn: &Connection, employee_id: i64, from: &str, to: &str) -> AppResult<DayCount> {
    let (f, t) = (parse_date(from, "inicio")?, parse_date(to, "fin")?);
    let work_days = work_days_of(conn, employee_id)?;
    Ok(Calendar::load(conn, f, t)?.count(&work_days, f, t, vacation_counting_for(conn, employee_id)?))
}

fn work_days_of(conn: &Connection, employee_id: i64) -> AppResult<String> {
    conn.query_row("SELECT work_days FROM employees WHERE id = ?1", [employee_id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::validation("Elige el trabajador"))
}

/// Último día de una ausencia de `days` días que empieza en `start`. En laborables se salta los
/// días libres de esa persona y los festivos, y si empieza en uno de ellos arranca en el siguiente
/// día de trabajo (como dice el Supremo para los permisos).
pub fn end_after(conn: &Connection, employee_id: i64, start: &str, days: i64, working: bool) -> AppResult<String> {
    if !(1..=400).contains(&days) {
        return Err(AppError::validation("Número de días no válido"));
    }
    let start = parse_date(start, "inicio")?;
    if !working {
        return Ok((start + Duration::days(days - 1)).format(DATE_FMT).to_string());
    }
    let work_days = work_days_of(conn, employee_id)?;
    // Con margen de sobra para fines de semana y festivos.
    let cal = Calendar::load(conn, start, start + Duration::days(days * 3 + 30))?;
    let (mut d, mut left) = (start, days);
    loop {
        if cal.count(&work_days, d, d, NATURAL).working == 1 {
            left -= 1;
            if left == 0 {
                return Ok(d.format(DATE_FMT).to_string());
            }
        }
        d += Duration::days(1);
    }
}

/// El último día de trabajo antes de `day`: el que trabaja alguien de la plantilla en activo y no es
/// festivo. Lo que marca el cuentakilómetros por la mañana, antes de salir, es lo de ese día (un
/// lunes, normalmente el viernes o el sábado). Sin plantilla se toma de lunes a viernes.
pub fn previous_work_day(conn: &Connection, day: NaiveDate) -> AppResult<NaiveDate> {
    let mut stmt = conn.prepare("SELECT work_days FROM employees WHERE active = 1")?;
    let mut work_days: String =
        stmt.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?.concat();
    if work_days.is_empty() {
        work_days = DEFAULT_WORK_DAYS.into();
    }
    let cal = Calendar::load(conn, day - Duration::days(30), day)?;
    Ok((1..=30)
        .map(|n| day - Duration::days(n))
        .find(|&d| cal.count(&work_days, d, d, NATURAL).working == 1)
        .unwrap_or(day - Duration::days(1)))
}

pub fn list_holidays(conn: &Connection, year: i32) -> AppResult<Vec<Holiday>> {
    let mut stmt = conn.prepare(
        "SELECT id, holiday_date, name, scope FROM holidays WHERE holiday_date BETWEEN ?1 AND ?2 \
         ORDER BY holiday_date",
    )?;
    let rows = stmt
        .query_map([format!("{year:04}-01-01"), format!("{year:04}-12-31")], from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Añade un festivo. Si ese día ya lo era, le cambia el nombre y el tipo.
pub fn save_holiday(conn: &Connection, input: HolidayInput) -> AppResult<Holiday> {
    parse_date(&input.holiday_date, "festivo")?;
    let name = clean(Some(input.name)).ok_or_else(|| AppError::validation("Ponle nombre al festivo"))?;
    if !SCOPES.contains(&input.scope.as_str()) {
        return Err(AppError::validation("Tipo de festivo no válido"));
    }
    conn.execute(
        "INSERT INTO holidays (holiday_date, name, scope) VALUES (?1, ?2, ?3) \
         ON CONFLICT (holiday_date) DO UPDATE SET name = excluded.name, scope = excluded.scope",
        params![input.holiday_date, name, input.scope],
    )?;
    Ok(conn.query_row(
        "SELECT id, holiday_date, name, scope FROM holidays WHERE holiday_date = ?1",
        [&input.holiday_date],
        from_row,
    )?)
}

/// Manda el festivo a la papelera. Devuelve el id para «Deshacer».
pub fn delete_holiday(conn: &Connection, id: i64) -> AppResult<i64> {
    let (date, name): (String, String) = conn
        .query_row("SELECT holiday_date, name FROM holidays WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
        .ok_or(AppError::NotFound)?;
    crate::trash::delete(conn, "holidays", id, &format!("Festivo: {name} · {}", fmt_date(&date)))
}

/// Domingo de Pascua (algoritmo anónimo gregoriano).
pub fn easter(year: i32) -> NaiveDate {
    let a = year % 19;
    let b = year / 100;
    let c = year % 100;
    let d = b / 4;
    let e = b % 4;
    let f = (b + 8) / 25;
    let g = (b - f + 1) / 3;
    let h = (19 * a + b - d - g + 15) % 30;
    let i = c / 4;
    let k = c % 4;
    let l = (32 + 2 * e + 2 * i - h - k) % 7;
    let m = (a + 11 * h + 22 * l) / 451;
    let month = (h + l - 7 * m + 114) / 31;
    let day = (h + l - 7 * m + 114) % 31 + 1;
    NaiveDate::from_ymd_opt(year, month as u32, day as u32).expect("la Pascua siempre es una fecha válida")
}

/// Ajuste: sitio con el que se propusieron los festivos la última vez.
pub const HOLIDAY_PLACE: &str = "holidays.place";

/// Sitios para los que la app sabe proponer los festivos habituales.
const PLACES: &[(&str, &str)] = &[("sevilla", "Sevilla (capital)"), ("andalucia", "Otro pueblo de Andalucía")];

/// Años en los que la propuesta de Sevilla capital se ha comparado con lo publicado (BOJA y BOE) y
/// coincide. Lo comprueba el test `usual_holidays_match_what_was_published`.
const CHECKED_YEARS: &[i32] = &[2026, 2027];

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HolidayPlace {
    pub id: &'static str,
    pub name: &'static str,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ProposedHoliday {
    pub holiday_date: String,
    pub name: String,
    #[ts(type = "\"nacional\" | \"autonomico\" | \"local\" | \"empresa\"")]
    pub scope: String,
    /// Ya está en la lista de festivos.
    pub saved: bool,
}

/// Festivos que suelen tocar un año en un sitio, para revisarlos antes de añadirlos.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HolidayProposal {
    pub place: &'static str,
    pub year: i32,
    /// Comparada con lo publicado ese año: coincide.
    pub checked: bool,
    pub days: Vec<ProposedHoliday>,
    /// Festivos nacionales, autonómicos o locales que ya están en la lista de ese año pero no en
    /// la propuesta (p. ej. uno en domingo que se pasó al lunes). Los de empresa no salen.
    pub others: Vec<Holiday>,
}

pub fn holiday_places() -> Vec<HolidayPlace> {
    PLACES.iter().map(|(id, name)| HolidayPlace { id, name }).collect()
}

/// Sitio con el que se propusieron los festivos la última vez (Sevilla capital si nunca).
pub fn holiday_place(conn: &Connection) -> AppResult<&'static str> {
    let saved = settings::get(conn, HOLIDAY_PLACE)?;
    Ok(PLACES.iter().map(|(id, _)| *id).find(|id| saved.as_deref() == Some(*id)).unwrap_or(PLACES[0].0))
}

/// Festivos habituales en Andalucía, sacados de las reglas de cada año:
/// - los nacionales fijos, Jueves y Viernes Santo y el 28 de febrero;
/// - los que caen en domingo, la Junta los pasa al lunes (los de sábado se pierden);
/// - en Sevilla capital, los dos locales: el miércoles de la Feria (17 días después del Domingo de
///   Resurrección) y el Corpus Christi (60 días después).
///
/// Es una propuesta: cada año la Junta, el Estado y el ayuntamiento publican los de verdad (BOJA en
/// primavera para la comunidad, BOJA en otoño para los locales, BOE en octubre o noviembre).
fn usual_holidays(place: &str, year: i32) -> AppResult<Vec<(NaiveDate, String, &'static str)>> {
    if !PLACES.iter().any(|(id, _)| *id == place) {
        return Err(AppError::validation("Sitio no válido"));
    }
    if !(2000..=2100).contains(&year) {
        return Err(AppError::validation("Año no válido"));
    }
    let day = |m, d| NaiveDate::from_ymd_opt(year, m, d).expect("fecha fija válida");
    let easter = easter(year);
    let fixed = [
        (day(1, 1), "Año Nuevo", "nacional"),
        (day(1, 6), "Epifanía del Señor (Reyes)", "nacional"),
        (day(2, 28), "Día de Andalucía", "autonomico"),
        (easter - Duration::days(3), "Jueves Santo", "nacional"),
        (easter - Duration::days(2), "Viernes Santo", "nacional"),
        (day(5, 1), "Fiesta del Trabajo", "nacional"),
        (day(8, 15), "Asunción de la Virgen", "nacional"),
        (day(10, 12), "Fiesta Nacional de España", "nacional"),
        (day(11, 1), "Todos los Santos", "nacional"),
        (day(12, 6), "Día de la Constitución", "nacional"),
        (day(12, 8), "Inmaculada Concepción", "nacional"),
        (day(12, 25), "Navidad", "nacional"),
    ];
    let mut days: Vec<(NaiveDate, String, &'static str)> = Vec::new();
    for (date, name, scope) in fixed {
        let monday = date + Duration::days(1);
        if date.weekday() == chrono::Weekday::Sun && !fixed.iter().any(|(d, _, _)| *d == monday) {
            days.push((monday, format!("{name} (pasa al lunes)"), scope));
        } else {
            days.push((date, name.to_string(), scope));
        }
    }
    if place == "sevilla" {
        days.push((easter + Duration::days(17), "Miércoles de Feria".into(), "local"));
        days.push((easter + Duration::days(60), "Corpus Christi".into(), "local"));
    }
    days.sort_by_key(|(d, _, _)| *d);
    Ok(days)
}

/// Propone los festivos de un año para revisarlos. No guarda nada.
pub fn propose_holidays(conn: &Connection, place: &str, year: i32) -> AppResult<HolidayProposal> {
    let usual = usual_holidays(place, year)?;
    let saved = list_holidays(conn, year)?;
    let is_saved = |date: &str| saved.iter().any(|h| h.holiday_date == date);
    let days: Vec<ProposedHoliday> = usual
        .into_iter()
        .map(|(d, name, scope)| {
            let holiday_date = d.format(DATE_FMT).to_string();
            ProposedHoliday { saved: is_saved(&holiday_date), holiday_date, name, scope: scope.into() }
        })
        .collect();
    let others = saved
        .into_iter()
        .filter(|h| h.scope != "empresa" && !days.iter().any(|p| p.holiday_date == h.holiday_date))
        .collect();
    let place = PLACES.iter().map(|(id, _)| *id).find(|id| *id == place).expect("comprobado arriba");
    Ok(HolidayProposal { place, year, checked: place == "sevilla" && CHECKED_YEARS.contains(&year), days, others })
}

/// Añade varios festivos de una vez (los que ya estaban se quedan con el nombre y el tipo nuevos)
/// y recuerda el sitio para la próxima propuesta. Devuelve cuántos ha guardado.
pub fn add_holidays(conn: &Connection, place: &str, days: Vec<HolidayInput>) -> AppResult<usize> {
    if !PLACES.iter().any(|(id, _)| *id == place) {
        return Err(AppError::validation("Sitio no válido"));
    }
    let tx = crate::util::Atomic::begin(conn)?;
    let count = days.len();
    for day in days {
        save_holiday(&tx, day)?;
    }
    settings::set(&tx, HOLIDAY_PLACE, place)?;
    tx.commit()?;
    Ok(count)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, DATE_FMT).unwrap()
    }

    /// Pone los festivos habituales de Sevilla capital de un año (para otros tests).
    pub fn add_usual(conn: &Connection, year: i32) {
        let days = propose_holidays(conn, "sevilla", year).unwrap().days;
        let days = days.into_iter().map(|p| HolidayInput { holiday_date: p.holiday_date, name: p.name, scope: p.scope });
        add_holidays(conn, "sevilla", days.collect()).unwrap();
    }

    #[test]
    fn easter_dates() {
        assert_eq!(easter(2026), d("2026-04-05"));
        assert_eq!(easter(2027), d("2027-03-28"));
        assert_eq!(easter(2024), d("2024-03-31"));
    }

    /// Lo publicado para Sevilla capital: Decreto 101/2025 (BOJA 93, 19/05/2025) y Decreto 84/2026
    /// (BOJA 84, 05/05/2026) para Andalucía; fiestas locales en BOJA 197/2025 y BOJA 210/2026;
    /// BOE-A-2025-21667 y BOE-A-2026-21254. Al comprobar un año nuevo, añádelo aquí y a
    /// `CHECKED_YEARS`.
    const PUBLISHED_SEVILLA: &[(&str, &str)] = &[
        ("2026-01-01", "nacional"),
        ("2026-01-06", "nacional"),
        ("2026-02-28", "autonomico"),
        ("2026-04-02", "nacional"),
        ("2026-04-03", "nacional"),
        ("2026-04-22", "local"),
        ("2026-05-01", "nacional"),
        ("2026-06-04", "local"),
        ("2026-08-15", "nacional"),
        ("2026-10-12", "nacional"),
        ("2026-11-02", "nacional"),
        ("2026-12-07", "nacional"),
        ("2026-12-08", "nacional"),
        ("2026-12-25", "nacional"),
        ("2027-01-01", "nacional"),
        ("2027-01-06", "nacional"),
        ("2027-03-01", "autonomico"),
        ("2027-03-25", "nacional"),
        ("2027-03-26", "nacional"),
        ("2027-04-14", "local"),
        ("2027-05-01", "nacional"),
        ("2027-05-27", "local"),
        ("2027-08-16", "nacional"),
        ("2027-10-12", "nacional"),
        ("2027-11-01", "nacional"),
        ("2027-12-06", "nacional"),
        ("2027-12-08", "nacional"),
        ("2027-12-25", "nacional"),
    ];

    #[test]
    fn usual_holidays_match_what_was_published() {
        let conn = open_in_memory().unwrap();
        for &year in CHECKED_YEARS {
            let proposal = propose_holidays(&conn, "sevilla", year).unwrap();
            assert!(proposal.checked);
            let got: Vec<(&str, &str)> =
                proposal.days.iter().map(|p| (p.holiday_date.as_str(), p.scope.as_str())).collect();
            let want: Vec<(&str, &str)> =
                PUBLISHED_SEVILLA.iter().copied().filter(|(d, _)| d.starts_with(&year.to_string())).collect();
            assert_eq!(got, want, "{year}");
        }
        // Otro pueblo de Andalucía: lo mismo sin los dos locales. Otro año: sin comprobar.
        let other = propose_holidays(&conn, "andalucia", 2026).unwrap();
        assert_eq!(other.days.len(), 12);
        assert!(!other.checked && !propose_holidays(&conn, "sevilla", 2030).unwrap().checked);
        assert!(propose_holidays(&conn, "marte", 2026).is_err());
        assert!(propose_holidays(&conn, "sevilla", 1900).is_err());
    }

    #[test]
    fn proposing_and_adding_holidays() {
        let conn = open_in_memory().unwrap();
        assert_eq!(holiday_place(&conn).unwrap(), "sevilla");
        let input =
            |date: &str, scope: &str| HolidayInput { holiday_date: date.into(), name: "Uno".into(), scope: scope.into() };
        // Un 1 de noviembre en domingo apuntado a mano, un festivo de empresa y Año Nuevo.
        save_holiday(&conn, input("2026-11-01", "nacional")).unwrap();
        save_holiday(&conn, input("2026-09-08", "empresa")).unwrap();
        save_holiday(&conn, input("2026-01-01", "nacional")).unwrap();

        let p = propose_holidays(&conn, "andalucia", 2026).unwrap();
        assert!(p.days.iter().any(|d| d.holiday_date == "2026-11-02" && d.name == "Todos los Santos (pasa al lunes)"));
        let saved: Vec<&str> = p.days.iter().filter(|d| d.saved).map(|d| d.holiday_date.as_str()).collect();
        assert_eq!(saved, ["2026-01-01"]);
        // El del domingo sale para poder quitarlo; el de empresa no.
        let others: Vec<&str> = p.others.iter().map(|h| h.holiday_date.as_str()).collect();
        assert_eq!(others, ["2026-11-01"]);

        let days = p.days.into_iter().map(|d| HolidayInput { holiday_date: d.holiday_date, name: d.name, scope: d.scope });
        assert_eq!(add_holidays(&conn, "andalucia", days.collect()).unwrap(), 12);
        assert_eq!(list_holidays(&conn, 2026).unwrap().len(), 14);
        assert_eq!(holiday_place(&conn).unwrap(), "andalucia");
        // Repetirlo no duplica nada; Sevilla añade sus dos locales.
        add_usual(&conn, 2026);
        assert_eq!(list_holidays(&conn, 2026).unwrap().len(), 16);
        assert!(add_holidays(&conn, "marte", vec![]).is_err());
        assert!(add_holidays(&conn, "sevilla", vec![input("2026-13-01", "local")]).is_err());
    }

    #[test]
    fn counts_working_days_with_weekends_holidays_and_saturdays() {
        let conn = open_in_memory().unwrap();
        let mut ana = employee("Ana");
        ana.work_days = "12345".into();
        let ana = employees::create(&conn, ana).unwrap().id;
        let mut luis = employee("Luis");
        luis.work_days = "6 1 2 3 4 5".into();
        let luis = employees::create(&conn, luis).unwrap();
        assert_eq!(luis.work_days, "123456");
        let local = |date: &str| HolidayInput { holiday_date: date.into(), name: "San Isidro".into(), scope: "local".into() };
        save_holiday(&conn, local("2026-05-15")).unwrap();
        add_usual(&conn, 2026);

        // Del lunes 11 al domingo 17 de mayo de 2026, con San Isidro el viernes 15.
        let a = count_days(&conn, ana, "2026-05-11", "2026-05-17").unwrap();
        assert_eq!((a.natural, a.working, a.vacation), (7, 4, 7));
        assert_eq!(a.holidays.len(), 1);
        let l = count_days(&conn, luis.id, "2026-05-11", "2026-05-17").unwrap();
        assert_eq!(l.working, 5);

        // Contando laborables, las vacaciones gastan solo los días que habría trabajado.
        set_vacation_counting(&conn, WORKING).unwrap();
        assert_eq!(count_days(&conn, ana, "2026-05-11", "2026-05-17").unwrap().vacation, 4);
        assert!(set_vacation_counting(&conn, "semanas").is_err());
        assert!(employees::create(&conn, { let mut e = employee("Sin días"); e.work_days = "9".into(); e }).is_err());
    }

    #[test]
    fn each_worker_can_count_differently_and_allowances_stay_put() {
        let conn = open_in_memory().unwrap();
        let mut input = employee("Ana");
        input.vacation_days_per_year = 25;
        let ana = employees::create(&conn, input.clone()).unwrap().id;
        input.name = "Luis".into();
        input.vacation_counting = Some(WORKING.into());
        let luis = employees::create(&conn, input.clone()).unwrap().id;
        input.name = "Marta".into();
        input.vacation_counting = Some("semanas".into());
        assert!(employees::create(&conn, input).is_err());

        assert_eq!((vacation_counting_for(&conn, ana).unwrap(), vacation_counting_for(&conn, luis).unwrap()), (NATURAL, WORKING));
        // Cambiar la forma de la empresa no toca los días al año ni a quien tiene la suya.
        set_vacation_counting(&conn, WORKING).unwrap();
        assert_eq!(vacation_counting_for(&conn, ana).unwrap(), WORKING);
        assert_eq!(employees::get(&conn, ana).unwrap().vacation_days_per_year, 25);
        set_vacation_counting(&conn, NATURAL).unwrap();
        assert_eq!(vacation_counting_for(&conn, luis).unwrap(), WORKING);
        assert_eq!(work_settings(&conn).unwrap().vacation_counting, NATURAL);
    }

    #[test]
    fn suggested_end_of_a_leave() {
        let conn = open_in_memory().unwrap();
        add_usual(&conn, 2026);
        let ana = employees::create(&conn, employee("Ana")).unwrap().id;
        // Boda el sábado 3 de octubre: 15 días naturales.
        assert_eq!(end_after(&conn, ana, "2026-10-03", 15, false).unwrap(), "2026-10-17");
        // Fallecimiento el viernes 9 de octubre: 2 días laborables saltan el fin de semana y el
        // festivo del lunes 12.
        assert_eq!(end_after(&conn, ana, "2026-10-09", 2, true).unwrap(), "2026-10-13");
        // Si empieza en domingo, cuenta desde el lunes.
        assert_eq!(end_after(&conn, ana, "2026-10-04", 1, true).unwrap(), "2026-10-05");
        assert!(end_after(&conn, ana, "2026-10-04", 0, true).is_err());
    }

    #[test]
    fn previous_work_day_skips_days_off_and_holidays() {
        let conn = open_in_memory().unwrap();
        // Sin plantilla: de lunes a viernes. El lunes 14/12/2026 mira al viernes 11.
        assert_eq!(previous_work_day(&conn, d("2026-12-14")).unwrap(), d("2026-12-11"));
        assert_eq!(previous_work_day(&conn, d("2026-12-16")).unwrap(), d("2026-12-15"));

        // Si alguien trabaja los sábados, el lunes mira al sábado.
        let mut luis = employee("Luis");
        luis.work_days = "123456".into();
        employees::create(&conn, luis).unwrap();
        assert_eq!(previous_work_day(&conn, d("2026-12-14")).unwrap(), d("2026-12-12"));

        // Se salta los festivos: en 2026 el lunes 7 (la Constitución, pasada del domingo) y el martes 8
        // de diciembre lo son, así que el miércoles 9 mira al sábado 5.
        add_usual(&conn, 2026);
        assert_eq!(previous_work_day(&conn, d("2026-12-09")).unwrap(), d("2026-12-05"));
    }
}
