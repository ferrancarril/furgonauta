//! Equipos: un vehículo con su conductor y su ayudante durante un periodo.
//!
//! Hay dos clases:
//! - **fijos**: el equipo de siempre de cada vehículo. Un cambio de equipo cierra el anterior el
//!   día antes.
//! - **sustituciones**: unos días concretos (vacaciones, una baja, un refuerzo). Van por encima de
//!   los fijos sin cambiarlos: esos días el vehículo de la sustitución y las personas que lleva
//!   salen de su equipo fijo. Al terminar, o si se borra, todo vuelve a estar como estaba.
//!
//! Quién va en cada vehículo un día concreto se calcula con [`people_on`] y [`of_vehicle_on`],
//! que además tienen en cuenta los trabajos especiales.

use std::collections::HashMap;

use chrono::Duration;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{clean, clean_date, fmt_date, parse_date, today, DATE_FMT};

/// Fecha lejana para tratar los equipos vigentes (sin fecha de fin) en los solapes.
const OPEN_END: &str = "9999-12-31";
pub const FIXED: &str = "fijo";
pub const SUBSTITUTION: &str = "sustitucion";

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TeamInput {
    pub vehicle_id: i64,
    pub driver_id: i64,
    pub helper_id: Option<i64>,
    pub start_date: String,
    pub end_date: Option<String>,
    pub notes: Option<String>,
    /// "fijo" o "sustitucion". Al crear, si falta: sustitución si tiene fecha de fin. Al editar
    /// no se cambia.
    #[ts(optional = nullable, type = "\"fijo\" | \"sustitucion\"")]
    #[serde(default)]
    pub kind: Option<String>,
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
    #[ts(type = "\"fijo\" | \"sustitucion\"")]
    pub kind: String,
}

impl Team {
    fn people(&self) -> impl Iterator<Item = (i64, &str)> {
        std::iter::once((self.driver_id, self.driver_name.as_str()))
            .chain(self.helper_id.zip(self.helper_name.as_deref()))
    }

    fn has_person(&self, id: i64) -> bool {
        self.driver_id == id || self.helper_id == Some(id)
    }
}

const SELECT: &str = "SELECT t.id, t.vehicle_id, v.plate, t.driver_id, d.name, t.helper_id, h.name, \
    t.start_date, t.end_date, t.notes, t.kind FROM teams t \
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
        kind: r.get(10)?,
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

/// Filas de equipos (fijos y sustituciones) que cubren una fecha, sin resolver quién manda.
fn rows_on(conn: &Connection, date: &str) -> AppResult<Vec<Team>> {
    query(
        conn,
        "WHERE t.start_date <= ?1 AND (t.end_date IS NULL OR t.end_date >= ?1) ORDER BY v.plate",
        &[&date],
    )
}

/// Equipos fijos y sustituciones de un día, ya separados.
struct Day {
    fixed: Vec<Team>,
    substitutions: Vec<Team>,
}

impl Day {
    fn load(conn: &Connection, date: &str) -> AppResult<Self> {
        let (substitutions, fixed) = rows_on(conn, date)?.into_iter().partition(|t| t.kind == SUBSTITUTION);
        Ok(Self { fixed, substitutions })
    }

    /// Está en una sustitución ese día (y por tanto no en su equipo fijo).
    fn borrowed(&self, employee_id: i64) -> bool {
        self.substitutions.iter().any(|s| s.has_person(employee_id))
    }

    /// El vehículo lo lleva una sustitución ese día.
    fn replaced(&self, vehicle_id: i64) -> bool {
        self.substitutions.iter().any(|s| s.vehicle_id == vehicle_id)
    }
}

/// Los equipos fijos y las sustituciones que cubren un día, sin resolver nada (para quien necesita
/// saber el equipo de siempre de un vehículo aunque ese día se lo hayan cambiado).
pub fn rows_of_day(conn: &Connection, date: &str) -> AppResult<(Vec<Team>, Vec<Team>)> {
    let day = Day::load(conn, date)?;
    Ok((day.fixed, day.substitutions))
}

