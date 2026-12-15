//! Combustible: tickets de gasolinera y efectivo entregado a los trabajadores para repostar.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use chrono::NaiveDate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::attachments::{self, Photo, FUEL_TICKET};
use crate::error::{AppError, AppResult};
use crate::odometer;
use crate::util::{clean, exists, fmt_date, fmt_euros, not_in_future, parse_date};

/// efectivo: con el dinero entregado a un trabajador · tarjeta: de la empresa · otro: lo pagó el
/// jefe, por transferencia, cuenta en la gasolinera… (no hace falta trabajador).
pub const PAYMENTS: &[&str] = &["efectivo", "tarjeta", "otro"];
pub const CASH_KINDS: &[&str] = &["entrega", "devolucion"];

/// Fuera de este rango de €/l casi seguro que hay un error al teclear importe o litros.
const MIN_CENTS_PER_LITER: i64 = 50;
const MAX_CENTS_PER_LITER: i64 = 500;

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TicketInput {
    pub ticket_date: String,
    pub vehicle_id: i64,
    pub employee_id: Option<i64>,
    #[ts(type = "\"efectivo\" | \"tarjeta\" | \"otro\"")]
    pub payment: String,
    pub amount_cents: i64,
    pub liters_centis: Option<i64>,
    pub station: Option<String>,
    pub invoice_number: Option<String>,
    pub with_invoice: bool,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Ticket {
    pub id: i64,
    pub ticket_date: String,
    pub vehicle_id: i64,
    pub plate: String,
    pub employee_id: Option<i64>,
    pub employee_name: Option<String>,
    #[ts(type = "\"efectivo\" | \"tarjeta\" | \"otro\"")]
    pub payment: String,
    pub amount_cents: i64,
    pub liters_centis: Option<i64>,
    pub station: Option<String>,
    pub invoice_number: Option<String>,
    pub with_invoice: bool,
    pub has_photo: bool,
    pub notes: Option<String>,
    pub created_at: String,
}

const TICKET_SELECT: &str = "SELECT t.id, t.ticket_date, t.vehicle_id, v.plate, t.employee_id, \
    e.name, t.payment, t.amount_cents, t.liters_centis, t.station, t.invoice_number, \
    t.with_invoice, t.photo_file IS NOT NULL, t.notes, t.created_at \
    FROM fuel_tickets t JOIN vehicles v ON v.id = t.vehicle_id \
    LEFT JOIN employees e ON e.id = t.employee_id";

fn ticket_from_row(r: &Row) -> rusqlite::Result<Ticket> {
    Ok(Ticket {
        id: r.get(0)?,
        ticket_date: r.get(1)?,
        vehicle_id: r.get(2)?,
        plate: r.get(3)?,
        employee_id: r.get(4)?,
        employee_name: r.get(5)?,
        payment: r.get(6)?,
        amount_cents: r.get(7)?,
        liters_centis: r.get(8)?,
        station: r.get(9)?,
        invoice_number: r.get(10)?,
        with_invoice: r.get(11)?,
        has_photo: r.get(12)?,
        notes: r.get(13)?,
        created_at: r.get(14)?,
    })
}

fn validate_ticket(conn: &Connection, input: TicketInput) -> AppResult<TicketInput> {
    not_in_future(&input.ticket_date, "tickets")?;
    if !exists(conn, "vehicles", input.vehicle_id)? {
        return Err(AppError::validation("Elige el vehículo"));
    }
    if !PAYMENTS.contains(&input.payment.as_str()) {
        return Err(AppError::validation("Forma de pago no válida"));
    }
    match input.employee_id {
        Some(id) if !exists(conn, "employees", id)? => {
            return Err(AppError::validation("El trabajador no existe"))
        }
        None if input.payment == "efectivo" => {
            return Err(AppError::validation("Indica qué trabajador pagó en efectivo"))
        }
        _ => {}
    }
    if input.amount_cents <= 0 {
        return Err(AppError::validation("El importe debe ser mayor que 0"));
    }
    if let Some(liters) = input.liters_centis {
        if liters <= 0 {
            return Err(AppError::validation("Los litros deben ser mayores que 0"));
        }
        let cents_per_liter = input.amount_cents * 100 / liters;
        if !(MIN_CENTS_PER_LITER..=MAX_CENTS_PER_LITER).contains(&cents_per_liter) {
            return Err(AppError::validation(format!(
                "Sale a {},{:02} €/litro: revisa el importe y los litros",
                cents_per_liter / 100,
                cents_per_liter % 100
            )));
        }
    }
    let invoice_number = clean(input.invoice_number);
    Ok(TicketInput {
        with_invoice: input.with_invoice || invoice_number.is_some(),
        invoice_number,
        station: clean(input.station),
        notes: clean(input.notes),
        ..input
    })
}

pub fn get_ticket(conn: &Connection, id: i64) -> AppResult<Ticket> {
    conn.query_row(&format!("{TICKET_SELECT} WHERE t.id = ?1"), [id], ticket_from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn list_tickets(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Ticket>> {
    parse_date(from, "desde")?;
    parse_date(to, "hasta")?;
    let mut stmt = conn.prepare(&format!(
        "{TICKET_SELECT} WHERE t.ticket_date BETWEEN ?1 AND ?2 ORDER BY t.ticket_date DESC, t.id DESC"
    ))?;
    let rows = stmt
        .query_map([from, to], ticket_from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn create_ticket(conn: &Connection, input: TicketInput) -> AppResult<Ticket> {
    let t = validate_ticket(conn, input)?;
    conn.execute(
        "INSERT INTO fuel_tickets (ticket_date, vehicle_id, employee_id, payment, amount_cents, \
         liters_centis, station, invoice_number, with_invoice, notes) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            t.ticket_date, t.vehicle_id, t.employee_id, t.payment, t.amount_cents,
            t.liters_centis, t.station, t.invoice_number, t.with_invoice, t.notes
        ],
    )?;
    get_ticket(conn, conn.last_insert_rowid())
}

pub fn update_ticket(conn: &Connection, id: i64, input: TicketInput) -> AppResult<Ticket> {
    let t = validate_ticket(conn, input)?;
    let changed = conn.execute(
        "UPDATE fuel_tickets SET ticket_date = ?1, vehicle_id = ?2, employee_id = ?3, \
         payment = ?4, amount_cents = ?5, liters_centis = ?6, station = ?7, \
         invoice_number = ?8, with_invoice = ?9, notes = ?10 WHERE id = ?11",
        params![
            t.ticket_date, t.vehicle_id, t.employee_id, t.payment, t.amount_cents,
            t.liters_centis, t.station, t.invoice_number, t.with_invoice, t.notes, id
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    get_ticket(conn, id)
}

/// Manda el ticket a la papelera (la foto se conserva). Devuelve el id para «Deshacer».
pub fn delete_ticket(conn: &Connection, id: i64) -> AppResult<i64> {
    let t = get_ticket(conn, id)?;
    let summary = format!("Ticket de {} · {} · {}", t.plate, fmt_date(&t.ticket_date), fmt_euros(t.amount_cents));
    crate::trash::delete(conn, "fuel_tickets", id, &summary)
}

/// Guarda (o sustituye) la foto o PDF del ticket.
pub fn set_ticket_photo(conn: &Connection, dir: &Path, id: i64, data_base64: &str, ext: &str) -> AppResult<Ticket> {
    attachments::set(conn, dir, FUEL_TICKET, id, data_base64, ext)?;
    get_ticket(conn, id)
}

pub fn get_ticket_photo(conn: &Connection, dir: &Path, id: i64) -> AppResult<Photo> {
    attachments::get(conn, dir, FUEL_TICKET, id)
}

pub fn delete_ticket_photo(conn: &Connection, dir: &Path, id: i64) -> AppResult<Ticket> {
    attachments::delete(conn, dir, FUEL_TICKET, id)?;
    get_ticket(conn, id)
}

// ---------------------------------------------------------------------------
// Efectivo
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CashMovementInput {
    pub employee_id: i64,
    pub movement_date: String,
    #[ts(type = "\"entrega\" | \"devolucion\"")]
    pub kind: String,
    pub amount_cents: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CashBalance {
    pub employee_id: i64,
    pub name: String,
    pub active: bool,
    pub given_cents: i64,
    pub returned_cents: i64,
    /// Tickets y gastos (parking, peajes…) pagados con el efectivo por el trabajador.
    pub spent_cents: i64,
    /// Pendiente de justificar o devolver. Negativo: la empresa le debe dinero.
    pub balance_cents: i64,
    pub last_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LedgerEntry {
    pub date: String,
    /// "entrega", "devolucion", "ticket" (combustible) o "gasto" (otro gasto pagado con el efectivo).
    #[ts(type = "\"entrega\" | \"devolucion\" | \"ticket\" | \"gasto\"")]
    pub kind: &'static str,
    pub description: String,
    /// Efecto sobre el saldo: + entrega, − ticket, − gasto, − devolución.
    pub amount_cents: i64,
    /// Saldo después de este apunte.
    pub balance_cents: i64,
    pub movement_id: Option<i64>,
    pub ticket_id: Option<i64>,
    pub expense_id: Option<i64>,
}

pub fn create_cash_movement(conn: &Connection, input: CashMovementInput) -> AppResult<i64> {
    not_in_future(&input.movement_date, "entregas de dinero")?;
    if !CASH_KINDS.contains(&input.kind.as_str()) {
        return Err(AppError::validation("Tipo de movimiento no válido"));
    }
    if input.amount_cents <= 0 {
        return Err(AppError::validation("El importe debe ser mayor que 0"));
    }
    if !exists(conn, "employees", input.employee_id)? {
        return Err(AppError::validation("El trabajador no existe"));
    }
    conn.execute(
        "INSERT INTO cash_movements (employee_id, movement_date, kind, amount_cents, notes) \
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![input.employee_id, input.movement_date, input.kind, input.amount_cents, clean(input.notes)],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Manda el movimiento de efectivo a la papelera. Devuelve el id para «Deshacer».
pub fn delete_cash_movement(conn: &Connection, id: i64) -> AppResult<i64> {
    let (kind, date, amount, name): (String, String, i64, String) = conn
        .query_row(
            "SELECT c.kind, c.movement_date, c.amount_cents, e.name FROM cash_movements c \
             JOIN employees e ON e.id = c.employee_id WHERE c.id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or(AppError::NotFound)?;
    let what = if kind == "entrega" { "Entrega de efectivo" } else { "Devolución de efectivo" };
    let summary = format!("{what} · {name} · {} · {}", fmt_date(&date), fmt_euros(amount));
    crate::trash::delete(conn, "cash_movements", id, &summary)
}

// ---------------------------------------------------------------------------
// Entrega rápida: el mismo importe a varios trabajadores de una vez
// ---------------------------------------------------------------------------

/// Importe propuesto si todavía no se ha entregado nunca dinero.
const DEFAULT_HANDOUT_CENTS: i64 = 5_000;

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CashHandoutInput {
    pub employee_ids: Vec<i64>,
    pub movement_date: String,
    pub amount_cents: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HandoutPerson {
    pub employee_id: i64,
    pub name: String,
    #[ts(type = "\"conductor\" | \"ayudante\" | \"oficina\" | \"otro\"")]
    pub role: String,
    /// Dónde trabaja ese día: matrícula del equipo o «nombre» del trabajo especial.
    pub working_in: Option<String>,
    /// Tipo de ausencia si ese día no viene (vacaciones, baja…).
    #[ts(type = "string | null")]
    pub absent: Option<String>,
    /// Ese día no le toca trabajar (festivo o día libre).
    pub day_off: bool,
    /// Lo que ya se le ha entregado ese mismo día.
    pub given_cents: i64,
    /// Lo que tiene pendiente de justificar ahora mismo.
    pub balance_cents: i64,
    /// Se marca de entrada: le dieron la última vez (o conduce ese día, si nunca se ha dado) y
    /// ese día trabaja, no está ausente y todavía no ha recibido nada.
    pub suggested: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HandoutPlan {
    pub date: String,
    /// El importe de la última entrega, para no tener que escribirlo cada día.
    pub amount_cents: i64,
    /// Día de la última entrega anterior (de ahí salen los marcados).
    pub last_date: Option<String>,
    pub people: Vec<HandoutPerson>,
}

/// Lo que hace falta para la entrega rápida de un día: quién trabaja, quién falta, a quién se le
/// dio la última vez y cuánto.
pub fn handout_plan(conn: &Connection, date: &str) -> AppResult<HandoutPlan> {
    let day = parse_date(date, "fecha")?;
    let amount_cents: i64 = conn
        .query_row(
            "SELECT amount_cents FROM cash_movements WHERE kind = 'entrega' \
             ORDER BY movement_date DESC, id DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or(DEFAULT_HANDOUT_CENTS);
    let last_date: Option<String> = conn.query_row(
        "SELECT MAX(movement_date) FROM cash_movements WHERE kind = 'entrega' AND movement_date < ?1",
        [date],
        |r| r.get(0),
    )?;
    let ids_on = |d: &str| -> AppResult<HashMap<i64, i64>> {
        let mut stmt = conn.prepare(
            "SELECT employee_id, SUM(amount_cents) FROM cash_movements \
             WHERE kind = 'entrega' AND movement_date = ?1 GROUP BY employee_id",
        )?;
        let rows = stmt.query_map([d], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    };
    let given = ids_on(date)?;
    let last_time = match &last_date {
        Some(d) => ids_on(d)?,
        None => HashMap::new(),
    };

    // Dónde trabaja cada uno ese día y quién conduce un vehículo.
    let mut working_in: HashMap<i64, String> = HashMap::new();
    let mut drivers: HashSet<i64> = HashSet::new();
    for (id, team) in crate::teams::people_on(conn, date)? {
        if team.driver_id == id {
            drivers.insert(id);
        }
        working_in.insert(id, team.plate);
    }
    for job in crate::special_jobs::on_date(conn, date)? {
        for p in &job.people {
            working_in.insert(p.employee_id, format!("«{}»", job.name));
        }
        drivers.extend(job.vehicles.iter().filter_map(|v| v.driver_id));
    }
    let absent: HashMap<i64, String> = crate::absences::list(conn, date, date)?
        .into_iter()
        .map(|a| (a.employee_id, a.kind))
        .collect();
    let balances: HashMap<i64, i64> =
        cash_balances(conn)?.into_iter().map(|b| (b.employee_id, b.balance_cents)).collect();
    let calendar = crate::calendar::Calendar::load(conn, day, day)?;

    let mut people: Vec<HandoutPerson> = crate::employees::all(conn, false)?
        .into_iter()
        .filter(|e| e.hire_date.as_deref().is_none_or(|h| h <= date))
        .map(|e| {
            let day_off = calendar.count(&e.work_days, day, day, crate::calendar::WORKING).working == 0;
            let absent = absent.get(&e.id).cloned();
            let given_cents = given.get(&e.id).copied().unwrap_or(0);
            let usual = if last_time.is_empty() { drivers.contains(&e.id) } else { last_time.contains_key(&e.id) };
            HandoutPerson {
                employee_id: e.id,
                suggested: usual && !day_off && absent.is_none() && given_cents == 0,
                working_in: working_in.get(&e.id).cloned(),
                balance_cents: balances.get(&e.id).copied().unwrap_or(0),
                name: e.name,
                role: e.role,
                absent,
                day_off,
                given_cents,
            }
        })
        .collect();
    // Primero conductores, luego ayudantes y el resto; dentro, por nombre.
    let rank = |role: &str| match role {
        "conductor" => 0,
        "ayudante" => 1,
        _ => 2,
    };
    people.sort_by(|a, b| rank(&a.role).cmp(&rank(&b.role)).then_with(|| a.name.cmp(&b.name)));
    Ok(HandoutPlan { date: date.to_string(), amount_cents, last_date, people })
}

/// Entrega el mismo importe a varios trabajadores el mismo día. Todo o nada. Devuelve los ids de
/// los movimientos creados (para poder deshacerlo).
pub fn give_cash(conn: &Connection, input: CashHandoutInput) -> AppResult<Vec<i64>> {
    if input.employee_ids.is_empty() {
        return Err(AppError::validation("Marca a quién le das el dinero"));
    }
    let mut seen = HashSet::new();
    let tx = crate::util::Atomic::begin(conn)?;
    let mut ids = Vec::new();
    for employee_id in input.employee_ids {
        if !seen.insert(employee_id) {
            continue;
        }
        ids.push(create_cash_movement(
            &tx,
            CashMovementInput {
                employee_id,
                movement_date: input.movement_date.clone(),
                kind: "entrega".into(),
                amount_cents: input.amount_cents,
                notes: input.notes.clone(),
            },
        )?);
    }
    tx.commit()?;
    Ok(ids)
}

/// Deshace una entrega rápida: sus movimientos van a la papelera.
pub fn delete_cash_movements(conn: &Connection, ids: &[i64]) -> AppResult<()> {
    let tx = crate::util::Atomic::begin(conn)?;
    for &id in ids {
        delete_cash_movement(&tx, id)?;
    }
    tx.commit()?;
    Ok(())
}

/// Saldo de efectivo de cada trabajador activo o con movimientos.
pub fn cash_balances(conn: &Connection) -> AppResult<Vec<CashBalance>> {
    let mut stmt = conn.prepare(
        "SELECT e.id, e.name, e.active, \
           COALESCE((SELECT SUM(amount_cents) FROM cash_movements \
                     WHERE employee_id = e.id AND kind = 'entrega'), 0), \
           COALESCE((SELECT SUM(amount_cents) FROM cash_movements \
                     WHERE employee_id = e.id AND kind = 'devolucion'), 0), \
           COALESCE((SELECT SUM(amount_cents) FROM fuel_tickets \
                     WHERE employee_id = e.id AND payment = 'efectivo'), 0) \
           + COALESCE((SELECT SUM(amount_cents) FROM expenses \
                     WHERE employee_id = e.id AND paid_with_cash = 1), 0), \
           (SELECT MAX(d) FROM ( \
              SELECT movement_date AS d FROM cash_movements WHERE employee_id = e.id \
              UNION ALL \
              SELECT ticket_date FROM fuel_tickets WHERE employee_id = e.id AND payment = 'efectivo' \
              UNION ALL \
              SELECT expense_date FROM expenses WHERE employee_id = e.id AND paid_with_cash = 1)) \
         FROM employees e ORDER BY e.name COLLATE NOCASE",
    )?;
    let rows = stmt
        .query_map([], |r| {
            let (given, returned, spent): (i64, i64, i64) = (r.get(3)?, r.get(4)?, r.get(5)?);
            Ok(CashBalance {
                employee_id: r.get(0)?,
                name: r.get(1)?,
                active: r.get(2)?,
                given_cents: given,
                returned_cents: returned,
                spent_cents: spent,
                balance_cents: given - returned - spent,
                last_date: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows.into_iter().filter(|b| b.active || b.last_date.is_some()).collect())
}

/// Todos los apuntes de efectivo de un trabajador con su saldo acumulado, el más reciente primero.
pub fn employee_ledger(conn: &Connection, employee_id: i64) -> AppResult<Vec<LedgerEntry>> {
    // (fecha, orden de alta, apunte) para ordenar de forma estable.
    let mut entries: Vec<(String, String, LedgerEntry)> = Vec::new();

    let mut stmt = conn.prepare(
        "SELECT id, movement_date, kind, amount_cents, notes, created_at FROM cash_movements \
         WHERE employee_id = ?1",
    )?;
    let movements = stmt.query_map([employee_id], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, i64>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, String>(5)?,
        ))
    })?;
    for m in movements {
        let (id, date, kind, amount, notes, created) = m?;
        let (kind, sign, label) = if kind == "entrega" {
            ("entrega", 1, "Entrega de efectivo")
        } else {
            ("devolucion", -1, "Devolución a la empresa")
        };
        let description = match notes {
            Some(n) => format!("{label} · {n}"),
            None => label.to_string(),
        };
        entries.push((
            date.clone(),
            created,
            LedgerEntry {
                date,
                kind,
                description,
                amount_cents: sign * amount,
                balance_cents: 0,
                movement_id: Some(id),
                ticket_id: None,
                expense_id: None,
            },
        ));
    }

    let mut stmt = conn.prepare(
        "SELECT t.id, t.ticket_date, t.amount_cents, v.plate, t.station, t.created_at \
         FROM fuel_tickets t JOIN vehicles v ON v.id = t.vehicle_id \
         WHERE t.employee_id = ?1 AND t.payment = 'efectivo'",
    )?;
    let tickets = stmt.query_map([employee_id], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, String>(5)?,
        ))
    })?;
    for t in tickets {
        let (id, date, amount, plate, station, created) = t?;
        let description = match station {
            Some(s) => format!("Combustible {plate} · {s}"),
            None => format!("Combustible {plate}"),
        };
        entries.push((
            date.clone(),
            created,
            LedgerEntry {
                date,
                kind: "ticket",
                description,
                amount_cents: -amount,
                balance_cents: 0,
                movement_id: None,
                ticket_id: Some(id),
                expense_id: None,
            },
        ));
    }

    // Otros gastos (parking, peajes, comidas…) pagados con el efectivo entregado.
    let mut stmt = conn.prepare(
        "SELECT id, expense_date, amount_cents, category, description, created_at FROM expenses \
         WHERE employee_id = ?1 AND paid_with_cash = 1",
    )?;
    let expenses = stmt.query_map([employee_id], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, String>(5)?,
        ))
    })?;
    for x in expenses {
        let (id, date, amount, category, description, created) = x?;
        let label = crate::expenses::category_label(&category);
        let description = match description {
            Some(d) => format!("{label} · {d}"),
            None => label.to_string(),
        };
        entries.push((
            date.clone(),
            created,
            LedgerEntry {
                date,
                kind: "gasto",
                description,
                amount_cents: -amount,
                balance_cents: 0,
                movement_id: None,
                ticket_id: None,
                expense_id: Some(id),
            },
        ));
    }

    entries.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
    let mut balance = 0;
    let mut ledger: Vec<LedgerEntry> = entries
        .into_iter()
        .map(|(_, _, mut e)| {
            balance += e.amount_cents;
            e.balance_cents = balance;
            e
        })
        .collect();
    ledger.reverse();
    Ok(ledger)
}

// ---------------------------------------------------------------------------
// Resumen
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VehicleFuel {
    pub vehicle_id: i64,
    pub plate: String,
    pub tickets: i64,
    pub amount_cents: i64,
    pub liters_centis: i64,
    pub km: i64,
    pub liters_per_100km: Option<f64>,
    pub cents_per_km: Option<f64>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct FuelSummary {
    pub tickets: i64,
    pub total_cents: i64,
    pub cash_cents: i64,
    pub card_cents: i64,
    /// Pagado por el jefe u otro medio.
    pub other_cents: i64,
    pub liters_centis: i64,
    /// Precio medio, solo con los tickets que llevan litros.
    pub avg_cents_per_liter: Option<i64>,
    pub without_invoice: i64,
    pub by_vehicle: Vec<VehicleFuel>,
}

pub fn summary(conn: &Connection, from: &str, to: &str) -> AppResult<FuelSummary> {
    let (from_d, to_d): (NaiveDate, NaiveDate) = (parse_date(from, "desde")?, parse_date(to, "hasta")?);

    type Totals = (i64, i64, i64, i64, i64, i64, i64, i64);
    let (tickets, total, cash, card, other, liters, priced_amount, without_invoice): Totals = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(amount_cents), 0), \
           COALESCE(SUM(CASE WHEN payment = 'efectivo' THEN amount_cents END), 0), \
           COALESCE(SUM(CASE WHEN payment = 'tarjeta' THEN amount_cents END), 0), \
           COALESCE(SUM(CASE WHEN payment = 'otro' THEN amount_cents END), 0), \
           COALESCE(SUM(liters_centis), 0), \
           COALESCE(SUM(CASE WHEN liters_centis IS NOT NULL THEN amount_cents END), 0), \
           COUNT(*) FILTER (WHERE with_invoice = 0) \
         FROM fuel_tickets WHERE ticket_date BETWEEN ?1 AND ?2",
        [from, to],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
    )?;

    let mut stmt = conn.prepare(
        "SELECT v.id, v.plate, COUNT(t.id), COALESCE(SUM(t.amount_cents), 0), \
           COALESCE(SUM(t.liters_centis), 0) \
         FROM vehicles v \
         LEFT JOIN fuel_tickets t ON t.vehicle_id = v.id AND t.ticket_date BETWEEN ?1 AND ?2 \
         GROUP BY v.id HAVING v.active = 1 OR COUNT(t.id) > 0 \
         ORDER BY 4 DESC, v.plate",
    )?;
    let rows = stmt
        .query_map([from, to], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<rusqlite::Result<Vec<(i64, String, i64, i64, i64)>>>()?;

    let mut by_vehicle = Vec::with_capacity(rows.len());
    for (vehicle_id, plate, n, amount, liters_v) in rows {
        let km = odometer::km_between(conn, vehicle_id, from_d, to_d)?;
        // litros/100 km = (centilitros / 100) / km * 100 = centilitros / km
        let liters_per_100km = (km > 0 && liters_v > 0).then(|| liters_v as f64 / km as f64);
        let cents_per_km = (km > 0 && amount > 0).then(|| amount as f64 / km as f64);
        by_vehicle.push(VehicleFuel {
            vehicle_id,
            plate,
            tickets: n,
            amount_cents: amount,
            liters_centis: liters_v,
            km,
            liters_per_100km,
            cents_per_km,
        });
    }

    Ok(FuelSummary {
        tickets,
        total_cents: total,
        cash_cents: cash,
        card_cents: card,
        other_cents: other,
        liters_centis: liters,
        avg_cents_per_liter: (liters > 0).then(|| priced_amount * 100 / liters),
        without_invoice,
        by_vehicle,
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use base64::engine::general_purpose::STANDARD as B64;
    use base64::Engine;

    use super::*;
    use crate::db::open_in_memory;
    use crate::employees::{self, tests::sample as employee};
    use crate::vehicles::{self, tests::sample as vehicle};

    struct Fixture {
        conn: Connection,
        vehicle_id: i64,
        employee_id: i64,
    }

    fn fixture() -> Fixture {
        let conn = open_in_memory().unwrap();
        let vehicle_id = vehicles::create(&conn, vehicle("1234BCD"), None).unwrap().id;
        let employee_id = employees::create(&conn, employee("Juan")).unwrap().id;
        Fixture { conn, vehicle_id, employee_id }
    }

    fn ticket(f: &Fixture, date: &str, payment: &str, amount: i64, liters: Option<i64>) -> TicketInput {
        TicketInput {
            ticket_date: date.into(),
            vehicle_id: f.vehicle_id,
            employee_id: Some(f.employee_id),
            payment: payment.into(),
            amount_cents: amount,
            liters_centis: liters,
            station: Some("Repsol".into()),
            invoice_number: None,
            with_invoice: false,
            notes: None,
        }
    }

    fn cash(f: &Fixture, date: &str, kind: &str, amount: i64) -> CashMovementInput {
        CashMovementInput {
            employee_id: f.employee_id,
            movement_date: date.into(),
            kind: kind.into(),
            amount_cents: amount,
            notes: None,
        }
    }

    #[test]
    fn cash_ticket_needs_employee_and_sane_price() {
        let f = fixture();
        let mut input = ticket(&f, "2026-11-02", "efectivo", 5_000, Some(3_100));
        input.employee_id = None;
        let err = create_ticket(&f.conn, input).unwrap_err();
        assert!(err.to_string().contains("trabajador"), "{err}");

        // 50 € por 3 litros -> 16,66 €/l: error de tecleo.
        let err = create_ticket(&f.conn, ticket(&f, "2026-11-02", "efectivo", 5_000, Some(300))).unwrap_err();
        assert!(err.to_string().contains("€/litro"), "{err}");

        // Con tarjeta, o si lo pagó el jefe u otro medio, no hace falta trabajador.
        for payment in ["tarjeta", "otro"] {
            let mut input = ticket(&f, "2026-11-02", payment, 5_000, Some(3_100));
            input.employee_id = None;
            assert!(create_ticket(&f.conn, input).is_ok(), "{payment}");
        }
        assert!(create_ticket(&f.conn, ticket(&f, "2026-11-02", "bizum", 5_000, None)).is_err());
    }

    #[test]
    fn other_payments_are_counted_apart_and_dont_touch_cash() {
        let f = fixture();
        create_ticket(&f.conn, ticket(&f, "2026-11-05", "otro", 7_000, None)).unwrap();
        let s = summary(&f.conn, "2026-11-01", "2026-11-30").unwrap();
        assert_eq!((s.total_cents, s.cash_cents, s.card_cents, s.other_cents), (7_000, 0, 0, 7_000));
        assert_eq!(cash_balances(&f.conn).unwrap()[0].spent_cents, 0);
    }

    #[test]
    fn invoice_number_marks_ticket_as_invoiced() {
        let f = fixture();
        let mut input = ticket(&f, "2026-11-02", "efectivo", 5_000, None);
        input.invoice_number = Some(" F-2026/123 ".into());
        let t = create_ticket(&f.conn, input).unwrap();
        assert!(t.with_invoice);
        assert_eq!(t.invoice_number.as_deref(), Some("F-2026/123"));
    }

    #[test]
    fn balance_and_ledger() {
        let f = fixture();
        create_cash_movement(&f.conn, cash(&f, "2026-11-01", "entrega", 5_000)).unwrap();
        create_ticket(&f.conn, ticket(&f, "2026-11-02", "efectivo", 4_530, Some(3_000))).unwrap();
        // Los pagos con tarjeta no tocan el efectivo del trabajador.
        create_ticket(&f.conn, ticket(&f, "2026-11-02", "tarjeta", 8_000, Some(5_000))).unwrap();

        let b = &cash_balances(&f.conn).unwrap()[0];
        assert_eq!((b.given_cents, b.spent_cents, b.balance_cents), (5_000, 4_530, 470));
        assert_eq!(b.last_date.as_deref(), Some("2026-11-02"));

        create_cash_movement(&f.conn, cash(&f, "2026-11-03", "devolucion", 470)).unwrap();
        let ledger = employee_ledger(&f.conn, f.employee_id).unwrap();
        let amounts: Vec<_> = ledger.iter().map(|e| (e.kind, e.amount_cents, e.balance_cents)).collect();
        assert_eq!(
            amounts,
            vec![("devolucion", -470, 0), ("ticket", -4_530, 470), ("entrega", 5_000, 5_000)]
        );
        assert_eq!(cash_balances(&f.conn).unwrap()[0].balance_cents, 0);

        // Un parking pagado con el efectivo entregado también descuenta y sale en sus apuntes.
        create_cash_movement(&f.conn, cash(&f, "2026-11-04", "entrega", 2_000)).unwrap();
        let parking = crate::expenses::create(
            &f.conn,
            crate::expenses::ExpenseInput {
                expense_date: "2026-11-05".into(),
                category: "parking".into(),
                vehicle_id: None,
                employee_id: Some(f.employee_id),
                amount_cents: 600,
                description: Some("Centro".into()),
                supplier: None,
                invoice_number: None,
                with_invoice: false,
                notes: None,
                paid_with_cash: true,
            },
        )
        .unwrap();
        let b = &cash_balances(&f.conn).unwrap()[0];
        assert_eq!((b.spent_cents, b.balance_cents, b.last_date.as_deref()), (5_130, 1_400, Some("2026-11-05")));
        let last = &employee_ledger(&f.conn, f.employee_id).unwrap()[0];
        assert_eq!((last.kind, last.amount_cents, last.expense_id), ("gasto", -600, Some(parking.id)));
        assert_eq!(last.description, "Parking · Centro");
    }

    #[test]
    fn summary_computes_consumption() {
        let f = fixture();
        f.conn
            .execute_batch(&format!(
                "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES \
                 ({v}, '2026-10-31', 100000), ({v}, '2026-11-30', 101000);",
                v = f.vehicle_id
            ))
            .unwrap();
        create_ticket(&f.conn, ticket(&f, "2026-11-05", "efectivo", 6_000, Some(4_000))).unwrap();
        let mut invoiced = ticket(&f, "2026-11-20", "tarjeta", 9_000, Some(6_000));
        invoiced.with_invoice = true;
        create_ticket(&f.conn, invoiced).unwrap();

        let s = summary(&f.conn, "2026-11-01", "2026-11-30").unwrap();
        assert_eq!((s.tickets, s.total_cents, s.cash_cents, s.card_cents), (2, 15_000, 6_000, 9_000));
        assert_eq!(s.liters_centis, 10_000);
        assert_eq!(s.avg_cents_per_liter, Some(150));
        assert_eq!(s.without_invoice, 1);
        let v = &s.by_vehicle[0];
        assert_eq!(v.km, 1_000);
        // 100 litros en 1.000 km -> 10 l/100 km; 150 € / 1.000 km -> 15 céntimos/km
        assert_eq!(v.liters_per_100km, Some(10.0));
        assert_eq!(v.cents_per_km, Some(15.0));
    }

    #[test]
    fn photo_roundtrip_and_cleanup() {
        let f = fixture();
        let dir = std::env::temp_dir().join(format!("gt-photos-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let t = create_ticket(&f.conn, ticket(&f, "2026-11-02", "efectivo", 5_000, None)).unwrap();

        assert!(set_ticket_photo(&f.conn, &dir, t.id, "aGVsbG8=", "exe").is_err());
        let t2 = set_ticket_photo(&f.conn, &dir, t.id, &B64.encode(b"jpeg-bytes"), ".JPG").unwrap();
        assert!(t2.has_photo);
        let photo = get_ticket_photo(&f.conn, &dir, t.id).unwrap();
        assert_eq!(photo.mime, "image/jpeg");
        assert_eq!(B64.decode(photo.data_base64).unwrap(), b"jpeg-bytes");

        // Sustituir deja un único archivo; borrar el ticket lo manda a la papelera y la foto
        // se conserva para poder deshacerlo.
        set_ticket_photo(&f.conn, &dir, t.id, &B64.encode(b"png-bytes"), "png").unwrap();
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        let trash_id = delete_ticket(&f.conn, t.id).unwrap();
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        crate::trash::restore(&f.conn, trash_id).unwrap();
        assert!(get_ticket(&f.conn, t.id).unwrap().has_photo);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn quick_handout_gives_to_several_and_remembers_who_and_how_much() {
        let f = fixture();
        let [ana, luis, marta] = ["Ana", "Luis", "Marta"].map(|n| employees::create(&f.conn, employee(n)).unwrap().id);
        let v2 = vehicles::create(&f.conn, vehicle("2222BBB"), None).unwrap().id;
        let team = |v, d, h| crate::teams::TeamInput {
            vehicle_id: v,
            driver_id: d,
            helper_id: Some(h),
            start_date: "2026-01-01".into(),
            end_date: None,
            notes: None,
            kind: None,
        };
        crate::teams::create(&f.conn, team(f.vehicle_id, ana, luis)).unwrap();
        crate::teams::create(&f.conn, team(v2, marta, f.employee_id)).unwrap();
        let ticked = |date: &str| -> Vec<String> {
            let mut v: Vec<String> =
                handout_plan(&f.conn, date).unwrap().people.into_iter().filter(|p| p.suggested).map(|p| p.name).collect();
            v.sort();
            v
        };

        // Nunca se ha dado nada: se proponen los conductores de ese día y 50 €.
        let plan = handout_plan(&f.conn, "2026-11-02").unwrap();
        assert_eq!(plan.amount_cents, 5_000);
        assert_eq!(ticked("2026-11-02"), ["Ana", "Marta"]);
        assert_eq!(plan.people.iter().find(|p| p.name == "Luis").unwrap().working_in.as_deref(), Some("1234BCD"));

        // Se da a Ana y a Juan de una vez; al día siguiente se proponen ellos y el mismo importe.
        let ids = give_cash(
            &f.conn,
            CashHandoutInput { employee_ids: vec![ana, f.employee_id, ana], movement_date: "2026-11-02".into(), amount_cents: 4_000, notes: None },
        )
        .unwrap();
        assert_eq!(ids.len(), 2, "sin repetir a nadie");
        assert_eq!(handout_plan(&f.conn, "2026-11-03").unwrap().amount_cents, 4_000);
        assert_eq!(ticked("2026-11-03"), ["Ana", "Juan"]);
        // El mismo día ya no se vuelve a marcar a quien ya recibió (Marta todavía no).
        let same_day = handout_plan(&f.conn, "2026-11-02").unwrap();
        assert_eq!(ticked("2026-11-02"), ["Marta"]);
        assert_eq!(same_day.people.iter().find(|p| p.name == "Ana").unwrap().given_cents, 4_000);
        // Ni el fin de semana ni a quien está de vacaciones.
        assert!(ticked("2026-11-07").is_empty());
        crate::absences::create(
            &f.conn,
            crate::absences::AbsenceInput {
                employee_id: ana,
                kind: "vacaciones".into(),
                reason: None,
                start_date: "2026-11-03".into(),
                end_date: "2026-11-03".into(),
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(ticked("2026-11-03"), ["Juan"]);

        // Deshacer la entrega la quita del saldo.
        delete_cash_movements(&f.conn, &ids).unwrap();
        assert!(cash_balances(&f.conn).unwrap().iter().all(|b| b.given_cents == 0));
        assert!(give_cash(&f.conn, CashHandoutInput { employee_ids: vec![], movement_date: "2026-11-02".into(), amount_cents: 5_000, notes: None }).is_err());
    }
}
