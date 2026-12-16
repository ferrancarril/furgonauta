//! Copias de seguridad: copia diaria automática de la base de datos, copia completa en un
//! `.zip` (datos + fotos y facturas) para llevarla a un USB, y restauración.

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::{Datelike, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;
use zip::write::SimpleFileOptions;

use crate::db;
use crate::error::{AppError, AppResult};
use crate::settings;
use crate::util::today;

pub const DB_FILE: &str = "datos.sqlite";
pub const ATTACHMENTS_DIR: &str = "adjuntos";

/// Número de copias diarias que se conservan.
const KEEP: usize = 30;
const PREFIX: &str = "datos-";
const SUFFIX: &str = ".sqlite";
/// Días sin copia externa a partir de los cuales se avisa en Inicio.
pub const EXTERNAL_WARN_DAYS: i64 = 7;

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LocalCopy {
    pub file_name: String,
    #[ts(type = "\"diaria\" | \"antes-de-actualizar\" | \"antes-de-restaurar\"")]
    pub kind: &'static str,
    /// Fecha (y hora si la hay) sacada del nombre del archivo.
    pub date: String,
    pub size_bytes: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BackupStatus {
    pub daily_last: Option<String>,
    pub daily_error: Option<String>,
    pub external_last: Option<String>,
    pub external_path: Option<String>,
    /// Días desde la última copia en USB (None si nunca se ha hecho).
    pub days_since_external: Option<i64>,
    /// Último mes («YYYY-MM») con su copia de cierre guardada en un USB.
    pub monthly_last: Option<String>,
    /// Mes («YYYY-MM») cuya copia de cierre falta, si falta.
    pub monthly_due: Option<String>,
    pub backup_dir: String,
    pub local_copies: Vec<LocalCopy>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub path: String,
    pub size_bytes: i64,
    pub files: i64,
}

fn now_stamp() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

/// Hace una copia del día (si aún no existe) y borra las más antiguas.
/// `VACUUM INTO` genera una copia consistente aunque la base de datos esté abierta.
pub fn daily(conn: &Connection, backup_dir: &Path) -> AppResult<()> {
    fs::create_dir_all(backup_dir)?;
    let target = backup_dir.join(format!("{PREFIX}{}{SUFFIX}", today().format("%Y-%m-%d")));
    if !target.exists() {
        conn.execute("VACUUM INTO ?1", [target.to_string_lossy()])?;
    }

    let mut copies: Vec<_> = fs::read_dir(backup_dir)?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with(PREFIX) && n.ends_with(SUFFIX))
        })
        .collect();
    // El nombre lleva la fecha ISO, así que el orden alfabético es cronológico.
    copies.sort();
    if copies.len() > KEEP {
        for old in &copies[..copies.len() - KEEP] {
            fs::remove_file(old)?;
        }
    }
    Ok(())
}

/// Copia diaria que además deja constancia de si salió bien (se ve en «Copias de seguridad»).
pub fn daily_and_record(conn: &Connection, backup_dir: &Path) {
    let now = chrono::Local::now().format("%Y-%m-%d %H:%M").to_string();
    let result = daily(conn, backup_dir).and_then(|_| {
        settings::set(conn, settings::DAILY_BACKUP_LAST, &now)?;
        settings::remove(conn, settings::DAILY_BACKUP_ERROR)
    });
    if let Err(e) = result {
        eprintln!("No se pudo hacer la copia de seguridad diaria: {e}");
        let _ = settings::set(conn, settings::DAILY_BACKUP_ERROR, &e.to_string());
    }
}

fn copy_kind(name: &str) -> Option<(&'static str, String)> {
    let stem = name.strip_suffix(SUFFIX)?;
    if let Some(d) = stem.strip_prefix("antes-de-actualizar-") {
        // antes-de-actualizar-v3-2026-11-30-174718
        let date = d.split_once('-').map(|(_, rest)| rest).unwrap_or(d);
        return Some(("antes-de-actualizar", date.to_string()));
    }
    stem.strip_prefix(PREFIX).map(|d| ("diaria", d.to_string()))
}

