//! Ausencias sin cubrir: quién falta (vacaciones, baja, permiso…) un día que le toca trabajar y
//! sigue puesto en un equipo o en un trabajo especial, porque nadie lo sustituye.
//!
//! Se mira día a día con las mismas reglas que [`teams::people_on`] (un trabajo especial manda
//! sobre una sustitución, y esta sobre el equipo fijo), y los días seguidos se juntan en tramos:
//!
//! - Sus días libres y los festivos no cuentan ni cortan el tramo (unas vacaciones de dos semanas
//!   son un tramo aunque haya un fin de semana en medio).
//! - Si una sustitución lo cubre solo unos días, quedan como hueco los demás.
//! - Si el sustituto también falta esos días, el hueco es suyo, en la sustitución.
//! - Si cambia de equipo a mitad de la ausencia, cada equipo tiene su tramo.
//! - Quien ya no está en la empresa no deja huecos.
//! - Si conductor y ayudante faltan a la vez (p. ej. se van juntos de vacaciones), no es un hueco: el vehículo se queda parado esos días a propósito, y sale aparte en [`Parked`].

use std::collections::{BTreeMap, BTreeSet, HashMap};

use chrono::{Duration, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;

use crate::absences;
use crate::calendar::{Calendar, WORKING};
use crate::employees;
use crate::error::AppResult;
use crate::special_jobs::{self, SpecialJob};
use crate::teams::{self, Team};
use crate::util::DATE_FMT;

/// Hasta dónde se buscan huecos: lo que se planifica con tiempo, como las vacaciones de verano.
pub const MAX_DAYS: i64 = 400;

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct FreePerson {
    pub id: i64,
    pub name: String,
    #[ts(type = "\"conductor\" | \"ayudante\" | \"oficina\" | \"otro\"")]
    pub role: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Gap {
    pub employee_id: i64,
    pub employee_name: String,
    /// Qué hace en el equipo: conductor o ayudante; «trabajo» si es en un trabajo especial.
    #[ts(type = "\"conductor\" | \"ayudante\" | \"trabajo\"")]
    pub role: String,
    pub absence_id: i64,
    #[ts(type = "\"vacaciones\" | \"asuntos_propios\" | \"permiso\" | \"baja\" | \"nacimiento\" | \"no_retribuido\" | \"otro\"")]
    pub absence_kind: String,
    pub absence_reason: Option<String>,
    /// El equipo (fijo o sustitución) en el que falta.
    pub team_id: Option<i64>,
    #[ts(type = "\"fijo\" | \"sustitucion\" | null")]
    pub team_kind: Option<String>,
    /// O el trabajo especial en el que falta.
    pub job_id: Option<i64>,
    pub job_name: Option<String>,
    pub vehicle_id: Option<i64>,
    pub plate: Option<String>,
    /// El compañero de equipo esos días, para proponerlo en la sustitución.
    pub partner_id: Option<i64>,
    pub partner_name: Option<String>,
    pub start_date: String,
    pub end_date: String,
    /// Días de trabajo sin cubrir en el tramo.
    pub days: i64,
    /// Conductores y ayudantes que esos días están libres: sin ausencia, sin equipo y sin trabajo.
    pub available: Vec<FreePerson>,
}

/// Un vehículo parado unos días porque todo su equipo falta a la vez.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Parked {
    pub team_id: i64,
    #[ts(type = "\"fijo\" | \"sustitucion\"")]
    pub team_kind: String,
    pub vehicle_id: i64,
    pub plate: String,
    pub people: Vec<String>,
    pub start_date: String,
    pub end_date: String,
    /// Días de trabajo que se queda parado.
    pub days: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    pub gaps: Vec<Gap>,
    pub parked: Vec<Parked>,
}

#[derive(PartialEq, Eq, Hash, Clone, Copy)]
enum Place {
    Team(i64),
    Job(i64),
}

/// Lo que se calcula una vez por día y se usa para todas las ausencias.
struct DayInfo {
    people: HashMap<i64, Team>,
    jobs: Vec<SpecialJob>,
}

fn job_has(job: &SpecialJob, id: i64) -> bool {
    job.people.iter().any(|p| p.employee_id == id) || job.vehicles.iter().any(|v| v.driver_id == Some(id))
}

fn day_info<'a>(conn: &Connection, days: &'a mut HashMap<NaiveDate, DayInfo>, d: NaiveDate) -> AppResult<&'a DayInfo> {
    if let std::collections::hash_map::Entry::Vacant(e) = days.entry(d) {
        let date = d.format(DATE_FMT).to_string();
        e.insert(DayInfo { people: teams::people_on(conn, &date)?, jobs: special_jobs::on_date(conn, &date)? });
    }
    Ok(&days[&d])
}

