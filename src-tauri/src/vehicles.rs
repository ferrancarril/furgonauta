use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::odometer;
use crate::util::{clean, clean_date, today, DATE_FMT};

pub const KINDS: &[&str] = &["furgoneta", "camion", "otro"];
pub const OWNERSHIPS: &[&str] = &["propio", "renting", "leasing"];
pub const FUEL_TYPES: &[&str] = &["diesel", "gasolina", "electrico", "hibrido", "glp", "gnc", "otro"];

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VehicleInput {
    pub plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    #[ts(type = "\"furgoneta\" | \"camion\" | \"otro\"")]
    pub kind: String,
    #[ts(type = "\"diesel\" | \"gasolina\" | \"electrico\" | \"hibrido\" | \"glp\" | \"gnc\" | \"otro\"")]
    pub fuel_type: String,
    pub vin: Option<String>,
    pub mma_kg: Option<i64>,
    pub purchase_date: Option<String>,
    pub purchase_price_cents: Option<i64>,
    #[ts(type = "\"propio\" | \"renting\" | \"leasing\"")]
    pub ownership: String,
    /// Cuota de renting/leasing o letra de la financiación si es propio.
    pub monthly_cost_cents: Option<i64>,
    pub registration_date: Option<String>,
    pub contract_start: Option<String>,
    pub contract_end: Option<String>,
    pub contract_km_per_year: Option<i64>,
    pub itv_due: Option<String>,
    pub insurance_company: Option<String>,
    pub insurance_due: Option<String>,
    pub insurance_annual_cents: Option<i64>,
    /// Lleva tacógrafo (camiones de más de 3.500 kg). Si no, no se pide ni se avisa de su revisión.
    pub has_tachograph: bool,
    pub tachograph_due: Option<String>,
    pub notes: Option<String>,
    /// Si cambian la cuota/letra o el seguro, desde qué fecha valen los importes nuevos
    /// (por defecto, hoy). Los meses anteriores conservan los importes antiguos.
    #[serde(default)]
    #[ts(optional = nullable)]
    pub costs_from: Option<String>,
}

/// Importes de un vehículo vigentes desde una fecha.
#[derive(Debug, Clone)]
pub struct CostRow {
    pub valid_from: String,
    pub monthly_cost_cents: Option<i64>,
    pub insurance_annual_cents: Option<i64>,
}