pub fn status(conn: &Connection, backup_dir: &Path) -> AppResult<BackupStatus> {
    let external_last = settings::get(conn, settings::EXTERNAL_BACKUP_LAST)?;
    let days_since_external = external_last
        .as_deref()
        .and_then(|d| chrono::NaiveDate::parse_from_str(&d[..10.min(d.len())], "%Y-%m-%d").ok())
        .map(|d| (today() - d).num_days());

    let mut local_copies = Vec::new();
    if backup_dir.exists() {
        for entry in fs::read_dir(backup_dir)?.filter_map(|e| e.ok()) {
            let name = entry.file_name().to_string_lossy().into_owned();
            let size_bytes = entry.metadata().map(|m| m.len() as i64).unwrap_or(0);
            if let Some((kind, date)) = copy_kind(&name) {
                local_copies.push(LocalCopy { file_name: name, kind, date, size_bytes });
            } else if let Some(d) = name.strip_prefix("antes-de-restaurar-").and_then(|s| s.strip_suffix(".zip")) {
                local_copies.push(LocalCopy {
                    file_name: name.clone(),
                    kind: "antes-de-restaurar",
                    date: d.to_string(),
                    size_bytes,
                });
            }
        }
    }
    local_copies.sort_by(|a, b| b.date.cmp(&a.date));

    Ok(BackupStatus {
        daily_last: settings::get(conn, settings::DAILY_BACKUP_LAST)?,
        daily_error: settings::get(conn, settings::DAILY_BACKUP_ERROR)?,
        external_last,
        external_path: settings::get(conn, settings::EXTERNAL_BACKUP_PATH)?,
        days_since_external,
        monthly_last: settings::get(conn, settings::MONTHLY_BACKUP_LAST)?,
        monthly_due: monthly_due(conn, today())?,
        backup_dir: backup_dir.to_string_lossy().into_owned(),
        local_copies,
    })
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        if path.is_dir() {
            walk(&path, out)?;
        } else {
            out.push(path);
        }
    }
    Ok(())
}

/// Copia completa en un `.zip`: base de datos (copia consistente) + carpeta de adjuntos.
pub fn export_zip(conn: &Connection, data_dir: &Path, target: &Path) -> AppResult<ExportResult> {
    let tmp = data_dir.join(".copia-temporal.sqlite");
    let _ = fs::remove_file(&tmp);
    conn.execute("VACUUM INTO ?1", [tmp.to_string_lossy()])?;

    let result = (|| -> AppResult<ExportResult> {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut zip = zip::ZipWriter::new(File::create(target)?);
        let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        let zip_err = |e: zip::result::ZipError| AppError::Internal(format!("al crear el zip: {e}"));

        zip.start_file(DB_FILE, options).map_err(zip_err)?;
        io::copy(&mut File::open(&tmp)?, &mut zip)?;
        let mut files = 1;

        let mut attachments = Vec::new();
        walk(&data_dir.join(ATTACHMENTS_DIR), &mut attachments)?;
        for path in attachments {
            let rel = path.strip_prefix(data_dir).map_err(|e| AppError::Internal(e.to_string()))?;
            let name = rel.to_string_lossy().replace('\\', "/");
            // Las fotos ya van comprimidas: guardarlas tal cual es más rápido.
            zip.start_file(name, SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored))
                .map_err(zip_err)?;
            io::copy(&mut File::open(&path)?, &mut zip)?;
            files += 1;
        }

        zip.start_file("LEEME.txt", options).map_err(zip_err)?;
        writeln!(
            zip,
            "Copia de seguridad de Furgonauta\r\nFecha: {}\r\nVersión de la app: {}\r\nVersión de los datos: {}\r\n\r\n\
             Para recuperarla: abre la app, ve a «Copias de seguridad» y pulsa «Restaurar desde un archivo».\r\n",
            chrono::Local::now().format("%d/%m/%Y %H:%M"),
            env!("CARGO_PKG_VERSION"),
            db::schema_version()
        )?;
        zip.finish().map_err(zip_err)?;
        let size_bytes = fs::metadata(target)?.len() as i64;
        Ok(ExportResult { path: target.to_string_lossy().into_owned(), size_bytes, files })
    })();
    let _ = fs::remove_file(&tmp);
    result
}