/// Dónde le tocaba estar a alguien un día.
struct Slot {
    place: Place,
    role: &'static str,
    team: Option<Team>,
    job: Option<(i64, String)>,
    vehicle: Option<(i64, String)>,
    partner: Option<(i64, String)>,
}

/// Primero un trabajo especial; si no, su equipo (con las sustituciones ya aplicadas), salvo que el
/// vehículo de ese equipo esté ese día en un trabajo especial: entonces ese equipo no sale.
/// None si ese día no le tocaba estar en ningún sitio (o una sustitución ya lo ha sacado).
fn slot_of(info: &DayInfo, id: i64) -> Option<Slot> {
    if let Some(job) = info.jobs.iter().find(|j| job_has(j, id)) {
        let vehicle = job.vehicles.iter().find(|v| v.driver_id == Some(id)).or(job.vehicles.first());
        return Some(Slot {
            place: Place::Job(job.id),
            role: "trabajo",
            team: None,
            job: Some((job.id, job.name.clone())),
            vehicle: vehicle.map(|v| (v.vehicle_id, v.plate.clone())),
            partner: None,
        });
    }
    let t = info.people.get(&id)?;
    if info.jobs.iter().any(|j| j.vehicles.iter().any(|v| v.vehicle_id == t.vehicle_id)) {
        return None;
    }
    let driver = t.driver_id == id;
    Some(Slot {
        place: Place::Team(t.id),
        role: if driver { "conductor" } else { "ayudante" },
        team: Some(t.clone()),
        job: None,
        vehicle: Some((t.vehicle_id, t.plate.clone())),
        partner: if driver { t.helper_id.zip(t.helper_name.clone()) } else { Some((t.driver_id, t.driver_name.clone())) },
    })
}

