use std::fs;
use std::path::Path;

use rusqlite::Connection;

use crate::error::AppResult;
use crate::util::today;

/// Número de copias diarias que se conservan.
const KEEP: usize = 30;
const PREFIX: &str = "datos-";
const SUFFIX: &str = ".sqlite";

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_todays_copy_and_prunes_old_ones() {
        let dir = std::env::temp_dir().join(format!("gt-backup-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for i in 0..KEEP + 5 {
            fs::write(dir.join(format!("{PREFIX}2000-01-{:02}{SUFFIX}", i + 1)), b"").unwrap();
        }
        let conn = crate::db::open_in_memory().unwrap();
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
}
