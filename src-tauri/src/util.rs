use chrono::NaiveDate;

use crate::error::{AppError, AppResult};

pub const DATE_FMT: &str = "%Y-%m-%d";

pub fn today() -> NaiveDate {
    chrono::Local::now().date_naive()
}

pub fn parse_date(value: &str, field: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(value, DATE_FMT)
        .map_err(|_| AppError::validation(format!("La fecha de «{field}» no es válida")))
}

/// Normaliza un texto opcional: recorta espacios y convierte "" en None.
pub fn clean(value: Option<String>) -> Option<String> {
    value
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Valida y normaliza una fecha opcional en formato ISO.
pub fn clean_date(value: Option<String>, field: &str) -> AppResult<Option<String>> {
    match clean(value) {
        Some(v) => {
            parse_date(&v, field)?;
            Ok(Some(v))
        }
        None => Ok(None),
    }
}

/// ¿Existe un registro con ese id en la tabla?
pub fn exists(conn: &rusqlite::Connection, table: &str, id: i64) -> AppResult<bool> {
    use rusqlite::OptionalExtension;
    Ok(conn
        .query_row(&format!("SELECT 1 FROM {table} WHERE id = ?1"), [id], |_| Ok(()))
        .optional()?
        .is_some())
}

/// Error si la fecha es posterior a hoy. `what` en plural: "tickets", "gastos"…
pub fn not_in_future(date: &str, what: &str) -> AppResult<()> {
    if parse_date(date, "fecha")? > today() {
        return Err(AppError::validation(format!("No se pueden apuntar {what} con fecha futura")));
    }
    Ok(())
}

/// Si viene, comprueba que el trabajador existe.
pub fn check_employee(conn: &rusqlite::Connection, id: Option<i64>) -> AppResult<()> {
    match id {
        Some(id) if !exists(conn, "employees", id)? => Err(AppError::validation("El trabajador no existe")),
        _ => Ok(()),
    }
}

/// 125000 -> "125.000"
pub fn fmt_thousands(n: i64) -> String {
    let digits = n.unsigned_abs().to_string();
    let mut out = String::new();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push('.');
        }
        out.push(ch);
    }
    if n < 0 {
        format!("-{out}")
    } else {
        out
    }
}

/// "2026-11-30" -> "30/11/2026"
pub fn fmt_date(iso: &str) -> String {
    NaiveDate::parse_from_str(iso, DATE_FMT)
        .map(|d| d.format("%d/%m/%Y").to_string())
        .unwrap_or_else(|_| iso.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thousands() {
        assert_eq!(fmt_thousands(0), "0");
        assert_eq!(fmt_thousands(999), "999");
        assert_eq!(fmt_thousands(1000), "1.000");
        assert_eq!(fmt_thousands(125000), "125.000");
        assert_eq!(fmt_thousands(-1234567), "-1.234.567");
    }

    #[test]
    fn dates() {
        assert_eq!(fmt_date("2026-11-30"), "30/11/2026");
        assert!(clean_date(Some("2026-02-30".into()), "x").is_err());
        assert_eq!(clean_date(Some("  ".into()), "x").unwrap(), None);
    }
}
