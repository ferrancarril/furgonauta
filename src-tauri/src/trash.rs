//! Papelera: borrar no elimina, guarda la fila entera (JSON) para poder deshacerlo.
//! Los archivos adjuntos se conservan hasta que se vacía la papelera.

use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use ts_rs::TS;

use crate::attachments;
use crate::error::{AppError, AppResult};

/// Tablas que pueden ir a la papelera (nunca se construye SQL con nombres de fuera de esta lista).
const TABLES: &[&str] = &[
    "fuel_tickets",
    "expenses",
    "cash_movements",
    "absences",
    "teams",
    "odometer_readings",
    "documents",
    "special_jobs",
    "holidays",
    "invoices",
    "invoice_templates",
];

/// Días que se guardan los elementos borrados antes de eliminarlos del todo.
pub const KEEP_DAYS: i64 = 90;

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TrashItem {
    pub id: i64,
    pub table_name: String,
    pub summary: String,
    pub deleted_at: String,
}

fn checked(table: &str) -> AppResult<&'static str> {
    TABLES
        .iter()
        .copied()
        .find(|t| *t == table)
        .ok_or_else(|| AppError::Internal(format!("tabla no permitida en la papelera: {table}")))
}

fn columns(conn: &Connection, table: &str) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(cols)
}

/// Mueve una fila a la papelera y devuelve el id del elemento de papelera (para «Deshacer»).
pub fn delete(conn: &Connection, table: &str, id: i64, summary: &str) -> AppResult<i64> {
    let table = checked(table)?;
    let cols = columns(conn, table)?;
    let pairs = cols
        .iter()
        .map(|c| format!("'{c}', \"{c}\""))
        .collect::<Vec<_>>()
        .join(", ");
    let data: String = conn
        .query_row(
            &format!("SELECT json_object({pairs}) FROM {table} WHERE id = ?1"),
            [id],
            |r| r.get(0),
        )
        .optional()?
        .ok_or(AppError::NotFound)?;

    let tx = crate::util::Atomic::begin(conn)?;
    tx.execute(
        "INSERT INTO trash (table_name, row_id, summary, data) VALUES (?1, ?2, ?3, ?4)",
        params![table, id, summary, data],
    )?;
    let trash_id = tx.last_insert_rowid();
    tx.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [id])?;
    tx.commit()?;
    Ok(trash_id)
}

