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

static SAVEPOINTS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Ejecuta `f` de forma atómica: o se guarda todo o nada. Usa SAVEPOINT, así que se puede
/// anidar (por ejemplo, una importación que ensaya cada fila dentro de una prueba general).
pub fn atomic<T>(conn: &rusqlite::Connection, f: impl FnOnce(&rusqlite::Connection) -> AppResult<T>) -> AppResult<T> {
    let name = format!("sp{}", SAVEPOINTS.fetch_add(1, std::sync::atomic::Ordering::Relaxed));
    conn.execute_batch(&format!("SAVEPOINT {name}"))?;
    match f(conn) {
        Ok(value) => {
            conn.execute_batch(&format!("RELEASE {name}"))?;
            Ok(value)
        }
        Err(e) => {
            let _ = conn.execute_batch(&format!("ROLLBACK TO {name}; RELEASE {name}"));
            Err(e)
        }
    }
}

/// Transacción anidable (SAVEPOINT): `Atomic::begin(conn)`, operaciones y `commit()`.
/// Si se suelta sin `commit()` (por un `?` con error), deshace todo lo hecho desde `begin`.
pub struct Atomic<'a> {
    conn: &'a rusqlite::Connection,
    name: String,
    done: bool,
}

impl<'a> Atomic<'a> {
    pub fn begin(conn: &'a rusqlite::Connection) -> AppResult<Self> {
        let name = format!("tx{}", SAVEPOINTS.fetch_add(1, std::sync::atomic::Ordering::Relaxed));
        conn.execute_batch(&format!("SAVEPOINT {name}"))?;
        Ok(Self { conn, name, done: false })
    }

    pub fn commit(mut self) -> AppResult<()> {
        self.conn.execute_batch(&format!("RELEASE {}", self.name))?;
        self.done = true;
        Ok(())
    }
}

impl std::ops::Deref for Atomic<'_> {
    type Target = rusqlite::Connection;
    fn deref(&self) -> &Self::Target {
        self.conn
    }
}

impl Drop for Atomic<'_> {
    fn drop(&mut self) {
        if !self.done {
            let _ = self.conn.execute_batch(&format!("ROLLBACK TO {0}; RELEASE {0}", self.name));
        }
    }
}

/// Ejecuta `f` y deshace siempre sus cambios (para vistas previas).
pub fn dry_run<T>(conn: &rusqlite::Connection, f: impl FnOnce(&rusqlite::Connection) -> AppResult<T>) -> AppResult<T> {
    let name = format!("dry{}", SAVEPOINTS.fetch_add(1, std::sync::atomic::Ordering::Relaxed));
    conn.execute_batch(&format!("SAVEPOINT {name}"))?;
    let result = f(conn);
    conn.execute_batch(&format!("ROLLBACK TO {name}; RELEASE {name}"))?;
    result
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

/// 123456 céntimos -> "1.234,56 €"
pub fn fmt_euros(cents: i64) -> String {
    let sign = if cents < 0 { "-" } else { "" };
    let abs = cents.abs();
    format!("{sign}{},{:02} €", fmt_thousands(abs / 100), abs % 100)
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
        assert_eq!(fmt_euros(123456), "1.234,56 €");
        assert_eq!(fmt_euros(5), "0,05 €");
    }

    #[test]
    fn dates() {
        assert_eq!(fmt_date("2026-11-30"), "30/11/2026");
        assert!(clean_date(Some("2026-02-30".into()), "x").is_err());
        assert_eq!(clean_date(Some("  ".into()), "x").unwrap(), None);
    }
}
