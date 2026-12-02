//! Importar desde Excel con plantillas: vehículos, trabajadores, histórico de km, tickets y gastos.
//!
//! Cada fila se importa con las mismas funciones (y validaciones) que usa la app. La vista previa
//! ensaya la importación completa y la deshace, así que los errores que muestra son exactamente
//! los que daría al importar de verdad.

use std::collections::HashMap;
use std::path::Path;

use calamine::{open_workbook_auto, Data, Reader};
use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;

use crate::employees::{self, EmployeeInput};
use crate::error::{AppError, AppResult};
use crate::expenses::{self, ExpenseInput};
use crate::exports::{write_workbook, Cell, Sheet};
use crate::fuel::{self, TicketInput};
use crate::odometer::{self, ReadingEntry};
use crate::util::{atomic, dry_run, DATE_FMT};
use crate::vehicles::{self, normalize_plate, VehicleInput};

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRow {
    /// Número de fila en el Excel (la cabecera es la 1).
    pub line: i64,
    pub summary: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub recognized_columns: Vec<String>,
    pub ignored_columns: Vec<String>,
    pub missing_columns: Vec<String>,
    pub rows: Vec<PreviewRow>,
    pub ok: i64,
    pub errors: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub imported: i64,
    pub skipped: i64,
}

/// Columna de una plantilla: clave interna, título, obligatoria, ejemplo y explicación.
struct Col {
    key: &'static str,
    title: &'static str,
    required: bool,
    example: &'static str,
    help: &'static str,
}

const fn col(key: &'static str, title: &'static str, required: bool, example: &'static str, help: &'static str) -> Col {
    Col { key, title, required, example, help }
}

const VEHICLES: &[Col] = &[
    col("plate", "Matrícula", true, "1234 BCD", ""),
    col("brand", "Marca", false, "Iveco", ""),
    col("model", "Modelo", false, "Daily 35S16", ""),
    col("kind", "Tipo", false, "Camión", "Camión, Furgoneta u Otro"),
    col("fuel", "Combustible", false, "Diésel", "Diésel, Gasolina, Eléctrico, Híbrido, GLP, GNC u Otro"),
    col("ownership", "Régimen", true, "Renting", "Renting, Leasing o Propio"),
    col("monthly", "Cuota o letra mensual", false, "890,00", "En euros"),
    col("contract_start", "Inicio contrato o financiación", false, "12/04/2022", ""),
    col("contract_end", "Fin contrato o última letra", false, "12/04/2027", ""),
    col("km_year", "Km/año contratados", false, "40000", "Solo renting"),
    col("registration", "Fecha matriculación", false, "12/04/2022", ""),
    col("purchase_date", "Fecha compra", false, "", "Solo propios"),
    col("purchase_price", "Precio compra", false, "", "Solo propios, en euros"),
    col("mma", "MMA (kg)", false, "3500", ""),
    col("vin", "Bastidor", false, "", "17 caracteres"),
    col("insurer", "Aseguradora", false, "Mapfre", ""),
    col("insurance", "Seguro anual", false, "1450,00", "En euros"),
    col("insurance_due", "Vencimiento seguro", false, "09/05/2027", ""),
    col("itv", "Próxima ITV", false, "12/12/2026", ""),
    col("tachograph", "Revisión tacógrafo", false, "", ""),
    col("km_now", "Km actuales", false, "148200", "Lo que marca hoy el cuentakilómetros"),
    col("notes", "Notas", false, "", ""),
];

