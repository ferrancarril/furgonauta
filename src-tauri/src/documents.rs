//! Archivo de documentos: permiso de circulación, pólizas, contratos, DNI, carnets…
//! Cualquier formato (PDF, foto, Word, Excel…). El archivo se copia a la carpeta de datos, así
//! entra en la copia de seguridad, y se abre con el programa que tenga Windows para ese tipo.

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{clean, clean_date, exists};

/// Tamaño máximo de un documento.
const MAX_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DocumentInput {
    #[ts(type = "\"vehiculo\" | \"trabajador\" | \"empresa\"")]
    pub owner_type: String,
    pub owner_id: Option<i64>,
    pub doc_type: String,
    pub title: String,
    pub expires_on: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: i64,
    #[ts(type = "\"vehiculo\" | \"trabajador\" | \"empresa\"")]
    pub owner_type: String,
    pub owner_id: Option<i64>,
    /// Matrícula, nombre del trabajador o «Empresa».
    pub owner_name: String,
    pub doc_type: String,
    pub title: String,
    pub original_name: String,
    pub expires_on: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
}

const SELECT: &str = "SELECT d.id, d.owner_type, d.owner_id, \
    CASE d.owner_type WHEN 'vehiculo' THEN v.plate WHEN 'trabajador' THEN e.name ELSE 'Empresa' END, \
    d.doc_type, d.title, d.original_name, d.expires_on, d.notes, d.created_at \
    FROM documents d \
    LEFT JOIN vehicles v ON d.owner_type = 'vehiculo' AND v.id = d.owner_id \
    LEFT JOIN employees e ON d.owner_type = 'trabajador' AND e.id = d.owner_id";

fn from_row(r: &Row) -> rusqlite::Result<Document> {
    Ok(Document {
        id: r.get(0)?,
        owner_type: r.get(1)?,
        owner_id: r.get(2)?,
        owner_name: r.get::<_, Option<String>>(3)?.unwrap_or_else(|| "?".into()),
        doc_type: r.get(4)?,
        title: r.get(5)?,
        original_name: r.get(6)?,
        expires_on: r.get(7)?,
        notes: r.get(8)?,
        created_at: r.get(9)?,
    })
}

