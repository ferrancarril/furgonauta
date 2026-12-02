//! Gastos generales: mantenimiento, reparaciones, peajes, multas, gestoría…

use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::attachments::{self, Photo, EXPENSE};
use crate::error::{AppError, AppResult};
use crate::util::{check_employee, clean, exists, fmt_date, fmt_euros, not_in_future, parse_date};

/// Categorías (código, nombre para mostrar). Los nombres coinciden con los de la interfaz
/// (`src/lib/labels.ts`) y son los que se aceptan al importar desde Excel.
pub const CATEGORIES: &[(&str, &str)] = &[
    ("mantenimiento", "Mantenimiento"),
    ("reparacion", "Reparación"),
    ("neumaticos", "Neumáticos"),
    ("itv", "ITV"),
    ("tacografo", "Tacógrafo"),
    ("adblue", "AdBlue y aditivos"),
    ("peajes", "Peajes"),
    ("parking", "Parking"),
    ("lavado", "Lavado"),
    ("multas", "Multas"),
    ("seguros", "Seguros (otros)"),
    ("impuestos", "Impuestos y tasas"),
    ("alquiler_vehiculos", "Alquiler de vehículos"),
    ("danos", "Daños y reclamaciones"),
    ("dietas", "Dietas y comidas"),
    ("formacion", "Formación"),
    ("telefonia", "Teléfono"),
    ("suministros", "Luz, agua y suministros"),
    ("alquiler_local", "Alquiler de nave o local"),
    ("gestoria", "Gestoría"),
    ("bancos", "Bancos y comisiones"),
    ("material", "Material y herramientas"),
    ("otros", "Otros"),
];

