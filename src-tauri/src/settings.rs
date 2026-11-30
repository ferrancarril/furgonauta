//! Ajustes y marcas internas guardadas en la tabla `settings` (clave → valor).

use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppResult;

pub const DAILY_BACKUP_LAST: &str = "backup.daily.last";
pub const DAILY_BACKUP_ERROR: &str = "backup.daily.error";
pub const EXTERNAL_BACKUP_LAST: &str = "backup.external.last";
pub const EXTERNAL_BACKUP_PATH: &str = "backup.external.path";

pub fn get(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()?)
}

pub fn set(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) \
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn remove(conn: &Connection, key: &str) -> AppResult<()> {
    conn.execute("DELETE FROM settings WHERE key = ?1", [key])?;
    Ok(())
}
