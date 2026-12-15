//! Vacaciones, bajas y permisos. Cada ausencia tiene sus días naturales (de calendario) y los
//! laborables que esa persona habría trabajado. Las vacaciones gastan unos u otros según el ajuste
//! del calendario laboral; las bajas cuentan siempre en días naturales.

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::calendar::{self, Calendar, DEFAULT_WORK_DAYS, NATURAL};
use crate::error::{AppError, AppResult};
use crate::util::{clean, exists, fmt_date, parse_date, today, DATE_FMT};

pub const KINDS: &[&str] = &["vacaciones", "asuntos_propios", "permiso", "baja", "nacimiento", "no_retribuido", "otro"];

/// Nombre para mostrar de cada tipo de ausencia.
pub fn kind_label(kind: &str) -> &'static str {
    match kind {
        "vacaciones" => "Vacaciones",
        "asuntos_propios" => "Asuntos propios",
        "permiso" => "Permiso",
        "baja" => "Baja",
        "nacimiento" => "Nacimiento y cuidado de menor",
        "no_retribuido" => "Permiso sin sueldo",
        _ => "Ausencia",
    }
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AbsenceInput {
    pub employee_id: i64,
    #[ts(type = "\"vacaciones\" | \"asuntos_propios\" | \"permiso\" | \"baja\" | \"nacimiento\" | \"no_retribuido\" | \"otro\"")]
    pub kind: String,
    /// Motivo: p. ej. «Fallecimiento de familiar» en un permiso o «Accidente de trabajo» en una baja.
    pub reason: Option<String>,
    pub start_date: String,
    pub end_date: String,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Absence {
    pub id: i64,
    pub employee_id: i64,
    pub employee_name: String,
    #[ts(type = "\"vacaciones\" | \"asuntos_propios\" | \"permiso\" | \"baja\" | \"nacimiento\" | \"no_retribuido\" | \"otro\"")]
    pub kind: String,
    pub reason: Option<String>,
    pub start_date: String,
    pub end_date: String,
    /// Días naturales.
    pub days: i64,
    /// Días que habría trabajado: sin sus días libres ni festivos.
    pub working_days: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VacationSummary {
    pub employee_id: i64,
    pub name: String,
    pub allowance: i64,
    /// Días ya disfrutados este año (hasta hoy).
    pub used: i64,
    /// Días apuntados a partir de mañana.
    pub planned: i64,
    pub left: i64,
    /// En qué se cuentan sus vacaciones: "naturales" o "laborables".
    #[ts(type = "\"naturales\" | \"laborables\"")]
    pub unit: &'static str,
    /// Días de asuntos propios al año según el convenio (0 si no tiene).
    pub personal_allowance: i64,
    /// Días de asuntos propios apuntados este año (laborables, también los planificados).
    pub personal_taken: i64,
}

const SELECT: &str = "SELECT a.id, a.employee_id, e.name, a.kind, a.start_date, a.end_date, a.notes, a.reason \
    FROM absences a JOIN employees e ON e.id = a.employee_id";

fn days_between(from: NaiveDate, to: NaiveDate) -> i64 {
    (to - from).num_days() + 1
}

fn from_row(r: &Row) -> rusqlite::Result<Absence> {
    let start: String = r.get(4)?;
    let end: String = r.get(5)?;
    let days = match (NaiveDate::parse_from_str(&start, DATE_FMT), NaiveDate::parse_from_str(&end, DATE_FMT)) {
        (Ok(s), Ok(e)) => days_between(s, e),
        _ => 0,
    };
    Ok(Absence {
        id: r.get(0)?,
        employee_id: r.get(1)?,
        employee_name: r.get(2)?,
        kind: r.get(3)?,
        reason: r.get(7)?,
        start_date: start,
        end_date: end,
        days,
        working_days: 0,
        notes: r.get(6)?,
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Absence> {
    let a = conn
        .query_row(&format!("{SELECT} WHERE a.id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)?;
    Ok(with_working_days(conn, vec![a])?.remove(0))
}

/// Completa los días laborables de cada ausencia según su trabajador y los festivos.
fn with_working_days(conn: &Connection, mut rows: Vec<Absence>) -> AppResult<Vec<Absence>> {
    let (Some(min), Some(max)) = (rows.iter().map(|a| a.start_date.clone()).min(), rows.iter().map(|a| a.end_date.clone()).max())
    else {
        return Ok(rows);
    };
    let cal = Calendar::load(conn, parse_date(&min, "inicio")?, parse_date(&max, "fin")?)?;
    let work_days = work_days_by_employee(conn)?;
    for a in &mut rows {
        let days = work_days.get(&a.employee_id).map_or(DEFAULT_WORK_DAYS, String::as_str);
        let (s, e) = (parse_date(&a.start_date, "inicio")?, parse_date(&a.end_date, "fin")?);
        a.working_days = cal.count(days, s, e, NATURAL).working;
    }
    Ok(rows)
}

fn work_days_by_employee(conn: &Connection) -> AppResult<HashMap<i64, String>> {
    let mut stmt = conn.prepare("SELECT id, work_days FROM employees")?;
    let map = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<HashMap<i64, String>>>()?;
    Ok(map)
}

/// Ausencias que tocan el rango [from, to].
pub fn list(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Absence>> {
    parse_date(from, "desde")?;
    parse_date(to, "hasta")?;
    let mut stmt = conn.prepare(&format!(
        "{SELECT} WHERE a.start_date <= ?2 AND a.end_date >= ?1 ORDER BY a.start_date, e.name"
    ))?;
    let rows = stmt.query_map([from, to], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    with_working_days(conn, rows)
}

fn validate(conn: &Connection, input: AbsenceInput, except_id: Option<i64>) -> AppResult<AbsenceInput> {
    if !KINDS.contains(&input.kind.as_str()) {
        return Err(AppError::validation("Tipo de ausencia no válido"));
    }
    parse_date(&input.start_date, "inicio")?;
    parse_date(&input.end_date, "fin")?;
    if input.end_date < input.start_date {
        return Err(AppError::validation("La fecha de fin es anterior a la de inicio"));
    }
    if !exists(conn, "employees", input.employee_id)? {
        return Err(AppError::validation("Elige el trabajador"));
    }
    let clash: Option<(String, String, String)> = conn
        .query_row(
            "SELECT kind, start_date, end_date FROM absences WHERE employee_id = ?1 AND id <> ?2 \
             AND start_date <= ?4 AND end_date >= ?3 LIMIT 1",
            params![input.employee_id, except_id.unwrap_or(-1), input.start_date, input.end_date],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((kind, s, e)) = clash {
        return Err(AppError::validation(format!(
            "Ya tiene {} del {} al {} que se solapa con estas fechas",
            kind_label(&kind).to_lowercase(),
            fmt_date(&s),
            fmt_date(&e)
        )));
    }
    Ok(AbsenceInput { notes: clean(input.notes), reason: clean(input.reason), ..input })
}

pub fn create(conn: &Connection, input: AbsenceInput) -> AppResult<Absence> {
    let a = validate(conn, input, None)?;
    conn.execute(
        "INSERT INTO absences (employee_id, kind, start_date, end_date, notes, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![a.employee_id, a.kind, a.start_date, a.end_date, a.notes, a.reason],
    )?;
    get(conn, conn.last_insert_rowid())
}

/// Comprueba que una ausencia que vuelve de la papelera no se solapa con otra apuntada después.
pub fn check_restored(conn: &Connection, id: i64) -> AppResult<()> {
    let a = get(conn, id)?;
    let input = AbsenceInput {
        employee_id: a.employee_id,
        kind: a.kind,
        reason: a.reason,
        start_date: a.start_date,
        end_date: a.end_date,
        notes: a.notes,
    };
    validate(conn, input, Some(id)).map(|_| ())
}

pub fn update(conn: &Connection, id: i64, input: AbsenceInput) -> AppResult<Absence> {
    let a = validate(conn, input, Some(id))?;
    let changed = conn.execute(
        "UPDATE absences SET employee_id = ?1, kind = ?2, start_date = ?3, end_date = ?4, notes = ?5, reason = ?6 WHERE id = ?7",
        params![a.employee_id, a.kind, a.start_date, a.end_date, a.notes, a.reason, id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get(conn, id)
}

/// Manda la ausencia a la papelera. Devuelve el id para «Deshacer».
pub fn delete(conn: &Connection, id: i64) -> AppResult<i64> {
    let a = get(conn, id)?;
    let summary = format!(
        "{} de {} · del {} al {}",
        kind_label(&a.kind),
        a.employee_name,
        fmt_date(&a.start_date),
        fmt_date(&a.end_date)
    );
    crate::trash::delete(conn, "absences", id, &summary)
}

/// Días de ausencia de un tipo dentro del rango [from, to], recortando las que lo cruzan.
pub fn days_in_range(conn: &Connection, employee_id: i64, kind: &str, from: NaiveDate, to: NaiveDate) -> AppResult<i64> {
    let (f, t) = (from.format(DATE_FMT).to_string(), to.format(DATE_FMT).to_string());
    let mut stmt = conn.prepare(
        "SELECT start_date, end_date FROM absences WHERE employee_id = ?1 AND kind = ?2 \
         AND start_date <= ?4 AND end_date >= ?3",
    )?;
    let rows = stmt
        .query_map(params![employee_id, kind, f, t], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut total = 0;
    for (s, e) in rows {
        let s = parse_date(&s, "inicio")?.max(from);
        let e = parse_date(&e, "fin")?.min(to);
        if e >= s {
            total += days_between(s, e);
        }
    }
    Ok(total)
}

/// Días de un tipo de ausencia en [from, to], contados en naturales o laborables.
fn counted_days_in_range(
    conn: &Connection,
    employee_id: i64,
    kind: &str,
    from: NaiveDate,
    to: NaiveDate,
    counting: &str,
) -> AppResult<i64> {
    if counting == NATURAL {
        return days_in_range(conn, employee_id, kind, from, to);
    }
    let (f, t) = (from.format(DATE_FMT).to_string(), to.format(DATE_FMT).to_string());
    let mut stmt = conn.prepare(
        "SELECT start_date, end_date FROM absences WHERE employee_id = ?1 AND kind = ?2 \
         AND start_date <= ?4 AND end_date >= ?3",
    )?;
    let rows = stmt
        .query_map(params![employee_id, kind, f, t], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let work_days: String = conn.query_row("SELECT work_days FROM employees WHERE id = ?1", [employee_id], |r| r.get(0))?;
    let cal = Calendar::load(conn, from, to)?;
    let mut total = 0;
    for (s, e) in rows {
        let s = parse_date(&s, "inicio")?.max(from);
        let e = parse_date(&e, "fin")?.min(to);
        if e >= s {
            total += cal.count(&work_days, s, e, counting).working;
        }
    }
    Ok(total)
}

/// Días de vacaciones gastados en [from, to], contados como los tenga esa persona (su opción
/// o, si no tiene, la de la empresa).
pub fn vacation_days_in_range(conn: &Connection, employee_id: i64, from: NaiveDate, to: NaiveDate) -> AppResult<i64> {
    let counting = calendar::vacation_counting_for(conn, employee_id)?;
    counted_days_in_range(conn, employee_id, "vacaciones", from, to, counting)
}

/// Vacaciones de cada trabajador activo en un año: disfrutadas, planificadas y pendientes.
pub fn vacation_summary(conn: &Connection, year: i32) -> AppResult<Vec<VacationSummary>> {
    let jan1 = NaiveDate::from_ymd_opt(year, 1, 1).ok_or_else(|| AppError::validation("Año no válido"))?;
    let dec31 = NaiveDate::from_ymd_opt(year, 12, 31).expect("31/12 existe");
    let now = today();
    let mut stmt = conn.prepare(
        "SELECT id, name, vacation_days_per_year, personal_days_per_year FROM employees \
         WHERE active = 1 ORDER BY name COLLATE NOCASE",
    )?;
    let employees = stmt
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    employees
        .into_iter()
        .map(|(id, name, allowance, personal_allowance)| {
            let unit = calendar::vacation_counting_for(conn, id)?;
            let total = vacation_days_in_range(conn, id, jan1, dec31)?;
            let used = if now < jan1 {
                0
            } else {
                vacation_days_in_range(conn, id, jan1, now.min(dec31))?
            };
            // Los asuntos propios se cuentan en días laborables (son días de trabajo libres).
            let personal_taken = counted_days_in_range(conn, id, "asuntos_propios", jan1, dec31, calendar::WORKING)?;
            Ok(VacationSummary {
                employee_id: id,
                name,
                allowance,
                used,
                planned: total - used,
                left: allowance - total,
                unit,
                personal_allowance,
                personal_taken,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};

    fn input(e: i64, kind: &str, s: &str, end: &str) -> AbsenceInput {
        AbsenceInput { employee_id: e, kind: kind.into(), start_date: s.into(), end_date: end.into(), notes: None, reason: None }
    }

    #[test]
    fn overlaps_and_vacation_counting() {
        let conn = open_in_memory().unwrap();
        let e = employees::create(&conn, employee("Ana")).unwrap().id;
        let a = create(&conn, input(e, "vacaciones", "2025-12-29", "2026-01-04")).unwrap();
        assert_eq!(a.days, 7);
        let err = create(&conn, input(e, "baja", "2026-01-03", "2026-01-10")).unwrap_err();
        assert!(err.to_string().contains("solapa"), "{err}");
        assert!(create(&conn, input(e, "vacaciones", "2026-02-10", "2026-02-01")).is_err());

        create(&conn, input(e, "baja", "2026-03-01", "2026-03-05")).unwrap();
        // Solo cuentan los 4 días de 2026 de las vacaciones que cruzan el año; la baja no cuenta.
        let jan1 = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        let dec31 = NaiveDate::from_ymd_opt(2026, 12, 31).unwrap();
        assert_eq!(days_in_range(&conn, e, "vacaciones", jan1, dec31).unwrap(), 4);
        assert_eq!(days_in_range(&conn, e, "baja", jan1, dec31).unwrap(), 5);
        assert_eq!(list(&conn, "2026-03-04", "2026-03-04").unwrap().len(), 1);
    }

    #[test]
    fn vacations_in_working_days_skip_weekends_and_holidays() {
        let conn = open_in_memory().unwrap();
        calendar::tests::add_usual(&conn, 2026);
        let e = employees::create(&conn, employee("Ana")).unwrap().id;
        // Del 29/12/2025 (lunes) al 09/01/2026 (viernes): Año Nuevo y Reyes son festivos.
        let a = create(&conn, input(e, "vacaciones", "2025-12-29", "2026-01-09")).unwrap();
        assert_eq!((a.days, a.working_days), (12, 8));

        let jan1 = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        let dec31 = NaiveDate::from_ymd_opt(2026, 12, 31).unwrap();
        // En naturales gasta los 9 días de 2026; en laborables, solo 5 (2, 5, 7, 8 y 9 de enero).
        assert_eq!(vacation_days_in_range(&conn, e, jan1, dec31).unwrap(), 9);
        calendar::set_vacation_counting(&conn, calendar::WORKING).unwrap();
        assert_eq!(vacation_days_in_range(&conn, e, jan1, dec31).unwrap(), 5);
        let s = vacation_summary(&conn, 2026).unwrap().into_iter().find(|s| s.employee_id == e).unwrap();
        assert_eq!((s.unit, s.left), (calendar::WORKING, s.allowance - 5));
        // Las bajas siguen en días naturales.
        create(&conn, input(e, "baja", "2026-03-06", "2026-03-09")).unwrap();
        assert_eq!(days_in_range(&conn, e, "baja", jan1, dec31).unwrap(), 4);
    }

    #[test]
    fn personal_days_and_reasons() {
        let conn = open_in_memory().unwrap();
        let mut ana = employee("Ana");
        ana.personal_days_per_year = 2;
        let e = employees::create(&conn, ana).unwrap().id;
        // Viernes y sábado: el sábado no es día de trabajo, así que gasta 1 día de asuntos propios.
        create(&conn, input(e, "asuntos_propios", "2026-06-05", "2026-06-06")).unwrap();
        let mut leave = input(e, "permiso", "2026-07-01", "2026-07-02");
        leave.reason = Some("  Fallecimiento de un familiar ".into());
        let p = create(&conn, leave).unwrap();
        assert_eq!(p.reason.as_deref(), Some("Fallecimiento de un familiar"));
        let s = vacation_summary(&conn, 2026).unwrap().into_iter().find(|s| s.employee_id == e).unwrap();
        assert_eq!((s.personal_allowance, s.personal_taken, s.used + s.planned), (2, 1, 0));
        let err = create(&conn, input(e, "no_retribuido", "2026-07-02", "2026-07-03")).unwrap_err();
        assert!(err.to_string().contains("Ya tiene permiso del"), "{err}");
        assert!(create(&conn, input(e, "excedencia", "2026-08-01", "2026-08-02")).is_err());
    }
}