/// Histórico de importes del vehículo, del más antiguo al más reciente.
pub fn cost_history(conn: &Connection, vehicle_id: i64) -> AppResult<Vec<CostRow>> {
    let mut stmt = conn.prepare(
        "SELECT valid_from, monthly_cost_cents, insurance_annual_cents FROM vehicle_cost_history \
         WHERE vehicle_id = ?1 ORDER BY valid_from",
    )?;
    let rows = stmt
        .query_map([vehicle_id], |r| {
            Ok(CostRow { valid_from: r.get(0)?, monthly_cost_cents: r.get(1)?, insurance_annual_cents: r.get(2)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Importes vigentes en una fecha: la última fila que empieza antes o ese día.
pub fn costs_at<'a>(history: &'a [CostRow], date: &str) -> Option<&'a CostRow> {
    history.iter().rev().find(|c| c.valid_from.as_str() <= date).or(history.first())
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Vehicle {
    pub id: i64,
    pub plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    #[ts(type = "\"furgoneta\" | \"camion\" | \"otro\"")]
    pub kind: String,
    #[ts(type = "\"diesel\" | \"gasolina\" | \"electrico\" | \"hibrido\" | \"glp\" | \"gnc\" | \"otro\"")]
    pub fuel_type: String,
    pub vin: Option<String>,
    pub mma_kg: Option<i64>,
    pub purchase_date: Option<String>,
    pub purchase_price_cents: Option<i64>,
    #[ts(type = "\"propio\" | \"renting\" | \"leasing\"")]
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
    pub has_tachograph: bool,
    pub tachograph_due: Option<String>,
    pub notes: Option<String>,
    pub active: bool,
    /// Día en que salió de la flota (si está de baja).
    pub deactivated_on: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, TS)]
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
    active, created_at, updated_at, fuel_type, vin, mma_kg, purchase_date, purchase_price_cents, \
    deactivated_on, has_tachograph";

fn from_row(r: &Row) -> rusqlite::Result<Vehicle> {
    Ok(Vehicle {
        id: r.get(0)?,
        plate: r.get(1)?,
        brand: r.get(2)?,
        model: r.get(3)?,
        kind: r.get(4)?,
        fuel_type: r.get(20)?,
        vin: r.get(21)?,
        mma_kg: r.get(22)?,
        purchase_date: r.get(23)?,
        purchase_price_cents: r.get(24)?,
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
        deactivated_on: r.get(25)?,
        has_tachograph: r.get(26)?,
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
    if !FUEL_TYPES.contains(&input.fuel_type.as_str()) {
        return Err(AppError::validation("Combustible no válido"));
    }
    for (value, field) in [
        (input.monthly_cost_cents, "coste mensual"),
        (input.insurance_annual_cents, "coste del seguro"),
        (input.purchase_price_cents, "precio de compra"),
    ] {
        if value.is_some_and(|v| v < 0) {
            return Err(AppError::validation(format!("El {field} no puede ser negativo")));
        }
    }
    if input.mma_kg.is_some_and(|v| v <= 0) {
        return Err(AppError::validation("La MMA debe ser mayor que 0"));
    }
    let vin = clean(input.vin).map(|v| normalize_plate(&v));
    if vin.as_deref().is_some_and(|v| v.len() != 17) {
        return Err(AppError::validation("El número de bastidor (VIN) debe tener 17 caracteres"));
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
        fuel_type: input.fuel_type,
        vin,
        mma_kg: input.mma_kg,
        purchase_date: clean_date(input.purchase_date, "fecha de compra")?,
        purchase_price_cents: input.purchase_price_cents,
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
        has_tachograph: input.has_tachograph,
        tachograph_due: if input.has_tachograph {
            clean_date(input.tachograph_due, "revisión del tacógrafo")?
        } else {
            None
        },
        notes: clean(input.notes),
        costs_from: clean_date(input.costs_from, "fecha de los nuevos importes")?,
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

    let tx = crate::util::Atomic::begin(conn)?;
    tx.execute(
        "INSERT INTO vehicles (plate, brand, model, kind, ownership, monthly_cost_cents, \
         registration_date, contract_start, contract_end, contract_km_per_year, itv_due, \
         insurance_company, insurance_due, insurance_annual_cents, tachograph_due, notes, \
         fuel_type, vin, mma_kg, purchase_date, purchase_price_cents, has_tachograph) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, \
         ?17, ?18, ?19, ?20, ?21, ?22)",
        params![
            v.plate, v.brand, v.model, v.kind, v.ownership, v.monthly_cost_cents,
            v.registration_date, v.contract_start, v.contract_end, v.contract_km_per_year,
            v.itv_due, v.insurance_company, v.insurance_due, v.insurance_annual_cents,
            v.tachograph_due, v.notes, v.fuel_type, v.vin, v.mma_kg, v.purchase_date,
            v.purchase_price_cents, v.has_tachograph
        ],
    )?;
    let id = tx.last_insert_rowid();
    // Los importes iniciales valen para todo el pasado.
    tx.execute(
        "INSERT INTO vehicle_cost_history (vehicle_id, valid_from, monthly_cost_cents, insurance_annual_cents) \
         VALUES (?1, '0001-01-01', ?2, ?3)",
        params![id, v.monthly_cost_cents, v.insurance_annual_cents],
    )?;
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
    let old = get(conn, id)?;
    ensure_plate_free(conn, &v.plate, Some(id))?;
    let tx = crate::util::Atomic::begin(conn)?;
    if old.monthly_cost_cents != v.monthly_cost_cents || old.insurance_annual_cents != v.insurance_annual_cents {
        let from = v.costs_from.clone().unwrap_or_else(|| today().format(DATE_FMT).to_string());
        tx.execute(
            "INSERT INTO vehicle_cost_history (vehicle_id, valid_from, monthly_cost_cents, insurance_annual_cents) \
             VALUES (?1, ?2, ?3, ?4) ON CONFLICT (vehicle_id, valid_from) DO UPDATE SET \
             monthly_cost_cents = excluded.monthly_cost_cents, insurance_annual_cents = excluded.insurance_annual_cents",
            params![id, from, v.monthly_cost_cents, v.insurance_annual_cents],
        )?;
        // Una fecha anterior a cambios posteriores ya registrados los deja sin efecto.
        tx.execute(
            "DELETE FROM vehicle_cost_history WHERE vehicle_id = ?1 AND valid_from > ?2",
            params![id, from],
        )?;
    }
    tx.execute(
        "UPDATE vehicles SET plate = ?1, brand = ?2, model = ?3, kind = ?4, ownership = ?5, \
         monthly_cost_cents = ?6, registration_date = ?7, contract_start = ?8, \
         contract_end = ?9, contract_km_per_year = ?10, itv_due = ?11, \
         insurance_company = ?12, insurance_due = ?13, insurance_annual_cents = ?14, \
         tachograph_due = ?15, notes = ?16, fuel_type = ?17, vin = ?18, mma_kg = ?19, \
         purchase_date = ?20, purchase_price_cents = ?21, has_tachograph = ?22, \
         updated_at = datetime('now', 'localtime') WHERE id = ?23",
        params![
            v.plate, v.brand, v.model, v.kind, v.ownership, v.monthly_cost_cents,
            v.registration_date, v.contract_start, v.contract_end, v.contract_km_per_year,
            v.itv_due, v.insurance_company, v.insurance_due, v.insurance_annual_cents,
            v.tachograph_due, v.notes, v.fuel_type, v.vin, v.mma_kg, v.purchase_date,
            v.purchase_price_cents, v.has_tachograph, id
        ],
    )?;
    tx.commit()?;
    get(conn, id)
}

/// Retirar de la flota (en una fecha, por defecto hoy) o volver a activar.
/// No se borra nada para conservar el histórico de km y gastos. Al retirarlo se cierra su equipo.
pub fn set_active(conn: &Connection, id: i64, active: bool, date: Option<String>) -> AppResult<Vehicle> {
    get(conn, id)?;
    let tx = crate::util::Atomic::begin(conn)?;
    if active {
        tx.execute(
            "UPDATE vehicles SET active = 1, deactivated_on = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?1",
            [id],
        )?;
    } else {
        let date = clean_date(date, "fecha de baja")?.unwrap_or_else(|| today().format(DATE_FMT).to_string());
        tx.execute(
            "UPDATE vehicles SET active = 0, deactivated_on = ?1, updated_at = datetime('now', 'localtime') WHERE id = ?2",
            params![date, id],
        )?;
        crate::teams::end_open_for(&tx, Some(id), None, &date)?;
        crate::special_jobs::drop_retired(&tx, Some(id), None, &date)?;
    }
    tx.commit()?;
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
            fuel_type: "diesel".into(),
            vin: None,
            mma_kg: Some(3_500),
            purchase_date: None,
            purchase_price_cents: None,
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
            has_tachograph: false,
            tachograph_due: None,
            notes: Some("   ".into()),
            costs_from: None,
        }
    }

    #[test]
    fn cost_changes_keep_history() {
        let conn = open_in_memory().unwrap();
        let v = create(&conn, sample("1234BCD"), None).unwrap();
        let mut input = sample("1234BCD");
        input.monthly_cost_cents = Some(95_000);
        input.costs_from = Some("2026-06-01".into());
        update(&conn, v.id, input).unwrap();
        let h = cost_history(&conn, v.id).unwrap();
        assert_eq!(costs_at(&h, "2026-05-31").unwrap().monthly_cost_cents, Some(85_000));
        assert_eq!(costs_at(&h, "2026-06-15").unwrap().monthly_cost_cents, Some(95_000));
        // Editar otra cosa no añade filas.
        let mut same = sample("1234BCD");
        same.monthly_cost_cents = Some(95_000);
        same.model = Some("Daily 35".into());
        update(&conn, v.id, same).unwrap();
        assert_eq!(cost_history(&conn, v.id).unwrap().len(), 2);
    }

    #[test]
    fn retiring_a_vehicle_sets_the_date_and_ends_its_team() {
        let conn = open_in_memory().unwrap();
        let v = create(&conn, sample("1234BCD"), None).unwrap();
        let e = crate::employees::create(&conn, crate::employees::tests::sample("Ana")).unwrap();
        crate::teams::create(
            &conn,
            crate::teams::TeamInput {
                vehicle_id: v.id,
                driver_id: e.id,
                helper_id: None,
                start_date: "2026-01-01".into(),
                end_date: None,
                notes: None,
                kind: None,
            },
        )
        .unwrap();
        let off = set_active(&conn, v.id, false, Some("2026-10-15".into())).unwrap();
        assert_eq!(off.deactivated_on.as_deref(), Some("2026-10-15"));
        assert!(crate::teams::of_vehicle_on(&conn, v.id, "2026-10-16").unwrap().is_none());
        assert!(crate::teams::of_vehicle_on(&conn, v.id, "2026-10-15").unwrap().is_some());
        let on = set_active(&conn, v.id, true, None).unwrap();
        assert_eq!(on.deactivated_on, None);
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
    fn own_vehicle_with_financing_and_details() {
        let conn = open_in_memory().unwrap();
        let mut input = sample("1234BCD");
        input.ownership = "propio".into();
        input.fuel_type = "gasolina".into();
        input.vin = Some("vf1 ma000 123456789".into());
        input.purchase_date = Some("2024-02-01".into());
        input.purchase_price_cents = Some(3_200_000);
        input.monthly_cost_cents = Some(55_000);
        input.contract_start = Some("2024-02-01".into());
        input.contract_end = Some("2028-01-31".into());
        let v = create(&conn, input, None).unwrap();
        assert_eq!(v.fuel_type, "gasolina");
        assert_eq!(v.vin.as_deref(), Some("VF1MA000123456789"));
        assert_eq!(v.contract_end.as_deref(), Some("2028-01-31"));

        let mut bad = sample("5678BCD");
        bad.vin = Some("CORTO".into());
        assert!(create(&conn, bad, None).is_err());
        let mut bad = sample("5678BCD");
        bad.fuel_type = "carbon".into();
        assert!(create(&conn, bad, None).is_err());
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
        set_active(&conn, v.id, false, None).unwrap();
        assert!(list(&conn, false).unwrap().is_empty());
        assert_eq!(list(&conn, true).unwrap().len(), 1);
    }

    #[test]
    fn tachograph_is_opt_in() {
        let conn = open_in_memory().unwrap();
        let mut input = sample("1234BCD");
        input.tachograph_due = Some("2027-01-01".into());
        // Sin tacógrafo, la fecha de revisión no se guarda (ni avisa).
        assert_eq!(create(&conn, input.clone(), None).unwrap().tachograph_due, None);
        input.plate = "5678BCD".into();
        input.has_tachograph = true;
        let v = create(&conn, input, None).unwrap();
        assert!(v.has_tachograph);
        assert_eq!(v.tachograph_due.as_deref(), Some("2027-01-01"));
    }
}
