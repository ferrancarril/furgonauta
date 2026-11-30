use std::collections::HashMap;

use chrono::{Datelike, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::absences;
use crate::error::{AppError, AppResult};
use crate::fuel;
use crate::teams;
use crate::util::{clean, clean_date, today, DATE_FMT};

pub const ROLES: &[&str] = &["conductor", "ayudante", "oficina", "otro"];
pub const CONTRACT_TYPES: &[&str] = &["indefinido", "temporal", "fijo_discontinuo", "autonomo", "otro"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmployeeInput {
    pub name: String,
    pub dni: Option<String>,
    pub phone: Option<String>,
    pub notes: Option<String>,
    pub role: String,
    pub contract_type: Option<String>,
    pub hire_date: Option<String>,
    pub contract_end: Option<String>,
    pub monthly_cost_cents: Option<i64>,
    pub vacation_days_per_year: i64,
    pub license_types: Option<String>,
    pub license_expiry: Option<String>,
    pub cap_expiry: Option<String>,
    pub tachograph_card_expiry: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Employee {
    pub id: i64,
    pub name: String,
    pub dni: Option<String>,
    pub phone: Option<String>,
    pub notes: Option<String>,
    pub role: String,
    pub contract_type: Option<String>,
    pub hire_date: Option<String>,
    pub contract_end: Option<String>,
    pub monthly_cost_cents: Option<i64>,
    pub vacation_days_per_year: i64,
    pub license_types: Option<String>,
    pub license_expiry: Option<String>,
    pub cap_expiry: Option<String>,
    pub tachograph_card_expiry: Option<String>,
    pub active: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmployeeListItem {
    #[serde(flatten)]
    pub employee: Employee,
    /// Efectivo entregado pendiente de justificar (negativo: la empresa le debe).
    pub cash_balance_cents: i64,
    /// Matrícula del equipo en el que está hoy.
    pub team_plate: Option<String>,
    /// Días de vacaciones que le quedan este año (contando las ya planificadas).
    pub vacation_days_left: i64,
    /// Ausencia de hoy ("vacaciones", "baja"…), si la hay.
    pub absent_today: Option<String>,
}

const COLUMNS: &str = "id, name, dni, phone, notes, role, contract_type, hire_date, contract_end, \
    monthly_cost_cents, vacation_days_per_year, license_types, license_expiry, cap_expiry, \
    tachograph_card_expiry, active, created_at, updated_at";

fn from_row(r: &Row) -> rusqlite::Result<Employee> {
    Ok(Employee {
        id: r.get(0)?,
        name: r.get(1)?,
        dni: r.get(2)?,
        phone: r.get(3)?,
        notes: r.get(4)?,
        role: r.get(5)?,
        contract_type: r.get(6)?,
        hire_date: r.get(7)?,
        contract_end: r.get(8)?,
        monthly_cost_cents: r.get(9)?,
        vacation_days_per_year: r.get(10)?,
        license_types: r.get(11)?,
        license_expiry: r.get(12)?,
        cap_expiry: r.get(13)?,
        tachograph_card_expiry: r.get(14)?,
        active: r.get(15)?,
        created_at: r.get(16)?,
        updated_at: r.get(17)?,
    })
}

fn validate(input: EmployeeInput) -> AppResult<EmployeeInput> {
    let name = input.name.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() {
        return Err(AppError::validation("Indica el nombre del trabajador"));
    }
    if !ROLES.contains(&input.role.as_str()) {
        return Err(AppError::validation("Puesto no válido"));
    }
    let contract_type = clean(input.contract_type);
    if contract_type.as_deref().is_some_and(|c| !CONTRACT_TYPES.contains(&c)) {
        return Err(AppError::validation("Tipo de contrato no válido"));
    }
    if input.monthly_cost_cents.is_some_and(|c| c < 0) {
        return Err(AppError::validation("El coste mensual no puede ser negativo"));
    }
    if !(0..=60).contains(&input.vacation_days_per_year) {
        return Err(AppError::validation("Los días de vacaciones deben estar entre 0 y 60"));
    }
    let hire_date = clean_date(input.hire_date, "fecha de alta")?;
    let contract_end = clean_date(input.contract_end, "fin de contrato")?;
    if let (Some(h), Some(e)) = (&hire_date, &contract_end) {
        if e < h {
            return Err(AppError::validation("El fin de contrato es anterior a la fecha de alta"));
        }
    }
    let dni = clean(input.dni).map(|d| {
        d.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_uppercase).collect::<String>()
    });
    let license_types = clean(input.license_types).map(|l| l.to_uppercase());
    Ok(EmployeeInput {
        name,
        dni,
        phone: clean(input.phone),
        notes: clean(input.notes),
        role: input.role,
        contract_type,
        hire_date,
        contract_end,
        monthly_cost_cents: input.monthly_cost_cents,
        vacation_days_per_year: input.vacation_days_per_year,
        license_types,
        license_expiry: clean_date(input.license_expiry, "caducidad del carnet")?,
        cap_expiry: clean_date(input.cap_expiry, "caducidad del CAP")?,
        tachograph_card_expiry: clean_date(input.tachograph_card_expiry, "caducidad de la tarjeta de tacógrafo")?,
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Employee> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM employees WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn all(conn: &Connection, include_inactive: bool) -> AppResult<Vec<Employee>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM employees {} ORDER BY active DESC, name COLLATE NOCASE",
        if include_inactive { "" } else { "WHERE active = 1" }
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn list(conn: &Connection, include_inactive: bool) -> AppResult<Vec<EmployeeListItem>> {
    let employees = all(conn, include_inactive)?;
    let now = today();
    let today_iso = now.format(DATE_FMT).to_string();
    let balances: HashMap<i64, i64> = fuel::cash_balances(conn)?
        .into_iter()
        .map(|b| (b.employee_id, b.balance_cents))
        .collect();
    let mut team_of: HashMap<i64, String> = HashMap::new();
    for t in teams::on_date(conn, &today_iso)? {
        team_of.insert(t.driver_id, t.plate.clone());
        if let Some(h) = t.helper_id {
            team_of.insert(h, t.plate.clone());
        }
    }
    let vacations: HashMap<i64, i64> = absences::vacation_summary(conn, now.year())?
        .into_iter()
        .map(|s| (s.employee_id, s.left))
        .collect();
    let absent: HashMap<i64, String> = absences::list(conn, &today_iso, &today_iso)?
        .into_iter()
        .map(|a| (a.employee_id, a.kind))
        .collect();

    Ok(employees
        .into_iter()
        .map(|employee| EmployeeListItem {
            cash_balance_cents: balances.get(&employee.id).copied().unwrap_or(0),
            team_plate: team_of.get(&employee.id).cloned(),
            vacation_days_left: vacations
                .get(&employee.id)
                .copied()
                .unwrap_or(employee.vacation_days_per_year),
            absent_today: absent.get(&employee.id).cloned(),
            employee,
        })
        .collect())
}

pub fn create(conn: &Connection, input: EmployeeInput) -> AppResult<Employee> {
    let e = validate(input)?;
    conn.execute(
        "INSERT INTO employees (name, dni, phone, notes, role, contract_type, hire_date, \
         contract_end, monthly_cost_cents, vacation_days_per_year, license_types, license_expiry, \
         cap_expiry, tachograph_card_expiry) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            e.name, e.dni, e.phone, e.notes, e.role, e.contract_type, e.hire_date, e.contract_end,
            e.monthly_cost_cents, e.vacation_days_per_year, e.license_types, e.license_expiry,
            e.cap_expiry, e.tachograph_card_expiry
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: EmployeeInput) -> AppResult<Employee> {
    let e = validate(input)?;
    let changed = conn.execute(
        "UPDATE employees SET name = ?1, dni = ?2, phone = ?3, notes = ?4, role = ?5, \
         contract_type = ?6, hire_date = ?7, contract_end = ?8, monthly_cost_cents = ?9, \
         vacation_days_per_year = ?10, license_types = ?11, license_expiry = ?12, \
         cap_expiry = ?13, tachograph_card_expiry = ?14, \
         updated_at = datetime('now', 'localtime') WHERE id = ?15",
        params![
            e.name, e.dni, e.phone, e.notes, e.role, e.contract_type, e.hire_date, e.contract_end,
            e.monthly_cost_cents, e.vacation_days_per_year, e.license_types, e.license_expiry,
            e.cap_expiry, e.tachograph_card_expiry, id
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get(conn, id)
}

pub fn set_active(conn: &Connection, id: i64, active: bool) -> AppResult<Employee> {
    let changed = conn.execute(
        "UPDATE employees SET active = ?1, updated_at = datetime('now', 'localtime') WHERE id = ?2",
        params![active, id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get(conn, id)
}

// ---------------------------------------------------------------------------
// Nóminas: coste empresa real de cada mes, según la gestoría
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PayrollRow {
    pub employee_id: i64,
    pub name: String,
    pub role: String,
    /// Coste mensual habitual de la ficha, para comparar o rellenar.
    pub estimate_cents: Option<i64>,
    /// Coste apuntado para ese mes.
    pub cost_cents: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PayrollEntry {
    pub employee_id: i64,
    /// None borra lo apuntado ese mes.
    pub cost_cents: Option<i64>,
}

/// "2026-11" -> (1 nov, 30 nov)
pub fn month_bounds(month: &str) -> AppResult<(NaiveDate, NaiveDate)> {
    let first = NaiveDate::parse_from_str(&format!("{month}-01"), DATE_FMT)
        .map_err(|_| AppError::validation("Mes no válido"))?;
    Ok(crate::odometer::month_bounds(first))
}

/// Trabajadores activos y los que tengan nómina apuntada ese mes.
pub fn payroll_sheet(conn: &Connection, month: &str) -> AppResult<Vec<PayrollRow>> {
    month_bounds(month)?;
    let mut stmt = conn.prepare(
        "SELECT e.id, e.name, e.role, e.monthly_cost_cents, p.cost_cents \
         FROM employees e LEFT JOIN payroll p ON p.employee_id = e.id AND p.month = ?1 \
         WHERE e.active = 1 OR p.id IS NOT NULL ORDER BY e.name COLLATE NOCASE",
    )?;
    let rows = stmt
        .query_map([month], |r| {
            Ok(PayrollRow {
                employee_id: r.get(0)?,
                name: r.get(1)?,
                role: r.get(2)?,
                estimate_cents: r.get(3)?,
                cost_cents: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn save_payroll(conn: &Connection, month: &str, entries: &[PayrollEntry]) -> AppResult<()> {
    month_bounds(month)?;
    let tx = conn.unchecked_transaction()?;
    for e in entries {
        match e.cost_cents {
            None => {
                tx.execute(
                    "DELETE FROM payroll WHERE employee_id = ?1 AND month = ?2",
                    params![e.employee_id, month],
                )?;
            }
            Some(c) if c < 0 => return Err(AppError::validation("El coste no puede ser negativo")),
            Some(c) => {
                tx.execute(
                    "INSERT INTO payroll (employee_id, month, cost_cents) VALUES (?1, ?2, ?3) \
                     ON CONFLICT (employee_id, month) DO UPDATE SET cost_cents = excluded.cost_cents",
                    params![e.employee_id, month, c],
                )?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

/// Coste de personal de un mes: lo apuntado de la gestoría o, si falta, el coste habitual de la
/// ficha de cada trabajador activo con contrato en ese mes. Devuelve (céntimos, ¿hay estimaciones?).
pub fn staff_cost(conn: &Connection, month: &str) -> AppResult<(i64, bool)> {
    let (start, end) = month_bounds(month)?;
    let (start, end) = (start.format(DATE_FMT).to_string(), end.format(DATE_FMT).to_string());
    let recorded: HashMap<i64, i64> = {
        let mut stmt = conn.prepare("SELECT employee_id, cost_cents FROM payroll WHERE month = ?1")?;
        let rows = stmt
            .query_map([month], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(i64, i64)>>>()?;
        rows.into_iter().collect()
    };
    let mut total: i64 = recorded.values().sum();
    let mut estimated = false;
    for e in all(conn, false)? {
        if recorded.contains_key(&e.id) {
            continue;
        }
        let Some(cost) = e.monthly_cost_cents else { continue };
        let started = e.hire_date.as_deref().is_none_or(|h| h <= end.as_str());
        let not_ended = e.contract_end.as_deref().is_none_or(|c| c >= start.as_str());
        if started && not_ended {
            total += cost;
            estimated = true;
        }
    }
    Ok((total, estimated))
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::open_in_memory;

    pub fn sample(name: &str) -> EmployeeInput {
        EmployeeInput {
            name: name.into(),
            dni: None,
            phone: None,
            notes: None,
            role: "conductor".into(),
            contract_type: Some("indefinido".into()),
            hire_date: None,
            contract_end: None,
            monthly_cost_cents: None,
            vacation_days_per_year: 30,
            license_types: None,
            license_expiry: None,
            cap_expiry: None,
            tachograph_card_expiry: None,
        }
    }

    #[test]
    fn normalizes_name_dni_and_licenses() {
        let conn = open_in_memory().unwrap();
        let mut input = sample("  Juan   García ");
        input.dni = Some("12345678-z".into());
        input.license_types = Some("b, c".into());
        let e = create(&conn, input).unwrap();
        assert_eq!(e.name, "Juan García");
        assert_eq!(e.dni.as_deref(), Some("12345678Z"));
        assert_eq!(e.license_types.as_deref(), Some("B, C"));
        assert!(create(&conn, sample("   ")).is_err());
        let mut bad = sample("Ana");
        bad.role = "jefe".into();
        assert!(create(&conn, bad).is_err());
    }

    #[test]
    fn inactive_hidden_by_default() {
        let conn = open_in_memory().unwrap();
        let e = create(&conn, sample("Ana")).unwrap();
        set_active(&conn, e.id, false).unwrap();
        assert!(list(&conn, false).unwrap().is_empty());
        assert_eq!(list(&conn, true).unwrap().len(), 1);
    }

    #[test]
    fn payroll_recorded_overrides_estimate() {
        let conn = open_in_memory().unwrap();
        let mut a = sample("Ana");
        a.monthly_cost_cents = Some(250_000);
        let a = create(&conn, a).unwrap();
        let mut b = sample("Luis");
        b.monthly_cost_cents = Some(200_000);
        b.hire_date = Some("2026-12-01".into());
        create(&conn, b).unwrap();

        // Luis aún no había empezado en noviembre: solo cuenta la estimación de Ana.
        assert_eq!(staff_cost(&conn, "2026-11").unwrap(), (250_000, true));
        save_payroll(&conn, "2026-11", &[PayrollEntry { employee_id: a.id, cost_cents: Some(310_000) }]).unwrap();
        assert_eq!(staff_cost(&conn, "2026-11").unwrap(), (310_000, false));
        assert_eq!(payroll_sheet(&conn, "2026-11").unwrap()[0].cost_cents, Some(310_000));
        save_payroll(&conn, "2026-11", &[PayrollEntry { employee_id: a.id, cost_cents: None }]).unwrap();
        assert_eq!(staff_cost(&conn, "2026-11").unwrap(), (250_000, true));
        assert!(save_payroll(&conn, "2026-13", &[]).is_err());
    }
}