pub fn category_label(code: &str) -> &str {
    CATEGORIES.iter().find(|(c, _)| *c == code).map_or(code, |(_, label)| label)
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    pub expense_date: String,
    #[ts(type = "\"mantenimiento\" | \"reparacion\" | \"neumaticos\" | \"itv\" | \"tacografo\" | \"adblue\" | \"peajes\" | \"parking\" | \"lavado\" | \"multas\" | \"seguros\" | \"impuestos\" | \"alquiler_vehiculos\" | \"danos\" | \"dietas\" | \"formacion\" | \"telefonia\" | \"suministros\" | \"alquiler_local\" | \"gestoria\" | \"bancos\" | \"material\" | \"otros\"")]
    pub category: String,
    pub vehicle_id: Option<i64>,
    pub employee_id: Option<i64>,
    /// Negativo para una devolución o abono.
    pub amount_cents: i64,
    pub description: Option<String>,
    pub supplier: Option<String>,
    pub invoice_number: Option<String>,
    pub with_invoice: bool,
    pub notes: Option<String>,
    /// Lo pagó el trabajador con el efectivo entregado: descuenta de su saldo.
    pub paid_with_cash: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Expense {
    pub id: i64,
    pub expense_date: String,
    #[ts(type = "\"mantenimiento\" | \"reparacion\" | \"neumaticos\" | \"itv\" | \"tacografo\" | \"adblue\" | \"peajes\" | \"parking\" | \"lavado\" | \"multas\" | \"seguros\" | \"impuestos\" | \"alquiler_vehiculos\" | \"danos\" | \"dietas\" | \"formacion\" | \"telefonia\" | \"suministros\" | \"alquiler_local\" | \"gestoria\" | \"bancos\" | \"material\" | \"otros\"")]
    pub category: String,
    pub vehicle_id: Option<i64>,
    pub plate: Option<String>,
    pub employee_id: Option<i64>,
    pub employee_name: Option<String>,
    pub amount_cents: i64,
    pub description: Option<String>,
    pub supplier: Option<String>,
    pub invoice_number: Option<String>,
    pub with_invoice: bool,
    pub has_photo: bool,
    pub notes: Option<String>,
    pub paid_with_cash: bool,
    pub created_at: String,
}

const SELECT: &str = "SELECT x.id, x.expense_date, x.category, x.vehicle_id, v.plate, \
    x.employee_id, e.name, x.amount_cents, x.description, x.supplier, x.invoice_number, \
    x.with_invoice, x.photo_file IS NOT NULL, x.notes, x.created_at, x.paid_with_cash \
    FROM expenses x LEFT JOIN vehicles v ON v.id = x.vehicle_id \
    LEFT JOIN employees e ON e.id = x.employee_id";

fn from_row(r: &Row) -> rusqlite::Result<Expense> {
    Ok(Expense {
        id: r.get(0)?,
        expense_date: r.get(1)?,
        category: r.get(2)?,
        vehicle_id: r.get(3)?,
        plate: r.get(4)?,
        employee_id: r.get(5)?,
        employee_name: r.get(6)?,
        amount_cents: r.get(7)?,
        description: r.get(8)?,
        supplier: r.get(9)?,
        invoice_number: r.get(10)?,
        with_invoice: r.get(11)?,
        has_photo: r.get(12)?,
        notes: r.get(13)?,
        created_at: r.get(14)?,
        paid_with_cash: r.get(15)?,
    })
}

fn validate(conn: &Connection, input: ExpenseInput) -> AppResult<ExpenseInput> {
    not_in_future(&input.expense_date, "gastos")?;
    if !CATEGORIES.iter().any(|(c, _)| *c == input.category) {
        return Err(AppError::validation("Elige una categoría"));
    }
    if let Some(id) = input.vehicle_id {
        if !exists(conn, "vehicles", id)? {
            return Err(AppError::validation("El vehículo no existe"));
        }
    }
    check_employee(conn, input.employee_id)?;
    if input.amount_cents == 0 {
        return Err(AppError::validation("Indica el importe"));
    }
    if input.paid_with_cash {
        if input.employee_id.is_none() {
            return Err(AppError::validation("Indica qué trabajador lo pagó con el efectivo entregado"));
        }
        if input.amount_cents < 0 {
            return Err(AppError::validation(
                "Una devolución no puede descontar del efectivo de un trabajador: apúntala como devolución de efectivo",
            ));
        }
    }
    let invoice_number = clean(input.invoice_number);
    Ok(ExpenseInput {
        with_invoice: input.with_invoice || invoice_number.is_some(),
        invoice_number,
        description: clean(input.description),
        supplier: clean(input.supplier),
        notes: clean(input.notes),
        ..input
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Expense> {
    conn.query_row(&format!("{SELECT} WHERE x.id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn list(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Expense>> {
    parse_date(from, "desde")?;
    parse_date(to, "hasta")?;
    let mut stmt = conn.prepare(&format!(
        "{SELECT} WHERE x.expense_date BETWEEN ?1 AND ?2 ORDER BY x.expense_date DESC, x.id DESC"
    ))?;
    let rows = stmt.query_map([from, to], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn create(conn: &Connection, input: ExpenseInput) -> AppResult<Expense> {
    let x = validate(conn, input)?;
    conn.execute(
        "INSERT INTO expenses (expense_date, category, vehicle_id, employee_id, amount_cents, \
         description, supplier, invoice_number, with_invoice, notes, paid_with_cash) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            x.expense_date, x.category, x.vehicle_id, x.employee_id, x.amount_cents,
            x.description, x.supplier, x.invoice_number, x.with_invoice, x.notes, x.paid_with_cash
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: ExpenseInput) -> AppResult<Expense> {
    let x = validate(conn, input)?;
    let changed = conn.execute(
        "UPDATE expenses SET expense_date = ?1, category = ?2, vehicle_id = ?3, employee_id = ?4, \
         amount_cents = ?5, description = ?6, supplier = ?7, invoice_number = ?8, \
         with_invoice = ?9, notes = ?10, paid_with_cash = ?11 WHERE id = ?12",
        params![
            x.expense_date, x.category, x.vehicle_id, x.employee_id, x.amount_cents,
            x.description, x.supplier, x.invoice_number, x.with_invoice, x.notes, x.paid_with_cash, id
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get(conn, id)
}

/// Manda el gasto a la papelera (la factura se conserva). Devuelve el id para «Deshacer».
pub fn delete(conn: &Connection, id: i64) -> AppResult<i64> {
    let x = get(conn, id)?;
    let what = x.description.clone().unwrap_or_else(|| x.category.clone());
    let summary = format!("Gasto: {what} · {} · {}", fmt_date(&x.expense_date), fmt_euros(x.amount_cents));
    crate::trash::delete(conn, "expenses", id, &summary)
}

pub fn set_photo(conn: &Connection, dir: &Path, id: i64, data_base64: &str, ext: &str) -> AppResult<Expense> {
    attachments::set(conn, dir, EXPENSE, id, data_base64, ext)?;
    get(conn, id)
}

pub fn get_photo(conn: &Connection, dir: &Path, id: i64) -> AppResult<Photo> {
    attachments::get(conn, dir, EXPENSE, id)
}

pub fn delete_photo(conn: &Connection, dir: &Path, id: i64) -> AppResult<Expense> {
    attachments::delete(conn, dir, EXPENSE, id)?;
    get(conn, id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::vehicles::{self, tests::sample as vehicle};

    fn input(date: &str, category: &str, amount: i64) -> ExpenseInput {
        ExpenseInput {
            expense_date: date.into(),
            category: category.into(),
            vehicle_id: None,
            employee_id: None,
            amount_cents: amount,
            description: Some("  Cambio de aceite ".into()),
            supplier: None,
            invoice_number: Some("A-1".into()),
            with_invoice: false,
            notes: None,
            paid_with_cash: false,
        }
    }

    #[test]
    fn create_list_and_validate() {
        let conn = open_in_memory().unwrap();
        let v = vehicles::create(&conn, vehicle("1234BCD"), None).unwrap();
        let mut i = input("2026-11-10", "mantenimiento", 25_000);
        i.vehicle_id = Some(v.id);
        let x = create(&conn, i).unwrap();
        assert_eq!(x.plate.as_deref(), Some("1234BCD"));
        assert_eq!(x.description.as_deref(), Some("Cambio de aceite"));
        assert!(x.with_invoice);

        assert!(create(&conn, input("2026-11-10", "caprichos", 100)).is_err());
        assert!(create(&conn, input("2026-11-10", "peajes", 0)).is_err());
        let mut bad_vehicle = input("2026-11-10", "peajes", 100);
        bad_vehicle.vehicle_id = Some(999);
        assert!(create(&conn, bad_vehicle).is_err());

        assert_eq!(list(&conn, "2026-11-01", "2026-11-30").unwrap().len(), 1);
        assert!(list(&conn, "2026-12-01", "2026-12-31").unwrap().is_empty());
    }

    #[test]
    fn refunds_and_expenses_paid_from_a_workers_cash() {
        let conn = open_in_memory().unwrap();
        let ana = crate::employees::create(&conn, crate::employees::tests::sample("Ana")).unwrap();

        // Una multa anulada o un reembolso: importe negativo.
        let refund = create(&conn, input("2026-11-12", "multas", -10_000)).unwrap();
        assert_eq!(refund.amount_cents, -10_000);

        // Pagado con el efectivo entregado: hace falta saber quién, y no puede ser una devolución.
        let mut cash = input("2026-11-12", "parking", 600);
        cash.paid_with_cash = true;
        assert!(create(&conn, cash.clone()).is_err());
        cash.employee_id = Some(ana.id);
        assert!(create(&conn, cash.clone()).unwrap().paid_with_cash);
        cash.amount_cents = -600;
        assert!(create(&conn, cash).is_err());

        // Las categorías nuevas se aceptan.
        for category in ["alquiler_vehiculos", "adblue", "danos", "dietas", "bancos"] {
            create(&conn, input("2026-11-12", category, 1_000)).unwrap();
        }
    }
}