const EMPLOYEES: &[Col] = &[
    col("name", "Nombre", true, "Antonio Ruiz", "Nombre y apellidos"),
    col("dni", "DNI / NIE", false, "12345678Z", ""),
    col("phone", "Teléfono", false, "600000000", ""),
    col("role", "Puesto", false, "Conductor", "Conductor, Ayudante, Oficina u Otro"),
    col("contract", "Tipo de contrato", false, "Indefinido", "Indefinido, Temporal, Fijo discontinuo, Autónomo u Otro"),
    col("hire", "Fecha alta", false, "01/03/2020", ""),
    col("contract_end", "Fin contrato", false, "", "Si es temporal"),
    col("cost", "Coste mensual", false, "2650,00", "Coste empresa en euros (lo da la gestoría)"),
    col("vacation", "Días vacaciones", false, "30", "Días naturales al año"),
    col("licenses", "Permisos", false, "B, C", ""),
    col("license_expiry", "Caducidad carnet", false, "", ""),
    col("cap_expiry", "Caducidad CAP", false, "", ""),
    col("card_expiry", "Caducidad tarjeta tacógrafo", false, "", ""),
    col("saturdays", "Trabaja los sábados", false, "No", "Sí si trabaja de lunes a sábado (si no se indica: de lunes a viernes)"),
    col("personal_days", "Asuntos propios al año", false, "0", "Días de libre disposición que le da el convenio (si no se indica: 0)"),
    col("notes", "Notas", false, "", ""),
];

const READINGS: &[Col] = &[
    col("date", "Fecha", true, "28/11/2026", ""),
    col("plate", "Matrícula", true, "1234 BCD", "Tiene que estar ya dado de alta"),
    col("km", "Km", true, "148350", "Lo que marcaba el cuentakilómetros"),
];

const TICKETS: &[Col] = &[
    col("date", "Fecha", true, "28/11/2026", ""),
    col("plate", "Matrícula", true, "1234 BCD", "Tiene que estar ya dado de alta"),
    col("amount", "Importe", true, "45,30", "En euros, IVA incluido"),
    col("liters", "Litros", false, "31,20", ""),
    col("payment", "Forma de pago", false, "Efectivo", "Efectivo (del dinero entregado a un trabajador), Tarjeta u Otro (lo pagaste tú, transferencia…). Si no se indica: efectivo"),
    col("employee", "Trabajador", false, "Antonio Ruiz", "Quién pagó; obligatorio si fue en efectivo"),
    col("station", "Gasolinera", false, "Repsol Getafe", ""),
    col("invoice", "Nº factura", false, "", ""),
    col("notes", "Notas", false, "", ""),
];

const EXPENSES: &[Col] = &[
    col("date", "Fecha", true, "10/11/2026", ""),
    col("category", "Categoría", true, "Reparación", "Mantenimiento, Reparación, Neumáticos, ITV, Tacógrafo, AdBlue, Peajes, Parking, Lavado, Multas, Seguros, Impuestos, Alquiler de vehículos, Daños y reclamaciones, Dietas, Formación, Teléfono, Suministros, Alquiler de nave, Gestoría, Bancos, Material u Otros"),
    col("amount", "Importe", true, "1480,00", "En euros, IVA incluido. En negativo si es una devolución o un abono"),
    col("description", "Concepto", false, "Embrague", ""),
    col("plate", "Matrícula", false, "1234 BCD", "Vacío si es un gasto general"),
    col("employee", "Trabajador", false, "", "Por ejemplo, el conductor de una multa"),
    col("supplier", "Proveedor", false, "Talleres Martín", ""),
    col("invoice", "Nº factura", false, "A-1020", ""),
    col("cash", "Pagado con efectivo", false, "No", "Sí si lo pagó el trabajador con el efectivo que se le entregó"),
    col("notes", "Notas", false, "", ""),
];

fn columns_of(kind: &str) -> AppResult<&'static [Col]> {
    Ok(match kind {
        "vehiculos" => VEHICLES,
        "trabajadores" => EMPLOYEES,
        "km" => READINGS,
        "combustible" => TICKETS,
        "gastos" => EXPENSES,
        _ => return Err(AppError::validation("Tipo de importación no válido")),
    })
}

/// Minúsculas, sin tildes ni signos: para comparar cabeceras y valores sin importar cómo se escriban.
fn norm(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' => 'a',
            'é' | 'è' => 'e',
            'í' => 'i',
            'ó' | 'ò' => 'o',
            'ú' | 'ü' => 'u',
            c => c,
        })
        .filter(|c| c.is_alphanumeric())
        .collect()
}

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

