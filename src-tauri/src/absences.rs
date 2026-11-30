//! Vacaciones, bajas y permisos. Los días se cuentan naturales (de calendario).

use chrono::NaiveDate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{clean, exists, fmt_date, parse_date, today, DATE_FMT};

pub const KINDS: &[&str] = &["vacaciones", "baja", "permiso", "otro"];

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AbsenceInput {
    pub employee_id: i64,
    #[ts(type = "\"vacaciones\" | \"baja\" | \"permiso\" | \"otro\"")]
    pub kind: String,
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
    #[ts(type = "\"vacaciones\" | \"baja\" | \"permiso\" | \"otro\"")]
    pub kind: String,
    pub start_date: String,
    pub end_date: String,
    pub days: i64,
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
}

const SELECT: &str = "SELECT a.id, a.employee_id, e.name, a.kind, a.start_date, a.end_date, a.notes \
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
        start_date: start,
        end_date: end,
        days,
        notes: r.get(6)?,
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Absence> {
    conn.query_row(&format!("{SELECT} WHERE a.id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

/// Ausencias que tocan el rango [from, to].
pub fn list(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Absence>> {
    parse_date(from, "desde")?;
    parse_date(to, "hasta")?;
    let mut stmt = conn.prepare(&format!(
        "{SELECT} WHERE a.start_date <= ?2 AND a.end_date >= ?1 ORDER BY a.start_date, e.name"
    ))?;
    let rows = stmt.query_map([from, to], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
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
            "Ya tiene {kind} del {} al {} que se solapa con estas fechas",
            fmt_date(&s),
            fmt_date(&e)
        )));
    }
    Ok(AbsenceInput { notes: clean(input.notes), ..input })
}

pub fn create(conn: &Connection, input: AbsenceInput) -> AppResult<Absence> {
    let a = validate(conn, input, None)?;
    conn.execute(
        "INSERT INTO absences (employee_id, kind, start_date, end_date, notes) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![a.employee_id, a.kind, a.start_date, a.end_date, a.notes],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: AbsenceInput) -> AppResult<Absence> {
    let a = validate(conn, input, Some(id))?;
    let changed = conn.execute(
        "UPDATE absences SET employee_id = ?1, kind = ?2, start_date = ?3, end_date = ?4, notes = ?5 WHERE id = ?6",
        params![a.employee_id, a.kind, a.start_date, a.end_date, a.notes, id],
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
        a.kind,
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

/// Vacaciones de cada trabajador activo en un año: disfrutadas, planificadas y pendientes.
pub fn vacation_summary(conn: &Connection, year: i32) -> AppResult<Vec<VacationSummary>> {
    let jan1 = NaiveDate::from_ymd_opt(year, 1, 1).ok_or_else(|| AppError::validation("Año no válido"))?;
    let dec31 = NaiveDate::from_ymd_opt(year, 12, 31).expect("31/12 existe");
    let now = today();
    let mut stmt = conn.prepare(
        "SELECT id, name, vacation_days_per_year FROM employees WHERE active = 1 ORDER BY name COLLATE NOCASE",
    )?;
    let employees = stmt
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    employees
        .into_iter()
        .map(|(id, name, allowance)| {
            let total = days_in_range(conn, id, "vacaciones", jan1, dec31)?;
            let used = if now < jan1 {
                0
            } else {
                days_in_range(conn, id, "vacaciones", jan1, now.min(dec31))?
            };
            Ok(VacationSummary {
                employee_id: id,
                name,
                allowance,
                used,
                planned: total - used,
                left: allowance - total,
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
        AbsenceInput { employee_id: e, kind: kind.into(), start_date: s.into(), end_date: end.into(), notes: None }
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
}