fn validate(conn: &Connection, input: DocumentInput) -> AppResult<DocumentInput> {
    let owner_id = match (input.owner_type.as_str(), input.owner_id) {
        ("empresa", _) => None,
        ("vehiculo", Some(id)) if exists(conn, "vehicles", id)? => Some(id),
        ("trabajador", Some(id)) if exists(conn, "employees", id)? => Some(id),
        ("vehiculo" | "trabajador", _) => return Err(AppError::validation("Elige de quién es el documento")),
        _ => return Err(AppError::validation("Tipo de propietario no válido")),
    };
    let doc_type = clean(Some(input.doc_type)).ok_or_else(|| AppError::validation("Indica qué documento es"))?;
    let title = clean(Some(input.title)).unwrap_or_else(|| doc_type.clone());
    Ok(DocumentInput {
        owner_id,
        doc_type,
        title,
        expires_on: clean_date(input.expires_on, "caducidad")?,
        notes: clean(input.notes),
        ..input
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Document> {
    conn.query_row(&format!("{SELECT} WHERE d.id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

/// Documentos de un propietario (o todos si `owner_type` es None).
pub fn list(conn: &Connection, owner_type: Option<&str>, owner_id: Option<i64>) -> AppResult<Vec<Document>> {
    let mut stmt = conn.prepare(&format!(
        "{SELECT} WHERE (?1 IS NULL OR d.owner_type = ?1) AND (?2 IS NULL OR d.owner_id = ?2) \
         ORDER BY d.owner_type, 4, d.doc_type, d.created_at DESC"
    ))?;
    let rows = stmt
        .query_map(params![owner_type, owner_id], from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn extension(name: &str) -> String {
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect::<String>().to_lowercase())
        .filter(|e| !e.is_empty())
        .unwrap_or_else(|| "bin".into())
}

/// Copia el archivo elegido a la carpeta de documentos y lo registra.
pub fn create(conn: &Connection, dir: &Path, input: DocumentInput, source: &Path) -> AppResult<Document> {
    let d = validate(conn, input)?;
    let meta = fs::metadata(source).map_err(|_| AppError::validation("No se encuentra el archivo elegido"))?;
    if !meta.is_file() {
        return Err(AppError::validation("Elige un archivo, no una carpeta"));
    }
    if meta.len() > MAX_BYTES {
        return Err(AppError::validation("El archivo es demasiado grande (máximo 50 MB)"));
    }
    let original_name = source
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "documento".into());

    fs::create_dir_all(dir)?;
    let tx = crate::util::Atomic::begin(conn)?;
    tx.execute(
        "INSERT INTO documents (owner_type, owner_id, doc_type, title, file_name, original_name, expires_on, notes) \
         VALUES (?1, ?2, ?3, ?4, '', ?5, ?6, ?7)",
        params![d.owner_type, d.owner_id, d.doc_type, d.title, original_name, d.expires_on, d.notes],
    )?;
    let id = tx.last_insert_rowid();
    let file_name = format!(
        "doc-{id}-{}.{}",
        chrono::Local::now().format("%Y%m%d%H%M%S"),
        extension(&original_name)
    );
    fs::copy(source, dir.join(&file_name))?;
    tx.execute("UPDATE documents SET file_name = ?1 WHERE id = ?2", params![file_name, id])?;
    tx.commit()?;
    get(conn, id)
}

/// Cambia los datos del documento (no el archivo).
pub fn update(conn: &Connection, id: i64, input: DocumentInput) -> AppResult<Document> {
    let d = validate(conn, input)?;
    let changed = conn.execute(
        "UPDATE documents SET owner_type = ?1, owner_id = ?2, doc_type = ?3, title = ?4, expires_on = ?5, \
         notes = ?6 WHERE id = ?7",
        params![d.owner_type, d.owner_id, d.doc_type, d.title, d.expires_on, d.notes, id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get(conn, id)
}

/// Manda el documento a la papelera (el archivo se conserva hasta vaciarla).
pub fn delete(conn: &Connection, id: i64) -> AppResult<i64> {
    let d = get(conn, id)?;
    let summary = format!("{} · {} ({})", d.doc_type, d.title, d.owner_name);
    crate::trash::delete(conn, "documents", id, &summary)
}

/// Ruta completa del archivo, para abrirlo con el programa de Windows.
pub fn path(conn: &Connection, dir: &Path, id: i64) -> AppResult<PathBuf> {
    let name: String = conn
        .query_row("SELECT file_name FROM documents WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or(AppError::NotFound)?;
    let p = dir.join(name);
    if !p.exists() {
        return Err(AppError::validation("El archivo de este documento no está en la carpeta de datos"));
    }
    Ok(p)
}

/// Documentos que caducan antes de `limit` (incluye los ya caducados), para los avisos.
pub fn expiring(conn: &Connection, limit: &str) -> AppResult<Vec<Document>> {
    let mut stmt = conn.prepare(&format!(
        "{SELECT} WHERE d.expires_on IS NOT NULL AND d.expires_on <= ?1 \
         AND (d.owner_type = 'empresa' OR (d.owner_type = 'vehiculo' AND v.active = 1) \
              OR (d.owner_type = 'trabajador' AND e.active = 1)) \
         ORDER BY d.expires_on"
    ))?;
    let rows = stmt.query_map([limit], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// "Póliza de seguro: Mapfre 2026"
pub fn label(d: &Document) -> String {
    if d.title == d.doc_type {
        d.doc_type.clone()
    } else {
        format!("{}: {}", d.doc_type, d.title)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::vehicles::{self, tests::sample as vehicle};

    #[test]
    fn create_list_open_and_delete_documents() {
        let conn = open_in_memory().unwrap();
        let v = vehicles::create(&conn, vehicle("1234BCD"), None).unwrap();
        let dir = std::env::temp_dir().join(format!("gt-docs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let source = dir.join("Póliza Mapfre.PDF");
        fs::write(&source, b"%PDF poliza").unwrap();
        let store = dir.join("documentos");

        let input = |owner: &str, id: Option<i64>| DocumentInput {
            owner_type: owner.into(),
            owner_id: id,
            doc_type: "Póliza de seguro".into(),
            title: "  ".into(),
            expires_on: Some("2026-12-31".into()),
            notes: None,
        };
        let d = create(&conn, &store, input("vehiculo", Some(v.id)), &source).unwrap();
        assert_eq!((d.owner_name.as_str(), d.title.as_str()), ("1234BCD", "Póliza de seguro"));
        assert_eq!(d.original_name, "Póliza Mapfre.PDF");
        let stored = path(&conn, &store, d.id).unwrap();
        assert_eq!(fs::read(&stored).unwrap(), b"%PDF poliza");
        assert!(stored.to_string_lossy().ends_with(".pdf"));

        create(&conn, &store, input("empresa", None), &source).unwrap();
        assert_eq!(list(&conn, None, None).unwrap().len(), 2);
        assert_eq!(list(&conn, Some("vehiculo"), Some(v.id)).unwrap().len(), 1);
        assert_eq!(expiring(&conn, "2027-01-15").unwrap().len(), 2);
        assert!(create(&conn, &store, input("vehiculo", None), &source).is_err());

        let t = delete(&conn, d.id).unwrap();
        assert_eq!(list(&conn, None, None).unwrap().len(), 1);
        crate::trash::restore(&conn, t).unwrap();
        assert_eq!(path(&conn, &store, d.id).unwrap(), stored);
        let _ = fs::remove_dir_all(&dir);
    }
}