/// Plantilla Excel con la cabecera, una fila de ejemplo y una hoja de instrucciones.
pub fn write_template(kind: &str, path: &Path) -> AppResult<()> {
    let cols = columns_of(kind)?;
    let data = Sheet {
        name: "Datos".into(),
        columns: cols.iter().map(|c| (c.title, (c.title.len() as f64 + 4.0).max(12.0))).collect(),
        rows: vec![cols.iter().map(|c| if c.example.is_empty() { Cell::Empty } else { Cell::Text(c.example.into()) }).collect()],
    };
    let help = Sheet {
        name: "Instrucciones".into(),
        columns: vec![("Columna", 30.0), ("¿Obligatoria?", 14.0), ("Qué poner", 80.0)],
        rows: cols
            .iter()
            .map(|c| {
                vec![
                    Cell::Text(c.title.into()),
                    Cell::Text(if c.required { "Sí" } else { "No" }.into()),
                    Cell::Text(if c.help.is_empty() { "-".into() } else { c.help.into() }),
                ]
            })
            .chain(std::iter::once(vec![
                Cell::Text("Importante".into()),
                Cell::Empty,
                Cell::Text(
                    "Borra la fila de ejemplo antes de importar. Las fechas pueden ir como fecha de Excel o como 31/12/2026. \
                     Los importes, como número o con coma decimal (1.234,56)."
                        .into(),
                ),
            ]))
            .collect(),
    };
    write_workbook(path, vec![data, help])
}

// ---------------------------------------------------------------------------
// Lectura y conversión de celdas
// ---------------------------------------------------------------------------

/// Fila leída: valor de texto de cada columna reconocida.
type Row = HashMap<&'static str, String>;

fn cell_text(d: &Data) -> String {
    match d {
        Data::Empty => String::new(),
        Data::String(s) => s.trim().to_string(),
        Data::Float(f) if f.fract() == 0.0 => format!("{}", *f as i64),
        Data::Float(f) => f.to_string(),
        Data::Int(i) => i.to_string(),
        Data::Bool(b) => if *b { "sí" } else { "no" }.into(),
        Data::DateTime(dt) => dt
            .as_datetime()
            .map(|d| d.date().format(DATE_FMT).to_string())
            .unwrap_or_default(),
        Data::DateTimeIso(s) => s.chars().take(10).collect(),
        Data::DurationIso(s) => s.clone(),
        Data::Error(_) => String::new(),
    }
}

struct Parsed {
    recognized: Vec<String>,
    ignored: Vec<String>,
    missing: Vec<String>,
    /// (número de fila en el Excel, valores)
    rows: Vec<(i64, Row)>,
}

fn read_file(kind: &str, path: &Path) -> AppResult<Parsed> {
    let cols = columns_of(kind)?;
    let mut wb = open_workbook_auto(path)
        .map_err(|_| AppError::validation("No se puede leer el archivo. Tiene que ser un Excel (.xlsx o .xls) o .ods"))?;
    let sheet = wb
        .sheet_names()
        .first()
        .cloned()
        .ok_or_else(|| AppError::validation("El archivo no tiene hojas"))?;
    let range = wb.worksheet_range(&sheet).map_err(|e| AppError::validation(format!("No se puede leer la hoja: {e}")))?;
    let mut rows_iter = range.rows();
    let header = rows_iter.next().ok_or_else(|| AppError::validation("La hoja está vacía"))?;

    let mut map: Vec<Option<&'static str>> = Vec::new();
    let (mut recognized, mut ignored) = (Vec::new(), Vec::new());
    for h in header {
        let title = cell_text(h);
        let found = cols.iter().find(|c| norm(c.title) == norm(&title) || norm(c.key) == norm(&title));
        map.push(found.map(|c| c.key));
        match found {
            Some(c) => recognized.push(c.title.to_string()),
            None if !title.is_empty() => ignored.push(title),
            None => {}
        }
    }
    let missing = cols
        .iter()
        .filter(|c| c.required && !map.contains(&Some(c.key)))
        .map(|c| c.title.to_string())
        .collect();

    let mut rows = Vec::new();
    for (i, raw) in rows_iter.enumerate() {
        let mut row = Row::new();
        for (j, d) in raw.iter().enumerate() {
            if let Some(Some(key)) = map.get(j) {
                let v = cell_text(d);
                if !v.is_empty() {
                    row.insert(key, v);
                }
            }
        }
        if !row.is_empty() {
            rows.push((i as i64 + 2, row));
        }
    }
    Ok(Parsed { recognized, ignored, missing, rows })
}

