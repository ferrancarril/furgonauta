//! Exportar a Excel y preparar el paquete mensual para la gestoría.

use std::collections::HashSet;
use std::fs::File;
use std::io;
use std::path::Path;

use rusqlite::Connection;
use rust_xlsxwriter::{ExcelDateTime, Format, FormatAlign, Workbook, XlsxError};
use serde::Serialize;
use ts_rs::TS;
use zip::write::SimpleFileOptions;

use crate::analytics;
use crate::employees;
use crate::error::{AppError, AppResult};
use crate::expenses;
use crate::fuel;
use crate::invoices;
use crate::util::parse_date;
use crate::vehicles;

impl From<XlsxError> for AppError {
    fn from(e: XlsxError) -> Self {
        AppError::Internal(format!("al crear el Excel: {e}"))
    }
}

/// Una celda de la hoja de cálculo.
pub enum Cell {
    Text(String),
    /// Céntimos: se escribe en euros con formato de moneda.
    Money(i64),
    Int(i64),
    Decimal(f64),
    /// Fecha ISO: se escribe como fecha de verdad de Excel.
    Date(String),
    Empty,
}

impl From<Option<String>> for Cell {
    fn from(v: Option<String>) -> Self {
        v.map(Cell::Text).unwrap_or(Cell::Empty)
    }
}

