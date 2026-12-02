//! Análisis de costes: por mes, por vehículo, por categoría de gasto y por trabajador.

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{params, Connection};
use serde::Serialize;
use ts_rs::TS;

use crate::absences;
use crate::employees::{self, month_bounds};
use crate::error::{AppError, AppResult};
use crate::odometer;
use crate::util::{today, DATE_FMT};
use crate::vehicles::{self, costs_at, CostRow, Vehicle};

const MAX_MONTHS: usize = 36;

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct MonthStat {
    pub month: String,
    pub km: i64,
    pub fuel_cents: i64,
    pub liters_centis: i64,
    pub avg_fuel_cents_per_liter: Option<i64>,
    pub expenses_cents: i64,
    /// Cuotas de renting/leasing/préstamo y seguros prorrateados.
    pub vehicle_fixed_cents: i64,
    pub staff_cents: i64,
    /// Algún trabajador sin nómina apuntada: se ha usado su coste habitual.
    pub staff_estimated: bool,
    pub total_cents: i64,
    pub cents_per_km: Option<f64>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VehicleStat {
    pub vehicle_id: i64,
    pub plate: String,
    pub km: i64,
    pub fuel_cents: i64,
    pub liters_centis: i64,
    pub expenses_cents: i64,
    pub fixed_cents: i64,
    pub total_cents: i64,
    pub cents_per_km: Option<f64>,
    pub liters_per_100km: Option<f64>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CategoryStat {
    #[ts(type = "\"mantenimiento\" | \"reparacion\" | \"neumaticos\" | \"itv\" | \"tacografo\" | \"adblue\" | \"peajes\" | \"parking\" | \"lavado\" | \"multas\" | \"seguros\" | \"impuestos\" | \"alquiler_vehiculos\" | \"danos\" | \"dietas\" | \"formacion\" | \"telefonia\" | \"suministros\" | \"alquiler_local\" | \"gestoria\" | \"bancos\" | \"material\" | \"otros\"")]
    pub category: String,
    pub amount_cents: i64,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct EmployeeStat {
    pub employee_id: i64,
    pub name: String,
    #[ts(type = "\"conductor\" | \"ayudante\" | \"oficina\" | \"otro\"")]
    pub role: String,
    pub cost_cents: i64,
    pub cost_estimated: bool,
    pub vacation_days: i64,
    pub sick_days: i64,
    pub fines_cents: i64,
    pub fines_count: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Analytics {
    pub from_month: String,
    pub to_month: String,
    pub months: Vec<MonthStat>,
    pub vehicles: Vec<VehicleStat>,
    pub categories: Vec<CategoryStat>,
    pub employees: Vec<EmployeeStat>,
    pub total_cents: i64,
    pub km: i64,
    /// Gastos sin vehículo asignado (gestoría, teléfono…): no se reparten por vehículo.
    pub unassigned_expenses_cents: i64,
}

fn month_key(d: NaiveDate) -> String {
    d.format("%Y-%m").to_string()
}

fn months_between(from: &str, to: &str) -> AppResult<Vec<String>> {
    let (mut cur, _) = month_bounds(from)?;
    let (_, last) = month_bounds(to)?;
    let last = last.min(today());
    let mut out = Vec::new();
    while cur <= last {
        out.push(month_key(cur));
        if out.len() > MAX_MONTHS {
            return Err(AppError::validation("Elige un periodo de 36 meses como máximo"));
        }
        cur = odometer::month_bounds(cur).1.succ_opt().expect("fecha válida");
    }
    if out.is_empty() {
        return Err(AppError::validation("El periodo no tiene meses válidos"));
    }
    Ok(out)
}

/// Coste fijo de un vehículo en un mes: seguro/12 mientras está en la flota, y la cuota
/// (renting/leasing) o la letra (propio financiado) solo dentro de su periodo de pago.
///
/// Los importes son los vigentes ese mes según el histórico (`history`); si está vacío se usan
/// los de la ficha.
pub fn vehicle_fixed_in_month(v: &Vehicle, history: &[CostRow], start: NaiveDate, end: NaiveDate) -> i64 {
    let date_part = |s: &str| s[..10.min(s.len())].to_string();
    let (s, e) = (start.format(DATE_FMT).to_string(), end.format(DATE_FMT).to_string());
    let own = v.ownership == "propio";

    // Entrada en la flota: alta en la app, o antes si la compra o el contrato son anteriores.
    let mut begin = date_part(&v.created_at);
    let entry = if own { &v.purchase_date } else { &v.contract_start };
    if let Some(d) = entry {
        if *d < begin {
            begin = d.clone();
        }
    }
    // Salida: los de renting/leasing al terminar el contrato; cualquiera al retirarse de la flota.
    // En los propios, contract_end es la última letra y el vehículo sigue en la flota.
    let mut finish = if own { None } else { v.contract_end.clone() };
    if let Some(off) = &v.deactivated_on {
        finish = Some(finish.map_or(off.clone(), |f| f.min(off.clone())));
    }
    let in_fleet = begin <= e && finish.as_deref().is_none_or(|f| f >= s.as_str());
    if !in_fleet {
        return 0;
    }

    let (monthly, insurance) = match costs_at(history, &e) {
        Some(c) => (c.monthly_cost_cents, c.insurance_annual_cents),
        None => (v.monthly_cost_cents, v.insurance_annual_cents),
    };
    let paying = v.contract_start.as_deref().is_none_or(|c| c <= e.as_str())
        && v.contract_end.as_deref().is_none_or(|c| c >= s.as_str());
    let payment = if paying { monthly.unwrap_or(0) } else { 0 };
    payment + insurance.unwrap_or(0) / 12
}

/// Sumas por mes ('YYYY-MM') de una tabla con fecha e importe.
fn sums_by_month(conn: &Connection, sql: &str, from: &str, to: &str) -> AppResult<HashMap<String, (i64, i64)>> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt
        .query_map([from, to], |r| Ok((r.get::<_, String>(0)?, (r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows.into_iter().collect())
}

pub fn build(conn: &Connection, from_month: &str, to_month: &str) -> AppResult<Analytics> {
    let months = months_between(from_month, to_month)?;
    let (range_start, _) = month_bounds(&months[0])?;
    let (_, range_end) = month_bounds(months.last().expect("al menos un mes"))?;
    let (from, to) = (range_start.format(DATE_FMT).to_string(), range_end.format(DATE_FMT).to_string());

    let fleet = vehicles::list(conn, true)?;
    let histories: HashMap<i64, Vec<CostRow>> = fleet
        .iter()
        .map(|i| Ok((i.vehicle.id, vehicles::cost_history(conn, i.vehicle.id)?)))
        .collect::<AppResult<_>>()?;
    let history_of = |id: i64| histories.get(&id).map(Vec::as_slice).unwrap_or_default();
    let fuel = sums_by_month(
        conn,
        "SELECT substr(ticket_date, 1, 7), SUM(amount_cents), COALESCE(SUM(liters_centis), 0) \
         FROM fuel_tickets WHERE ticket_date BETWEEN ?1 AND ?2 GROUP BY 1",
        &from,
        &to,
    )?;
    let priced = sums_by_month(
        conn,
        "SELECT substr(ticket_date, 1, 7), SUM(amount_cents), SUM(liters_centis) \
         FROM fuel_tickets WHERE ticket_date BETWEEN ?1 AND ?2 AND liters_centis IS NOT NULL GROUP BY 1",
        &from,
        &to,
    )?;
    let expenses = sums_by_month(
        conn,
        "SELECT substr(expense_date, 1, 7), SUM(amount_cents), COUNT(*) \
         FROM expenses WHERE expense_date BETWEEN ?1 AND ?2 GROUP BY 1",
        &from,
        &to,
    )?;

    // --- Por mes -------------------------------------------------------------
    let mut month_stats = Vec::with_capacity(months.len());
    for m in &months {
        let (start, end) = month_bounds(m)?;
        let mut km = 0;
        let mut fixed = 0;
        for item in &fleet {
            km += odometer::km_between(conn, item.vehicle.id, start, end)?;
            fixed += vehicle_fixed_in_month(&item.vehicle, history_of(item.vehicle.id), start, end);
        }
        let (fuel_cents, liters) = fuel.get(m).copied().unwrap_or((0, 0));
        let avg = priced.get(m).filter(|(_, l)| *l > 0).map(|(a, l)| a * 100 / l);
        let expenses_cents = expenses.get(m).map(|e| e.0).unwrap_or(0);
        let (staff_cents, staff_estimated) = employees::staff_cost(conn, m)?;
        let total = fuel_cents + expenses_cents + fixed + staff_cents;
        month_stats.push(MonthStat {
            month: m.clone(),
            km,
            fuel_cents,
            liters_centis: liters,
            avg_fuel_cents_per_liter: avg,
            expenses_cents,
            vehicle_fixed_cents: fixed,
            staff_cents,
            staff_estimated,
            total_cents: total,
            cents_per_km: (km > 0).then(|| total as f64 / km as f64),
        });
    }

    // --- Por vehículo --------------------------------------------------------
    let mut vehicle_stats = Vec::new();
    for item in &fleet {
        let v = &item.vehicle;
        let (fuel_cents, liters): (i64, i64) = conn.query_row(
            "SELECT COALESCE(SUM(amount_cents), 0), COALESCE(SUM(liters_centis), 0) FROM fuel_tickets \
             WHERE vehicle_id = ?1 AND ticket_date BETWEEN ?2 AND ?3",
            params![v.id, from, to],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let expenses_cents: i64 = conn.query_row(
            "SELECT COALESCE(SUM(amount_cents), 0) FROM expenses \
             WHERE vehicle_id = ?1 AND expense_date BETWEEN ?2 AND ?3",
            params![v.id, from, to],
            |r| r.get(0),
        )?;
        let mut fixed = 0;
        for m in &months {
            let (s, e) = month_bounds(m)?;
            fixed += vehicle_fixed_in_month(v, history_of(v.id), s, e);
        }
        let km = odometer::km_between(conn, v.id, range_start, range_end)?;
        let total = fuel_cents + expenses_cents + fixed;
        if total == 0 && km == 0 && !v.active {
            continue;
        }
        vehicle_stats.push(VehicleStat {
            vehicle_id: v.id,
            plate: v.plate.clone(),
            km,
            fuel_cents,
            liters_centis: liters,
            expenses_cents,
            fixed_cents: fixed,
            total_cents: total,
            cents_per_km: (km > 0).then(|| total as f64 / km as f64),
            liters_per_100km: (km > 0 && liters > 0).then(|| liters as f64 / km as f64),
        });
    }
    vehicle_stats.sort_by_key(|v| std::cmp::Reverse(v.total_cents));

    // --- Por categoría -------------------------------------------------------
    let mut stmt = conn.prepare(
        "SELECT category, SUM(amount_cents), COUNT(*) FROM expenses \
         WHERE expense_date BETWEEN ?1 AND ?2 GROUP BY category ORDER BY 2 DESC",
    )?;
    let categories = stmt
        .query_map([&from, &to], |r| {
            Ok(CategoryStat { category: r.get(0)?, amount_cents: r.get(1)?, count: r.get(2)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let unassigned_expenses_cents: i64 = conn.query_row(
        "SELECT COALESCE(SUM(amount_cents), 0) FROM expenses \
         WHERE vehicle_id IS NULL AND expense_date BETWEEN ?1 AND ?2",
        [&from, &to],
        |r| r.get(0),
    )?;

    // --- Por trabajador ------------------------------------------------------
    let recorded: HashMap<(i64, String), i64> = {
        let mut stmt = conn.prepare(
            "SELECT employee_id, month, cost_cents FROM payroll WHERE month BETWEEN ?1 AND ?2",
        )?;
        let rows = stmt
            .query_map([&months[0], months.last().expect("al menos un mes")], |r| {
                Ok(((r.get::<_, i64>(0)?, r.get::<_, String>(1)?), r.get::<_, i64>(2)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        rows.into_iter().collect()
    };
    let staff_histories = employees::cost_histories(conn)?;
    let mut employee_stats = Vec::new();
    for e in employees::all(conn, true)? {
        let history = staff_histories.get(&e.id).map(Vec::as_slice).unwrap_or_default();
        let mut cost = 0;
        let mut estimated = false;
        for m in &months {
            if let Some(c) = recorded.get(&(e.id, m.clone())) {
                cost += c;
                continue;
            }
            let (s, end) = month_bounds(m)?;
            let (s, end) = (s.format(DATE_FMT).to_string(), end.format(DATE_FMT).to_string());
            if !e.employed_between(&s, &end) {
                continue;
            }
            if let Some(c) = employees::cost_at(history, &end) {
                cost += c;
                estimated = true;
            }
        }
        let (fines_cents, fines_count): (i64, i64) = conn.query_row(
            // Las multas anuladas (importe negativo) restan del total pero no cuentan como multa.
            "SELECT COALESCE(SUM(amount_cents), 0), COUNT(*) FILTER (WHERE amount_cents > 0) FROM expenses \
             WHERE category = 'multas' AND employee_id = ?1 AND expense_date BETWEEN ?2 AND ?3",
            params![e.id, from, to],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let vacation_days = absences::days_in_range(conn, e.id, "vacaciones", range_start, range_end)?;
        let sick_days = absences::days_in_range(conn, e.id, "baja", range_start, range_end)?;
        if !e.active && cost == 0 && fines_count == 0 && vacation_days == 0 && sick_days == 0 {
            continue;
        }
        employee_stats.push(EmployeeStat {
            employee_id: e.id,
            name: e.name,
            role: e.role,
            cost_cents: cost,
            cost_estimated: estimated,
            vacation_days,
            sick_days,
            fines_cents,
            fines_count,
        });
    }

    Ok(Analytics {
        from_month: months[0].clone(),
        to_month: months.last().expect("al menos un mes").clone(),
        total_cents: month_stats.iter().map(|m| m.total_cents).sum(),
        km: month_stats.iter().map(|m| m.km).sum(),
        months: month_stats,
        vehicles: vehicle_stats,
        categories,
        employees: employee_stats,
        unassigned_expenses_cents,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{tests::sample as employee, PayrollEntry};
    use crate::expenses::{self, ExpenseInput};
    use crate::vehicles::tests::sample as vehicle;

    #[test]
    fn monthly_costs_add_up() {
        let conn = open_in_memory().unwrap();
        let mut vi = vehicle("1234BCD");
        vi.contract_start = Some("2026-01-01".into());
        vi.contract_end = None;
        vi.monthly_cost_cents = Some(80_000);
        vi.insurance_annual_cents = Some(120_000);
        let v = vehicles::create(&conn, vi, None).unwrap();
        conn.execute_batch(&format!(
            "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES \
             ({id}, '2026-09-30', 10000), ({id}, '2026-10-31', 12000);",
            id = v.id
        ))
        .unwrap();
        let mut ei = employee("Ana");
        ei.monthly_cost_cents = Some(200_000);
        let e = employees::create(&conn, ei).unwrap();
        employees::save_payroll(&conn, "2026-10", &[PayrollEntry { employee_id: e.id, cost_cents: Some(260_000) }])
            .unwrap();
        expenses::create(
            &conn,
            ExpenseInput {
                expense_date: "2026-10-15".into(),
                category: "multas".into(),
                vehicle_id: Some(v.id),
                employee_id: Some(e.id),
                amount_cents: 10_000,
                description: None,
                supplier: None,
                invoice_number: None,
                with_invoice: false,
                notes: None,
                paid_with_cash: false,
            },
        )
        .unwrap();

        let a = build(&conn, "2026-10", "2026-10").unwrap();
        let m = &a.months[0];
        assert_eq!(m.km, 2_000);
        assert_eq!(m.vehicle_fixed_cents, 90_000);
        assert_eq!((m.staff_cents, m.staff_estimated), (260_000, false));
        assert_eq!(m.expenses_cents, 10_000);
        assert_eq!(m.total_cents, 360_000);
        assert_eq!(m.cents_per_km, Some(180.0));

        let vs = &a.vehicles[0];
        assert_eq!((vs.fixed_cents, vs.expenses_cents, vs.total_cents), (90_000, 10_000, 100_000));
        assert_eq!(a.categories[0].category, "multas");
        let es = &a.employees[0];
        assert_eq!((es.cost_cents, es.fines_cents, es.fines_count), (260_000, 10_000, 1));
        assert!(build(&conn, "2020-01", "2026-10").is_err());
    }

    #[test]
    fn paid_off_own_vehicle_keeps_insurance_but_not_the_payment() {
        let conn = open_in_memory().unwrap();
        let mut vi = vehicle("1188LDS");
        vi.ownership = "propio".into();
        vi.purchase_date = Some("2023-03-01".into());
        vi.monthly_cost_cents = Some(52_000);
        vi.contract_start = Some("2023-04-01".into());
        vi.contract_end = Some("2026-06-30".into());
        vi.contract_km_per_year = None;
        vi.insurance_annual_cents = Some(120_000);
        let v = vehicles::create(&conn, vi, None).unwrap();
        let month = |m: &str| month_bounds(m).unwrap();

        let (s, e) = month("2026-05");
        assert_eq!(vehicle_fixed_in_month(&v, &[], s, e), 52_000 + 10_000);
        // Ya pagado: sigue en la flota y sigue pagando seguro.
        let (s, e) = month("2026-10");
        assert_eq!(vehicle_fixed_in_month(&v, &[], s, e), 10_000);
        // Antes de comprarlo no cuesta nada.
        let (s, e) = month("2023-01");
        assert_eq!(vehicle_fixed_in_month(&v, &[], s, e), 0);
    }

    #[test]
    fn renting_ends_with_the_contract() {
        let conn = open_in_memory().unwrap();
        let mut vi = vehicle("4821LKM");
        vi.contract_start = Some("2022-01-01".into());
        vi.contract_end = Some("2026-06-30".into());
        vi.insurance_annual_cents = Some(120_000);
        let v = vehicles::create(&conn, vi, None).unwrap();
        let (s, e) = month_bounds("2026-10").unwrap();
        assert_eq!(vehicle_fixed_in_month(&v, &[], s, e), 0);
    }
}