fn text(row: &Row, key: &str) -> Option<String> {
    row.get(key).cloned()
}

/// Fechas: 2026-11-30, 30/11/2026, 30-11-26, 30.11.2026…
fn date(row: &Row, key: &str, label: &str) -> AppResult<Option<String>> {
    let Some(v) = row.get(key) else { return Ok(None) };
    let v = v.trim();
    for fmt in ["%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d/%m/%y", "%d-%m-%y", "%d.%m.%y"] {
        if let Ok(d) = chrono::NaiveDate::parse_from_str(v, fmt) {
            // Con %Y, "26" se leería como el año 26: esos casos los resuelve %y (2026).
            if fmt.contains("%Y") && chrono::Datelike::year(&d) < 1900 {
                continue;
            }
            return Ok(Some(d.format(DATE_FMT).to_string()));
        }
    }
    Err(AppError::validation(format!("«{label}»: «{v}» no es una fecha (usa 31/12/2026)")))
}

/// Importes en euros a céntimos: 1234,56 · 1.234,56 · 1234.56 · "45,30 €".
fn money(row: &Row, key: &str, label: &str) -> AppResult<Option<i64>> {
    let Some(v) = row.get(key) else { return Ok(None) };
    let cleaned: String = v.chars().filter(|c| c.is_ascii_digit() || matches!(c, ',' | '.' | '-')).collect();
    let normalized = match (cleaned.rfind(','), cleaned.rfind('.')) {
        // Coma decimal (formato español): quitar puntos de miles.
        (Some(c), Some(p)) if c > p => cleaned.replace('.', "").replace(',', "."),
        (Some(_), None) => cleaned.replace(',', "."),
        // Solo puntos y tres cifras tras el último: son miles ("1.480" = 1480 €).
        (None, Some(p)) if cleaned.len() - p - 1 == 3 => cleaned.replace('.', ""),
        // Punto decimal: quitar comas de miles.
        _ => cleaned.replace(',', ""),
    };
    normalized
        .parse::<f64>()
        .map(|f| Some((f * 100.0).round() as i64))
        .map_err(|_| AppError::validation(format!("«{label}»: «{v}» no es un importe")))
}

fn integer(row: &Row, key: &str, label: &str) -> AppResult<Option<i64>> {
    let Some(v) = row.get(key) else { return Ok(None) };
    // "148.200", "148200" y "148200,5" valen (los decimales se ignoran).
    let base = v.split(',').next().unwrap_or(v);
    let digits: String = base.chars().filter(|c| c.is_ascii_digit()).collect();
    digits
        .parse::<i64>()
        .map(Some)
        .map_err(|_| AppError::validation(format!("«{label}»: «{v}» no es un número")))
}