/// El mes que cierra la copia de cada mes: el anterior al de `today`.
pub fn month_to_close(today: NaiveDate) -> NaiveDate {
    today.with_day(1).unwrap_or(today) - chrono::Duration::days(1)
}

/// Mes («YYYY-MM») cuya copia de cierre falta: desde el día 1 se pide la del mes anterior, si ya
/// había datos entonces y no se ha guardado todavía.
pub fn monthly_due(conn: &Connection, today: NaiveDate) -> AppResult<Option<String>> {
    let month = month_to_close(today).format("%Y-%m").to_string();
    if settings::get(conn, settings::MONTHLY_BACKUP_LAST)?.is_some_and(|m| m >= month) {
        return Ok(None);
    }
    let first = today.with_day(1).unwrap_or(today).format("%Y-%m-%d").to_string();
    let had_data: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM vehicles WHERE created_at < ?1) OR EXISTS(SELECT 1 FROM employees WHERE created_at < ?1)",
        [&first],
        |r| r.get(0),
    )?;
    Ok(had_data.then_some(month))
}

/// Copia completa al destino elegido por el usuario (USB, carpeta…) y lo apunta como copia externa.
/// Si es la copia de cierre de un mes (`closes`, «YYYY-MM»), lo apunta también.
///
/// La fecha se anota *antes* de generar el archivo para que vaya dentro de la propia copia:
/// si un día se restaura, la app sabrá que esos datos ya estaban a salvo en un USB.
pub fn export_external(conn: &Connection, data_dir: &Path, target: &Path, closes: Option<&str>) -> AppResult<ExportResult> {
    let previous = (
        settings::get(conn, settings::EXTERNAL_BACKUP_LAST)?,
        settings::get(conn, settings::EXTERNAL_BACKUP_PATH)?,
        settings::get(conn, settings::MONTHLY_BACKUP_LAST)?,
    );
    settings::set(conn, settings::EXTERNAL_BACKUP_LAST, &chrono::Local::now().format("%Y-%m-%d %H:%M").to_string())?;
    settings::set(conn, settings::EXTERNAL_BACKUP_PATH, &target.to_string_lossy())?;
    if let Some(month) = closes {
        NaiveDate::parse_from_str(&format!("{month}-01"), "%Y-%m-%d")
            .map_err(|_| AppError::validation("Mes de la copia no válido"))?;
    }
    if let Some(month) = closes {
        settings::set(conn, settings::MONTHLY_BACKUP_LAST, month)?;
    }
    export_zip(conn, data_dir, target).inspect_err(|_| {
        for (key, value) in [
            (settings::EXTERNAL_BACKUP_LAST, &previous.0),
            (settings::EXTERNAL_BACKUP_PATH, &previous.1),
            (settings::MONTHLY_BACKUP_LAST, &previous.2),
        ] {
            let _ = match value {
                Some(v) => settings::set(conn, key, v),
                None => settings::remove(conn, key),
            };
        }
    })
}

/// Comprueba que un archivo es una base de datos de esta app y de una versión que se puede abrir.
fn validate_db(path: &Path) -> AppResult<()> {
    let conn = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|_| AppError::validation("El archivo no es una copia de esta aplicación"))?;
    let ours: Option<i64> = conn
        .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'vehicles'", [], |r| r.get(0))
        .ok();
    if ours != Some(1) {
        return Err(AppError::validation("El archivo no es una copia de esta aplicación"));
    }
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version > db::schema_version() {
        return Err(AppError::validation(
            "Esta copia es de una versión más nueva de la aplicación. Instala la última versión antes de restaurarla.",
        ));
    }
    Ok(())
}

