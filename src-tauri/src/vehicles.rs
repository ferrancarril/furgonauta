use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::odometer;
use crate::util::{clean, clean_date, today, DATE_FMT};

pub const KINDS: &[&str] = &["furgoneta", "camion", "otro"];
pub const OWNERSHIPS: &[&str] = &["propio", "renting", "leasing"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleInput {
    pub plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub kind: String,
    pub ownership: String,
    pub monthly_cost_cents: Option<i64>,
    pub registration_date: Option<String>,
    pub contract_start: Option<String>,
    pub contract_end: Option<String>,
    pub contract_km_per_year: Option<i64>,
    pub itv_due: Option<String>,
    pub insurance_company: Option<String>,
    pub insurance_due: Option<String>,
    pub insurance_annual_cents: Option<i64>,
    pub tachograph_due: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Vehicle {
    pub id: i64,
    pub plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub kind: String,
    pub ownership: String,
    pub monthly_cost_cents: Option<i64>,
    pub registration_date: Option<String>,
    pub contract_start: Option<String>,
    pub contract_end: Option<String>,
    pub contract_km_per_year: Option<i64>,
    pub itv_due: Option<String>,
    pub insurance_company: Option<String>,
    pub insurance_due: Option<String>,
    pub insurance_annual_cents: Option<i64>,
    pub tachograph_due: Option<String>,
    pub notes: Option<String>,
    pub active: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleListItem {
    #[serde(flatten)]
    pub vehicle: Vehicle,
    pub last_km: Option<i64>,
    pub last_reading_date: Option<String>,
    pub km_this_month: i64,
}

const COLUMNS: &str = "id, plate, brand, model, kind, ownership, monthly_cost_cents, \
    registration_date, contract_start, contract_end, contract_km_per_year, itv_due, \
    insurance_company, insurance_due, insurance_annual_cents, tachograph_due, notes, \
    active, created_at, updated_at";

fn from_row(r: &Row) -> rusqlite::Result<Vehicle> {
    Ok(Vehicle {
        id: r.get(0)?,
        plate: r.get(1)?,
        brand: r.get(2)?,
        model: r.get(3)?,
        kind: r.get(4)?,
        ownership: r.get(5)?,
        monthly_cost_cents: r.get(6)?,
        registration_date: r.get(7)?,
        contract_start: r.get(8)?,
        contract_end: r.get(9)?,
        contract_km_per_year: r.get(10)?,
        itv_due: r.get(11)?,
        insurance_company: r.get(12)?,
        insurance_due: r.get(13)?,
        insurance_annual_cents: r.get(14)?,
        tachograph_due: r.get(15)?,
        notes: r.get(16)?,
        active: r.get(17)?,
        created_at: r.get(18)?,
        updated_at: r.get(19)?,
    })
}

/// "1234 bcd" / "1234-BCD" -> "1234BCD"
pub fn normalize_plate(plate: &str) -> String {
    plate
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_uppercase)
        .collect()
}

fn validate(input: VehicleInput) -> AppResult<VehicleInput> {
    let plate = normalize_plate(&input.plate);
    if plate.len() < 4 {
        return Err(AppError::validation("La matrícula no es válida"));
    }
    if !KINDS.contains(&input.kind.as_str()) {
        return Err(AppError::validation("Tipo de vehículo no válido"));
    }
    if !OWNERSHIPS.contains(&input.ownership.as_str()) {
        return Err(AppError::validation("Régimen no válido (propio, renting o leasing)"));
    }
    for (value, field) in [
        (input.monthly_cost_cents, "coste mensual"),
        (input.insurance_annual_cents, "coste del seguro"),
    ] {
        if value.is_some_and(|v| v < 0) {
            return Err(AppError::validation(format!("El {field} no puede ser negativo")));
        }
    }
    if input.contract_km_per_year.is_some_and(|v| v <= 0) {
        return Err(AppError::validation("Los km/año contratados deben ser mayores que 0"));
    }

    let contract_start = clean_date(input.contract_start, "inicio de contrato")?;
    let contract_end = clean_date(input.contract_end, "fin de contrato")?;
    if let (Some(start), Some(end)) = (&contract_start, &contract_end) {
        if end < start {
            return Err(AppError::validation(
                "La fecha de fin de contrato es anterior a la de inicio",
            ));
        }
    }

    Ok(VehicleInput {
        plate,
        brand: clean(input.brand),
        model: clean(input.model),
        kind: input.kind,
        ownership: input.ownership,
        monthly_cost_cents: input.monthly_cost_cents,
        registration_date: clean_date(input.registration_date, "fecha de matriculación")?,
        contract_start,
        contract_end,
        contract_km_per_year: input.contract_km_per_year,
        itv_due: clean_date(input.itv_due, "ITV")?,
        insurance_company: clean(input.insurance_company),
        insurance_due: clean_date(input.insurance_due, "vencimiento del seguro")?,
        insurance_annual_cents: input.insurance_annual_cents,
        tachograph_due: clean_date(input.tachograph_due, "revisión del tacógrafo")?,
        notes: clean(input.notes),
    })
}

fn ensure_plate_free(conn: &Connection, plate: &str, except_id: Option<i64>) -> AppResult<()> {
    let existing: Option<i64> = conn
        .query_row("SELECT id FROM vehicles WHERE plate = ?1", [plate], |r| r.get(0))
        .optional()?;
    match existing {
        Some(id) if Some(id) != except_id => Err(AppError::validation(format!(
            "Ya existe un vehículo con la matrícula {plate}"
        ))),
        _ => Ok(()),
    }
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Vehicle> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM vehicles WHERE id = ?1"),
        [id],
        from_row,
    )
    .optional()?
    .ok_or(AppError::NotFound)
}

pub fn list(conn: &Connection, include_inactive: bool) -> AppResult<Vec<VehicleListItem>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM vehicles {} ORDER BY active DESC, plate",
        if include_inactive { "" } else { "WHERE active = 1" }
    );
    let mut stmt = conn.prepare(&sql)?;
    let vehicles = stmt
        .query_map([], from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let now = today();
    let (month_start, month_end) = odometer::month_bounds(now);
    vehicles
        .into_iter()
        .map(|vehicle| {
            let last = odometer::last_reading(conn, vehicle.id)?;
            let km_this_month = odometer::km_between(conn, vehicle.id, month_start, month_end)?;
            Ok(VehicleListItem {
                last_km: last.as_ref().map(|r| r.km),
                last_reading_date: last.map(|r| r.reading_date),
                km_this_month,
                vehicle,
            })
        })
        .collect()
}

