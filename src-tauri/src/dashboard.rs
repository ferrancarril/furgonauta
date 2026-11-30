use chrono::{Duration, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;

use crate::absences;
use crate::employees;
use crate::error::AppResult;
use crate::fuel;
use crate::odometer;
use crate::teams;
use crate::util::{fmt_date, fmt_thousands, parse_date, DATE_FMT};
use crate::vehicles;

/// Días de antelación con los que se avisa de un vencimiento.
const WARN_DAYS: i64 = 30;
/// Días de antelación para avisar de ausencias que dejan un equipo incompleto.
const ABSENCE_WARN_DAYS: i64 = 7;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    /// "danger" (vencido / excedido) o "warning" (próximo).
    pub severity: &'static str,
    /// Matrícula o nombre del trabajador.
    pub subject: String,
    pub vehicle_id: Option<i64>,
    pub employee_id: Option<i64>,
    pub message: String,
    pub due_date: Option<String>,
    /// Días hasta el vencimiento (negativo si ya pasó). Sirve para ordenar.
    pub days: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleKm {
    pub vehicle_id: i64,
    pub plate: String,
    pub km: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dashboard {
    pub today: String,
    pub active_vehicles: usize,
    pub km_this_month: i64,
    /// Cuotas mensuales + seguros prorrateados de los vehículos activos.
    pub monthly_fixed_cost_cents: i64,
    pub readings_today: usize,
    pub fuel_this_month_cents: i64,
    pub expenses_this_month_cents: i64,
    /// Efectivo entregado a trabajadores aún sin justificar con tickets.
    pub cash_pending_cents: i64,
    pub cash_pending_people: usize,
    pub active_employees: usize,
    /// Nombres de quienes faltan hoy (vacaciones, baja…).
    pub absent_today: Vec<String>,
    pub alerts: Vec<Alert>,
    pub km_by_vehicle: Vec<VehicleKm>,
}

/// Aviso de vencimiento si la fecha ha pasado o cae dentro de `WARN_DAYS`.
fn due_alert(
    subject: &str,
    vehicle_id: Option<i64>,
    employee_id: Option<i64>,
    label: &str,
    due: &Option<String>,
    now: NaiveDate,
) -> Option<Alert> {
    let due = due.as_ref()?;
    let date = parse_date(due, label).ok()?;
    let days = (date - now).num_days();
    let (severity, message) = match days {
        d if d < 0 => ("danger", format!("{label}: vencido hace {} días", -d)),
        0 => ("danger", format!("{label}: vence hoy")),
        1 => ("warning", format!("{label}: vence mañana")),
        d if d <= WARN_DAYS => ("warning", format!("{label}: vence en {d} días")),
        _ => return None,
    };
    Some(Alert {
        severity,
        subject: subject.to_string(),
        vehicle_id,
        employee_id,
        message,
        due_date: Some(due.clone()),
        days: Some(days),
    })
}

pub fn build(conn: &Connection, now: NaiveDate) -> AppResult<Dashboard> {
    let items = vehicles::list(conn, false)?;
    let today_iso = now.format(DATE_FMT).to_string();

    let mut alerts = Vec::new();
    let mut km_by_vehicle = Vec::new();
    let mut monthly_fixed_cost_cents = 0;
    let mut readings_today = 0;

    for item in &items {
        let v = &item.vehicle;
        monthly_fixed_cost_cents +=
            v.monthly_cost_cents.unwrap_or(0) + v.insurance_annual_cents.unwrap_or(0) / 12;
        if item.last_reading_date.as_deref() == Some(today_iso.as_str()) {
            readings_today += 1;
        }
        km_by_vehicle.push(VehicleKm { vehicle_id: v.id, plate: v.plate.clone(), km: item.km_this_month });

        let contract_label = match v.ownership.as_str() {
            "renting" => "Fin del renting",
            "leasing" => "Fin del leasing",
            _ => "Fin de contrato",
        };
        let id = Some(v.id);
        alerts.extend(
            [
                due_alert(&v.plate, id, None, "ITV", &v.itv_due, now),
                due_alert(&v.plate, id, None, "Seguro", &v.insurance_due, now),
                due_alert(&v.plate, id, None, "Revisión del tacógrafo", &v.tachograph_due, now),
                due_alert(&v.plate, id, None, contract_label, &v.contract_end, now),
            ]
            .into_iter()
            .flatten(),
        );

        if let Some(limit) = v.contract_km_per_year {
            if let Some(pace) = odometer::yearly_pace(conn, v.id, now)? {
                if pace > limit {
                    alerts.push(Alert {
                        severity: "warning",
                        subject: v.plate.clone(),
                        vehicle_id: id,
                        employee_id: None,
                        message: format!(
                            "Ritmo de ~{} km/año, por encima de los {} km/año contratados",
                            fmt_thousands(pace),
                            fmt_thousands(limit)
                        ),
                        due_date: None,
                        days: None,
                    });
                }
            }
        }
    }

    // Documentos y contratos de los trabajadores.
    let staff = employees::all(conn, false)?;
    for e in &staff {
        let id = Some(e.id);
        alerts.extend(
            [
                due_alert(&e.name, None, id, "Carnet de conducir", &e.license_expiry, now),
                due_alert(&e.name, None, id, "CAP", &e.cap_expiry, now),
                due_alert(&e.name, None, id, "Tarjeta de tacógrafo", &e.tachograph_card_expiry, now),
                due_alert(&e.name, None, id, "Fin de contrato", &e.contract_end, now),
            ]
            .into_iter()
            .flatten(),
        );
    }

    // Ausencias de hoy y de los próximos días que dejan un equipo incompleto.
    let horizon = (now + Duration::days(ABSENCE_WARN_DAYS)).format(DATE_FMT).to_string();
    let upcoming = absences::list(conn, &today_iso, &horizon)?;
    let mut absent_today = Vec::new();
    for a in &upcoming {
        if a.start_date <= today_iso {
            absent_today.push(a.employee_name.clone());
        }
        let check_date = a.start_date.as_str().max(today_iso.as_str());
        let team = teams::on_date(conn, check_date)?
            .into_iter()
            .find(|t| t.driver_id == a.employee_id || t.helper_id == Some(a.employee_id));
        if let Some(t) = team {
            let start = parse_date(&a.start_date, "inicio")?;
            alerts.push(Alert {
                severity: "warning",
                subject: a.employee_name.clone(),
                vehicle_id: Some(t.vehicle_id),
                employee_id: Some(a.employee_id),
                message: format!(
                    "{} del {} al {}: el equipo de {} se queda incompleto",
                    capitalize(&a.kind),
                    fmt_date(&a.start_date),
                    fmt_date(&a.end_date),
                    t.plate
                ),
                due_date: Some(a.start_date.clone()),
                days: Some((start - now).num_days().max(0)),
            });
        }
    }

    alerts.sort_by_key(|a| (a.severity != "danger", a.days.unwrap_or(i64::MAX)));
    km_by_vehicle.sort_by_key(|v| std::cmp::Reverse(v.km));

    let (month_start, month_end) = odometer::month_bounds(now);
    let (ms, me) = (month_start.format(DATE_FMT).to_string(), month_end.format(DATE_FMT).to_string());
    let fuel = fuel::summary(conn, &ms, &me)?;
    let expenses_this_month_cents: i64 = conn.query_row(
        "SELECT COALESCE(SUM(amount_cents), 0) FROM expenses WHERE expense_date BETWEEN ?1 AND ?2",
        [&ms, &me],
        |r| r.get(0),
    )?;
    let pending: Vec<i64> = fuel::cash_balances(conn)?
        .into_iter()
        .map(|b| b.balance_cents)
        .filter(|&c| c > 0)
        .collect();

    Ok(Dashboard {
        today: today_iso,
        active_vehicles: items.len(),
        km_this_month: km_by_vehicle.iter().map(|v| v.km).sum(),
        monthly_fixed_cost_cents,
        readings_today,
        fuel_this_month_cents: fuel.total_cents,
        expenses_this_month_cents,
        cash_pending_cents: pending.iter().sum(),
        cash_pending_people: pending.len(),
        active_employees: staff.len(),
        absent_today,
        alerts,
        km_by_vehicle,
    })
}

fn capitalize(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().chain(c).collect(),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::absences::{self, AbsenceInput};
    use crate::db::open_in_memory;
    use crate::employees::tests::sample as employee;
    use crate::teams::TeamInput;
    use crate::vehicles::{create, tests::sample};

    #[test]
    fn alerts_for_vehicles_staff_and_absences() {
        let conn = open_in_memory().unwrap();
        let now = chrono::Local::now().date_naive();
        let fmt = |d: NaiveDate| d.format(DATE_FMT).to_string();

        let mut input = sample("1111AAA");
        input.itv_due = Some(fmt(now - Duration::days(3)));
        input.insurance_due = Some(fmt(now + Duration::days(10)));
        input.tachograph_due = Some(fmt(now + Duration::days(200)));
        input.insurance_annual_cents = Some(120_000);
        input.contract_end = None;
        let v = create(&conn, input, Some(1_000)).unwrap();

        let mut ana = employee("Ana");
        ana.cap_expiry = Some(fmt(now + Duration::days(20)));
        let ana = employees::create(&conn, ana).unwrap();
        teams::create(
            &conn,
            TeamInput {
                vehicle_id: v.id,
                driver_id: ana.id,
                helper_id: None,
                start_date: fmt(now - Duration::days(30)),
                end_date: None,
                notes: None,
            },
        )
        .unwrap();
        absences::create(
            &conn,
            AbsenceInput {
                employee_id: ana.id,
                kind: "vacaciones".into(),
                start_date: fmt(now + Duration::days(2)),
                end_date: fmt(now + Duration::days(9)),
                notes: None,
            },
        )
        .unwrap();

        let dash = build(&conn, now).unwrap();
        assert_eq!(dash.active_vehicles, 1);
        assert_eq!(dash.readings_today, 1);
        assert_eq!(dash.monthly_fixed_cost_cents, 85_000 + 10_000);
        let messages: Vec<_> = dash.alerts.iter().map(|a| a.message.as_str()).collect();
        assert_eq!(dash.alerts.len(), 4, "{messages:?}");
        assert_eq!(dash.alerts[0].severity, "danger");
        assert!(dash.alerts[0].message.starts_with("ITV"));
        assert!(messages.iter().any(|m| m.starts_with("CAP")));
        assert!(messages.iter().any(|m| m.contains("se queda incompleto")));
        assert!(dash.absent_today.is_empty());
    }
}