pub struct Sheet {
    pub name: String,
    /// (título, ancho)
    pub columns: Vec<(&'static str, f64)>,
    pub rows: Vec<Vec<Cell>>,
}

fn opt_date(d: &Option<String>) -> Cell {
    d.clone().map(Cell::Date).unwrap_or(Cell::Empty)
}
fn opt_money(c: Option<i64>) -> Cell {
    c.map(Cell::Money).unwrap_or(Cell::Empty)
}
fn opt_int(c: Option<i64>) -> Cell {
    c.map(Cell::Int).unwrap_or(Cell::Empty)
}

/// Escribe varias hojas con cabecera en negrita, filtros, primera fila fija y formatos de
/// fecha y moneda en español.
pub fn write_workbook(path: &Path, sheets: Vec<Sheet>) -> AppResult<()> {
    let mut wb = Workbook::new();
    let header = Format::new().set_bold().set_background_color("#E7EBFB").set_align(FormatAlign::Center);
    let money = Format::new().set_num_format("#,##0.00 \"€\"");
    let date = Format::new().set_num_format("dd/mm/yyyy");
    let decimal = Format::new().set_num_format("#,##0.00");
    let int = Format::new().set_num_format("#,##0");

    for sheet in sheets {
        let ws = wb.add_worksheet();
        ws.set_name(&sheet.name)?;
        for (c, (title, width)) in sheet.columns.iter().enumerate() {
            ws.write_string_with_format(0, c as u16, *title, &header)?;
            ws.set_column_width(c as u16, *width)?;
        }
        for (r, row) in sheet.rows.iter().enumerate() {
            let r = r as u32 + 1;
            for (c, cell) in row.iter().enumerate() {
                let c = c as u16;
                match cell {
                    Cell::Text(s) => {
                        ws.write_string(r, c, s)?;
                    }
                    Cell::Money(cents) => {
                        ws.write_number_with_format(r, c, *cents as f64 / 100.0, &money)?;
                    }
                    Cell::Int(n) => {
                        ws.write_number_with_format(r, c, *n as f64, &int)?;
                    }
                    Cell::Decimal(n) => {
                        ws.write_number_with_format(r, c, *n, &decimal)?;
                    }
                    Cell::Date(iso) => match ExcelDateTime::parse_from_str(iso) {
                        Ok(d) => {
                            ws.write_datetime_with_format(r, c, &d, &date)?;
                        }
                        Err(_) => {
                            ws.write_string(r, c, iso)?;
                        }
                    },
                    Cell::Empty => {}
                }
            }
        }
        ws.set_freeze_panes(1, 0)?;
        if !sheet.rows.is_empty() {
            ws.autofilter(0, 0, sheet.rows.len() as u32, sheet.columns.len().saturating_sub(1) as u16)?;
        }
    }
    wb.save(path)?;
    Ok(())
}

fn ticket_sheet(tickets: &[fuel::Ticket]) -> Sheet {
    Sheet {
        name: "Combustible".into(),
        columns: vec![
            ("Fecha", 12.0),
            ("Vehículo", 11.0),
            ("Pagó", 22.0),
            ("Forma de pago", 14.0),
            ("Gasolinera", 22.0),
            ("Litros", 10.0),
            ("Importe", 12.0),
            ("Nº factura", 16.0),
            ("Con factura", 11.0),
            ("Notas", 30.0),
        ],
        rows: tickets
            .iter()
            .map(|t| {
                vec![
                    Cell::Date(t.ticket_date.clone()),
                    Cell::Text(t.plate.clone()),
                    t.employee_name.clone().into(),
                    Cell::Text(
                        match t.payment.as_str() {
                            "efectivo" => "Efectivo",
                            "tarjeta" => "Tarjeta",
                            _ => "Otro",
                        }
                        .into(),
                    ),
                    t.station.clone().into(),
                    t.liters_centis.map(|l| Cell::Decimal(l as f64 / 100.0)).unwrap_or(Cell::Empty),
                    Cell::Money(t.amount_cents),
                    t.invoice_number.clone().into(),
                    Cell::Text(if t.with_invoice { "Sí" } else { "No" }.into()),
                    t.notes.clone().into(),
                ]
            })
            .collect(),
    }
}

fn expense_sheet(name: &str, items: &[&expenses::Expense]) -> Sheet {
    Sheet {
        name: name.into(),
        columns: vec![
            ("Fecha", 12.0),
            ("Categoría", 18.0),
            ("Concepto", 32.0),
            ("Proveedor", 22.0),
            ("Vehículo", 11.0),
            ("Trabajador", 22.0),
            ("Importe", 12.0),
            ("Nº factura", 16.0),
            ("Con factura", 11.0),
            ("Pagado con efectivo", 12.0),
            ("Notas", 30.0),
        ],
        rows: items
            .iter()
            .map(|x| {
                vec![
                    Cell::Date(x.expense_date.clone()),
                    Cell::Text(crate::expenses::category_label(&x.category).into()),
                    x.description.clone().into(),
                    x.supplier.clone().into(),
                    x.plate.clone().into(),
                    x.employee_name.clone().into(),
                    Cell::Money(x.amount_cents),
                    x.invoice_number.clone().into(),
                    Cell::Text(if x.with_invoice { "Sí" } else { "No" }.into()),
                    Cell::Text(if x.paid_with_cash { "Sí" } else { "No" }.into()),
                    x.notes.clone().into(),
                ]
            })
            .collect(),
    }
}

fn km_sheet(conn: &Connection, from: &str, to: &str) -> AppResult<Sheet> {
    let mut stmt = conn.prepare(
        "SELECT reading_date, plate, km, delta FROM ( \
           SELECT r.reading_date, v.plate, r.km, \
                  r.km - LAG(r.km) OVER (PARTITION BY r.vehicle_id ORDER BY r.reading_date) AS delta \
           FROM odometer_readings r JOIN vehicles v ON v.id = r.vehicle_id) \
         WHERE reading_date BETWEEN ?1 AND ?2 ORDER BY reading_date, plate",
    )?;
    let rows = stmt
        .query_map([from, to], |r| {
            Ok(vec![
                Cell::Date(r.get(0)?),
                Cell::Text(r.get(1)?),
                Cell::Int(r.get(2)?),
                opt_int(r.get(3)?),
            ])
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Sheet {
        name: "Kilometraje".into(),
        columns: vec![("Fecha", 12.0), ("Vehículo", 11.0), ("Cuentakilómetros", 16.0), ("Recorridos", 12.0)],
        rows,
    })
}

fn payroll_sheet(conn: &Connection, from: &str, to: &str) -> AppResult<Sheet> {
    let mut stmt = conn.prepare(
        "SELECT p.month, e.name, e.role, p.cost_cents FROM payroll p JOIN employees e ON e.id = p.employee_id \
         WHERE p.month BETWEEN substr(?1, 1, 7) AND substr(?2, 1, 7) ORDER BY p.month, e.name",
    )?;
    let rows = stmt
        .query_map([from, to], |r| {
            Ok(vec![Cell::Text(r.get(0)?), Cell::Text(r.get(1)?), Cell::Text(r.get(2)?), Cell::Money(r.get(3)?)])
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Sheet {
        name: "Nóminas".into(),
        columns: vec![("Mes", 10.0), ("Trabajador", 24.0), ("Puesto", 12.0), ("Coste empresa", 14.0)],
        rows,
    })
}

fn vehicles_sheet(conn: &Connection) -> AppResult<Sheet> {
    let rows = vehicles::list(conn, true)?
        .into_iter()
        .map(|i| {
            let v = i.vehicle;
            vec![
                Cell::Text(v.plate),
                v.brand.into(),
                v.model.into(),
                Cell::Text(v.kind),
                Cell::Text(v.fuel_type),
                Cell::Text(v.ownership),
                opt_money(v.monthly_cost_cents),
                opt_date(&v.contract_start),
                opt_date(&v.contract_end),
                opt_int(v.contract_km_per_year),
                opt_date(&v.registration_date),
                opt_date(&v.purchase_date),
                opt_money(v.purchase_price_cents),
                opt_int(v.mma_kg),
                v.vin.into(),
                v.insurance_company.into(),
                opt_money(v.insurance_annual_cents),
                opt_date(&v.insurance_due),
                opt_date(&v.itv_due),
                opt_date(&v.tachograph_due),
                opt_int(i.last_km),
                Cell::Text(if v.active { "Sí" } else { "No" }.into()),
                v.notes.into(),
            ]
        })
        .collect();
    Ok(Sheet {
        name: "Vehículos".into(),
        columns: vec![
            ("Matrícula", 11.0),
            ("Marca", 14.0),
            ("Modelo", 16.0),
            ("Tipo", 11.0),
            ("Combustible", 12.0),
            ("Régimen", 10.0),
            ("Cuota o letra mensual", 14.0),
            ("Inicio contrato", 13.0),
            ("Fin contrato / última letra", 15.0),
            ("Km/año contratados", 13.0),
            ("Matriculación", 13.0),
            ("Fecha compra", 13.0),
            ("Precio compra", 13.0),
            ("MMA (kg)", 10.0),
            ("Bastidor", 20.0),
            ("Aseguradora", 16.0),
            ("Seguro anual", 12.0),
            ("Vencimiento seguro", 13.0),
            ("Próxima ITV", 12.0),
            ("Revisión tacógrafo", 13.0),
            ("Último km", 11.0),
            ("Activo", 8.0),
            ("Notas", 30.0),
        ],
        rows,
    })
}

fn employees_sheet(conn: &Connection) -> AppResult<Sheet> {
    let rows = employees::all(conn, true)?
        .into_iter()
        .map(|e| {
            vec![
                Cell::Text(e.name),
                e.dni.into(),
                e.phone.into(),
                Cell::Text(e.role),
                e.contract_type.into(),
                opt_date(&e.hire_date),
                opt_date(&e.contract_end),
                opt_money(e.monthly_cost_cents),
                Cell::Int(e.vacation_days_per_year),
                e.license_types.into(),
                opt_date(&e.license_expiry),
                opt_date(&e.cap_expiry),
                opt_date(&e.tachograph_card_expiry),
                Cell::Text(if e.active { "Sí" } else { "No" }.into()),
                e.notes.into(),
            ]
        })
        .collect();
    Ok(Sheet {
        name: "Trabajadores".into(),
        columns: vec![
            ("Nombre", 24.0),
            ("DNI / NIE", 12.0),
            ("Teléfono", 12.0),
            ("Puesto", 12.0),
            ("Contrato", 14.0),
            ("Fecha alta", 12.0),
            ("Fin contrato", 12.0),
            ("Coste mensual", 13.0),
            ("Días vacaciones", 11.0),
            ("Permisos", 10.0),
            ("Caducidad carnet", 13.0),
            ("Caducidad CAP", 13.0),
            ("Caducidad tarjeta tacógrafo", 15.0),
            ("Activo", 8.0),
            ("Notas", 30.0),
        ],
        rows,
    })
}

fn analytics_sheets(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Sheet>> {
    let a = analytics::build(conn, &from[..7], &to[..7])?;
    let months = Sheet {
        name: "Coste por mes".into(),
        columns: vec![
            ("Mes", 10.0),
            ("Km", 10.0),
            ("Personal", 13.0),
            ("Cuotas y seguros", 14.0),
            ("Combustible", 13.0),
            ("Otros gastos", 13.0),
            ("Total", 13.0),
            ("€/km", 9.0),
        ],
        rows: a
            .months
            .iter()
            .map(|m| {
                vec![
                    Cell::Text(m.month.clone()),
                    Cell::Int(m.km),
                    Cell::Money(m.staff_cents),
                    Cell::Money(m.vehicle_fixed_cents),
                    Cell::Money(m.fuel_cents),
                    Cell::Money(m.expenses_cents),
                    Cell::Money(m.total_cents),
                    m.cents_per_km.map(|c| Cell::Decimal(c / 100.0)).unwrap_or(Cell::Empty),
                ]
            })
            .collect(),
    };
    let vehicles = Sheet {
        name: "Coste por vehículo".into(),
        columns: vec![
            ("Vehículo", 11.0),
            ("Km", 10.0),
            ("Combustible", 13.0),
            ("Litros", 10.0),
            ("Gastos", 12.0),
            ("Cuotas y seguro", 14.0),
            ("Total", 13.0),
            ("€/km", 9.0),
            ("l/100 km", 9.0),
        ],
        rows: a
            .vehicles
            .iter()
            .map(|v| {
                vec![
                    Cell::Text(v.plate.clone()),
                    Cell::Int(v.km),
                    Cell::Money(v.fuel_cents),
                    Cell::Decimal(v.liters_centis as f64 / 100.0),
                    Cell::Money(v.expenses_cents),
                    Cell::Money(v.fixed_cents),
                    Cell::Money(v.total_cents),
                    v.cents_per_km.map(|c| Cell::Decimal(c / 100.0)).unwrap_or(Cell::Empty),
                    v.liters_per_100km.map(Cell::Decimal).unwrap_or(Cell::Empty),
                ]
            })
            .collect(),
    };
    Ok(vec![months, vehicles])
}

/// Libro de facturas emitidas, para la gestoría.
fn invoices_sheet(conn: &Connection, from: &str, to: &str) -> AppResult<Sheet> {
    let issued: Vec<_> = invoices::list_invoices(conn, from, to)?.into_iter().filter(|f| f.status == "emitida").rev().collect();
    Ok(Sheet {
        name: "Facturas emitidas".into(),
        columns: vec![
            ("Fecha", 12.0),
            ("Número", 12.0),
            ("Emisor", 28.0),
            ("Cliente", 28.0),
            ("NIF/CIF cliente", 14.0),
            ("Base", 13.0),
            ("% IVA", 8.0),
            ("IVA", 12.0),
            ("% IRPF", 8.0),
            ("Retención", 12.0),
            ("Total", 13.0),
            ("Rectifica a", 12.0),
            ("Cobrada", 12.0),
        ],
        rows: issued
            .iter()
            .map(|f| {
                vec![
                    Cell::Date(f.issue_date.clone()),
                    Cell::Text(f.number.clone().unwrap_or_default()),
                    Cell::Text(f.issuer.name.clone()),
                    Cell::Text(f.client.name.clone()),
                    f.client.tax_id.clone().map(Cell::Text).unwrap_or(Cell::Empty),
                    Cell::Money(f.base_cents),
                    Cell::Decimal(f.vat_bp as f64 / 100.0),
                    Cell::Money(f.vat_cents),
                    Cell::Decimal(f.irpf_bp as f64 / 100.0),
                    Cell::Money(f.irpf_cents),
                    Cell::Money(f.total_cents),
                    f.rectifies_number.clone().map(Cell::Text).unwrap_or(Cell::Empty),
                    opt_date(&f.paid_on),
                ]
            })
            .collect(),
    })
}

/// Exporta a Excel lo indicado (`kind`) en el periodo [from, to] (fechas ISO).
pub fn export_excel(conn: &Connection, kind: &str, from: &str, to: &str, path: &Path) -> AppResult<()> {
    parse_date(from, "desde")?;
    parse_date(to, "hasta")?;
    let sheets = match kind {
        "km" => vec![km_sheet(conn, from, to)?],
        "combustible" => vec![ticket_sheet(&fuel::list_tickets(conn, from, to)?)],
        "gastos" => {
            let items = expenses::list(conn, from, to)?;
            vec![expense_sheet("Gastos", &items.iter().collect::<Vec<_>>())]
        }
        "nominas" => vec![payroll_sheet(conn, from, to)?],
        "vehiculos" => vec![vehicles_sheet(conn)?],
        "trabajadores" => vec![employees_sheet(conn)?],
        "analisis" => analytics_sheets(conn, from, to)?,
        "facturas" => vec![invoices_sheet(conn, from, to)?],
        "todo" => {
            let items = expenses::list(conn, from, to)?;
            let mut all = vec![
                vehicles_sheet(conn)?,
                employees_sheet(conn)?,
                km_sheet(conn, from, to)?,
                ticket_sheet(&fuel::list_tickets(conn, from, to)?),
                expense_sheet("Gastos", &items.iter().collect::<Vec<_>>()),
                payroll_sheet(conn, from, to)?,
                invoices_sheet(conn, from, to)?,
            ];
            all.extend(analytics_sheets(conn, from, to)?);
            all
        }
        _ => return Err(AppError::validation("Tipo de exportación no válido")),
    };
    write_workbook(path, sheets)
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GestoriaPackage {
    pub path: String,
    pub expenses: i64,
    pub tickets: i64,
    pub invoices_attached: i64,
    /// Gastos y tickets del mes sin factura: conviene pedirla para deducir el IVA.
    pub without_invoice: i64,
}

/// "Talleres Martín, S.L." -> "Talleres-Martin-S-L"
fn slug(s: &str) -> String {
    let mut out = String::new();
    for ch in s.chars() {
        let c = match ch {
            'á' | 'à' | 'Á' => 'a',
            'é' | 'É' => 'e',
            'í' | 'Í' => 'i',
            'ó' | 'Ó' => 'o',
            'ú' | 'ü' | 'Ú' => 'u',
            'ñ' | 'Ñ' => 'n',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        };
        if c != '-' || !out.ends_with('-') {
            out.push(c);
        }
    }
    out.trim_matches('-').chars().take(40).collect()
}

/// Paquete mensual para la gestoría: Excel con gastos y combustible del mes + todas las
/// facturas adjuntas renombradas por fecha, proveedor e importe, en un `.zip`.
pub fn gestoria_package(
    conn: &Connection,
    month: &str,
    ticket_dir: &Path,
    expense_dir: &Path,
    target: &Path,
) -> AppResult<GestoriaPackage> {
    let (start, end) = employees::month_bounds(month)?;
    let (from, to) = (start.format("%Y-%m-%d").to_string(), end.format("%Y-%m-%d").to_string());
    let expenses = expenses::list(conn, &from, &to)?;
    let tickets = fuel::list_tickets(conn, &from, &to)?;

    let without: Vec<&expenses::Expense> = expenses.iter().filter(|x| !x.with_invoice).collect();
    let mut missing = expense_sheet("Sin factura", &without);
    missing.rows.extend(tickets.iter().filter(|t| !t.with_invoice).map(|t| {
        vec![
            Cell::Date(t.ticket_date.clone()),
            Cell::Text("combustible".into()),
            Cell::Text("Ticket de combustible".into()),
            t.station.clone().into(),
            Cell::Text(t.plate.clone()),
            t.employee_name.clone().into(),
            Cell::Money(t.amount_cents),
            Cell::Empty,
            Cell::Text("No".into()),
            t.notes.clone().into(),
        ]
    }));
    let without_invoice = missing.rows.len() as i64;

    let xlsx = std::env::temp_dir().join(format!("gestoria-{month}-{}.xlsx", std::process::id()));
    write_workbook(
        &xlsx,
        vec![expense_sheet("Gastos", &expenses.iter().collect::<Vec<_>>()), ticket_sheet(&tickets), missing],
    )?;

    let result = (|| -> AppResult<i64> {
        let mut zip = zip::ZipWriter::new(File::create(target)?);
        let zip_err = |e: zip::result::ZipError| AppError::Internal(format!("al crear el zip: {e}"));
        let opts = SimpleFileOptions::default();
        zip.start_file(format!("gastos-y-combustible-{month}.xlsx"), opts).map_err(zip_err)?;
        io::copy(&mut File::open(&xlsx)?, &mut zip)?;

        let mut used = HashSet::new();
        let mut attached = 0;
        let mut add = |zip: &mut zip::ZipWriter<File>, dir: &Path, file: &str, date: &str, who: &str, cents: i64| -> AppResult<()> {
            let ext = file.rsplit('.').next().unwrap_or("pdf");
            let base = format!("{date}_{}_{},{:02}EUR", slug(who), cents / 100, cents % 100);
            let mut name = format!("facturas/{base}.{ext}");
            let mut n = 2;
            while !used.insert(name.clone()) {
                name = format!("facturas/{base}_{n}.{ext}");
                n += 1;
            }
            let path = dir.join(file);
            if path.exists() {
                zip.start_file(name, SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored))
                    .map_err(zip_err)?;
                io::copy(&mut File::open(path)?, zip)?;
                attached += 1;
            }
            Ok(())
        };
        for x in &expenses {
            if x.has_photo {
                let file: Option<String> =
                    conn.query_row("SELECT photo_file FROM expenses WHERE id = ?1", [x.id], |r| r.get(0))?;
                if let Some(f) = file {
                    let who = x.supplier.clone().or(x.description.clone()).unwrap_or_else(|| crate::expenses::category_label(&x.category).to_string());
                    add(&mut zip, expense_dir, &f, &x.expense_date, &who, x.amount_cents)?;
                }
            }
        }
        for t in &tickets {
            if t.has_photo {
                let file: Option<String> =
                    conn.query_row("SELECT photo_file FROM fuel_tickets WHERE id = ?1", [t.id], |r| r.get(0))?;
                if let Some(f) = file {
                    let who = format!("combustible-{}", t.station.clone().unwrap_or_else(|| t.plate.clone()));
                    add(&mut zip, ticket_dir, &f, &t.ticket_date, &who, t.amount_cents)?;
                }
            }
        }
        zip.finish().map_err(zip_err)?;
        Ok(attached)
    })();
    let _ = std::fs::remove_file(&xlsx);

    Ok(GestoriaPackage {
        path: target.to_string_lossy().into_owned(),
        expenses: expenses.len() as i64,
        tickets: tickets.len() as i64,
        invoices_attached: result?,
        without_invoice,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn exports_every_kind_and_the_gestoria_package() {
        let conn = open_in_memory().unwrap();
        crate::seed::seed_if_empty(&conn).unwrap();
        let dir = std::env::temp_dir().join(format!("gt-export-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let today = crate::util::today();
        let from = (today - chrono::Duration::days(120)).format("%Y-%m-%d").to_string();
        let to = today.format("%Y-%m-%d").to_string();
        for kind in ["km", "combustible", "gastos", "nominas", "vehiculos", "trabajadores", "analisis", "todo"] {
            let path = dir.join(format!("{kind}.xlsx"));
            export_excel(&conn, kind, &from, &to, &path).unwrap();
            assert!(std::fs::metadata(&path).unwrap().len() > 3_000, "{kind}");
        }
        assert!(export_excel(&conn, "otra-cosa", &from, &to, &dir.join("x.xlsx")).is_err());

        // El paquete se prepara para el mes anterior, que ya está completo (a primeros de mes el
        // actual apenas tiene datos).
        let month = (chrono::Datelike::with_day(&today, 1).unwrap() - chrono::Duration::days(1)).format("%Y-%m").to_string();
        let pkg = gestoria_package(&conn, &month, &dir, &dir, &dir.join("gestoria.zip")).unwrap();
        assert!(pkg.expenses > 0 && pkg.tickets > 0);
        let zip = zip::ZipArchive::new(File::open(dir.join("gestoria.zip")).unwrap()).unwrap();
        assert!(zip.file_names().any(|n| n.ends_with(".xlsx")));
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(slug("Talleres Martín, S.L."), "Talleres-Martin-S-L");
    }
}