/// Restaura una copia (`.zip` completa o `.sqlite` de la copia diaria). Antes guarda una copia
/// completa de lo que hay ahora en la carpeta de copias, por si hay que volver atrás.
/// Devuelve el nombre de esa copia de seguridad previa.
pub fn restore(db_lock: &Mutex<Connection>, data_dir: &Path, backup_dir: &Path, source: &Path) -> AppResult<String> {
    let staging = data_dir.join(".restaurando");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging)?;
    let staged_db = staging.join(DB_FILE);
    let mut staged_attachments = false;

    let is_zip = source.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("zip"));
    if is_zip {
        let mut archive = zip::ZipArchive::new(File::open(source)?)
            .map_err(|_| AppError::validation("El archivo no es una copia válida (.zip dañado)"))?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| AppError::Internal(e.to_string()))?;
            // enclosed_name evita rutas maliciosas que se salgan de la carpeta.
            let Some(rel) = entry.enclosed_name() else { continue };
            let is_db = rel == Path::new(DB_FILE);
            if !is_db && !rel.starts_with(ATTACHMENTS_DIR) {
                continue;
            }
            if entry.is_dir() {
                continue;
            }
            let out = staging.join(&rel);
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent)?;
            }
            io::copy(&mut entry, &mut File::create(&out)?)?;
            staged_attachments |= !is_db;
        }
        if !staged_db.exists() {
            let _ = fs::remove_dir_all(&staging);
            return Err(AppError::validation("El archivo no contiene una copia de los datos"));
        }
    } else {
        fs::copy(source, &staged_db)?;
    }
    if let Err(e) = validate_db(&staged_db) {
        let _ = fs::remove_dir_all(&staging);
        return Err(e);
    }

    let mut guard = db_lock
        .lock()
        .map_err(|_| AppError::Internal("la base de datos está bloqueada".into()))?;
    let safety_name = format!("antes-de-restaurar-{}.zip", now_stamp());
    export_zip(&guard, data_dir, &backup_dir.join(&safety_name))?;

    // Cerrar la base de datos actual antes de sustituir los archivos.
    let _ = guard.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    drop(std::mem::replace(&mut *guard, Connection::open_in_memory()?));
    let db_path = data_dir.join(DB_FILE);
    for suffix in ["", "-wal", "-shm"] {
        let p = data_dir.join(format!("{DB_FILE}{suffix}"));
        if p.exists() {
            fs::remove_file(p)?;
        }
    }
    fs::rename(&staged_db, &db_path)?;
    if staged_attachments {
        let current = data_dir.join(ATTACHMENTS_DIR);
        let old = data_dir.join(format!(".adjuntos-anteriores-{}", now_stamp()));
        if current.exists() {
            fs::rename(&current, &old)?;
        }
        fs::rename(staging.join(ATTACHMENTS_DIR), &current)?;
        let _ = fs::remove_dir_all(&old);
    }
    let _ = fs::remove_dir_all(&staging);

    // Reabrir (y actualizar el esquema si la copia era de una versión anterior).
    *guard = db::open(&db_path, backup_dir).map_err(|e| {
        AppError::Internal(format!(
            "no se pudo abrir la copia restaurada ({e}). Lo anterior está guardado en «{safety_name}»."
        ))
    })?;
    Ok(safety_name)
}

