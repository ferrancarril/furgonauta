use std::path::Path;
use std::time::Duration;

use rusqlite::Connection;

use crate::error::{AppError, AppResult};

/// Migraciones en orden. Nunca modificar una ya publicada: añadir una nueva al final.
/// La versión aplicada se guarda en `PRAGMA user_version`.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/001_vehiculos_km.sql"),
    include_str!("../migrations/002_trabajadores_combustible.sql"),
    include_str!("../migrations/003_gastos_personal_equipos.sql"),
    include_str!("../migrations/004_vehiculos_detalle.sql"),
    include_str!("../migrations/005_historico_papelera_documentos.sql"),
    include_str!("../migrations/006_flexibilidad_pagos_gastos.sql"),
    include_str!("../migrations/007_trabajos_especiales_cuentakm_tacografo.sql"),
    include_str!("../migrations/008_calendario_laboral.sql"),
    include_str!("../migrations/009_tipos_de_ausencia.sql"),
];

pub fn schema_version() -> i64 {
    MIGRATIONS.len() as i64
}

/// Abre la base de datos. Si hay que actualizar el esquema, antes guarda una copia en
/// `backup_dir` para poder volver atrás si algo sale mal.
pub fn open(path: &Path, backup_dir: &Path) -> AppResult<Connection> {
    let existed = path.exists();
    let conn = Connection::open(path)?;
    configure(&conn)?;
    // WAL: lecturas y escrituras no se bloquean entre sí y es más resistente a cortes.
    let _: String = conn.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get(0))?;
    conn.busy_timeout(Duration::from_secs(5))?;

    let current = user_version(&conn)?;
    if current > schema_version() {
        return Err(AppError::validation(
            "Estos datos son de una versión más nueva de la aplicación. Instala la última versión.",
        ));
    }
    if existed && current > 0 && current < schema_version() {
        std::fs::create_dir_all(backup_dir)?;
        let target = backup_dir.join(format!(
            "antes-de-actualizar-v{current}-{}.sqlite",
            chrono::Local::now().format("%Y-%m-%d-%H%M%S")
        ));
        conn.execute("VACUUM INTO ?1", [target.to_string_lossy()])?;
    }
    migrate(&conn)?;
    Ok(conn)
}

#[cfg(test)]
pub fn open_in_memory() -> AppResult<Connection> {
    let conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.execute_batch("PRAGMA foreign_keys = ON;")?;
    Ok(())
}

fn user_version(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row("PRAGMA user_version", [], |r| r.get(0))?)
}

fn migrate(conn: &Connection) -> AppResult<()> {
    let current = user_version(conn)?;
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(current as usize) {
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (index + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_apply_and_are_idempotent() {
        let conn = open_in_memory().unwrap();
        assert_eq!(user_version(&conn).unwrap(), schema_version());
        // Volver a migrar no debe fallar ni repetir nada.
        migrate(&conn).unwrap();
    }

    #[test]
    fn backs_up_before_upgrading_and_refuses_newer_data() {
        let dir = std::env::temp_dir().join(format!("gt-db-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("datos.sqlite");
        let copies = dir.join("copias");

        // Base de datos "antigua" con solo la primera migración.
        {
            let conn = Connection::open(&db).unwrap();
            conn.execute_batch(MIGRATIONS[0]).unwrap();
            conn.pragma_update(None, "user_version", 1).unwrap();
        }
        drop(open(&db, &copies).unwrap());
        let names: Vec<String> = std::fs::read_dir(&copies)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert!(names.iter().any(|n| n.starts_with("antes-de-actualizar-v1-")), "{names:?}");

        // Datos de una versión futura: no se abren.
        {
            let conn = Connection::open(&db).unwrap();
            conn.pragma_update(None, "user_version", schema_version() + 1).unwrap();
        }
        assert!(open(&db, &copies).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