/// Devuelve una fila borrada a su tabla, con el mismo id.
pub fn restore(conn: &Connection, trash_id: i64) -> AppResult<()> {
    let (table, data): (String, String) = conn
        .query_row("SELECT table_name, data FROM trash WHERE id = ?1", [trash_id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?
        .ok_or(AppError::NotFound)?;
    let table = checked(&table)?;
    // Solo las columnas que estaban en la fila guardada: si se borró antes de una actualización
    // que añadió columnas, las nuevas toman su valor por defecto en lugar de NULL.
    let saved: serde_json::Map<String, serde_json::Value> =
        serde_json::from_str(&data).map_err(|_| AppError::validation("El registro de la papelera está dañado"))?;
    let cols: Vec<String> = columns(conn, table)?.into_iter().filter(|c| saved.contains_key(c)).collect();
    let names = cols.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
    let values = cols
        .iter()
        .map(|c| format!("json_extract(?1, '$.{c}')"))
        .collect::<Vec<_>>()
        .join(", ");

    let tx = crate::util::Atomic::begin(conn)?;
    tx.execute(&format!("INSERT INTO {table} ({names}) SELECT {values}"), [&data])
        .map_err(|e| match e {
            rusqlite::Error::SqliteFailure(f, _) if f.code == rusqlite::ErrorCode::ConstraintViolation => {
                AppError::validation(
                    "No se puede recuperar: ya hay otro registro que ocupa su lugar (por ejemplo, otra lectura del mismo día)",
                )
            }
            other => other.into(),
        })?;
    // Lo que se ha apuntado mientras estaba en la papelera puede chocar con él: entonces no se
    // recupera (al salir sin confirmar, la transacción se deshace).
    let row_id = tx.last_insert_rowid();
    match table {
        "teams" => crate::teams::check_restored(&tx, row_id),
        "special_jobs" => crate::special_jobs::check_restored(&tx, row_id),
        "absences" => crate::absences::check_restored(&tx, row_id),
        _ => Ok(()),
    }
    .map_err(|e| AppError::validation(format!("No se puede recuperar: {e}")))?;
    tx.execute("DELETE FROM trash WHERE id = ?1", [trash_id])?;
    tx.commit()?;
    Ok(())
}

pub fn list(conn: &Connection) -> AppResult<Vec<TrashItem>> {
    let mut stmt = conn.prepare(
        "SELECT id, table_name, summary, deleted_at FROM trash ORDER BY deleted_at DESC, id DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(TrashItem { id: r.get(0)?, table_name: r.get(1)?, summary: r.get(2)?, deleted_at: r.get(3)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Elimina del todo lo que lleva más de `days` días en la papelera, con sus archivos.
/// `dirs` indica la carpeta de adjuntos de cada tabla que los tiene.
pub fn purge(conn: &Connection, days: i64, dirs: &[(&str, &Path)]) -> AppResult<usize> {
    let mut stmt = conn.prepare(
        "SELECT id, table_name, json_extract(data, '$.photo_file'), json_extract(data, '$.file_name') \
         FROM trash WHERE deleted_at < datetime('now', 'localtime', ?1)",
    )?;
    let old = stmt
        .query_map([format!("-{days} days")], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (id, table, photo, file) in &old {
        if let (Some(name), Some((_, dir))) = (photo.as_ref().or(file.as_ref()), dirs.iter().find(|(t, _)| t == table)) {
            attachments::remove_file(dir, name)?;
        }
        conn.execute("DELETE FROM trash WHERE id = ?1", [id])?;
    }
    Ok(old.len())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::expenses::{self, ExpenseInput};

    #[test]
    fn delete_and_restore_keep_the_same_row() {
        let conn = open_in_memory().unwrap();
        let x = expenses::create(
            &conn,
            ExpenseInput {
                expense_date: "2026-11-10".into(),
                category: "peajes".into(),
                vehicle_id: None,
                employee_id: None,
                amount_cents: 3_550,
                description: Some("Peaje AP-7".into()),
                supplier: None,
                invoice_number: None,
                with_invoice: false,
                notes: None,
                paid_with_cash: false,
            },
        )
        .unwrap();
        let t = delete(&conn, "expenses", x.id, "Peaje AP-7 · 35,50 €").unwrap();
        assert!(expenses::get(&conn, x.id).is_err());
        assert_eq!(list(&conn).unwrap()[0].summary, "Peaje AP-7 · 35,50 €");

        restore(&conn, t).unwrap();
        let back = expenses::get(&conn, x.id).unwrap();
        assert_eq!((back.amount_cents, back.description.as_deref()), (3_550, Some("Peaje AP-7")));
        assert!(list(&conn).unwrap().is_empty());
        assert!(delete(&conn, "vehicles", 1, "x").is_err());

        // Borrado con una versión anterior, sin la columna paid_with_cash: se recupera igual.
        let t = delete(&conn, "expenses", x.id, "Peaje AP-7").unwrap();
        conn.execute("UPDATE trash SET data = json_remove(data, '$.paid_with_cash') WHERE id = ?1", [t])
            .unwrap();
        restore(&conn, t).unwrap();
        assert!(!expenses::get(&conn, x.id).unwrap().paid_with_cash);
    }

    #[test]
    fn purge_removes_old_items_and_their_files() {
        let conn = open_in_memory().unwrap();
        let dir = std::env::temp_dir().join(format!("gt-trash-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("gasto-1.jpg"), b"x").unwrap();
        conn.execute(
            "INSERT INTO trash (table_name, row_id, summary, data, deleted_at) \
             VALUES ('expenses', 1, 'viejo', '{\"photo_file\":\"gasto-1.jpg\"}', '2000-01-01 10:00:00')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO trash (table_name, row_id, summary, data) VALUES ('expenses', 2, 'reciente', '{}')",
            [],
        )
        .unwrap();
        assert_eq!(purge(&conn, KEEP_DAYS, &[("expenses", &dir)]).unwrap(), 1);
        assert!(!dir.join("gasto-1.jpg").exists());
        assert_eq!(list(&conn).unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
