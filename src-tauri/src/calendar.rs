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
    Ok(WorkSettings { vacation_counting: vacation_counting(conn)? })
}

/// Cambia cómo se cuentan las vacaciones. Con `adjust_allowances`, pasa también los días al año
/// que siguen en el valor habitual: 30 naturales ↔ 22 laborables (lunes a viernes) o 26 (con sábados).
pub fn set_vacation_counting(conn: &Connection, mode: &str, adjust_allowances: bool) -> AppResult<()> {
    if mode != NATURAL && mode != WORKING {
        return Err(AppError::validation("Forma de contar las vacaciones no válida"));
    }
    let tx = crate::util::Atomic::begin(conn)?;
    if adjust_allowances && vacation_counting(&tx)? != mode {
        if mode == WORKING {
            tx.execute(
                "UPDATE employees SET vacation_days_per_year = \
                   CASE WHEN length(work_days) >= 6 THEN 26 ELSE 22 END \
                 WHERE vacation_days_per_year = 30",
                [],
            )?;
        } else {
            tx.execute(
                "UPDATE employees SET vacation_days_per_year = 30 WHERE vacation_days_per_year IN (22, 26)",
                [],
            )?;
        }
    }
    settings::set(&tx, VACATION_COUNTING, mode)?;
    tx.commit()
}

/// Días naturales, laborables y de vacaciones de una persona entre dos fechas.
pub fn count_days(conn: &Connection, employee_id: i64, from: &str, to: &str) -> AppResult<DayCount> {
    let (f, t) = (parse_date(from, "inicio")?, parse_date(to, "fin")?);
    let work_days: String = conn
        .query_row("SELECT work_days FROM employees WHERE id = ?1", [employee_id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::validation("Elige el trabajador"))?;
    Ok(Calendar::load(conn, f, t)?.count(&work_days, f, t, vacation_counting(conn)?))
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

/// Festivos nacionales comunes a toda España. Los autonómicos (p. ej. Jueves Santo en casi todas
/// las comunidades) y los dos locales de cada municipio los añade cada empresa.
pub fn national_holidays(year: i32) -> Vec<(NaiveDate, &'static str)> {
    let day = |m, d| NaiveDate::from_ymd_opt(year, m, d).expect("fecha fija válida");
    vec![
        (day(1, 1), "Año Nuevo"),
        (day(1, 6), "Epifanía del Señor (Reyes)"),
        (easter(year) - Duration::days(2), "Viernes Santo"),
        (day(5, 1), "Fiesta del Trabajo"),
        (day(8, 15), "Asunción de la Virgen"),
        (day(10, 12), "Fiesta Nacional de España"),
        (day(11, 1), "Todos los Santos"),
        (day(12, 6), "Día de la Constitución"),
        (day(12, 8), "Inmaculada Concepción"),
        (day(12, 25), "Navidad"),
    ]
}

/// Añade los festivos nacionales del año que falten. Devuelve cuántos ha añadido.
pub fn add_national_holidays(conn: &Connection, year: i32) -> AppResult<usize> {
    if !(2000..=2100).contains(&year) {
        return Err(AppError::validation("Año no válido"));
    }
    let mut added = 0;
    for (d, name) in national_holidays(year) {
        added += conn.execute(
            "INSERT OR IGNORE INTO holidays (holiday_date, name, scope) VALUES (?1, ?2, 'nacional')",
            params![d.format(DATE_FMT).to_string(), name],
        )?;
    }
    Ok(added)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, DATE_FMT).unwrap()
    }

    #[test]
    fn easter_and_national_holidays() {
        assert_eq!(easter(2026), d("2026-04-05"));
        assert_eq!(easter(2027), d("2027-03-28"));
        assert_eq!(easter(2024), d("2024-03-31"));
        let conn = open_in_memory().unwrap();
        assert_eq!(add_national_holidays(&conn, 2026).unwrap(), 10);
        // Repetirlo no duplica nada.
        assert_eq!(add_national_holidays(&conn, 2026).unwrap(), 0);
        let list = list_holidays(&conn, 2026).unwrap();
        assert!(list.iter().any(|h| h.holiday_date == "2026-04-03" && h.name == "Viernes Santo"));
        assert!(add_national_holidays(&conn, 1900).is_err());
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
        add_national_holidays(&conn, 2026).unwrap();

        // Del lunes 11 al domingo 17 de mayo de 2026, con San Isidro el viernes 15.
        let a = count_days(&conn, ana, "2026-05-11", "2026-05-17").unwrap();
        assert_eq!((a.natural, a.working, a.vacation), (7, 4, 7));
        assert_eq!(a.holidays.len(), 1);
        let l = count_days(&conn, luis.id, "2026-05-11", "2026-05-17").unwrap();
        assert_eq!(l.working, 5);

        // Contando laborables, las vacaciones gastan solo los días que habría trabajado.
        set_vacation_counting(&conn, WORKING, false).unwrap();
        assert_eq!(count_days(&conn, ana, "2026-05-11", "2026-05-17").unwrap().vacation, 4);
        assert!(set_vacation_counting(&conn, "semanas", false).is_err());
        assert!(employees::create(&conn, { let mut e = employee("Sin días"); e.work_days = "9".into(); e }).is_err());
    }

    #[test]
    fn switching_counting_can_adjust_the_usual_allowances() {
        let conn = open_in_memory().unwrap();
        let mut fixed = employee("Ana");
        fixed.vacation_days_per_year = 30;
        let ana = employees::create(&conn, fixed.clone()).unwrap().id;
        fixed.name = "Luis".into();
        fixed.work_days = "123456".into();
        let luis = employees::create(&conn, fixed.clone()).unwrap().id;
        fixed.name = "Marta".into();
        fixed.vacation_days_per_year = 35;
        let marta = employees::create(&conn, fixed).unwrap().id;
        let allowance = |id| employees::get(&conn, id).unwrap().vacation_days_per_year;

        set_vacation_counting(&conn, WORKING, true).unwrap();
        assert_eq!((allowance(ana), allowance(luis), allowance(marta)), (22, 26, 35));
        set_vacation_counting(&conn, NATURAL, true).unwrap();
        assert_eq!((allowance(ana), allowance(luis), allowance(marta)), (30, 30, 35));
        assert_eq!(work_settings(&conn).unwrap().vacation_counting, NATURAL);
    }
}