/// En qué equipo está cada persona un día, con las sustituciones ya aplicadas: quien va en una
/// sustitución está en ella; los demás, en su equipo fijo, salvo que ese día su vehículo lo lleve
/// una sustitución (entonces no tienen vehículo).
pub fn people_on(conn: &Connection, date: &str) -> AppResult<HashMap<i64, Team>> {
    let day = Day::load(conn, date)?;
    let mut out = HashMap::new();
    for t in day.fixed.iter().filter(|t| !day.replaced(t.vehicle_id)) {
        for (id, _) in t.people() {
            if !day.borrowed(id) {
                out.insert(id, t.clone());
            }
        }
    }
    for s in &day.substitutions {
        for (id, _) in s.people() {
            out.insert(id, s.clone());
        }
    }
    Ok(out)
}

/// Equipo de un vehículo en una fecha (para saber quién conducía, p. ej. en una multa).
/// Manda un trabajo especial con conductor, después una sustitución y por último el equipo fijo.
/// Si el conductor fijo estaba ese día en una sustitución, no se sabe quién lo llevaba.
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
            kind: SUBSTITUTION.into(),
        }));
    }
    let day = Day::load(conn, date)?;
    if let Some(s) = day.substitutions.iter().find(|s| s.vehicle_id == vehicle_id) {
        return Ok(Some(s.clone()));
    }
    let Some(mut t) = day.fixed.iter().find(|t| t.vehicle_id == vehicle_id).cloned() else { return Ok(None) };
    if day.borrowed(t.driver_id) {
        return Ok(None);
    }
    if t.helper_id.is_some_and(|h| day.borrowed(h)) {
        t.helper_id = None;
        t.helper_name = None;
    }
    Ok(Some(t))
}

