use chrono::{Datelike, Duration, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{fmt_date, fmt_thousands, parse_date, today, DATE_FMT};

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    pub id: i64,
    pub reading_date: String,
    pub km: i64,
    /// Km recorridos desde la lectura anterior (None si es la primera o un reinicio).
    pub delta: Option<i64>,
    /// En esta lectura se cambió o se puso a cero el cuentakilómetros.
    pub reset: bool,
}

/// Una fila de la hoja diaria: un vehículo activo con sus lecturas alrededor de la fecha.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DailyRow {
    pub vehicle_id: i64,
    pub plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub km: Option<i64>,
    pub previous_km: Option<i64>,
    pub previous_date: Option<String>,
    pub next_km: Option<i64>,
    pub next_date: Option<String>,
    /// La lectura de ese día es un reinicio del cuentakilómetros.
    pub reset: bool,
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ReadingEntry {
    pub vehicle_id: i64,
    /// None borra la lectura de ese día si existía.
    pub km: Option<i64>,
}

fn iso(d: NaiveDate) -> String {
    d.format(DATE_FMT).to_string()
}

/// Primer y último día del mes de `d`.
pub fn month_bounds(d: NaiveDate) -> (NaiveDate, NaiveDate) {
    let start = d.with_day(1).expect("día 1 siempre existe");
    let next_month = if start.month() == 12 {
        NaiveDate::from_ymd_opt(start.year() + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(start.year(), start.month() + 1, 1)
    }
    .expect("fecha válida");
    (start, next_month - Duration::days(1))
}

pub fn last_reading(conn: &Connection, vehicle_id: i64) -> AppResult<Option<Reading>> {
    Ok(conn
        .query_row(
            "SELECT id, reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 \
             ORDER BY reading_date DESC LIMIT 1",
            [vehicle_id],
            |r| {
                Ok(Reading { id: r.get(0)?, reading_date: r.get(1)?, km: r.get(2)?, delta: None, reset: r.get(3)? })
            },
        )
        .optional()?)
}

/// Km recorridos entre dos fechas (incluidas). Toma como punto de partida la última lectura
/// anterior al periodo o, si no hay, la primera lectura dentro del periodo.
pub fn km_between(conn: &Connection, vehicle_id: i64, from: NaiveDate, to: NaiveDate) -> AppResult<i64> {
    let (from, to) = (iso(from), iso(to));
    // La última lectura anterior al periodo (punto de partida) y todas las del periodo.
    let mut stmt = conn.prepare(
        "SELECT reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 \
         AND reading_date <= ?3 AND reading_date >= COALESCE( \
           (SELECT MAX(reading_date) FROM odometer_readings WHERE vehicle_id = ?1 AND reading_date < ?2), ?2) \
         ORDER BY reading_date",
    )?;
    let readings = stmt
        .query_map(params![vehicle_id, from, to], |r| Ok((r.get::<_, String>(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<(String, i64, bool)>>>()?;
    if !readings.iter().any(|(d, _, _)| *d >= from) {
        return Ok(0);
    }
    Ok(traveled(readings.iter().map(|(_, km, reset)| (*km, *reset))))
}

/// Suma los km entre lecturas consecutivas. En un reinicio del cuentakilómetros no se cuenta el
/// salto (el contador vuelve a empezar), solo lo que se recorre a partir de ahí.
fn traveled(readings: impl Iterator<Item = (i64, bool)>) -> i64 {
    let mut total = 0;
    let mut previous: Option<i64> = None;
    for (km, reset) in readings {
        if let (Some(p), false) = (previous, reset) {
            total += (km - p).max(0);
        }
        previous = Some(km);
    }
    total
}

/// Ritmo anual estimado según las lecturas de los últimos 90 días.
/// None si no hay al menos 14 días de datos.
pub fn yearly_pace(conn: &Connection, vehicle_id: i64, now: NaiveDate) -> AppResult<Option<i64>> {
    let since = iso(now - Duration::days(90));
    let mut stmt = conn.prepare(
        "SELECT reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 \
         AND reading_date >= ?2 ORDER BY reading_date",
    )?;
    let readings = stmt
        .query_map(params![vehicle_id, since], |r| Ok((r.get::<_, String>(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<(String, i64, bool)>>>()?;
    let (Some(first), Some(last)) = (readings.first(), readings.last()) else {
        return Ok(None);
    };
    let days = (parse_date(&last.0, "lectura")? - parse_date(&first.0, "lectura")?).num_days();
    if days < 14 {
        return Ok(None);
    }
    Ok(Some(traveled(readings.iter().map(|(_, km, reset)| (*km, *reset))) * 365 / days))
}

pub fn daily_sheet(conn: &Connection, date: &str) -> AppResult<Vec<DailyRow>> {
    parse_date(date, "fecha")?;
    let mut stmt = conn.prepare(
        "SELECT v.id, v.plate, v.brand, v.model, \
           (SELECT km FROM odometer_readings WHERE vehicle_id = v.id AND reading_date = ?1), \
           p.km, p.reading_date, n.km, n.reading_date, \
           COALESCE((SELECT reset FROM odometer_readings WHERE vehicle_id = v.id AND reading_date = ?1), 0), \
           COALESCE(n.reset, 0) \
         FROM vehicles v \
         LEFT JOIN odometer_readings p ON p.id = ( \
           SELECT id FROM odometer_readings WHERE vehicle_id = v.id AND reading_date < ?1 \
           ORDER BY reading_date DESC LIMIT 1) \
         LEFT JOIN odometer_readings n ON n.id = ( \
           SELECT id FROM odometer_readings WHERE vehicle_id = v.id AND reading_date > ?1 \
           ORDER BY reading_date ASC LIMIT 1) \
         WHERE v.active = 1 ORDER BY v.plate",
    )?;
    let rows = stmt
        .query_map([date], |r| {
            // Un reinicio corta la comparación: ni con la anterior (si es de este día) ni con la
            // siguiente (si la siguiente es el reinicio).
            let (reset, next_reset): (bool, bool) = (r.get(9)?, r.get(10)?);
            Ok(DailyRow {
                vehicle_id: r.get(0)?,
                plate: r.get(1)?,
                brand: r.get(2)?,
                model: r.get(3)?,
                km: r.get(4)?,
                previous_km: if reset { None } else { r.get(5)? },
                previous_date: if reset { None } else { r.get(6)? },
                next_km: if next_reset { None } else { r.get(7)? },
                next_date: if next_reset { None } else { r.get(8)? },
                reset,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Guarda todas las lecturas de un día en una sola transacción: o se guardan todas o ninguna.
pub fn save_daily(conn: &Connection, date: &str, entries: &[ReadingEntry]) -> AppResult<()> {
    let day = parse_date(date, "fecha")?;
    if day > today() {
        return Err(AppError::validation("No se pueden apuntar lecturas de días futuros"));
    }
    let tx = crate::util::Atomic::begin(conn)?;
    for entry in entries {
        let plate: String = tx
            .query_row("SELECT plate FROM vehicles WHERE id = ?1", [entry.vehicle_id], |r| r.get(0))
            .optional()?
            .ok_or(AppError::NotFound)?;

        let Some(km) = entry.km else {
            tx.execute(
                "DELETE FROM odometer_readings WHERE vehicle_id = ?1 AND reading_date = ?2",
                params![entry.vehicle_id, date],
            )?;
            continue;
        };
        // Si ese día ya es un reinicio del cuentakilómetros, corregir los km lo mantiene.
        let is_reset: bool = tx
            .query_row(
                "SELECT reset FROM odometer_readings WHERE vehicle_id = ?1 AND reading_date = ?2",
                params![entry.vehicle_id, date],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(false);
        check_neighbours(&tx, entry.vehicle_id, &plate, date, km, is_reset)?;

        tx.execute(
            "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES (?1, ?2, ?3) \
             ON CONFLICT (vehicle_id, reading_date) DO UPDATE SET km = excluded.km",
            params![entry.vehicle_id, date, km],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Los km de una lectura no pueden bajar respecto a la anterior ni pasar de la siguiente, salvo
/// que entre medias haya un reinicio del cuentakilómetros.
fn check_neighbours(conn: &Connection, vehicle_id: i64, plate: &str, date: &str, km: i64, is_reset: bool) -> AppResult<()> {
    if km < 0 {
        return Err(AppError::validation(format!("{plate}: los km no pueden ser negativos")));
    }
    let neighbour = |sql: &str| -> AppResult<Option<(String, i64, bool)>> {
        Ok(conn
            .query_row(sql, params![vehicle_id, date], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .optional()?)
    };
    let previous = neighbour(
        "SELECT reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 \
         AND reading_date < ?2 ORDER BY reading_date DESC LIMIT 1",
    )?;
    if let (Some((prev_date, prev_km, _)), false) = (previous, is_reset) {
        if km < prev_km {
            return Err(AppError::validation(format!(
                "{plate}: {} km es menos que la lectura del {} ({} km). Si se ha cambiado o puesto a \
                 cero el cuentakilómetros, usa «Reiniciar cuentakilómetros» en el menú del vehículo.",
                fmt_thousands(km),
                fmt_date(&prev_date),
                fmt_thousands(prev_km)
            )));
        }
    }
    let next = neighbour(
        "SELECT reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 \
         AND reading_date > ?2 ORDER BY reading_date ASC LIMIT 1",
    )?;
    if let Some((next_date, next_km, false)) = next {
        if km > next_km {
            return Err(AppError::validation(format!(
                "{plate}: {} km es más que la lectura posterior del {} ({} km)",
                fmt_thousands(km),
                fmt_date(&next_date),
                fmt_thousands(next_km)
            )));
        }
    }
    Ok(())
}

/// Reinicio del cuentakilómetros (cambio de cuadro, avería, puesta a cero): apunta la lectura del
/// nuevo contador ese día. Los km de antes se conservan y el salto no cuenta como recorrido.
pub fn reset_odometer(conn: &Connection, vehicle_id: i64, date: &str, km: i64) -> AppResult<Reading> {
    if parse_date(date, "fecha")? > today() {
        return Err(AppError::validation("No se pueden apuntar lecturas de días futuros"));
    }
    let plate: String = conn
        .query_row("SELECT plate FROM vehicles WHERE id = ?1", [vehicle_id], |r| r.get(0))
        .optional()?
        .ok_or(AppError::NotFound)?;
    check_neighbours(conn, vehicle_id, &plate, date, km, true)?;
    conn.execute(
        "INSERT INTO odometer_readings (vehicle_id, reading_date, km, reset) VALUES (?1, ?2, ?3, 1) \
         ON CONFLICT (vehicle_id, reading_date) DO UPDATE SET km = excluded.km, reset = 1",
        params![vehicle_id, date, km],
    )?;
    Ok(conn.query_row(
        "SELECT id, reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 AND reading_date = ?2",
        params![vehicle_id, date],
        |r| Ok(Reading { id: r.get(0)?, reading_date: r.get(1)?, km: r.get(2)?, delta: None, reset: r.get(3)? }),
    )?)
}

/// Historial de lecturas de un vehículo, la más reciente primero.
pub fn history(conn: &Connection, vehicle_id: i64) -> AppResult<Vec<Reading>> {
    let mut stmt = conn.prepare(
        "SELECT id, reading_date, km, reset FROM odometer_readings WHERE vehicle_id = ?1 \
         ORDER BY reading_date ASC",
    )?;
    let mut readings = stmt
        .query_map([vehicle_id], |r| {
            Ok(Reading { id: r.get(0)?, reading_date: r.get(1)?, km: r.get(2)?, delta: None, reset: r.get(3)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for i in 1..readings.len() {
        if !readings[i].reset {
            readings[i].delta = Some(readings[i].km - readings[i - 1].km);
        }
    }
    readings.reverse();
    Ok(readings)
}

/// Manda la lectura a la papelera. Devuelve el id para «Deshacer».
pub fn delete(conn: &Connection, reading_id: i64) -> AppResult<i64> {
    let (plate, date, km): (String, String, i64) = conn
        .query_row(
            "SELECT v.plate, r.reading_date, r.km FROM odometer_readings r \
             JOIN vehicles v ON v.id = r.vehicle_id WHERE r.id = ?1",
            [reading_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or(AppError::NotFound)?;
    let summary = format!("Lectura de {plate} · {} · {} km", fmt_date(&date), fmt_thousands(km));
    crate::trash::delete(conn, "odometer_readings", reading_id, &summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::vehicles::{create, tests::sample};

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, DATE_FMT).unwrap()
    }

    fn put(conn: &Connection, vehicle_id: i64, date: &str, km: i64) {
        conn.execute(
            "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES (?1, ?2, ?3)",
            params![vehicle_id, date, km],
        )
        .unwrap();
    }

    #[test]
    fn month_bounds_handles_december_and_february() {
        assert_eq!(month_bounds(d("2026-12-15")), (d("2026-12-01"), d("2026-12-31")));
        assert_eq!(month_bounds(d("2028-02-10")), (d("2028-02-01"), d("2028-02-29")));
    }

    #[test]
    fn km_between_uses_last_reading_before_period() {
        let conn = open_in_memory().unwrap();
        let v = create(&conn, sample("1234BCD"), None).unwrap();
        put(&conn, v.id, "2026-10-31", 100_000);
        put(&conn, v.id, "2026-11-02", 100_250);
        put(&conn, v.id, "2026-11-20", 103_000);
        put(&conn, v.id, "2026-12-01", 103_400);
        assert_eq!(km_between(&conn, v.id, d("2026-11-01"), d("2026-11-30")).unwrap(), 3_000);
        // Sin lectura anterior: parte de la primera del periodo.
        assert_eq!(km_between(&conn, v.id, d("2026-10-01"), d("2026-10-31")).unwrap(), 0);
        // Sin lecturas en el periodo.
        assert_eq!(km_between(&conn, v.id, d("2026-09-01"), d("2026-09-30")).unwrap(), 0);
    }

    #[test]
    fn save_daily_rejects_decreasing_km_atomically() {
        let conn = open_in_memory().unwrap();
        let a = create(&conn, sample("1111AAA"), None).unwrap();
        let b = create(&conn, sample("2222BBB"), None).unwrap();
        put(&conn, b.id, "2026-01-01", 50_000);

        let err = save_daily(
            &conn,
            "2026-01-02",
            &[
                ReadingEntry { vehicle_id: a.id, km: Some(10_000) },
                ReadingEntry { vehicle_id: b.id, km: Some(49_000) },
            ],
        )
        .unwrap_err();
        assert!(err.to_string().contains("2222BBB"), "{err}");
        // No se ha guardado nada, ni siquiera la lectura válida de A.
        assert!(history(&conn, a.id).unwrap().is_empty());
    }

    #[test]
    fn save_daily_upserts_and_deletes() {
        let conn = open_in_memory().unwrap();
        let a = create(&conn, sample("1111AAA"), None).unwrap();
        let entry = |km| [ReadingEntry { vehicle_id: a.id, km }];
        save_daily(&conn, "2026-01-02", &entry(Some(10_000))).unwrap();
        save_daily(&conn, "2026-01-02", &entry(Some(10_100))).unwrap();
        assert_eq!(history(&conn, a.id).unwrap()[0].km, 10_100);
        save_daily(&conn, "2026-01-02", &entry(None)).unwrap();
        assert!(history(&conn, a.id).unwrap().is_empty());
    }

    #[test]
    fn save_daily_rejects_km_above_later_reading() {
        let conn = open_in_memory().unwrap();
        let a = create(&conn, sample("1111AAA"), None).unwrap();
        put(&conn, a.id, "2026-01-10", 20_000);
        let err = save_daily(&conn, "2026-01-05", &[ReadingEntry { vehicle_id: a.id, km: Some(21_000) }])
            .unwrap_err();
        assert!(err.to_string().contains("posterior"), "{err}");
    }

    #[test]
    fn daily_sheet_shows_neighbours_and_history_has_deltas() {
        let conn = open_in_memory().unwrap();
        let a = create(&conn, sample("1111AAA"), None).unwrap();
        put(&conn, a.id, "2026-01-01", 1_000);
        put(&conn, a.id, "2026-01-03", 1_300);
        let sheet = daily_sheet(&conn, "2026-01-02").unwrap();
        assert_eq!(sheet[0].previous_km, Some(1_000));
        assert_eq!(sheet[0].next_km, Some(1_300));
        assert_eq!(sheet[0].km, None);
        let h = history(&conn, a.id).unwrap();
        assert_eq!(h[0].delta, Some(300));
        assert_eq!(h[1].delta, None);
    }

    #[test]
    fn yearly_pace_needs_two_weeks() {
        let conn = open_in_memory().unwrap();
        let a = create(&conn, sample("1111AAA"), None).unwrap();
        put(&conn, a.id, "2026-11-01", 10_000);
        put(&conn, a.id, "2026-11-10", 11_000);
        assert_eq!(yearly_pace(&conn, a.id, d("2026-11-30")).unwrap(), None);
        put(&conn, a.id, "2026-11-30", 13_650);
        // 3.650 km en 29 días -> ~45.939 km/año
        assert_eq!(yearly_pace(&conn, a.id, d("2026-11-30")).unwrap(), Some(45_939));
    }

    #[test]
    fn odometer_reset_starts_a_new_count_without_losing_km() {
        let conn = open_in_memory().unwrap();
        let a = create(&conn, sample("1111AAA"), None).unwrap();
        put(&conn, a.id, "2026-03-01", 250_000);
        put(&conn, a.id, "2026-03-10", 251_000);
        // Sin reinicio, bajar los km no se deja y el mensaje explica qué hacer.
        let err = save_daily(&conn, "2026-03-11", &[ReadingEntry { vehicle_id: a.id, km: Some(5) }]).unwrap_err();
        assert!(err.to_string().contains("Reiniciar cuentakilómetros"), "{err}");

        // Cuadro nuevo el día 11 con 5 km; luego sigue contando desde ahí.
        let r = reset_odometer(&conn, a.id, "2026-03-11", 5).unwrap();
        assert!(r.reset);
        save_daily(&conn, "2026-03-20", &[ReadingEntry { vehicle_id: a.id, km: Some(805) }]).unwrap();
        // Una lectura normal después del reinicio no puede bajar de él.
        assert!(save_daily(&conn, "2026-03-15", &[ReadingEntry { vehicle_id: a.id, km: Some(1) }]).is_err());
        // Ni un reinicio puede quedar por encima de la lectura siguiente.
        assert!(reset_odometer(&conn, a.id, "2026-03-19", 900).is_err());

        // 1.000 km antes del cambio + 800 después; el salto de 251.000 a 5 no cuenta.
        assert_eq!(km_between(&conn, a.id, d("2026-03-01"), d("2026-03-31")).unwrap(), 1_800);
        let h = history(&conn, a.id).unwrap();
        assert_eq!((h[0].km, h[0].delta), (805, Some(800)));
        assert_eq!((h[1].reset, h[1].delta), (true, None));

        // En la hoja del día del reinicio no se compara con la lectura anterior, y corregir los km
        // de ese día mantiene el reinicio.
        let sheet = daily_sheet(&conn, "2026-03-11").unwrap();
        assert_eq!((sheet[0].reset, sheet[0].previous_km), (true, None));
        save_daily(&conn, "2026-03-11", &[ReadingEntry { vehicle_id: a.id, km: Some(6) }]).unwrap();
        assert!(history(&conn, a.id).unwrap()[1].reset);
        assert!(reset_odometer(&conn, a.id, "2099-01-01", 0).is_err());
    }
}
