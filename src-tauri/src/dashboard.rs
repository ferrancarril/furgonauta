use chrono::{Datelike, Duration, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;

use crate::absences;
use crate::analytics;
use crate::backup;
use crate::documents;
use crate::settings;
use crate::special_jobs;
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

const MONTHS: [&str; 12] = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre",
    "diciembre",
];

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    /// "danger" (vencido / excedido) o "warning" (próximo).
    #[ts(type = "\"danger\" | \"warning\"")]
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

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VehicleKm {
    pub vehicle_id: i64,
    pub plate: String,
    pub km: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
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

    let (month_start, month_end) = odometer::month_bounds(now);
    for item in &items {
        let v = &item.vehicle;
        let history = vehicles::cost_history(conn, v.id)?;
        monthly_fixed_cost_cents += analytics::vehicle_fixed_in_month(v, &history, month_start, month_end);
        if item.last_reading_date.as_deref() == Some(today_iso.as_str()) {
            readings_today += 1;
        }
        km_by_vehicle.push(VehicleKm { vehicle_id: v.id, plate: v.plate.clone(), km: item.km_this_month });

        let contract_label = match v.ownership.as_str() {
            "renting" => "Fin del renting",
            "leasing" => "Fin del leasing",
            // En los propios, el fin de contrato es el último pago de la financiación.
            _ => "Última letra de la financiación",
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

    // Documentos del archivo con fecha de caducidad (pólizas, tarjetas de transporte, contratos…).
    let horizon_docs = (now + Duration::days(WARN_DAYS)).format(DATE_FMT).to_string();
    for d in documents::expiring(conn, &horizon_docs)? {
        let (vehicle_id, employee_id) = match d.owner_type.as_str() {
            "vehiculo" => (d.owner_id, None),
            "trabajador" => (None, d.owner_id),
            _ => (None, None),
        };
        alerts.extend(due_alert(&d.owner_name, vehicle_id, employee_id, &documents::label(&d), &d.expires_on, now));
    }

    // Copias de seguridad.
    let backup_alert = |severity, message: String| Alert {
        severity,
        subject: "Copia de seguridad".into(),
        vehicle_id: None,
        employee_id: None,
        message,
        due_date: None,
        days: Some(0),
    };
    if let Some(err) = settings::get(conn, settings::DAILY_BACKUP_ERROR)? {
        alerts.push(backup_alert("danger", format!("La copia diaria automática ha fallado: {err}")));
    }
    let external_days = settings::get(conn, settings::EXTERNAL_BACKUP_LAST)?
        .and_then(|d| NaiveDate::parse_from_str(&d[..10.min(d.len())], DATE_FMT).ok())
        .map(|d| (now - d).num_days());
    match external_days {
        None if !items.is_empty() => alerts.push(backup_alert(
            "warning",
            "Todavía no has hecho ninguna copia en un USB. Si el portátil se estropea, se perdería todo.".into(),
        )),
        Some(d) if d > backup::EXTERNAL_WARN_DAYS => alerts.push(backup_alert(
            "warning",
            format!("Hace {d} días de la última copia en un USB: conviene hacer otra."),
        )),
        _ => {}
    }

    // Nóminas del mes pasado sin apuntar (solo si ya había plantilla dada de alta antes de este mes).
    let prev_month = month_start - Duration::days(1);
    let prev_key = prev_month.format("%Y-%m").to_string();
    let (staff_before, payroll_rows): (i64, i64) = conn.query_row(
        "SELECT (SELECT COUNT(*) FROM employees WHERE active = 1 AND created_at < ?1),
                (SELECT COUNT(*) FROM payroll WHERE month = ?2)",
        [month_start.format(DATE_FMT).to_string(), prev_key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if staff_before > 0 && payroll_rows == 0 {
        alerts.push(Alert {
            severity: "warning",
            subject: "Nóminas".into(),
            vehicle_id: None,
            employee_id: None,
            message: format!(
                "Faltan las nóminas de {}: cópialas del resumen de la gestoría para que el análisis use el coste real.",
                MONTHS[prev_month.month0() as usize]
            ),
            due_date: None,
            days: Some(0),
        });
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
        // También si estaba en un trabajo especial esos días (la ausencia se apuntó después).
        for job in special_jobs::overlapping(conn, &a.start_date, &a.end_date)? {
            if !job.people.iter().any(|p| p.employee_id == a.employee_id) {
                continue;
            }
            let start = parse_date(job.start_date.as_str().max(a.start_date.as_str()), "inicio")?;
            alerts.push(Alert {
                severity: "warning",
                subject: a.employee_name.clone(),
                vehicle_id: job.vehicles.first().map(|v| v.vehicle_id),
                employee_id: Some(a.employee_id),
                message: format!(
                    "{} del {} al {}: falta en el trabajo especial «{}»",
                    capitalize(&a.kind),
                    fmt_date(&a.start_date),
                    fmt_date(&a.end_date),
                    job.name
                ),
                due_date: Some(a.start_date.clone()),
                days: Some((start - now).num_days().max(0)),
            });
        }
    }

    alerts.sort_by_key(|a| (a.severity != "danger", a.days.unwrap_or(i64::MAX)));
    km_by_vehicle.sort_by_key(|v| std::cmp::Reverse(v.km));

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
        input.has_tachograph = true;
        input.tachograph_due = Some(fmt(now + Duration::days(200)));
        input.insurance_annual_cents = Some(120_000);
        input.contract_end = None;
        let v = create(&conn, input, Some(1_000)).unwrap();

        let mut ana = employee("Ana");
        ana.professional_driver = true;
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
        assert_eq!(dash.alerts.len(), 5, "{messages:?}");
        assert_eq!(dash.alerts[0].severity, "danger");
        assert!(dash.alerts[0].message.starts_with("ITV"));
        assert!(messages.iter().any(|m| m.starts_with("CAP")));
        assert!(messages.iter().any(|m| m.contains("se queda incompleto")));
        assert!(messages.iter().any(|m| m.contains("ninguna copia en un USB")));
        assert!(dash.absent_today.is_empty());

        // Con una copia en USB reciente, ese aviso desaparece; si es antigua, vuelve.
        settings::set(&conn, settings::EXTERNAL_BACKUP_LAST, &format!("{} 10:00", fmt(now))).unwrap();
        assert_eq!(build(&conn, now).unwrap().alerts.len(), 4);
        settings::set(&conn, settings::EXTERNAL_BACKUP_LAST, &format!("{} 10:00", fmt(now - Duration::days(9)))).unwrap();
        let old = build(&conn, now).unwrap();
        assert!(old.alerts.iter().any(|a| a.message.starts_with("Hace 9 días")));
    }

    #[test]
    fn reminds_missing_payroll_of_last_month() {
        let conn = open_in_memory().unwrap();
        let now = NaiveDate::from_ymd_opt(2026, 3, 10).unwrap();
        let has_alert = |conn: &Connection| build(conn, now).unwrap().alerts.iter().any(|a| a.subject == "Nóminas");

        // Plantilla dada de alta este mes: todavía no se le pueden pedir nóminas.
        let ana = employees::create(&conn, employee("Ana")).unwrap();
        conn.execute("UPDATE employees SET created_at = '2026-03-02 09:00:00'", []).unwrap();
        assert!(!has_alert(&conn));

        conn.execute("UPDATE employees SET created_at = '2026-01-15 09:00:00'", []).unwrap();
        let alert = build(&conn, now).unwrap().alerts.into_iter().find(|a| a.subject == "Nóminas").unwrap();
        assert!(alert.message.contains("febrero"), "{}", alert.message);

        conn.execute("INSERT INTO payroll (employee_id, month, cost_cents) VALUES (?1, '2026-02', 210000)", [ana.id])
            .unwrap();
        assert!(!has_alert(&conn));
    }
}