/// Valor de una lista cerrada escrito como sea ("Camión", "camion", "CAMIÓN").
fn choice(row: &Row, key: &str, label: &str, options: &[(&str, &'static str)], default: Option<&'static str>) -> AppResult<Option<String>> {
    let Some(v) = row.get(key) else { return Ok(default.map(String::from)) };
    options
        .iter()
        .find(|(name, _)| norm(name) == norm(v))
        .map(|(_, value)| Some(value.to_string()))
        .ok_or_else(|| {
            let valid = options.iter().map(|(n, _)| *n).collect::<Vec<_>>().join(", ");
            AppError::validation(format!("«{label}»: «{v}» no vale. Opciones: {valid}"))
        })
}

fn vehicle_id(conn: &Connection, plate: &str) -> AppResult<i64> {
    let plate = normalize_plate(plate);
    conn.query_row("SELECT id FROM vehicles WHERE plate = ?1", [&plate], |r| r.get(0))
        .map_err(|_| AppError::validation(format!("No hay ningún vehículo con matrícula {plate}: dalo de alta antes")))
}

fn employee_id(conn: &Connection, name: &str) -> AppResult<i64> {
    let target = norm(name);
    let mut stmt = conn.prepare("SELECT id, name FROM employees")?;
    let all = stmt
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    all.into_iter()
        .find(|(_, n)| norm(n) == target)
        .map(|(id, _)| id)
        .ok_or_else(|| AppError::validation(format!("No hay ningún trabajador llamado «{name}»: dalo de alta antes")))
}

fn required(row: &Row, key: &str, label: &str) -> AppResult<String> {
    text(row, key).ok_or_else(|| AppError::validation(format!("Falta «{label}»")))
}

// ---------------------------------------------------------------------------
// Importar una fila
// ---------------------------------------------------------------------------

const KINDS: &[(&str, &str)] = &[("Camión", "camion"), ("Camion", "camion"), ("Furgoneta", "furgoneta"), ("Otro", "otro")];
const FUELS: &[(&str, &str)] = &[
    ("Diésel", "diesel"),
    ("Gasóleo", "diesel"),
    ("Gasoil", "diesel"),
    ("Gasolina", "gasolina"),
    ("Eléctrico", "electrico"),
    ("Híbrido", "hibrido"),
    ("GLP", "glp"),
    ("GNC", "gnc"),
    ("Otro", "otro"),
];
const OWNERSHIPS: &[(&str, &str)] = &[("Renting", "renting"), ("Leasing", "leasing"), ("Propio", "propio")];
const ROLES: &[(&str, &str)] = &[("Conductor", "conductor"), ("Ayudante", "ayudante"), ("Mozo", "ayudante"), ("Oficina", "oficina"), ("Otro", "otro")];
const CONTRACTS: &[(&str, &str)] = &[
    ("Indefinido", "indefinido"),
    ("Temporal", "temporal"),
    ("Fijo discontinuo", "fijo_discontinuo"),
    ("Autónomo", "autonomo"),
    ("Otro", "otro"),
];
const PAYMENTS: &[(&str, &str)] = &[
    ("Efectivo", "efectivo"),
    ("Tarjeta", "tarjeta"),
    ("Otro", "otro"),
    ("Transferencia", "otro"),
    ("Pagado por mí", "otro"),
];
const YES_NO: &[(&str, &str)] = &[("Sí", "1"), ("X", "1"), ("No", "0")];

/// Nombres de categoría que se aceptan: los de la app y algunas formas cortas habituales.
fn category_options() -> Vec<(&'static str, &'static str)> {
    let aliases = [
        ("Multa", "multas"),
        ("Seguros", "seguros"),
        ("Telefonía", "telefonia"),
        ("Impuestos", "impuestos"),
        ("AdBlue", "adblue"),
        ("Alquiler de vehículo", "alquiler_vehiculos"),
        ("Daños", "danos"),
        ("Dietas", "dietas"),
        ("Suministros", "suministros"),
        ("Alquiler de nave", "alquiler_local"),
        ("Alquiler de local", "alquiler_local"),
        ("Bancos", "bancos"),
        ("Material", "material"),
    ];
    expenses::CATEGORIES.iter().map(|(code, label)| (*label, *code)).chain(aliases).collect()
}

/// Importa una fila y devuelve un resumen legible.
fn import_row(conn: &Connection, kind: &str, row: &Row) -> AppResult<String> {
    match kind {
        "vehiculos" => {
            let plate = required(row, "plate", "Matrícula")?;
            let input = VehicleInput {
                plate: plate.clone(),
                brand: text(row, "brand"),
                model: text(row, "model"),
                kind: choice(row, "kind", "Tipo", KINDS, Some("camion"))?.unwrap_or_default(),
                fuel_type: choice(row, "fuel", "Combustible", FUELS, Some("diesel"))?.unwrap_or_default(),
                vin: text(row, "vin"),
                mma_kg: integer(row, "mma", "MMA")?,
                purchase_date: date(row, "purchase_date", "Fecha compra")?,
                purchase_price_cents: money(row, "purchase_price", "Precio compra")?,
                ownership: choice(row, "ownership", "Régimen", OWNERSHIPS, None)?
                    .ok_or_else(|| AppError::validation("Falta «Régimen»"))?,
                monthly_cost_cents: money(row, "monthly", "Cuota o letra mensual")?,
                registration_date: date(row, "registration", "Fecha matriculación")?,
                contract_start: date(row, "contract_start", "Inicio contrato")?,
                contract_end: date(row, "contract_end", "Fin contrato")?,
                contract_km_per_year: integer(row, "km_year", "Km/año contratados")?,
                itv_due: date(row, "itv", "Próxima ITV")?,
                insurance_company: text(row, "insurer"),
                insurance_due: date(row, "insurance_due", "Vencimiento seguro")?,
                insurance_annual_cents: money(row, "insurance", "Seguro anual")?,
                // Si trae fecha de revisión del tacógrafo, es que lo lleva.
                has_tachograph: row.contains_key("tachograph"),
                tachograph_due: date(row, "tachograph", "Revisión tacógrafo")?,
                notes: text(row, "notes"),
                costs_from: None,
            };
            let km = integer(row, "km_now", "Km actuales")?;
            let v = vehicles::create(conn, input, km)?;
            Ok(format!("{} {}", v.plate, [v.brand, v.model].into_iter().flatten().collect::<Vec<_>>().join(" ")))
        }
        "trabajadores" => {
            let input = EmployeeInput {
                name: required(row, "name", "Nombre")?,
                dni: text(row, "dni"),
                phone: text(row, "phone"),
                notes: text(row, "notes"),
                role: choice(row, "role", "Puesto", ROLES, Some("conductor"))?.unwrap_or_default(),
                contract_type: choice(row, "contract", "Tipo de contrato", CONTRACTS, None)?,
                hire_date: date(row, "hire", "Fecha alta")?,
                contract_end: date(row, "contract_end", "Fin contrato")?,
                monthly_cost_cents: money(row, "cost", "Coste mensual")?,
                vacation_days_per_year: integer(row, "vacation", "Días vacaciones")?.unwrap_or(30),
                license_types: text(row, "licenses"),
                license_expiry: date(row, "license_expiry", "Caducidad carnet")?,
                // Si trae caducidad de CAP o de tarjeta de tacógrafo, es conductor profesional.
                professional_driver: row.contains_key("cap_expiry") || row.contains_key("card_expiry"),
                cap_expiry: date(row, "cap_expiry", "Caducidad CAP")?,
                tachograph_card_expiry: date(row, "card_expiry", "Caducidad tarjeta tacógrafo")?,
                work_days: if choice(row, "saturdays", "Trabaja los sábados", YES_NO, Some("0"))?.as_deref() == Some("1") {
                    "123456".into()
                } else {
                    crate::calendar::DEFAULT_WORK_DAYS.into()
                },
                vacation_counting: None,
                personal_days_per_year: integer(row, "personal_days", "Asuntos propios al año")?.unwrap_or(0),
                costs_from: None,
            };
            Ok(employees::create(conn, input)?.name)
        }
        "km" => {
            let day = date(row, "date", "Fecha")?.ok_or_else(|| AppError::validation("Falta «Fecha»"))?;
            let plate = required(row, "plate", "Matrícula")?;
            let km = integer(row, "km", "Km")?.ok_or_else(|| AppError::validation("Falta «Km»"))?;
            let vid = vehicle_id(conn, &plate)?;
            odometer::save_daily(conn, &day, &[ReadingEntry { vehicle_id: vid, km: Some(km) }])?;
            Ok(format!("{} · {} · {km} km", normalize_plate(&plate), crate::util::fmt_date(&day)))
        }
        "combustible" => {
            let day = date(row, "date", "Fecha")?.ok_or_else(|| AppError::validation("Falta «Fecha»"))?;
            let plate = required(row, "plate", "Matrícula")?;
            let amount = money(row, "amount", "Importe")?.ok_or_else(|| AppError::validation("Falta «Importe»"))?;
            let employee = match text(row, "employee") {
                Some(n) => Some(employee_id(conn, &n)?),
                None => None,
            };
            let t = fuel::create_ticket(
                conn,
                TicketInput {
                    ticket_date: day,
                    vehicle_id: vehicle_id(conn, &plate)?,
                    employee_id: employee,
                    payment: choice(row, "payment", "Forma de pago", PAYMENTS, Some("efectivo"))?.unwrap_or_default(),
                    amount_cents: amount,
                    liters_centis: money(row, "liters", "Litros")?,
                    station: text(row, "station"),
                    invoice_number: text(row, "invoice"),
                    with_invoice: false,
                    notes: text(row, "notes"),
                },
            )?;
            Ok(format!("{} · {} · {}", t.plate, crate::util::fmt_date(&t.ticket_date), crate::util::fmt_euros(t.amount_cents)))
        }
        "gastos" => {
            let day = date(row, "date", "Fecha")?.ok_or_else(|| AppError::validation("Falta «Fecha»"))?;
            let vehicle = match text(row, "plate") {
                Some(p) => Some(vehicle_id(conn, &p)?),
                None => None,
            };
            let employee = match text(row, "employee") {
                Some(n) => Some(employee_id(conn, &n)?),
                None => None,
            };
            let x = expenses::create(
                conn,
                ExpenseInput {
                    expense_date: day,
                    category: choice(row, "category", "Categoría", &category_options(), None)?
                        .ok_or_else(|| AppError::validation("Falta «Categoría»"))?,
                    vehicle_id: vehicle,
                    employee_id: employee,
                    amount_cents: money(row, "amount", "Importe")?.ok_or_else(|| AppError::validation("Falta «Importe»"))?,
                    description: text(row, "description"),
                    supplier: text(row, "supplier"),
                    invoice_number: text(row, "invoice"),
                    with_invoice: false,
                    notes: text(row, "notes"),
                    paid_with_cash: choice(row, "cash", "Pagado con efectivo", YES_NO, Some("0"))?.as_deref() == Some("1"),
                },
            )?;
            let what = x.description.clone().unwrap_or_else(|| expenses::category_label(&x.category).to_string());
            Ok(format!("{what} · {} · {}", crate::util::fmt_date(&x.expense_date), crate::util::fmt_euros(x.amount_cents)))
        }
        _ => Err(AppError::validation("Tipo de importación no válido")),
    }
}

/// Importa todas las filas: cada una por separado (una fila mala no impide las demás).
fn run(conn: &Connection, kind: &str, parsed: &Parsed) -> Vec<PreviewRow> {
    parsed
        .rows
        .iter()
        .map(|(line, row)| match atomic(conn, |c| import_row(c, kind, row)) {
            Ok(summary) => PreviewRow { line: *line, summary, error: None },
            Err(e) => PreviewRow {
                line: *line,
                summary: row.values().take(3).cloned().collect::<Vec<_>>().join(" · "),
                error: Some(e.to_string()),
            },
        })
        .collect()
}

/// Ensaya la importación completa y la deshace: muestra qué filas entrarían y cuáles no.
pub fn preview(conn: &Connection, kind: &str, path: &Path) -> AppResult<ImportPreview> {
    let parsed = read_file(kind, path)?;
    let rows = if parsed.missing.is_empty() { dry_run(conn, |c| Ok(run(c, kind, &parsed)))? } else { Vec::new() };
    let errors = rows.iter().filter(|r| r.error.is_some()).count() as i64;
    Ok(ImportPreview {
        recognized_columns: parsed.recognized,
        ignored_columns: parsed.ignored,
        missing_columns: parsed.missing,
        ok: rows.len() as i64 - errors,
        errors,
        rows,
    })
}

/// Importa de verdad las filas correctas; las que tienen errores se saltan.
pub fn commit(conn: &Connection, kind: &str, path: &Path) -> AppResult<ImportResult> {
    let parsed = read_file(kind, path)?;
    if !parsed.missing.is_empty() {
        return Err(AppError::validation(format!("Faltan columnas obligatorias: {}", parsed.missing.join(", "))));
    }
    let rows = atomic(conn, |c| Ok(run(c, kind, &parsed)))?;
    let skipped = rows.iter().filter(|r| r.error.is_some()).count() as i64;
    Ok(ImportResult { imported: rows.len() as i64 - skipped, skipped })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("gt-import-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(name)
    }

    fn sheet(rows: Vec<Vec<&str>>, header: Vec<&'static str>) -> Sheet {
        Sheet {
            name: "Datos".into(),
            columns: header.into_iter().map(|h| (h, 12.0)).collect(),
            rows: rows
                .into_iter()
                .map(|r| r.into_iter().map(|v| if v.is_empty() { Cell::Empty } else { Cell::Text(v.into()) }).collect())
                .collect(),
        }
    }

    #[test]
    fn templates_are_generated_for_every_kind() {
        for kind in ["vehiculos", "trabajadores", "km", "combustible", "gastos"] {
            let path = temp(&format!("plantilla-{kind}.xlsx"));
            write_template(kind, &path).unwrap();
            // La plantilla se puede leer y reconoce todas sus columnas.
            let parsed = read_file(kind, &path).unwrap();
            assert!(parsed.missing.is_empty() && parsed.ignored.is_empty(), "{kind}");
        }
    }

    #[test]
    fn preview_reports_errors_without_saving_and_commit_imports_valid_rows() {
        let conn = open_in_memory().unwrap();
        let path = temp("vehiculos.xlsx");
        write_workbook(
            &path,
            vec![sheet(
                vec![
                    vec!["1234 bcd", "Iveco", "camión", "Renting", "890,00", "148.200", "x"],
                    vec!["5678 CDF", "Ford", "Furgoneta", "Alquiler", "", "", ""],
                    vec!["9999 FFF", "", "", "propio", "", "", ""],
                ],
                vec!["Matricula", "Marca", "Tipo", "Régimen", "Cuota o letra mensual", "Km actuales", "Columna rara"],
            )],
        )
        .unwrap();

        let p = preview(&conn, "vehiculos", &path).unwrap();
        assert_eq!((p.ok, p.errors), (2, 1));
        assert_eq!(p.ignored_columns, vec!["Columna rara".to_string()]);
        assert!(p.rows[1].error.as_deref().unwrap().contains("Alquiler"));
        // La vista previa no guarda nada.
        assert!(vehicles::list(&conn, true).unwrap().is_empty());

        let r = commit(&conn, "vehiculos", &path).unwrap();
        assert_eq!((r.imported, r.skipped), (2, 1));
        let list = vehicles::list(&conn, true).unwrap();
        let v = list.iter().find(|i| i.vehicle.plate == "1234BCD").unwrap();
        assert_eq!(v.vehicle.monthly_cost_cents, Some(89_000));
        assert_eq!(v.last_km, Some(148_200));
    }

    #[test]
    fn imports_expenses_with_lookups_and_spanish_formats() {
        let conn = open_in_memory().unwrap();
        vehicles::create(&conn, vehicles::tests::sample("1234BCD"), None).unwrap();
        employees::create(&conn, employees::tests::sample("Manuel López")).unwrap();
        let path = temp("gastos.xlsx");
        write_workbook(
            &path,
            vec![sheet(
                vec![
                    vec!["10/11/2026", "Multa", "200", "Exceso velocidad", "1234-BCD", "manuel lopez"],
                    vec!["2026-11-12", "Reparación", "1.480,50 €", "Embrague", "", ""],
                    vec!["12/11/2026", "Peajes", "35,5", "", "0000ZZZ", ""],
                ],
                vec!["Fecha", "Categoría", "Importe", "Concepto", "Matrícula", "Trabajador"],
            )],
        )
        .unwrap();
        let r = commit(&conn, "gastos", &path).unwrap();
        assert_eq!((r.imported, r.skipped), (2, 1));
        let list = expenses::list(&conn, "2026-11-01", "2026-11-30").unwrap();
        let repair = list.iter().find(|x| x.category == "reparacion").unwrap();
        assert_eq!(repair.amount_cents, 148_050);
        let fine = list.iter().find(|x| x.category == "multas").unwrap();
        assert_eq!(fine.employee_name.as_deref(), Some("Manuel López"));
    }

    #[test]
    fn money_and_dates_accept_common_spanish_formats() {
        let row: Row = [("a", "1.234,56 €".to_string()), ("b", "1234.5".to_string()), ("c", "45".to_string())]
            .into_iter()
            .collect();
        assert_eq!(money(&row, "a", "x").unwrap(), Some(123_456));
        assert_eq!(money(&row, "b", "x").unwrap(), Some(123_450));
        assert_eq!(money(&row, "c", "x").unwrap(), Some(4_500));
        let thousands: Row = [("t", "1.480".to_string())].into_iter().collect();
        assert_eq!(money(&thousands, "t", "x").unwrap(), Some(148_000));
        let d: Row = [("d", "5/3/26".to_string())].into_iter().collect();
        assert_eq!(date(&d, "d", "x").unwrap().as_deref(), Some("2026-03-05"));
    }
}
