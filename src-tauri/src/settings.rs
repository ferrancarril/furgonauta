//! Ajustes y marcas internas guardadas en la tabla `settings` (clave → valor).

use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppResult;

pub const DAILY_BACKUP_LAST: &str = "backup.daily.last";
pub const DAILY_BACKUP_ERROR: &str = "backup.daily.error";
pub const EXTERNAL_BACKUP_LAST: &str = "backup.external.last";
pub const EXTERNAL_BACKUP_PATH: &str = "backup.external.path";
/// Último mes («YYYY-MM») cuya copia de cierre se guardó en un USB.
pub const MONTHLY_BACKUP_LAST: &str = "backup.monthly.last";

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

// --- Recorrido guiado ---------------------------------------------------------

/// Versión de la aplicación hasta la que el usuario ya conoce el recorrido (lo vio o dijo «ahora no»).
pub const TUTORIAL_SEEN_VERSION: &str = "tutorial.seen_version";
/// Apartados del recorrido terminados alguna vez (lista JSON de ids).
pub const TUTORIAL_DONE: &str = "tutorial.done";

#[derive(Debug, Clone, serde::Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct TutorialState {
    pub seen_version: Option<String>,
    pub done: Vec<String>,
    /// Si ya hay vehículos o trabajadores: alguien que ya usaba la aplicación.
    pub has_data: bool,
}

pub fn tutorial_state(conn: &Connection) -> AppResult<TutorialState> {
    let done = get(conn, TUTORIAL_DONE)?
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let has_data = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM vehicles) OR EXISTS (SELECT 1 FROM employees)",
        [],
        |r| r.get(0),
    )?;
    Ok(TutorialState { seen_version: get(conn, TUTORIAL_SEEN_VERSION)?, done, has_data })
}

pub fn set_tutorial_seen(conn: &Connection, version: &str) -> AppResult<()> {
    set(conn, TUTORIAL_SEEN_VERSION, version)
}

pub fn mark_tutorial_done(conn: &Connection, chapter: &str) -> AppResult<()> {
    let mut done = tutorial_state(conn)?.done;
    if !done.iter().any(|d| d == chapter) {
        done.push(chapter.to_string());
        set(conn, TUTORIAL_DONE, &serde_json::to_string(&done).expect("lista de textos"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn tutorial_remembers_what_was_seen() {
        let conn = open_in_memory().unwrap();
        let s = tutorial_state(&conn).unwrap();
        assert_eq!(s.seen_version, None);
        assert!(s.done.is_empty());
        assert!(!s.has_data);

        set_tutorial_seen(&conn, "0.3.0").unwrap();
        mark_tutorial_done(&conn, "facturas").unwrap();
        mark_tutorial_done(&conn, "facturas").unwrap();
        mark_tutorial_done(&conn, "gastos").unwrap();
        let s = tutorial_state(&conn).unwrap();
        assert_eq!(s.seen_version.as_deref(), Some("0.3.0"));
        assert_eq!(s.done, ["facturas", "gastos"]);
    }
}