/// Crea el vehículo y, si se indican, guarda los km actuales como primera lectura de hoy.
pub fn create(conn: &Connection, input: VehicleInput, current_km: Option<i64>) -> AppResult<Vehicle> {
    let v = validate(input)?;
    if current_km.is_some_and(|km| km < 0) {
        return Err(AppError::validation("Los km no pueden ser negativos"));
    }
    ensure_plate_free(conn, &v.plate, None)?;

    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO vehicles (plate, brand, model, kind, ownership, monthly_cost_cents, \
         registration_date, contract_start, contract_end, contract_km_per_year, itv_due, \
         insurance_company, insurance_due, insurance_annual_cents, tachograph_due, notes) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
        params![
            v.plate, v.brand, v.model, v.kind, v.ownership, v.monthly_cost_cents,
            v.registration_date, v.contract_start, v.contract_end, v.contract_km_per_year,
            v.itv_due, v.insurance_company, v.insurance_due, v.insurance_annual_cents,
            v.tachograph_due, v.notes
        ],
    )?;
    let id = tx.last_insert_rowid();
    if let Some(km) = current_km {
        tx.execute(
            "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES (?1, ?2, ?3)",
            params![id, today().format(DATE_FMT).to_string(), km],
        )?;
    }
    tx.commit()?;
    get(conn, id)
}

