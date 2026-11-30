//! Archivos adjuntos (fotos o PDF de tickets y facturas) guardados en la carpeta de datos.
//! Cada tabla guarda en una columna `photo_file` el nombre del archivo dentro de su carpeta.

use std::fs;
use std::path::Path;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use crate::error::{AppError, AppResult};

const MAX_BYTES: usize = 15 * 1024 * 1024;
const TYPES: &[(&str, &str)] = &[
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("png", "image/png"),
    ("webp", "image/webp"),
    ("pdf", "application/pdf"),
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    pub mime: String,
    pub data_base64: String,
}

/// Tabla con columna `photo_file` y prefijo para los nombres de archivo.
#[derive(Clone, Copy)]
pub struct Kind {
    pub table: &'static str,
    pub prefix: &'static str,
}

pub const FUEL_TICKET: Kind = Kind { table: "fuel_tickets", prefix: "ticket" };
pub const EXPENSE: Kind = Kind { table: "expenses", prefix: "gasto" };

fn mime_for(ext: &str) -> Option<&'static str> {
    TYPES.iter().find(|(e, _)| *e == ext).map(|(_, m)| *m)
}

/// Nombre del adjunto actual. Error si el registro no existe.
pub fn current(conn: &Connection, kind: Kind, id: i64) -> AppResult<Option<String>> {
    conn.query_row(
        &format!("SELECT photo_file FROM {} WHERE id = ?1", kind.table),
        [id],
        |r| r.get(0),
    )
    .optional()?
    .ok_or(AppError::NotFound)
}

pub fn remove_file(dir: &Path, name: &str) -> AppResult<()> {
    match fs::remove_file(dir.join(name)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

/// Guarda (o sustituye) el adjunto de un registro.
pub fn set(conn: &Connection, dir: &Path, kind: Kind, id: i64, data_base64: &str, extension: &str) -> AppResult<()> {
    let ext = extension.trim_start_matches('.').to_lowercase();
    if mime_for(&ext).is_none() {
        return Err(AppError::validation("Formato no admitido: usa JPG, PNG, WEBP o PDF"));
    }
    let bytes = B64
        .decode(data_base64)
        .map_err(|_| AppError::validation("No se ha podido leer el archivo"))?;
    if bytes.len() > MAX_BYTES {
        return Err(AppError::validation("El archivo es demasiado grande (máximo 15 MB)"));
    }
    let previous = current(conn, kind, id)?;

    fs::create_dir_all(dir)?;
    let name = format!(
        "{}-{id}-{}.{ext}",
        kind.prefix,
        chrono::Local::now().format("%Y%m%d%H%M%S%3f")
    );
    fs::write(dir.join(&name), &bytes)?;
    conn.execute(
        &format!("UPDATE {} SET photo_file = ?1 WHERE id = ?2", kind.table),
        params![name, id],
    )?;
    if let Some(old) = previous {
        remove_file(dir, &old)?;
    }
    Ok(())
}

pub fn get(conn: &Connection, dir: &Path, kind: Kind, id: i64) -> AppResult<Photo> {
    let name = current(conn, kind, id)?.ok_or(AppError::NotFound)?;
    let ext = name.rsplit('.').next().unwrap_or_default();
    let bytes = fs::read(dir.join(&name))?;
    Ok(Photo {
        mime: mime_for(ext).unwrap_or("application/octet-stream").to_string(),
        data_base64: B64.encode(bytes),
    })
}

pub fn delete(conn: &Connection, dir: &Path, kind: Kind, id: i64) -> AppResult<()> {
    if let Some(name) = current(conn, kind, id)? {
        conn.execute(&format!("UPDATE {} SET photo_file = NULL WHERE id = ?1", kind.table), [id])?;
        remove_file(dir, &name)?;
    }
    Ok(())
}

/// Borra el registro y su adjunto.
pub fn delete_record(conn: &Connection, dir: &Path, kind: Kind, id: i64) -> AppResult<()> {
    let photo = current(conn, kind, id)?;
    conn.execute(&format!("DELETE FROM {} WHERE id = ?1", kind.table), [id])?;
    if let Some(name) = photo {
        remove_file(dir, &name)?;
    }
    Ok(())
}