fn validate(conn: &Connection, input: TeamInput, kind: &str) -> AppResult<TeamInput> {
    parse_date(&input.start_date, "inicio")?;
    let end_date = clean_date(input.end_date, "fin")?;
    if end_date.as_deref().is_some_and(|e| e < input.start_date.as_str()) {
        return Err(AppError::validation("La fecha de fin es anterior a la de inicio"));
    }
    if kind == SUBSTITUTION && end_date.is_none() {
        return Err(AppError::validation("Indica hasta cuándo dura la sustitución"));
    }
    if input.helper_id == Some(input.driver_id) {
        return Err(AppError::validation("El conductor y el ayudante no pueden ser la misma persona"));
    }
    let until = end_date.as_deref().unwrap_or(OPEN_END);

    // El vehículo y las personas tienen que existir y seguir en la empresa durante el equipo.
    let vehicle: Option<(String, Option<String>)> = conn
        .query_row("SELECT plate, deactivated_on FROM vehicles WHERE id = ?1", [input.vehicle_id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?;
    match vehicle {
        None => return Err(AppError::validation("Elige el vehículo")),
        Some((plate, Some(off))) if off.as_str() < until => {
            return Err(AppError::validation(format!("{plate} se retiró de la flota el {}", fmt_date(&off))))
        }
        _ => {}
    }
    for (id, what) in std::iter::once((input.driver_id, "conductor")).chain(input.helper_id.map(|h| (h, "ayudante"))) {
        let person: Option<(String, Option<String>)> = conn
            .query_row("SELECT name, deactivated_on FROM employees WHERE id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        let name = match person {
            None => return Err(AppError::validation(format!("Elige el {what}"))),
            Some((name, Some(off))) if off.as_str() < until => {
                return Err(AppError::validation(format!("{name} dejó la empresa el {}", fmt_date(&off))))
            }
            Some((name, _)) => name,
        };
        // En una sustitución nadie puede estar de vacaciones o de baja esos días.
        if kind == SUBSTITUTION {
            let absence: Option<(String, String, String)> = conn
                .query_row(
                    "SELECT kind, start_date, end_date FROM absences WHERE employee_id = ?1 \
                     AND start_date <= ?3 AND end_date >= ?2 ORDER BY start_date LIMIT 1",
                    params![id, input.start_date, until],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            if let Some((k, s, e)) = absence {
                return Err(AppError::validation(format!(
                    "{name} tiene {} del {} al {}",
                    crate::absences::kind_label(&k).to_lowercase(),
                    fmt_date(&s),
                    fmt_date(&e)
                )));
            }
        }
    }
    Ok(TeamInput { end_date, notes: clean(input.notes), kind: Some(kind.to_string()), ..input })
}

/// Error si el vehículo o alguna de las personas ya está en otro equipo de la misma clase en esas
/// fechas. Un fijo no choca con una sustitución: la sustitución va por encima.
fn check_overlaps(conn: &Connection, t: &TeamInput, kind: &str, except_id: Option<i64>) -> AppResult<()> {
    let end = t.end_date.as_deref().unwrap_or(OPEN_END);
    let overlapping = query(
        conn,
        "WHERE t.id <> ?1 AND t.kind = ?2 AND t.start_date <= ?3 AND COALESCE(t.end_date, '9999-12-31') >= ?4",
        &[&except_id.unwrap_or(-1), &kind, &end, &t.start_date],
    )?;
    let people: Vec<i64> = std::iter::once(t.driver_id).chain(t.helper_id).collect();
    for other in overlapping {
        let when = match &other.end_date {
            Some(e) => format!("del {} al {}", fmt_date(&other.start_date), fmt_date(e)),
            None => format!("desde el {}", fmt_date(&other.start_date)),
        };
        let what = if kind == SUBSTITUTION { "una sustitución" } else { "un equipo" };
        if other.vehicle_id == t.vehicle_id {
            let hint = if kind == SUBSTITUTION { "" } else { ": termina ese equipo antes" };
            return Err(AppError::validation(format!("{} ya tiene {what} {when}{hint}", other.plate)));
        }
        if let Some((_, name)) = other.people().find(|(id, _)| people.contains(id)) {
            return Err(AppError::validation(format!("{name} ya está en {what} de {} {when}", other.plate)));
        }
    }
    Ok(())
}

/// Crea un equipo fijo o una sustitución.
///
/// Un fijo nuevo cierra el día anterior los fijos de ese vehículo o esas personas que siguen
/// vigentes ese día (cambio de equipo). Una sustitución no toca ningún otro equipo.
pub fn create(conn: &Connection, input: TeamInput) -> AppResult<Team> {
    let kind: &'static str = match input.kind.as_deref() {
        Some(FIXED) => FIXED,
        Some(SUBSTITUTION) => SUBSTITUTION,
        Some(_) => return Err(AppError::validation("Clase de equipo no válida")),
        None if input.end_date.as_deref().is_some_and(|e| !e.trim().is_empty()) => SUBSTITUTION,
        None => FIXED,
    };
    let t = validate(conn, input, kind)?;
    let tx = crate::util::Atomic::begin(conn)?;
    if kind == FIXED {
        let start = parse_date(&t.start_date, "inicio")?;
        let day_before = (start - Duration::days(1)).format(DATE_FMT).to_string();
        tx.execute(
            "UPDATE teams SET end_date = ?1 WHERE kind = 'fijo' AND start_date < ?2 \
             AND (end_date IS NULL OR end_date >= ?2) \
             AND (vehicle_id = ?3 OR driver_id IN (?4, ?5) OR helper_id IN (?4, ?5))",
            params![day_before, t.start_date, t.vehicle_id, t.driver_id, t.helper_id.unwrap_or(-1)],
        )?;
    }
    check_overlaps(&tx, &t, kind, None)?;
    tx.execute(
        "INSERT INTO teams (vehicle_id, driver_id, helper_id, start_date, end_date, notes, kind) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![t.vehicle_id, t.driver_id, t.helper_id, t.start_date, t.end_date, t.notes, kind],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    get(conn, id)
}

/// Cambia un equipo. No cambia su clase ni toca otros equipos.
pub fn update(conn: &Connection, id: i64, input: TeamInput) -> AppResult<Team> {
    let kind = get(conn, id)?.kind;
    let t = validate(conn, input, &kind)?;
    check_overlaps(conn, &t, &kind, Some(id))?;
    conn.execute(
        "UPDATE teams SET vehicle_id = ?1, driver_id = ?2, helper_id = ?3, start_date = ?4, \
         end_date = ?5, notes = ?6 WHERE id = ?7",
        params![t.vehicle_id, t.driver_id, t.helper_id, t.start_date, t.end_date, t.notes, id],
    )?;
    get(conn, id)
}

/// Comprueba que un equipo que vuelve de la papelera no choca con lo que se ha apuntado después.
pub fn check_restored(conn: &Connection, id: i64) -> AppResult<()> {
    let t = get(conn, id)?;
    let input = TeamInput {
        vehicle_id: t.vehicle_id,
        driver_id: t.driver_id,
        helper_id: t.helper_id,
        start_date: t.start_date,
        end_date: t.end_date,
        notes: t.notes,
        kind: None,
    };
    check_overlaps(conn, &input, &t.kind, Some(id))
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

fn summary(t: &Team) -> String {
    let what = if t.kind == SUBSTITUTION { "Sustitución" } else { "Equipo" };
    let when = match &t.end_date {
        Some(e) => format!("del {} al {}", fmt_date(&t.start_date), fmt_date(e)),
        None => format!("desde el {}", fmt_date(&t.start_date)),
    };
    format!(
        "{what} de {} · {}{} · {when}",
        t.plate,
        t.driver_name,
        t.helper_name.as_deref().map(|h| format!(" y {h}")).unwrap_or_default(),
    )
}

/// Manda el equipo a la papelera. Devuelve el id para «Deshacer».
pub fn delete(conn: &Connection, id: i64) -> AppResult<i64> {
    let t = get(conn, id)?;
    crate::trash::delete(conn, "teams", id, &summary(&t))
}

/// Al retirar un vehículo o cuando una persona deja la empresa: sus equipos y sustituciones
/// terminan ese día, y los que todavía no habían empezado van a la papelera.
pub fn end_open_for(conn: &Connection, vehicle_id: Option<i64>, employee_id: Option<i64>, date: &str) -> AppResult<()> {
    let tx = crate::util::Atomic::begin(conn)?;
    let filter = "(vehicle_id = ?2 OR driver_id = ?3 OR helper_id = ?3)";
    let (v, e) = (vehicle_id.unwrap_or(-1), employee_id.unwrap_or(-1));
    let future: Vec<i64> = {
        let mut stmt = tx.prepare(&format!("SELECT id FROM teams WHERE start_date > ?1 AND {filter}"))?;
        let ids = stmt.query_map(params![date, v, e], |r| r.get(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        ids
    };
    for id in future {
        delete(&tx, id)?;
    }
    tx.execute(
        &format!("UPDATE teams SET end_date = ?1 WHERE (end_date IS NULL OR end_date > ?1) AND {filter}"),
        params![date, v, e],
    )?;
    tx.commit()?;
    Ok(())
}

/// Arreglo de datos de antes de las sustituciones (versión 10 de la base de datos).
///
/// Antes, un equipo con fecha de fin partía en dos los equipos que pisaba: el original terminaba
/// el día antes y una copia empezaba el día después. Aquí se juntan otra vez esos dos trozos y el
/// equipo con fechas pasa a ser una sustitución. También se juntan los trozos que quedaron
/// separados cuando se borró la sustitución que los partió (está en la papelera).
pub fn repair_old_splits(conn: &Connection) -> AppResult<()> {
    #[derive(Clone)]
    struct Row {
        id: i64,
        vehicle: i64,
        driver: i64,
        helper: Option<i64>,
        notes: Option<String>,
        start: String,
        end: Option<String>,
    }
    let load = |conn: &Connection| -> AppResult<Vec<Row>> {
        let mut stmt = conn.prepare(
            "SELECT id, vehicle_id, driver_id, helper_id, notes, start_date, end_date FROM teams ORDER BY start_date",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Row {
                    id: r.get(0)?,
                    vehicle: r.get(1)?,
                    driver: r.get(2)?,
                    helper: r.get(3)?,
                    notes: r.get(4)?,
                    start: r.get(5)?,
                    end: r.get(6)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    };
    let shift = |date: &str, days: i64| -> AppResult<String> {
        Ok((parse_date(date, "fecha")? + Duration::days(days)).format(DATE_FMT).to_string())
    };

    // Equipos con fechas que pudieron partir a otros: los que hay y los de la papelera.
    let mut cuts: Vec<(Option<i64>, Row)> = load(conn)?.into_iter().filter(|r| r.end.is_some()).map(|r| (Some(r.id), r)).collect();
    {
        let mut stmt = conn.prepare("SELECT data FROM trash WHERE table_name = 'teams'")?;
        let saved = stmt.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        for data in saved {
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&data) else { continue };
            let (Some(vehicle), Some(driver), Some(start), Some(end)) = (
                v["vehicle_id"].as_i64(),
                v["driver_id"].as_i64(),
                v["start_date"].as_str(),
                v["end_date"].as_str(),
            ) else {
                continue;
            };
            let row = Row {
                id: -1,
                vehicle,
                driver,
                helper: v["helper_id"].as_i64(),
                notes: None,
                start: start.into(),
                end: Some(end.into()),
            };
            cuts.push((None, row));
        }
    }
    cuts.sort_by(|a, b| a.1.start.cmp(&b.1.start));

    for (live_id, cut) in cuts {
        let end = cut.end.clone().expect("solo equipos con fecha de fin");
        let (before, after) = (shift(&cut.start, -1)?, shift(&end, 1)?);
        let shares = |r: &Row| {
            r.vehicle == cut.vehicle
                || [r.driver].into_iter().chain(r.helper).any(|p| p == cut.driver || Some(p) == cut.helper)
        };
        let rows = load(conn)?;
        let mut merged = false;
        for head in rows.iter().filter(|r| r.id != cut.id && r.end.as_deref() == Some(before.as_str()) && shares(r)) {
            let tail = rows.iter().find(|r| {
                r.id != head.id
                    && r.id != cut.id
                    && r.start == after
                    && (r.vehicle, r.driver, r.helper, &r.notes) == (head.vehicle, head.driver, head.helper, &head.notes)
            });
            if let Some(tail) = tail {
                conn.execute("UPDATE teams SET end_date = ?1 WHERE id = ?2", params![tail.end, head.id])?;
                conn.execute("DELETE FROM teams WHERE id = ?1", [tail.id])?;
                merged = true;
            }
        }
        if merged {
            if let Some(id) = live_id {
                conn.execute("UPDATE teams SET kind = 'sustitucion' WHERE id = ?1", [id])?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};
    use crate::vehicles::{self, tests::sample as vehicle};

    fn input(v: i64, d: i64, h: Option<i64>, start: &str) -> TeamInput {
        TeamInput {
            vehicle_id: v,
            driver_id: d,
            helper_id: h,
            start_date: start.into(),
            end_date: None,
            notes: None,
            kind: None,
        }
    }

    fn cover(v: i64, d: i64, h: Option<i64>, start: &str, end: &str) -> TeamInput {
        TeamInput { end_date: Some(end.into()), ..input(v, d, h, start) }
    }

    #[test]
    fn change_of_team_closes_previous_and_detects_overlaps() {
        let conn = open_in_memory().unwrap();
        let v1 = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let v2 = vehicles::create(&conn, vehicle("2222BBB"), None).unwrap().id;
        let [a, b, c] = ["Ana", "Luis", "Marta"].map(|n| employees::create(&conn, employee(n)).unwrap().id);

        let t1 = create(&conn, input(v1, a, Some(b), "2026-01-01")).unwrap();
        assert_eq!(t1.kind, FIXED);
        // Luis pasa al otro camión: su equipo anterior se cierra el día antes.
        create(&conn, input(v2, b, Some(c), "2026-03-01")).unwrap();
        assert_eq!(get(&conn, t1.id).unwrap().end_date.as_deref(), Some("2026-02-28"));

        assert_eq!(of_vehicle_on(&conn, v1, "2026-02-15").unwrap().unwrap().driver_name, "Ana");
        assert!(of_vehicle_on(&conn, v1, "2026-03-15").unwrap().is_none());
        assert!(create(&conn, input(v1, a, Some(a), "2026-05-01")).is_err());
        // Una sustitución necesita fecha de fin.
        let mut open = input(v1, a, None, "2026-05-01");
        open.kind = Some(SUBSTITUTION.into());
        assert!(create(&conn, open).is_err());
    }

    #[test]
    fn a_substitution_goes_on_top_and_deleting_it_leaves_everything_as_it_was() {
        let conn = open_in_memory().unwrap();
        let [v1, v2, v3] = ["1111AAA", "2222BBB", "3333CCC"].map(|p| vehicles::create(&conn, vehicle(p), None).unwrap().id);
        let [ana, luis, marta, pedro, juan, rosa] =
            ["Ana", "Luis", "Marta", "Pedro", "Juan", "Rosa"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        let t1 = create(&conn, input(v1, ana, Some(luis), "2026-01-01")).unwrap();
        let t2 = create(&conn, input(v2, marta, Some(pedro), "2026-01-01")).unwrap();
        create(&conn, input(v3, juan, Some(rosa), "2026-01-01")).unwrap();

        // Del 14 al 28 de diciembre el 1111AAA lo llevan Marta y Rosa (prestadas de otros equipos).
        let s = create(&conn, cover(v1, marta, Some(rosa), "2026-12-14", "2026-12-28")).unwrap();
        assert_eq!(s.kind, SUBSTITUTION);
        // Los fijos no cambian.
        assert_eq!(get(&conn, t1.id).unwrap().end_date, None);
        assert_eq!(get(&conn, t2.id).unwrap().end_date, None);
        assert_eq!(list(&conn, true).unwrap().len(), 4);

        let driver = |v: i64, d: &str| of_vehicle_on(&conn, v, d).unwrap().map(|t| t.driver_name);
        assert_eq!(driver(v1, "2026-12-13").as_deref(), Some("Ana"));
        assert_eq!(driver(v1, "2026-12-20").as_deref(), Some("Marta"));
        assert_eq!(driver(v1, "2026-12-29").as_deref(), Some("Ana"));
        // Pedro y Juan siguen con su vehículo; Marta está prestada, así que no se sabe quién
        // conducía el 2222BBB; el 3333CCC va sin Rosa.
        assert_eq!(driver(v2, "2026-12-20"), None);
        let v3_day = of_vehicle_on(&conn, v3, "2026-12-20").unwrap().unwrap();
        assert_eq!((v3_day.driver_name.as_str(), v3_day.helper_id), ("Juan", None));
        let people = people_on(&conn, "2026-12-20").unwrap();
        assert_eq!(people[&marta].vehicle_id, v1);
        assert_eq!(people[&pedro].vehicle_id, v2);
        assert_eq!(people[&juan].vehicle_id, v3);
        // Ana y Luis se quedan sin vehículo esos días.
        assert!(!people.contains_key(&ana) && !people.contains_key(&luis));

        // Dos sustituciones no pueden coger lo mismo a la vez.
        assert!(create(&conn, cover(v2, pedro, Some(rosa), "2026-12-20", "2026-12-22")).is_err());

        // Acortarla, alargarla o cambiar a la gente es solo editarla.
        let mut longer = cover(v1, marta, Some(juan), "2026-12-10", "2027-01-06");
        update(&conn, s.id, longer.clone()).unwrap();
        assert_eq!(driver(v1, "2027-01-05").as_deref(), Some("Marta"));
        longer.end_date = None;
        assert!(update(&conn, s.id, longer).is_err());

        // Borrarla deja todo como estaba; «Deshacer» la recupera.
        let trash_id = delete(&conn, s.id).unwrap();
        assert_eq!(driver(v1, "2026-12-20").as_deref(), Some("Ana"));
        assert_eq!(list(&conn, true).unwrap().len(), 3);
        crate::trash::restore(&conn, trash_id).unwrap();
        assert_eq!(driver(v1, "2026-12-20").as_deref(), Some("Marta"));
    }

    #[test]
    fn a_new_fixed_team_also_closes_a_team_that_ends_later() {
        let conn = open_in_memory().unwrap();
        let v = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let [ana, luis, pedro] = ["Ana", "Luis", "Pedro"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        let t = create(&conn, input(v, ana, Some(luis), "2026-01-01")).unwrap();
        end(&conn, t.id, "2026-12-31").unwrap();
        create(&conn, input(v, pedro, Some(luis), "2026-07-01")).unwrap();
        assert_eq!(get(&conn, t.id).unwrap().end_date.as_deref(), Some("2026-06-30"));
    }

    #[test]
    fn retiring_ends_teams_and_drops_future_ones() {
        let conn = open_in_memory().unwrap();
        let [v1, v2] = ["1111AAA", "2222BBB"].map(|p| vehicles::create(&conn, vehicle(p), None).unwrap().id);
        let [ana, luis, pedro] = ["Ana", "Luis", "Pedro"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        let t = create(&conn, input(v1, ana, Some(luis), "2026-01-01")).unwrap();
        let future = create(&conn, cover(v2, pedro, Some(luis), "2026-12-14", "2026-12-20")).unwrap();
        employees::set_active(&conn, luis, false, Some("2026-12-01".into())).unwrap();
        assert_eq!(get(&conn, t.id).unwrap().end_date.as_deref(), Some("2026-12-01"));
        assert!(get(&conn, future.id).is_err(), "la sustitución futura va a la papelera");
        // Ya no se le puede poner en un equipo después de irse.
        assert!(create(&conn, input(v1, ana, Some(luis), "2026-12-15")).is_err());
    }

    #[test]
    fn a_substitute_on_holiday_is_not_allowed() {
        let conn = open_in_memory().unwrap();
        let v = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let [ana, marta] = ["Ana", "Marta"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        create(&conn, input(v, ana, None, "2026-01-01")).unwrap();
        crate::absences::create(
            &conn,
            crate::absences::AbsenceInput {
                employee_id: marta,
                kind: "vacaciones".into(),
                reason: None,
                start_date: "2026-08-12".into(),
                end_date: "2026-08-14".into(),
                notes: None,
            },
        )
        .unwrap();
        let err = create(&conn, cover(v, marta, None, "2026-08-10", "2026-08-20")).unwrap_err();
        assert!(err.to_string().contains("vacaciones"), "{err}");
    }

    #[test]
    fn old_split_teams_are_joined_again() {
        let conn = open_in_memory().unwrap();
        let [v1, v2] = ["1111AAA", "2222BBB"].map(|p| vehicles::create(&conn, vehicle(p), None).unwrap().id);
        let [ana, luis, marta, pedro] = ["Ana", "Luis", "Marta", "Pedro"].map(|n| employees::create(&conn, employee(n)).unwrap().id);
        // Como quedaban antes: dos sustituciones que partieron los equipos; la segunda se borró.
        let raw = |v: i64, d: i64, h: Option<i64>, s: &str, e: Option<&str>| {
            conn.execute(
                "INSERT INTO teams (vehicle_id, driver_id, helper_id, start_date, end_date) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![v, d, h, s, e],
            )
            .unwrap();
            conn.last_insert_rowid()
        };
        let head1 = raw(v1, ana, Some(luis), "2026-01-01", Some("2026-08-09"));
        let cut = raw(v1, marta, Some(luis), "2026-08-10", Some("2026-08-20"));
        raw(v1, ana, Some(luis), "2026-08-21", None);
        // Marta estaba prestada, así que el 2222BBB también se partió; luego otra sustitución
        // (que se borró después) lo volvió a partir del 1 al 5 de octubre.
        let head2 = raw(v2, marta, Some(pedro), "2026-01-01", Some("2026-08-09"));
        raw(v2, marta, Some(pedro), "2026-08-21", Some("2026-09-30"));
        raw(v2, marta, Some(pedro), "2026-10-06", None);
        let gone = raw(v2, pedro, None, "2026-10-01", Some("2026-10-05"));
        crate::trash::delete(&conn, "teams", gone, "borrada").unwrap();

        repair_old_splits(&conn).unwrap();
        let all = list(&conn, true).unwrap();
        assert_eq!(get(&conn, head1).unwrap().end_date, None);
        assert_eq!(get(&conn, cut).unwrap().kind, SUBSTITUTION);
        assert_eq!(get(&conn, head2).unwrap().end_date, None);
        assert_eq!(all.len(), 3, "{:?}", all.iter().map(|t| (t.plate.clone(), t.start_date.clone(), t.end_date.clone())).collect::<Vec<_>>());
    }
}