/// Ruta de una copia local a partir de su nombre (solo dentro de la carpeta de copias).
pub fn local_copy_path(backup_dir: &Path, file_name: &str) -> AppResult<PathBuf> {
    let valid = !file_name.contains(['/', '\\']) && !file_name.contains("..");
    let path = backup_dir.join(file_name);
    if !valid || !path.exists() {
        return Err(AppError::NotFound);
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::expenses::{self, ExpenseInput};

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("gt-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn creates_todays_copy_and_prunes_old_ones() {
        let dir = temp_dir("backup");
        for i in 0..KEEP + 5 {
            fs::write(dir.join(format!("{PREFIX}2000-01-{:02}{SUFFIX}", i + 1)), b"").unwrap();
        }
        let conn = db::open_in_memory().unwrap();
        daily(&conn, &dir).unwrap();

        let names: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names.len(), KEEP);
        let todays = format!("{PREFIX}{}{SUFFIX}", today().format("%Y-%m-%d"));
        assert!(names.contains(&todays));
        fs::remove_dir_all(&dir).unwrap();
    }

    fn expense(conn: &Connection, amount: i64) {
        expenses::create(
            conn,
            ExpenseInput {
                expense_date: "2026-11-10".into(),
                category: "peajes".into(),
                vehicle_id: None,
                employee_id: None,
                amount_cents: amount,
                description: None,
                supplier: None,
                invoice_number: None,
                with_invoice: false,
                notes: None,
                paid_with_cash: false,
            },
        )
        .unwrap();
    }

    #[test]
    fn asks_for_the_closing_copy_of_last_month() {
        let data = temp_dir("monthly");
        let conn = db::open_in_memory().unwrap();
        let d = |s: &str| NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap();
        // Sin datos de antes del mes, no hay nada que guardar.
        assert_eq!(monthly_due(&conn, d("2026-12-03")).unwrap(), None);
        crate::vehicles::create(&conn, crate::vehicles::tests::sample("1111AAA"), None).unwrap();
        conn.execute("UPDATE vehicles SET created_at = '2026-10-20 09:00:00'", []).unwrap();
        assert_eq!(month_to_close(d("2026-12-03")), d("2026-11-30"));
        assert_eq!(monthly_due(&conn, d("2026-12-03")).unwrap().as_deref(), Some("2026-11"));

        // Una copia normal no cuenta como la del mes; la de cierre sí, hasta el mes siguiente.
        export_external(&conn, &data, &data.join("normal.zip"), None).unwrap();
        assert_eq!(monthly_due(&conn, d("2026-12-03")).unwrap().as_deref(), Some("2026-11"));
        export_external(&conn, &data, &data.join("cierre.zip"), Some("2026-11")).unwrap();
        assert_eq!(monthly_due(&conn, d("2026-12-20")).unwrap(), None);
        assert_eq!(monthly_due(&conn, d("2027-01-01")).unwrap().as_deref(), Some("2026-12"));
        assert!(export_external(&conn, &data, &data.join("x.zip"), Some("noviembre")).is_err());
    }

    #[test]
    fn zip_backup_roundtrip_restores_data_and_attachments() {
        let data = temp_dir("restore-data");
        let copies = data.join("copias");
        let conn = db::open(&data.join(DB_FILE), &copies).unwrap();
        expense(&conn, 1_000);
        fs::create_dir_all(data.join("adjuntos/gastos")).unwrap();
        fs::write(data.join("adjuntos/gastos/factura.pdf"), b"pdf original").unwrap();

        let usb = temp_dir("restore-usb").join("copia.zip");
        let res = export_external(&conn, &data, &usb, None).unwrap();
        assert_eq!(res.files, 2);
        assert!(status(&conn, &copies).unwrap().days_since_external == Some(0));

        // Cambios posteriores a la copia…
        expense(&conn, 2_000);
        fs::write(data.join("adjuntos/gastos/factura.pdf"), b"pdf cambiado").unwrap();
        let lock = Mutex::new(conn);

        // …que desaparecen al restaurar, con copia previa de lo que había.
        let safety = restore(&lock, &data, &copies, &usb).unwrap();
        assert!(copies.join(&safety).exists());
        let conn = lock.lock().unwrap();
        let count: i64 = conn.query_row("SELECT COUNT(*) FROM expenses", [], |r| r.get(0)).unwrap();
        assert_eq!(count, 1);
        // La copia restaurada sabe que estaba guardada en un USB.
        assert_eq!(status(&conn, &copies).unwrap().days_since_external, Some(0));
        assert_eq!(fs::read(data.join("adjuntos/gastos/factura.pdf")).unwrap(), b"pdf original");
        drop(conn);

        // Un archivo cualquiera no se acepta.
        let bogus = data.join("bogus.sqlite");
        fs::write(&bogus, b"no soy una base de datos").unwrap();
        assert!(restore(&lock, &data, &copies, &bogus).is_err());
        let _ = fs::remove_dir_all(&data);
    }
}
