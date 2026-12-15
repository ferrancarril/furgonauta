//! Trabajos especiales: un grupo de personas (y vehículos) distinto del habitual durante unos días
//! (una entrega especial, una semana con mucho trabajo) o varios equipos que trabajan juntos.
//! No tocan los equipos habituales: esos días mandan sobre ellos para quienes participan.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{clean, fmt_date, parse_date, today, DATE_FMT};

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct JobVehicleInput {
    pub vehicle_id: i64,
    /// Quién lo conduce en este trabajo (si se sabe).
    pub driver_id: Option<i64>,
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SpecialJobInput {
    pub name: String,
    pub start_date: String,
    pub end_date: String,
    pub vehicles: Vec<JobVehicleInput>,
    /// Todas las personas que participan. Los conductores se añaden solos si faltan.
    pub people: Vec<i64>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct JobVehicle {
    pub vehicle_id: i64,
    pub plate: String,
    pub driver_id: Option<i64>,
    pub driver_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct JobPerson {
    pub employee_id: i64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SpecialJob {
    pub id: i64,
    pub name: String,
    pub start_date: String,
    pub end_date: String,
    pub vehicles: Vec<JobVehicle>,
    pub people: Vec<JobPerson>,
    pub notes: Option<String>,
}

/// Cómo se guarda cada vehículo en la columna JSON `vehicles`.
#[derive(Serialize, Deserialize)]
struct StoredVehicle {
    vehicle_id: i64,
    driver_id: Option<i64>,
}

/// Fila tal cual está en la base de datos.
struct Raw {
    id: i64,
    name: String,
    start_date: String,
    end_date: String,
    vehicles: Vec<StoredVehicle>,
    people: Vec<i64>,
    notes: Option<String>,
}

const SELECT: &str = "SELECT id, name, start_date, end_date, vehicles, people, notes FROM special_jobs";

fn raw_from_row(r: &Row) -> rusqlite::Result<Raw> {
    let json_err = |e: serde_json::Error| rusqlite::Error::ToSqlConversionFailure(Box::new(e));
    Ok(Raw {
        id: r.get(0)?,
        name: r.get(1)?,
        start_date: r.get(2)?,
        end_date: r.get(3)?,
        vehicles: serde_json::from_str(&r.get::<_, String>(4)?).map_err(json_err)?,
        people: serde_json::from_str(&r.get::<_, String>(5)?).map_err(json_err)?,
        notes: r.get(6)?,
    })
}

fn raws(conn: &Connection, filter: &str, args: &[&dyn rusqlite::ToSql]) -> AppResult<Vec<Raw>> {
    let mut stmt = conn.prepare(&format!("{SELECT} {filter}"))?;
    let rows = stmt.query_map(args, raw_from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Pone matrículas y nombres a los ids guardados.
fn hydrate(conn: &Connection, rows: Vec<Raw>) -> AppResult<Vec<SpecialJob>> {
    let names = |sql: &str| -> AppResult<HashMap<i64, String>> {
        let mut stmt = conn.prepare(sql)?;
        let map = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<HashMap<i64, String>>>()?;
        Ok(map)
    };
    let plates = names("SELECT id, plate FROM vehicles")?;
    let people = names("SELECT id, name FROM employees")?;
    let name_of = |id: i64| people.get(&id).cloned().unwrap_or_else(|| "?".into());
    Ok(rows
        .into_iter()
        .map(|j| SpecialJob {
            id: j.id,
            name: j.name,
            start_date: j.start_date,
            end_date: j.end_date,
            vehicles: j
                .vehicles
                .iter()
                .map(|v| JobVehicle {
                    vehicle_id: v.vehicle_id,
                    plate: plates.get(&v.vehicle_id).cloned().unwrap_or_else(|| "?".into()),
                    driver_id: v.driver_id,
                    driver_name: v.driver_id.map(name_of),
                })
                .collect(),
            people: j.people.iter().map(|&id| JobPerson { employee_id: id, name: name_of(id) }).collect(),
            notes: j.notes,
        })
        .collect())
}

pub fn get(conn: &Connection, id: i64) -> AppResult<SpecialJob> {
    let raw = conn.query_row(&format!("{SELECT} WHERE id = ?1"), [id], raw_from_row).optional()?;
    hydrate(conn, raw.into_iter().collect())?.pop().ok_or(AppError::NotFound)
}

/// Trabajos que no han terminado; con `include_past`, también los pasados.
pub fn list(conn: &Connection, include_past: bool) -> AppResult<Vec<SpecialJob>> {
    let rows = if include_past {
        raws(conn, "ORDER BY start_date DESC", &[])?
    } else {
        let today = today().format(DATE_FMT).to_string();
        raws(conn, "WHERE end_date >= ?1 ORDER BY start_date", &[&today])?
    };
    hydrate(conn, rows)
}

/// Trabajos que se cruzan con un periodo (fechas incluidas).
pub fn overlapping(conn: &Connection, start: &str, end: &str) -> AppResult<Vec<SpecialJob>> {
    let rows = raws(conn, "WHERE start_date <= ?2 AND end_date >= ?1 ORDER BY start_date", &[&start, &end])?;
    hydrate(conn, rows)
}

pub fn on_date(conn: &Connection, date: &str) -> AppResult<Vec<SpecialJob>> {
    overlapping(conn, date, date)
}

fn validate(conn: &Connection, input: SpecialJobInput, except_id: Option<i64>) -> AppResult<Raw> {
    let name = clean(Some(input.name))
        .ok_or_else(|| AppError::validation("Ponle un nombre al trabajo (p. ej. «Mudanza de oficinas»)"))?;
    parse_date(&input.start_date, "inicio")?;
    parse_date(&input.end_date, "fin")?;
    if input.end_date < input.start_date {
        return Err(AppError::validation("La fecha de fin es anterior a la de inicio"));
    }

    // Personas: sin repetir y con los conductores incluidos.
    let mut people: Vec<i64> = Vec::new();
    for id in input.people.iter().copied().chain(input.vehicles.iter().filter_map(|v| v.driver_id)) {
        if !people.contains(&id) {
            people.push(id);
        }
    }
    if people.is_empty() {
        return Err(AppError::validation("Elige quién participa en el trabajo"));
    }
    let mut seen = HashSet::new();
    for v in &input.vehicles {
        if !seen.insert(v.vehicle_id) {
            return Err(AppError::validation("Hay un vehículo repetido"));
        }
        // Un vehículo retirado sirve en trabajos que terminaron antes de retirarlo (para poder
        // editar los antiguos), no en los de después.
        let vehicle: Option<(String, Option<String>)> = conn
            .query_row("SELECT plate, deactivated_on FROM vehicles WHERE id = ?1", [v.vehicle_id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        match vehicle {
            None => return Err(AppError::validation("El vehículo no existe")),
            Some((plate, Some(off))) if off < input.end_date => {
                return Err(AppError::validation(format!("{plate} se retiró de la flota el {}", fmt_date(&off))))
            }
            _ => {}
        }
    }
    let drivers: Vec<i64> = input.vehicles.iter().filter_map(|v| v.driver_id).collect();
    if drivers.len() != drivers.iter().collect::<HashSet<_>>().len() {
        return Err(AppError::validation("Una misma persona no puede conducir dos vehículos a la vez"));
    }

    for &id in &people {
        let person: Option<(String, Option<String>)> = conn
            .query_row("SELECT name, deactivated_on FROM employees WHERE id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        let name = match person {
            None => return Err(AppError::validation("El trabajador no existe")),
            Some((name, Some(off))) if off < input.end_date => {
                return Err(AppError::validation(format!("{name} dejó la empresa el {}", fmt_date(&off))))
            }
            Some((name, _)) => name,
        };
        // Quien está de vacaciones o de baja esos días no puede estar en el trabajo.
        let absence: Option<(String, String, String)> = conn
            .query_row(
                "SELECT kind, start_date, end_date FROM absences WHERE employee_id = ?1 \
                 AND start_date <= ?3 AND end_date >= ?2 ORDER BY start_date LIMIT 1",
                params![id, input.start_date, input.end_date],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        if let Some((kind, s, e)) = absence {
            return Err(AppError::validation(format!(
                "{name} tiene {} del {} al {}",
                crate::absences::kind_label(&kind).to_lowercase(),
                fmt_date(&s),
                fmt_date(&e)
            )));
        }
    }

    // Ni las personas ni los vehículos pueden estar en dos trabajos especiales a la vez.
    for other in overlapping(conn, &input.start_date, &input.end_date)? {
        if Some(other.id) == except_id {
            continue;
        }
        let when = format!("del {} al {}", fmt_date(&other.start_date), fmt_date(&other.end_date));
        if let Some(p) = other.people.iter().find(|p| people.contains(&p.employee_id)) {
            return Err(AppError::validation(format!("{} ya está en «{}» {when}", p.name, other.name)));
        }
        if let Some(v) = other.vehicles.iter().find(|v| seen.contains(&v.vehicle_id)) {
            return Err(AppError::validation(format!("{} ya está en «{}» {when}", v.plate, other.name)));
        }
    }

    Ok(Raw {
        id: except_id.unwrap_or(0),
        name,
        start_date: input.start_date,
        end_date: input.end_date,
        vehicles: input
            .vehicles
            .into_iter()
            .map(|v| StoredVehicle { vehicle_id: v.vehicle_id, driver_id: v.driver_id })
            .collect(),
        people,
        notes: clean(input.notes),
    })
}

fn json<T: Serialize>(value: &T) -> AppResult<String> {
    serde_json::to_string(value).map_err(|e| AppError::validation(format!("No se pudo guardar: {e}")))
}

pub fn create(conn: &Connection, input: SpecialJobInput) -> AppResult<SpecialJob> {
    let j = validate(conn, input, None)?;
    conn.execute(
        "INSERT INTO special_jobs (name, start_date, end_date, vehicles, people, notes) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![j.name, j.start_date, j.end_date, json(&j.vehicles)?, json(&j.people)?, j.notes],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: SpecialJobInput) -> AppResult<SpecialJob> {
    get(conn, id)?;
    let j = validate(conn, input, Some(id))?;
    conn.execute(
        "UPDATE special_jobs SET name = ?1, start_date = ?2, end_date = ?3, vehicles = ?4, \
         people = ?5, notes = ?6 WHERE id = ?7",
        params![j.name, j.start_date, j.end_date, json(&j.vehicles)?, json(&j.people)?, j.notes, id],
    )?;
    get(conn, id)
}

fn as_input(j: &SpecialJob) -> SpecialJobInput {
    SpecialJobInput {
        name: j.name.clone(),
        start_date: j.start_date.clone(),
        end_date: j.end_date.clone(),
        vehicles: j.vehicles.iter().map(|v| JobVehicleInput { vehicle_id: v.vehicle_id, driver_id: v.driver_id }).collect(),
        people: j.people.iter().map(|p| p.employee_id).collect(),
        notes: j.notes.clone(),
    }
}

/// Comprueba que un trabajo que vuelve de la papelera no choca con lo que se ha apuntado después.
pub fn check_restored(conn: &Connection, id: i64) -> AppResult<()> {
    let j = get(conn, id)?;
    validate(conn, as_input(&j), Some(id)).map(|_| ())
}

/// Al retirar un vehículo o cuando alguien deja la empresa, sale de los trabajos especiales que
/// empiezan después de esa fecha. Si un trabajo se queda sin nadie, va a la papelera.
pub fn drop_retired(conn: &Connection, vehicle_id: Option<i64>, employee_id: Option<i64>, date: &str) -> AppResult<()> {
    let jobs = raws(conn, "WHERE start_date > ?1", &[&date])?;
    for mut job in jobs {
        let before = (job.vehicles.len(), job.people.len());
        job.vehicles.retain(|v| Some(v.vehicle_id) != vehicle_id);
        for v in &mut job.vehicles {
            if v.driver_id.is_some() && v.driver_id == employee_id {
                v.driver_id = None;
            }
        }
        job.people.retain(|p| Some(*p) != employee_id);
        if (job.vehicles.len(), job.people.len()) == before {
            continue;
        }
        if job.people.is_empty() {
            delete(conn, job.id)?;
        } else {
            conn.execute(
                "UPDATE special_jobs SET vehicles = ?1, people = ?2 WHERE id = ?3",
                params![json(&job.vehicles)?, json(&job.people)?, job.id],
            )?;
        }
    }
    Ok(())
}

/// Manda el trabajo a la papelera. Devuelve el id para «Deshacer».
pub fn delete(conn: &Connection, id: i64) -> AppResult<i64> {
    let j = get(conn, id)?;
    let summary = format!("Trabajo especial «{}» · {} – {}", j.name, fmt_date(&j.start_date), fmt_date(&j.end_date));
    crate::trash::delete(conn, "special_jobs", id, &summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::absences::{self, AbsenceInput};
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};
    use crate::teams::{self, TeamInput};
    use crate::vehicles::{self, tests::sample as vehicle};

    fn job(name: &str, start: &str, end: &str, vehicles: Vec<JobVehicleInput>, people: Vec<i64>) -> SpecialJobInput {
        SpecialJobInput { name: name.into(), start_date: start.into(), end_date: end.into(), vehicles, people, notes: None }
    }

    #[test]
    fn two_teams_work_together_without_touching_the_usual_teams() {
        let conn = open_in_memory().unwrap();
        let v1 = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let v2 = vehicles::create(&conn, vehicle("2222BBB"), None).unwrap().id;
        let [ana, luis, marta, pedro] =
            ["Ana", "Luis", "Marta", "Pedro"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        let team = |v, d, h| TeamInput { vehicle_id: v, driver_id: d, helper_id: Some(h), start_date: "2026-01-01".into(), end_date: None, notes: None, kind: None };
        teams::create(&conn, team(v1, ana, luis)).unwrap();
        teams::create(&conn, team(v2, marta, pedro)).unwrap();

        // Los dos camiones juntos en una mudanza; Pedro conduce el segundo ese día.
        let j = create(
            &conn,
            job(
                "  Mudanza de oficinas ",
                "2026-03-10",
                "2026-03-11",
                vec![JobVehicleInput { vehicle_id: v1, driver_id: Some(ana) }, JobVehicleInput { vehicle_id: v2, driver_id: Some(pedro) }],
                vec![luis, marta],
            ),
        )
        .unwrap();
        assert_eq!(j.name, "Mudanza de oficinas");
        // Los conductores se añaden a las personas.
        assert_eq!(j.people.len(), 4);
        assert_eq!(j.vehicles[1].driver_name.as_deref(), Some("Pedro"));

        // Los equipos habituales siguen igual y vuelven a mandar fuera de esas fechas.
        assert_eq!(teams::list(&conn, true).unwrap().len(), 2);
        let who = |d: &str| teams::of_vehicle_on(&conn, v2, d).unwrap().unwrap().driver_name;
        assert_eq!(who("2026-03-10"), "Pedro");
        assert_eq!(who("2026-03-12"), "Marta");
        assert_eq!(on_date(&conn, "2026-03-11").unwrap().len(), 1);
        assert!(on_date(&conn, "2026-03-12").unwrap().is_empty());

        // Nadie puede estar en dos trabajos a la vez, ni un vehículo.
        let err = create(&conn, job("Otro", "2026-03-11", "2026-03-11", vec![], vec![luis])).unwrap_err();
        assert!(err.to_string().contains("Luis ya está en «Mudanza de oficinas»"), "{err}");
        let carla = employees::create(&conn, employee("Carla")).unwrap().id;
        let err = create(&conn, job("Otro", "2026-03-11", "2026-03-11", vec![JobVehicleInput { vehicle_id: v1, driver_id: None }], vec![carla])).unwrap_err();
        assert!(err.to_string().contains("1111AAA"), "{err}");

        // Editar el propio trabajo no choca consigo mismo; borrar lo manda a la papelera.
        update(&conn, j.id, job("Mudanza grande", "2026-03-10", "2026-03-12", vec![], vec![luis])).unwrap();
        let t = delete(&conn, j.id).unwrap();
        assert!(get(&conn, j.id).is_err());
        crate::trash::restore(&conn, t).unwrap();
        assert_eq!(get(&conn, j.id).unwrap().name, "Mudanza grande");
    }

    #[test]
    fn rejects_people_on_leave_and_bad_input() {
        let conn = open_in_memory().unwrap();
        let ana = employees::create(&conn, employee("Ana")).unwrap().id;
        absences::create(
            &conn,
            AbsenceInput { employee_id: ana, kind: "vacaciones".into(), start_date: "2026-08-01".into(), end_date: "2026-08-15".into(), notes: None, reason: None },
        )
        .unwrap();
        let err = create(&conn, job("Feria", "2026-08-14", "2026-08-20", vec![], vec![ana])).unwrap_err();
        assert!(err.to_string().contains("vacaciones"), "{err}");
        assert!(create(&conn, job(" ", "2026-09-01", "2026-09-01", vec![], vec![ana])).is_err());
        assert!(create(&conn, job("X", "2026-09-02", "2026-09-01", vec![], vec![ana])).is_err());
        assert!(create(&conn, job("X", "2026-09-01", "2026-09-01", vec![], vec![])).is_err());
        assert!(create(&conn, job("X", "2026-09-01", "2026-09-01", vec![], vec![ana])).is_ok());
    }

    #[test]
    fn people_who_leave_stay_in_past_jobs_and_leave_future_ones() {
        let conn = open_in_memory().unwrap();
        let v = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let [ana, luis] = ["Ana", "Luis"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        let past = create(&conn, job("Feria", "2026-04-10", "2026-04-12", vec![JobVehicleInput { vehicle_id: v, driver_id: Some(luis) }], vec![ana])).unwrap();
        let future = create(&conn, job("Mudanza", "2026-12-20", "2026-12-21", vec![JobVehicleInput { vehicle_id: v, driver_id: Some(luis) }], vec![ana])).unwrap();
        let only_luis = create(&conn, job("Reparto", "2026-12-22", "2026-12-22", vec![], vec![luis])).unwrap();
        employees::set_active(&conn, luis, false, Some("2026-11-30".into())).unwrap();

        // El trabajo antiguo se puede seguir editando con Luis dentro.
        update(&conn, past.id, job("Feria de abril", "2026-04-10", "2026-04-12", vec![JobVehicleInput { vehicle_id: v, driver_id: Some(luis) }], vec![ana])).unwrap();
        // En el futuro ya no está: el vehículo se queda sin conductor y un trabajo sin nadie se borra.
        let f = get(&conn, future.id).unwrap();
        assert_eq!(f.people.iter().map(|p| p.employee_id).collect::<Vec<_>>(), vec![ana]);
        assert_eq!(f.vehicles[0].driver_id, None);
        assert!(get(&conn, only_luis.id).is_err());
        // Y no se le puede apuntar a uno nuevo después de irse.
        assert!(create(&conn, job("Otro", "2026-12-28", "2026-12-28", vec![], vec![luis])).is_err());
    }

    #[test]
    fn a_job_back_from_the_trash_cannot_clash_with_a_newer_one() {
        let conn = open_in_memory().unwrap();
        let ana = employees::create(&conn, employee("Ana")).unwrap().id;
        let first = create(&conn, job("Feria", "2026-04-10", "2026-04-12", vec![], vec![ana])).unwrap();
        create(&conn, job("Otro mes", "2026-06-01", "2026-06-01", vec![], vec![ana])).unwrap();
        let t = delete(&conn, first.id).unwrap();
        create(&conn, job("Otra", "2026-04-11", "2026-04-11", vec![], vec![ana])).unwrap();
        let err = crate::trash::restore(&conn, t).unwrap_err();
        assert!(err.to_string().contains("No se puede recuperar"), "{err}");
        assert!(get(&conn, first.id).is_err(), "no se recupera a medias");
        assert_eq!(crate::trash::list(&conn).unwrap().len(), 1);
    }
}
