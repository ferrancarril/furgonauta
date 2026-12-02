//! Equipos: un vehículo con su conductor y su ayudante durante un periodo.

use chrono::Duration;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{clean, clean_date, exists, fmt_date, parse_date, today, DATE_FMT};

/// Fecha lejana para tratar los equipos vigentes (sin fecha de fin) en los solapes.
const OPEN_END: &str = "9999-12-31";

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TeamInput {
    pub vehicle_id: i64,
    pub driver_id: i64,
    pub helper_id: Option<i64>,
    pub start_date: String,
    pub end_date: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Team {
    pub id: i64,
    pub vehicle_id: i64,
    pub plate: String,
    pub driver_id: i64,
    pub driver_name: String,
    pub helper_id: Option<i64>,
    pub helper_name: Option<String>,
    pub start_date: String,
    pub end_date: Option<String>,
    pub notes: Option<String>,
}

const SELECT: &str = "SELECT t.id, t.vehicle_id, v.plate, t.driver_id, d.name, t.helper_id, h.name, \
    t.start_date, t.end_date, t.notes FROM teams t \
    JOIN vehicles v ON v.id = t.vehicle_id \
    JOIN employees d ON d.id = t.driver_id \
    LEFT JOIN employees h ON h.id = t.helper_id";

fn from_row(r: &Row) -> rusqlite::Result<Team> {
    Ok(Team {
        id: r.get(0)?,
        vehicle_id: r.get(1)?,
        plate: r.get(2)?,
        driver_id: r.get(3)?,
        driver_name: r.get(4)?,
        helper_id: r.get(5)?,
        helper_name: r.get(6)?,
        start_date: r.get(7)?,
        end_date: r.get(8)?,
        notes: r.get(9)?,
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Team> {
    conn.query_row(&format!("{SELECT} WHERE t.id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

fn query(conn: &Connection, filter: &str, args: &[&dyn rusqlite::ToSql]) -> AppResult<Vec<Team>> {
    let mut stmt = conn.prepare(&format!("{SELECT} {filter}"))?;
    let rows = stmt.query_map(args, from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Equipos vigentes hoy o en el futuro; con `include_past`, también los terminados.
pub fn list(conn: &Connection, include_past: bool) -> AppResult<Vec<Team>> {
    if include_past {
        query(conn, "ORDER BY (t.end_date IS NULL) DESC, t.start_date DESC, v.plate", &[])
    } else {
        let today = today().format(DATE_FMT).to_string();
        query(
            conn,
            "WHERE t.end_date IS NULL OR t.end_date >= ?1 ORDER BY v.plate, t.start_date",
            &[&today],
        )
    }
}

/// Equipos que trabajan en una fecha.
pub fn on_date(conn: &Connection, date: &str) -> AppResult<Vec<Team>> {
    query(
        conn,
        "WHERE t.start_date <= ?1 AND (t.end_date IS NULL OR t.end_date >= ?1) ORDER BY v.plate",
        &[&date],
    )
}

/// Equipo de un vehículo en una fecha (para saber quién conducía, p. ej. en una multa).
/// Si ese día el vehículo salió en un trabajo especial con conductor, manda el trabajo.
pub fn of_vehicle_on(conn: &Connection, vehicle_id: i64, date: &str) -> AppResult<Option<Team>> {
    for job in crate::special_jobs::on_date(conn, date)? {
        let Some(v) = job.vehicles.iter().find(|v| v.vehicle_id == vehicle_id) else { continue };
        let (Some(driver_id), Some(driver_name)) = (v.driver_id, v.driver_name.clone()) else { continue };
        let others: Vec<&str> =
            job.people.iter().filter(|p| p.employee_id != driver_id).map(|p| p.name.as_str()).collect();
        return Ok(Some(Team {
            id: 0,
            vehicle_id,
            plate: v.plate.clone(),
            driver_id,
            driver_name,
            helper_id: None,
            helper_name: (!others.is_empty()).then(|| others.join(", ")),
            start_date: job.start_date.clone(),
            end_date: Some(job.end_date.clone()),
            notes: Some(format!("Trabajo especial «{}»", job.name)),
        }));
    }
    Ok(on_date(conn, date)?.into_iter().find(|t| t.vehicle_id == vehicle_id))
}

fn validate(conn: &Connection, input: TeamInput) -> AppResult<TeamInput> {
    parse_date(&input.start_date, "inicio")?;
    let end_date = clean_date(input.end_date, "fin")?;
    if end_date.as_deref().is_some_and(|e| e < input.start_date.as_str()) {
        return Err(AppError::validation("La fecha de fin es anterior a la de inicio"));
    }
    if !exists(conn, "vehicles", input.vehicle_id)? {
        return Err(AppError::validation("Elige el vehículo"));
    }
    if !exists(conn, "employees", input.driver_id)? {
        return Err(AppError::validation("Elige el conductor"));
    }
    if let Some(h) = input.helper_id {
        if h == input.driver_id {
            return Err(AppError::validation("El conductor y el ayudante no pueden ser la misma persona"));
        }
        if !exists(conn, "employees", h)? {
            return Err(AppError::validation("El ayudante no existe"));
        }
    }
    Ok(TeamInput { end_date, notes: clean(input.notes), ..input })
}

/// Error si el vehículo o alguna de las personas ya está en otro equipo en esas fechas.
fn check_overlaps(conn: &Connection, t: &TeamInput, except_id: Option<i64>) -> AppResult<()> {
    let end = t.end_date.as_deref().unwrap_or(OPEN_END);
    let overlapping = query(
        conn,
        "WHERE t.id <> ?1 AND t.start_date <= ?2 AND COALESCE(t.end_date, '9999-12-31') >= ?3",
        &[&except_id.unwrap_or(-1), &end, &t.start_date],
    )?;
    let people: Vec<i64> = std::iter::once(t.driver_id).chain(t.helper_id).collect();
    for other in overlapping {
        let since = fmt_date(&other.start_date);
        if other.vehicle_id == t.vehicle_id {
            return Err(AppError::validation(format!(
                "{} ya tiene un equipo desde el {since}: termina ese equipo antes",
                other.plate
            )));
        }
        for (id, name) in std::iter::once((other.driver_id, &other.driver_name))
            .chain(other.helper_id.zip(other.helper_name.as_ref()))
        {
            if people.contains(&id) {
                return Err(AppError::validation(format!(
                    "{name} ya está en el equipo de {} desde el {since}",
                    other.plate
                )));
            }
        }
    }
    Ok(())
}

/// Crea un equipo. Si el vehículo o las personas estaban en un equipo vigente que empezó antes,
/// ese equipo se cierra automáticamente el día anterior (cambio de equipo).
pub fn create(conn: &Connection, input: TeamInput) -> AppResult<Team> {
    let t = validate(conn, input)?;
    let start = parse_date(&t.start_date, "inicio")?;
    let day_before = (start - Duration::days(1)).format(DATE_FMT).to_string();

    let tx = crate::util::Atomic::begin(conn)?;
    let helper = t.helper_id.unwrap_or(-1);
    if let Some(end) = &t.end_date {
        // Sustitución de unos días (vacaciones, una baja…): los equipos de ese vehículo o esas
        // personas que empezaron antes y siguen después se parten en dos. Terminan el día anterior
        // y vuelven solos el día siguiente al fin de la sustitución.
        let day_after = (parse_date(end, "fin")? + Duration::days(1)).format(DATE_FMT).to_string();
        let spanning = "start_date < ?1 AND COALESCE(end_date, '9999-12-31') > ?2 \
                        AND (vehicle_id = ?3 OR driver_id IN (?4, ?5) OR helper_id IN (?4, ?5))";
        tx.execute(
            &format!(
                "INSERT INTO teams (vehicle_id, driver_id, helper_id, start_date, end_date, notes) \
                 SELECT vehicle_id, driver_id, helper_id, ?6, end_date, notes FROM teams WHERE {spanning}"
            ),
            params![t.start_date, end, t.vehicle_id, t.driver_id, helper, day_after],
        )?;
        tx.execute(
            &format!("UPDATE teams SET end_date = ?6 WHERE {spanning}"),
            params![t.start_date, end, t.vehicle_id, t.driver_id, helper, day_before],
        )?;
    }
    tx.execute(
        "UPDATE teams SET end_date = ?1 WHERE end_date IS NULL AND start_date < ?2 \
         AND (vehicle_id = ?3 OR driver_id IN (?4, ?5) OR helper_id IN (?4, ?5))",
        params![day_before, t.start_date, t.vehicle_id, t.driver_id, helper],
    )?;
    check_overlaps(&tx, &t, None)?;
    tx.execute(
        "INSERT INTO teams (vehicle_id, driver_id, helper_id, start_date, end_date, notes) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![t.vehicle_id, t.driver_id, t.helper_id, t.start_date, t.end_date, t.notes],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    get(conn, id)
}

pub fn update(conn: &Connection, id: i64, input: TeamInput) -> AppResult<Team> {
    let t = validate(conn, input)?;
    get(conn, id)?;
    check_overlaps(conn, &t, Some(id))?;
    conn.execute(
        "UPDATE teams SET vehicle_id = ?1, driver_id = ?2, helper_id = ?3, start_date = ?4, \
         end_date = ?5, notes = ?6 WHERE id = ?7",
        params![t.vehicle_id, t.driver_id, t.helper_id, t.start_date, t.end_date, t.notes, id],
    )?;
    get(conn, id)
}

/// Termina un equipo vigente en una fecha.
pub fn end(conn: &Connection, id: i64, end_date: &str) -> AppResult<Team> {
    let team = get(conn, id)?;
    parse_date(end_date, "fin")?;
    if end_date < team.start_date.as_str() {
        return Err(AppError::validation("La fecha de fin es anterior a la de inicio"));
    }
    conn.execute("UPDATE teams SET end_date = ?1 WHERE id = ?2", params![end_date, id])?;
    get(conn, id)
}

/// Manda el equipo a la papelera. Devuelve el id para «Deshacer».
pub fn delete(conn: &Connection, id: i64) -> AppResult<i64> {
    let t = get(conn, id)?;
    let summary = format!(
        "Equipo de {} · {}{} · desde el {}",
        t.plate,
        t.driver_name,
        t.helper_name.as_deref().map(|h| format!(" y {h}")).unwrap_or_default(),
        fmt_date(&t.start_date)
    );
    crate::trash::delete(conn, "teams", id, &summary)
}

/// Termina los equipos vigentes de un vehículo o de una persona en una fecha
/// (al retirar el vehículo o cuando la persona deja la empresa).
pub fn end_open_for(conn: &Connection, vehicle_id: Option<i64>, employee_id: Option<i64>, date: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE teams SET end_date = MAX(start_date, ?1) WHERE (end_date IS NULL OR end_date > ?1) \
         AND (vehicle_id = ?2 OR driver_id = ?3 OR helper_id = ?3)",
        params![date, vehicle_id.unwrap_or(-1), employee_id.unwrap_or(-1)],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};
    use crate::vehicles::{self, tests::sample as vehicle};

    fn input(v: i64, d: i64, h: Option<i64>, start: &str) -> TeamInput {
        TeamInput { vehicle_id: v, driver_id: d, helper_id: h, start_date: start.into(), end_date: None, notes: None }
    }

    #[test]
    fn change_of_team_closes_previous_and_detects_overlaps() {
        let conn = open_in_memory().unwrap();
        let v1 = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let v2 = vehicles::create(&conn, vehicle("2222BBB"), None).unwrap().id;
        let [a, b, c] = ["Ana", "Luis", "Marta"].map(|n| employees::create(&conn, employee(n)).unwrap().id);

        let t1 = create(&conn, input(v1, a, Some(b), "2026-01-01")).unwrap();
        // Luis pasa al otro camión: su equipo anterior se cierra el día antes.
        create(&conn, input(v2, b, Some(c), "2026-03-01")).unwrap();
        assert_eq!(get(&conn, t1.id).unwrap().end_date.as_deref(), Some("2026-02-28"));

        // Un equipo con fechas que empieza antes que otro y se mete en él no se permite.
        let mut overlap = input(v2, a, None, "2026-02-25");
        overlap.end_date = Some("2026-03-05".into());
        let err = create(&conn, overlap).unwrap_err();
        assert!(err.to_string().contains("ya"), "{err}");

        assert_eq!(of_vehicle_on(&conn, v1, "2026-02-15").unwrap().unwrap().driver_name, "Ana");
        assert!(of_vehicle_on(&conn, v1, "2026-03-15").unwrap().is_none());
        assert!(create(&conn, input(v1, a, Some(a), "2026-05-01")).is_err());
    }

    #[test]
    fn a_dated_team_is_a_substitution_and_the_usual_team_comes_back() {
        let conn = open_in_memory().unwrap();
        let v = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let [ana, luis, marta] = ["Ana", "Luis", "Marta"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        create(&conn, input(v, ana, Some(luis), "2026-01-01")).unwrap();

        // Ana se va de vacaciones del 10 al 20 de agosto y la sustituye Marta.
        let mut cover = input(v, marta, Some(luis), "2026-08-10");
        cover.end_date = Some("2026-08-20".into());
        create(&conn, cover).unwrap();

        let driver = |d: &str| of_vehicle_on(&conn, v, d).unwrap().unwrap().driver_name;
        assert_eq!(driver("2026-08-09"), "Ana");
        assert_eq!(driver("2026-08-15"), "Marta");
        assert_eq!(driver("2026-08-21"), "Ana");
        // El equipo habitual sigue abierto después de la sustitución.
        let back = of_vehicle_on(&conn, v, "2027-01-01").unwrap().unwrap();
        assert_eq!((back.start_date.as_str(), back.end_date), ("2026-08-21", None));
        assert_eq!(list(&conn, true).unwrap().len(), 3);
    }
}
