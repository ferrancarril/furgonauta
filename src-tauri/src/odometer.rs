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
    /// Km recorridos desde la lectura anterior.
    pub delta: Option<i64>,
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
            "SELECT id, reading_date, km FROM odometer_readings WHERE vehicle_id = ?1 \
             ORDER BY reading_date DESC LIMIT 1",
            [vehicle_id],
            |r| {
                Ok(Reading { id: r.get(0)?, reading_date: r.get(1)?, km: r.get(2)?, delta: None })
            },
        )
        .optional()?)
}

/// Km recorridos entre dos fechas (incluidas). Toma como punto de partida la última lectura
/// anterior al periodo o, si no hay, la primera lectura dentro del periodo.
pub fn km_between(conn: &Connection, vehicle_id: i64, from: NaiveDate, to: NaiveDate) -> AppResult<i64> {
    let (from, to) = (iso(from), iso(to));
    let (min_in, max_in): (Option<i64>, Option<i64>) = conn.query_row(
        "SELECT MIN(km), MAX(km) FROM odometer_readings \
         WHERE vehicle_id = ?1 AND reading_date BETWEEN ?2 AND ?3",
        params![vehicle_id, from, to],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let Some(end) = max_in else { return Ok(0) };
    let before: Option<i64> = conn.query_row(
        "SELECT MAX(km) FROM odometer_readings WHERE vehicle_id = ?1 AND reading_date < ?2",
        params![vehicle_id, from],
        |r| r.get(0),
    )?;
    let start = before.or(min_in).unwrap_or(end);
    Ok((end - start).max(0))
}

/// Ritmo anual estimado según las lecturas de los últimos 90 días.
/// None si no hay al menos 14 días de datos.
pub fn yearly_pace(conn: &Connection, vehicle_id: i64, now: NaiveDate) -> AppResult<Option<i64>> {
    let since = iso(now - Duration::days(90));
    let first: Option<(String, i64)> = conn
        .query_row(
            "SELECT reading_date, km FROM odometer_readings WHERE vehicle_id = ?1 \
             AND reading_date >= ?2 ORDER BY reading_date ASC LIMIT 1",
            params![vehicle_id, since],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let last = last_reading(conn, vehicle_id)?;
    let (Some((first_date, first_km)), Some(last)) = (first, last) else {
        return Ok(None);
    };
    let days = (parse_date(&last.reading_date, "lectura")? - parse_date(&first_date, "lectura")?)
        .num_days();
    if days < 14 {
        return Ok(None);
    }
    Ok(Some((last.km - first_km) * 365 / days))
}

pub fn daily_sheet(conn: &Connection, date: &str) -> AppResult<Vec<DailyRow>> {
    parse_date(date, "fecha")?;
    let mut stmt = conn.prepare(
        "SELECT v.id, v.plate, v.brand, v.model, \
           (SELECT km FROM odometer_readings WHERE vehicle_id = v.id AND reading_date = ?1), \
           p.km, p.reading_date, n.km, n.reading_date \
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
            Ok(DailyRow {
                vehicle_id: r.get(0)?,
                plate: r.get(1)?,
                brand: r.get(2)?,
                model: r.get(3)?,
                km: r.get(4)?,
                previous_km: r.get(5)?,
                previous_date: r.get(6)?,
                next_km: r.get(7)?,
                next_date: r.get(8)?,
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
        if km < 0 {
            return Err(AppError::validation(format!("{plate}: los km no pueden ser negativos")));
        }

        let previous: Option<(String, i64)> = tx
            .query_row(
                "SELECT reading_date, km FROM odometer_readings WHERE vehicle_id = ?1 \
                 AND reading_date < ?2 ORDER BY reading_date DESC LIMIT 1",
                params![entry.vehicle_id, date],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((prev_date, prev_km)) = previous {
            if km < prev_km {
                return Err(AppError::validation(format!(
                    "{plate}: {} km es menos que la lectura del {} ({} km)",
                    fmt_thousands(km),
                    fmt_date(&prev_date),
                    fmt_thousands(prev_km)
                )));
            }
        }
        let next: Option<(String, i64)> = tx
            .query_row(
                "SELECT reading_date, km FROM odometer_readings WHERE vehicle_id = ?1 \
                 AND reading_date > ?2 ORDER BY reading_date ASC LIMIT 1",
                params![entry.vehicle_id, date],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((next_date, next_km)) = next {
            if km > next_km {
                return Err(AppError::validation(format!(
                    "{plate}: {} km es más que la lectura posterior del {} ({} km)",
                    fmt_thousands(km),
                    fmt_date(&next_date),
                    fmt_thousands(next_km)
                )));
            }
        }

        tx.execute(
            "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES (?1, ?2, ?3) \
             ON CONFLICT (vehicle_id, reading_date) DO UPDATE SET km = excluded.km",
            params![entry.vehicle_id, date, km],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Historial de lecturas de un vehículo, la más reciente primero.
pub fn history(conn: &Connection, vehicle_id: i64) -> AppResult<Vec<Reading>> {
    let mut stmt = conn.prepare(
        "SELECT id, reading_date, km FROM odometer_readings WHERE vehicle_id = ?1 \
         ORDER BY reading_date ASC",
    )?;
    let mut readings = stmt
        .query_map([vehicle_id], |r| {
            Ok(Reading { id: r.get(0)?, reading_date: r.get(1)?, km: r.get(2)?, delta: None })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for i in 1..readings.len() {
        readings[i].delta = Some(readings[i].km - readings[i - 1].km);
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
}