/// Ausencias sin cubrir entre dos fechas (como mucho [`MAX_DAYS`] días), por orden de fecha.
pub fn gaps(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<Vec<Gap>> {
    Ok(check(conn, from, to)?.gaps)
}

/// Ausencias sin cubrir y vehículos parados entre dos fechas (como mucho [`MAX_DAYS`] días).
pub fn check(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<Coverage> {
    let empty = Coverage { gaps: Vec::new(), parked: Vec::new() };
    let to = to.min(from + Duration::days(MAX_DAYS));
    if to < from {
        return Ok(empty);
    }
    let iso = |d: NaiveDate| d.format(DATE_FMT).to_string();
    let absences = absences::list(conn, &iso(from), &iso(to))?;
    if absences.is_empty() {
        return Ok(empty);
    }
    let away = |id: i64, d: NaiveDate| {
        let day = iso(d);
        absences.iter().any(|a| a.employee_id == id && a.start_date <= day && a.end_date >= day)
    };
    let staff: HashMap<i64, employees::Employee> = employees::all(conn, true)?.into_iter().map(|e| (e.id, e)).collect();
    let calendar = Calendar::load(conn, from, to)?;
    let mut days: HashMap<NaiveDate, DayInfo> = HashMap::new();
    let works = |e: &employees::Employee, d: NaiveDate| {
        calendar.count(&e.work_days, d, d, WORKING).working == 1
            && e.deactivated_on.as_deref().is_none_or(|off| iso(d).as_str() < off)
    };

    let mut out: Vec<Gap> = Vec::new();
    // Días que cada equipo se queda parado porque faltan todos.
    let mut parked: BTreeMap<i64, (Team, BTreeSet<NaiveDate>)> = BTreeMap::new();
    for a in &absences {
        let Some(who) = staff.get(&a.employee_id) else { continue };
        // El tramo abierto de esta ausencia: dónde falta, con qué papel y su posición en `out`.
        let mut open: Option<(Place, &'static str, usize)> = None;
        let start = NaiveDate::parse_from_str(&a.start_date, DATE_FMT).unwrap_or(from).max(from);
        let end = NaiveDate::parse_from_str(&a.end_date, DATE_FMT).unwrap_or(to).min(to);
        let mut d = start;
        while d <= end {
            if !works(who, d) {
                d += Duration::days(1);
                continue;
            }
            let info = day_info(conn, &mut days, d)?;
            let Some(slot) = slot_of(info, who.id) else {
                // Cubierto ese día: se cierra el tramo.
                open = None;
                d += Duration::days(1);
                continue;
            };
            if let Some(t) = slot.team.as_ref() {
                // Conductor y ayudante faltan a la vez (p. ej. de vacaciones juntos): el vehículo se queda
                // parado a propósito. Si el equipo es de una sola persona, no se sabe: sigue siendo hueco.
                if t.helper_id.is_some_and(|h| away(h, d)) && away(t.driver_id, d) {
                    parked.entry(t.id).or_insert_with(|| (t.clone(), BTreeSet::new())).1.insert(d);
                    open = None;
                    d += Duration::days(1);
                    continue;
                }
            }
            match open {
                Some((place, role, i)) if place == slot.place && role == slot.role => {
                    out[i].end_date = iso(d);
                    out[i].days += 1;
                }
                _ => {
                    out.push(Gap {
                        employee_id: who.id,
                        employee_name: who.name.clone(),
                        role: slot.role.into(),
                        absence_id: a.id,
                        absence_kind: a.kind.clone(),
                        absence_reason: a.reason.clone(),
                        team_id: slot.team.as_ref().map(|t| t.id),
                        team_kind: slot.team.as_ref().map(|t| t.kind.clone()),
                        job_id: slot.job.as_ref().map(|j| j.0),
                        job_name: slot.job.map(|j| j.1),
                        vehicle_id: slot.vehicle.as_ref().map(|v| v.0),
                        plate: slot.vehicle.map(|v| v.1),
                        partner_id: slot.partner.as_ref().map(|p| p.0),
                        partner_name: slot.partner.map(|p| p.1),
                        start_date: iso(d),
                        end_date: iso(d),
                        days: 1,
                        available: Vec::new(),
                    });
                    open = Some((slot.place, slot.role, out.len() - 1));
                }
            }
            d += Duration::days(1);
        }
    }

    // Quién está libre en cada tramo: conductores y ayudantes que trabajan esos días y no tienen
    // ausencia, ni equipo, ni trabajo especial en ninguno de ellos.
    for g in &mut out {
        let (start, end) = (
            NaiveDate::parse_from_str(&g.start_date, DATE_FMT).unwrap_or(from),
            NaiveDate::parse_from_str(&g.end_date, DATE_FMT).unwrap_or(to),
        );
        let mut free: Vec<FreePerson> = Vec::new();
        let mut candidates: Vec<&employees::Employee> = staff
            .values()
            .filter(|e| e.active && e.id != g.employee_id && (e.role == "conductor" || e.role == "ayudante"))
            // Para conducir hace falta un conductor; de ayudante vale cualquiera de los dos.
            .filter(|e| g.role != "conductor" || e.role == "conductor" || e.professional_driver)
            .collect();
        candidates.sort_by(|a, b| a.name.cmp(&b.name));
        'people: for e in candidates {
            if absences.iter().any(|a| a.employee_id == e.id && a.start_date <= g.end_date && a.end_date >= g.start_date) {
                continue;
            }
            let mut d = start;
            while d <= end {
                if works(e, d) {
                    let info = day_info(conn, &mut days, d)?;
                    if info.people.contains_key(&e.id) || info.jobs.iter().any(|j| job_has(j, e.id)) {
                        continue 'people;
                    }
                }
                d += Duration::days(1);
            }
            free.push(FreePerson { id: e.id, name: e.name.clone(), role: e.role.clone() });
        }
        g.available = free;
    }
    out.sort_by(|a, b| (&a.start_date, &a.plate, &a.employee_name).cmp(&(&b.start_date, &b.plate, &b.employee_name)));

    // Los días parados de cada equipo, en tramos: dos días van en el mismo tramo si entre ellos
    // no hay ningún día en que trabaje alguien del equipo (un fin de semana no lo corta).
    let mut stops: Vec<Parked> = Vec::new();
    for (t, dates) in parked.into_values() {
        let members: Vec<&employees::Employee> =
            std::iter::once(t.driver_id).chain(t.helper_id).filter_map(|m| staff.get(&m)).collect();
        let mut current: Option<Parked> = None;
        for d in dates {
            let joins = |p: &Parked| {
                let last = NaiveDate::parse_from_str(&p.end_date, DATE_FMT).unwrap_or(d);
                (1..(d - last).num_days()).map(|i| last + Duration::days(i)).all(|x| members.iter().all(|e| !works(e, x)))
            };
            if let Some(p) = current.as_mut().filter(|p| joins(p)) {
                p.end_date = iso(d);
                p.days += 1;
                continue;
            }
            stops.extend(current.take());
            current = Some(Parked {
                team_id: t.id,
                team_kind: t.kind.clone(),
                vehicle_id: t.vehicle_id,
                plate: t.plate.clone(),
                people: std::iter::once(t.driver_name.clone()).chain(t.helper_name.clone()).collect(),
                start_date: iso(d),
                end_date: iso(d),
                days: 1,
            });
        }
        stops.extend(current);
    }
    stops.sort_by(|a, b| (&a.start_date, &a.plate).cmp(&(&b.start_date, &b.plate)));
    Ok(Coverage { gaps: out, parked: stops })
}

// --- Cómo sale cada vehículo cada día -------------------------------------------------------

/// Una plaza (conductor o ayudante) de un vehículo un día.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Seat {
    pub employee_id: i64,
    pub name: String,
    /// Por qué no está, si no está: «ausente» (vacaciones, baja…), «en_otro» (va en otro vehículo o
    /// en un trabajo especial) o «libra» (ese día no le toca trabajar).
    #[ts(type = "\"ausente\" | \"en_otro\" | \"libra\" | null")]
    pub missing: Option<String>,
    /// El detalle: la clase de ausencia, o la matrícula o el trabajo donde está.
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VehicleDay {
    pub vehicle_id: i64,
    pub plate: String,
    /// completo, sin_ayudante, sin_conductor, parado (no va nadie), descanso (a nadie de su equipo
    /// le toca trabajar), trabajo (está en un trabajo especial) o sin_equipo.
    #[ts(type = "\"completo\" | \"sin_ayudante\" | \"sin_conductor\" | \"parado\" | \"descanso\" | \"trabajo\" | \"sin_equipo\"")]
    pub status: String,
    /// «fijo» o «sustitucion»: de dónde sale el equipo de ese día.
    #[ts(type = "\"fijo\" | \"sustitucion\" | null")]
    pub team_kind: Option<String>,
    pub team_id: Option<i64>,
    pub driver: Option<Seat>,
    pub helper: Option<Seat>,
    pub job_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DayPlan {
    pub date: String,
    /// Si a alguien de la plantilla le toca trabajar ese día (si no, es festivo o fin de semana).
    pub working: bool,
    pub vehicles: Vec<VehicleDay>,
    /// Conductores y ayudantes que trabajan ese día, sin ausencia, sin equipo y sin trabajo.
    pub free: Vec<FreePerson>,
}

/// Cómo sale cada vehículo cada día entre dos fechas (como mucho [`MAX_DAYS`] días): quién va, quién
/// falta y por qué. Tiene en cuenta las ausencias y también lo que se mueve para cubrirlas: si alguien
/// va en una sustitución, su vehículo de siempre se queda sin él.
pub fn plan(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<Vec<DayPlan>> {
    let to = to.min(from + Duration::days(MAX_DAYS));
    let iso = |d: NaiveDate| d.format(DATE_FMT).to_string();
    if to < from {
        return Ok(Vec::new());
    }
    let absences = absences::list(conn, &iso(from), &iso(to))?;
    let mut staff: Vec<employees::Employee> = employees::all(conn, true)?;
    staff.sort_by(|a, b| a.name.cmp(&b.name));
    let by_id: HashMap<i64, &employees::Employee> = staff.iter().map(|e| (e.id, e)).collect();
    let calendar = Calendar::load(conn, from, to)?;
    let vehicles: Vec<(i64, String, Option<String>)> = {
        let mut stmt = conn.prepare("SELECT id, plate, deactivated_on FROM vehicles ORDER BY plate")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };

    let mut out = Vec::new();
    let mut d = from;
    while d <= to {
        let day = iso(d);
        let works = |e: &employees::Employee| {
            calendar.count(&e.work_days, d, d, WORKING).working == 1 && e.deactivated_on.as_deref().is_none_or(|off| day.as_str() < off)
        };
        let absence = |id: i64| absences.iter().find(|a| a.employee_id == id && a.start_date <= day && a.end_date >= day);
        let (fixed, substitutions) = teams::rows_of_day(conn, &day)?;
        let jobs = special_jobs::on_date(conn, &day)?;

        // Dónde está alguien que no va en este vehículo: en una sustitución o en un trabajo especial.
        let elsewhere = |id: i64, vehicle_id: i64| -> Option<String> {
            if let Some(j) = jobs.iter().find(|j| job_has(j, id)) {
                return Some(format!("«{}»", j.name));
            }
            substitutions
                .iter()
                .find(|s| s.vehicle_id != vehicle_id && (s.driver_id == id || s.helper_id == Some(id)))
                .map(|s| s.plate.clone())
        };
        let seat = |id: i64, name: &str, vehicle_id: i64| {
            // Si ese día no le toca trabajar, eso manda: da igual que esté de vacaciones o apuntado en otro sitio.
            let (missing, detail) = if !by_id.get(&id).is_some_and(|e| works(e)) {
                (Some("libra"), None)
            } else if let Some(a) = absence(id) {
                (Some("ausente"), Some(absences::kind_label(&a.kind).to_lowercase()))
            } else if let Some(place) = elsewhere(id, vehicle_id) {
                (Some("en_otro"), Some(place))
            } else {
                (None, None)
            };
            Seat { employee_id: id, name: name.to_string(), missing: missing.map(Into::into), detail }
        };

        let mut rows = Vec::new();
        for (vehicle_id, plate, off) in &vehicles {
            if off.as_deref().is_some_and(|off| off <= day.as_str()) {
                continue;
            }
            if let Some(job) = jobs.iter().find(|j| j.vehicles.iter().any(|v| v.vehicle_id == *vehicle_id)) {
                let v = job.vehicles.iter().find(|v| v.vehicle_id == *vehicle_id);
                let driver = v.and_then(|v| v.driver_id.zip(v.driver_name.clone())).map(|(id, name)| Seat {
                    employee_id: id,
                    name,
                    missing: absence(id).map(|_| "ausente".into()),
                    detail: absence(id).map(|a| absences::kind_label(&a.kind).to_lowercase()),
                });
                rows.push(VehicleDay {
                    vehicle_id: *vehicle_id,
                    plate: plate.clone(),
                    status: "trabajo".into(),
                    team_kind: None,
                    team_id: None,
                    driver,
                    helper: None,
                    job_name: Some(job.name.clone()),
                });
                continue;
            }
            let team = substitutions.iter().find(|s| s.vehicle_id == *vehicle_id).or_else(|| fixed.iter().find(|t| t.vehicle_id == *vehicle_id));
            let Some(t) = team else {
                rows.push(VehicleDay {
                    vehicle_id: *vehicle_id,
                    plate: plate.clone(),
                    status: "sin_equipo".into(),
                    team_kind: None,
                    team_id: None,
                    driver: None,
                    helper: None,
                    job_name: None,
                });
                continue;
            };
            let driver = seat(t.driver_id, &t.driver_name, *vehicle_id);
            let helper = t.helper_id.zip(t.helper_name.as_deref()).map(|(id, name)| seat(id, name, *vehicle_id));
            let is = |s: &Seat, why: &str| s.missing.as_deref() == Some(why);
            // Si el conductor libra ese día (p. ej. el sábado), el vehículo descansa con él, aunque su
            // ayudante trabaje: es lo de cada semana, no algo que haya que cubrir.
            let rests = is(&driver, "libra");
            let status = if rests {
                "descanso"
            } else {
                match (driver.missing.is_none(), helper.as_ref().map(|h| h.missing.is_none())) {
                    (true, None | Some(true)) => "completo",
                    (true, Some(false)) => "sin_ayudante",
                    (false, Some(true)) => "sin_conductor",
                    (false, _) => "parado",
                }
            };
            rows.push(VehicleDay {
                vehicle_id: *vehicle_id,
                plate: plate.clone(),
                status: status.into(),
                team_kind: Some(t.kind.clone()),
                team_id: Some(t.id),
                driver: Some(driver),
                helper,
                job_name: None,
            });
        }

        let people = teams::people_on(conn, &day)?;
        let free = staff
            .iter()
            .filter(|e| e.active && (e.role == "conductor" || e.role == "ayudante") && works(e) && absence(e.id).is_none())
            .filter(|e| !people.contains_key(&e.id) && !jobs.iter().any(|j| job_has(j, e.id)))
            .map(|e| FreePerson { id: e.id, name: e.name.clone(), role: e.role.clone() })
            .collect();
        out.push(DayPlan { date: day.clone(), working: staff.iter().any(|e| e.active && works(e)), vehicles: rows, free });
        d += Duration::days(1);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::absences::AbsenceInput;
    use crate::calendar::tests::add_usual;
    use crate::db::open_in_memory;
    use crate::employees::tests::sample as employee;
    use crate::special_jobs::{JobVehicleInput, SpecialJobInput};
    use crate::teams::TeamInput;
    use crate::vehicles::{self, tests::sample as vehicle};

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, DATE_FMT).unwrap()
    }

    fn person(conn: &Connection, name: &str, role: &str) -> i64 {
        let mut e = employee(name);
        e.role = role.into();
        employees::create(conn, e).unwrap().id
    }

    fn team(conn: &Connection, v: i64, driver: i64, helper: Option<i64>, start: &str, end: Option<&str>) {
        teams::create(
            conn,
            TeamInput {
                vehicle_id: v,
                driver_id: driver,
                helper_id: helper,
                start_date: start.into(),
                end_date: end.map(Into::into),
                notes: None,
                kind: Some(if end.is_some() { "sustitucion" } else { "fijo" }.into()),
            },
        )
        .unwrap();
    }

    fn absent(conn: &Connection, who: i64, kind: &str, start: &str, end: &str) {
        absences::create(
            conn,
            AbsenceInput { employee_id: who, kind: kind.into(), start_date: start.into(), end_date: end.into(), notes: None, reason: None },
        )
        .unwrap();
    }

    /// (quién, papel, desde, hasta, días)
    fn summary(found: &[Gap]) -> Vec<(String, String, String, String, i64)> {
        found.iter()
            .map(|g| (g.employee_name.clone(), g.role.clone(), g.start_date.clone(), g.end_date.clone(), g.days))
            .collect()
    }

    #[test]
    fn finds_what_nobody_covers_day_by_day() {
        let conn = open_in_memory().unwrap();
        add_usual(&conn, 2026);
        let v1 = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let v2 = vehicles::create(&conn, vehicle("2222BBB"), None).unwrap().id;
        let ana = person(&conn, "Ana", "conductor");
        let luis = person(&conn, "Luis", "ayudante");
        let marta = person(&conn, "Marta", "conductor");
        let pedro = person(&conn, "Pedro", "conductor");
        person(&conn, "Olga", "oficina");
        team(&conn, v1, ana, Some(luis), "2026-01-01", None);

        // Dos semanas de vacaciones sin sustituto: un solo tramo, sin contar el fin de semana.
        absent(&conn, ana, "vacaciones", "2026-07-06", "2026-07-17");
        let found = gaps(&conn, d("2026-07-01"), d("2026-07-31")).unwrap();
        assert_eq!(summary(&found), vec![("Ana".into(), "conductor".into(), "2026-07-06".into(), "2026-07-17".into(), 10)]);
        let g = &found[0];
        assert_eq!((g.plate.as_deref(), g.partner_name.as_deref(), g.team_kind.as_deref()), (Some("1111AAA"), Some("Luis"), Some("fijo")));
        // Para conducir solo se proponen conductores libres (ni el ayudante ni la de oficina).
        let free: Vec<&str> = g.available.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(free, ["Marta", "Pedro"]);

        // Marta la sustituye la primera semana: queda la segunda. Y si Marta coge un día de asuntos
        // propios esa semana, ese día el hueco es suyo, en la sustitución.
        team(&conn, v1, marta, Some(luis), "2026-07-06", Some("2026-07-10"));
        absent(&conn, marta, "asuntos_propios", "2026-07-08", "2026-07-08");
        let found = gaps(&conn, d("2026-07-01"), d("2026-07-31")).unwrap();
        assert_eq!(
            summary(&found),
            vec![
                ("Marta".into(), "conductor".into(), "2026-07-08".into(), "2026-07-08".into(), 1),
                ("Ana".into(), "conductor".into(), "2026-07-13".into(), "2026-07-17".into(), 5),
            ]
        );
        assert_eq!(found[0].team_kind.as_deref(), Some("sustitucion"));
        // Marta está en la sustitución la semana del hueco de Ana, pero no la segunda: libre.
        assert!(found[1].available.iter().any(|p| p.id == marta));

        // El ayudante de baja: hueco de ayudante, con Ana de compañera; para ayudante vale cualquiera.
        absent(&conn, luis, "baja", "2026-09-07", "2026-09-08");
        let found = gaps(&conn, d("2026-09-01"), d("2026-09-30")).unwrap();
        assert_eq!(summary(&found), vec![("Luis".into(), "ayudante".into(), "2026-09-07".into(), "2026-09-08".into(), 2)]);
        assert_eq!(found[0].partner_id, Some(ana));
        assert!(found[0].available.iter().any(|p| p.id == pedro));

        // Un festivo en medio (lunes 12 de octubre) no es hueco ni corta el tramo.
        absent(&conn, ana, "permiso", "2026-10-09", "2026-10-13");
        let found = gaps(&conn, d("2026-10-01"), d("2026-10-31")).unwrap();
        assert_eq!(summary(&found), vec![("Ana".into(), "conductor".into(), "2026-10-09".into(), "2026-10-13".into(), 2)]);

        // En un trabajo especial: falta en el trabajo, no en el equipo (ese día el vehículo no sale
        // con su equipo). Y quien no tiene equipo ni trabajo no deja hueco.
        special_jobs::create(
            &conn,
            SpecialJobInput {
                name: "Mudanza".into(),
                start_date: "2026-11-02".into(),
                end_date: "2026-11-03".into(),
                vehicles: vec![JobVehicleInput { vehicle_id: v2, driver_id: Some(ana) }],
                people: vec![ana],
                notes: None,
            },
        )
        .unwrap();
        absent(&conn, ana, "baja", "2026-11-03", "2026-11-04");
        absent(&conn, pedro, "vacaciones", "2026-11-02", "2026-11-06");
        let found = gaps(&conn, d("2026-11-01"), d("2026-11-30")).unwrap();
        assert_eq!(
            summary(&found),
            vec![
                ("Ana".into(), "trabajo".into(), "2026-11-03".into(), "2026-11-03".into(), 1),
                ("Ana".into(), "conductor".into(), "2026-11-04".into(), "2026-11-04".into(), 1),
            ]
        );
        assert_eq!((found[0].job_name.as_deref(), found[0].plate.as_deref()), (Some("Mudanza"), Some("2222BBB")));

        // Quien deja la empresa no deja huecos desde ese día.
        employees::set_active(&conn, luis, false, Some("2026-12-01".into())).unwrap();
        absent(&conn, luis, "vacaciones", "2026-11-30", "2026-12-04");
        let found = gaps(&conn, d("2026-11-25"), d("2026-12-31")).unwrap();
        assert!(found.iter().all(|g| g.employee_id != luis || g.end_date.as_str() < "2026-12-01"), "{:?}", summary(&found));
    }

    #[test]
    fn a_whole_team_away_parks_the_vehicle() {
        let conn = open_in_memory().unwrap();
        add_usual(&conn, 2026);
        let v1 = vehicles::create(&conn, vehicle("1111AAA"), None).unwrap().id;
        let ana = person(&conn, "Ana", "conductor");
        let luis = person(&conn, "Luis", "ayudante");
        team(&conn, v1, ana, Some(luis), "2026-01-01", None);

        // Se van juntos de vacaciones dos semanas: no hay hueco, el vehículo se queda parado (un solo
        // tramo, sin cortar por el fin de semana).
        absent(&conn, ana, "vacaciones", "2026-08-03", "2026-08-14");
        absent(&conn, luis, "vacaciones", "2026-08-03", "2026-08-14");
        let c = check(&conn, d("2026-08-01"), d("2026-08-31")).unwrap();
        assert!(c.gaps.is_empty(), "{:?}", summary(&c.gaps));
        assert_eq!(c.parked.len(), 1);
        let p = &c.parked[0];
        assert_eq!((p.plate.as_str(), p.start_date.as_str(), p.end_date.as_str(), p.days), ("1111AAA", "2026-08-03", "2026-08-14", 10));
        assert_eq!(p.people, ["Ana", "Luis"]);

        // Si Luis vuelve antes, esos días Ana sigue fuera y Luis se queda sin conductor: eso sí es hueco.
        absent(&conn, ana, "vacaciones", "2026-09-07", "2026-09-11");
        absent(&conn, luis, "vacaciones", "2026-09-07", "2026-09-08");
        let c = check(&conn, d("2026-09-01"), d("2026-09-30")).unwrap();
        assert_eq!(summary(&c.gaps), vec![("Ana".into(), "conductor".into(), "2026-09-09".into(), "2026-09-11".into(), 3)]);
        assert_eq!((c.parked[0].start_date.as_str(), c.parked[0].end_date.as_str()), ("2026-09-07", "2026-09-08"));
    }

    #[test]
    fn plan_shows_what_moving_people_leaves_behind() {
        let conn = open_in_memory().unwrap();
        add_usual(&conn, 2026);
        let [v1, v2, v3, v4] = ["1188LDS", "2215KZP", "4821LKM", "9034LTR"].map(|p| vehicles::create(&conn, vehicle(p), None).unwrap().id);
        let pablo = person(&conn, "Pablo", "conductor");
        let david = person(&conn, "David", "conductor");
        let oscar = person(&conn, "Óscar", "ayudante");
        let antonio = person(&conn, "Antonio", "conductor");
        let ivan = person(&conn, "Iván", "ayudante");
        let javier = person(&conn, "Javier", "conductor");
        let ruben = person(&conn, "Rubén", "ayudante");
        team(&conn, v1, pablo, None, "2026-01-01", None);
        team(&conn, v2, david, Some(oscar), "2026-01-01", None);
        team(&conn, v3, antonio, Some(ivan), "2026-01-01", None);
        team(&conn, v4, javier, Some(ruben), "2026-01-01", None);
        // David de vacaciones: Pablo lleva su furgoneta. Javier libra un día: Iván conduce la suya.
        absent(&conn, david, "vacaciones", "2026-12-21", "2026-12-23");
        team(&conn, v2, pablo, Some(oscar), "2026-12-21", Some("2026-12-23"));
        absent(&conn, javier, "asuntos_propios", "2026-12-22", "2026-12-22");
        team(&conn, v4, ivan, Some(ruben), "2026-12-22", Some("2026-12-22"));

        let days = plan(&conn, d("2026-12-21"), d("2026-12-22")).unwrap();
        let status = |days: &[DayPlan], i: usize, plate: &str| {
            let v = days[i].vehicles.iter().find(|v| v.plate == plate).unwrap();
            (v.status.clone(), v.driver.as_ref().and_then(|s| s.detail.clone()), v.helper.as_ref().and_then(|s| s.detail.clone()))
        };
        // Lunes: 2215KZP sale completo con la sustitución; 1188LDS se queda parado porque Pablo está en 2215KZP.
        assert_eq!(status(&days, 0, "2215KZP"), ("completo".into(), None, None));
        assert_eq!(status(&days, 0, "1188LDS"), ("parado".into(), Some("2215KZP".into()), None));
        assert_eq!(status(&days, 0, "4821LKM").0, "completo");
        // Martes: además, 4821LKM sin ayudante porque Iván conduce 9034LTR.
        assert_eq!(status(&days, 1, "4821LKM"), ("sin_ayudante".into(), None, Some("9034LTR".into())));
        assert_eq!(status(&days, 1, "9034LTR").0, "completo");
        assert!(days[1].free.is_empty());

        // Sin sustitución, la ausencia se ve en su vehículo; y el sábado su equipo descansa.
        absent(&conn, ruben, "baja", "2026-12-28", "2026-12-28");
        let days = plan(&conn, d("2026-12-26"), d("2026-12-28")).unwrap();
        assert!(!days[0].working);
        assert_eq!(status(&days, 0, "9034LTR").0, "descanso");
        assert_eq!(status(&days, 2, "9034LTR"), ("sin_ayudante".into(), None, Some("baja".into())));
    }
}