pub fn update(conn: &Connection, id: i64, input: VehicleInput) -> AppResult<Vehicle> {
    let v = validate(input)?;
    get(conn, id)?;
    ensure_plate_free(conn, &v.plate, Some(id))?;
    conn.execute(
        "UPDATE vehicles SET plate = ?1, brand = ?2, model = ?3, kind = ?4, ownership = ?5, \
         monthly_cost_cents = ?6, registration_date = ?7, contract_start = ?8, \
         contract_end = ?9, contract_km_per_year = ?10, itv_due = ?11, \
         insurance_company = ?12, insurance_due = ?13, insurance_annual_cents = ?14, \
         tachograph_due = ?15, notes = ?16, updated_at = datetime('now', 'localtime') \
         WHERE id = ?17",
        params![
            v.plate, v.brand, v.model, v.kind, v.ownership, v.monthly_cost_cents,
            v.registration_date, v.contract_start, v.contract_end, v.contract_km_per_year,
            v.itv_due, v.insurance_company, v.insurance_due, v.insurance_annual_cents,
            v.tachograph_due, v.notes, id
        ],
    )?;
    get(conn, id)
}

/// Dar de baja / reactivar. No se borra para conservar el histórico de km y gastos.
pub fn set_active(conn: &Connection, id: i64, active: bool) -> AppResult<Vehicle> {
    let changed = conn.execute(
        "UPDATE vehicles SET active = ?1, updated_at = datetime('now', 'localtime') WHERE id = ?2",
        params![active, id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get(conn, id)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::open_in_memory;

    pub fn sample(plate: &str) -> VehicleInput {
        VehicleInput {
            plate: plate.into(),
            brand: Some("Iveco".into()),
            model: Some("Daily".into()),
            kind: "camion".into(),
            ownership: "renting".into(),
            monthly_cost_cents: Some(85_000),
            registration_date: Some("2022-03-15".into()),
            contract_start: Some("2022-03-15".into()),
            contract_end: Some("2027-03-15".into()),
            contract_km_per_year: Some(40_000),
            itv_due: None,
            insurance_company: None,
            insurance_due: None,
            insurance_annual_cents: None,
            tachograph_due: None,
            notes: Some("   ".into()),
        }
    }

    #[test]
    fn plate_is_normalized_and_unique() {
        let conn = open_in_memory().unwrap();
        let v = create(&conn, sample("1234 bcd"), Some(120_000)).unwrap();
        assert_eq!(v.plate, "1234BCD");
        assert_eq!(v.notes, None);
        let err = create(&conn, sample("1234-BCD"), None).unwrap_err();
        assert!(err.to_string().contains("Ya existe"));
    }

    #[test]
    fn create_with_km_adds_first_reading() {
        let conn = open_in_memory().unwrap();
        let v = create(&conn, sample("1234BCD"), Some(120_000)).unwrap();
        let items = list(&conn, false).unwrap();
        assert_eq!(items[0].vehicle.id, v.id);
        assert_eq!(items[0].last_km, Some(120_000));
    }

    #[test]
    fn rejects_bad_contract_dates() {
        let conn = open_in_memory().unwrap();
        let mut input = sample("1234BCD");
        input.contract_end = Some("2021-01-01".into());
        assert!(create(&conn, input, None).is_err());
    }

    #[test]
    fn deactivated_vehicles_are_hidden_by_default() {
        let conn = open_in_memory().unwrap();
        let v = create(&conn, sample("1234BCD"), None).unwrap();
        set_active(&conn, v.id, false).unwrap();
        assert!(list(&conn, false).unwrap().is_empty());
        assert_eq!(list(&conn, true).unwrap().len(), 1);
    }
}
