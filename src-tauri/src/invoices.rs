//! Facturas: emisores (quién factura), clientes, plantillas y facturas.
//!
//! Una factura nace como **borrador** (se puede cambiar o borrar, no tiene número) y se **emite**:
//! entonces toma el siguiente número de la serie de su emisor, guarda una copia de los datos del
//! emisor y del cliente y ya no se puede cambiar ni borrar (lo impide también la base de datos).
//! Un error en una factura emitida se corrige con una **rectificativa**, que va en su propia serie.
//! Solo se puede marcar como cobrada.

use chrono::{Datelike, Duration, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, AppResult};
use crate::util::{clean, clean_date, fmt_date, parse_date, DATE_FMT};

pub const COLORS: &[&str] = &["azul", "verde", "granate", "naranja", "gris", "morado"];
const MONTHS: [&str; 12] = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre",
    "diciembre",
];

// ---------------------------------------------------------------------------
// Importes
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceLine {
    pub description: String,
    /// Cantidad en centésimas (100 = 1).
    pub quantity_centis: i64,
    pub unit_price_cents: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Totals {
    pub base_cents: i64,
    pub vat_cents: i64,
    /// Retención de IRPF (se resta del total).
    pub irpf_cents: i64,
    pub total_cents: i64,
}

/// a / b redondeando a la mitad hacia fuera (como se redondea a mano: 0,5 céntimos sube).
fn round_div(a: i64, b: i64) -> i64 {
    let r = (a.abs() * 2 + b) / (2 * b);
    if a < 0 {
        -r
    } else {
        r
    }
}

pub fn line_amount(l: &InvoiceLine) -> i64 {
    round_div(l.quantity_centis * l.unit_price_cents, 100)
}

/// Base, IVA, retención y total. El IVA y la retención se calculan sobre la base total.
pub fn totals(lines: &[InvoiceLine], vat_bp: i64, irpf_bp: i64) -> Totals {
    let base_cents: i64 = lines.iter().map(line_amount).sum();
    let vat_cents = round_div(base_cents * vat_bp, 10_000);
    let irpf_cents = round_div(base_cents * irpf_bp, 10_000);
    Totals { base_cents, vat_cents, irpf_cents, total_cents: base_cents + vat_cents - irpf_cents }
}

fn check_rate(bp: i64, what: &str) -> AppResult<()> {
    if !(0..=10_000).contains(&bp) {
        return Err(AppError::validation(format!("El {what} debe estar entre 0 y 100 %")));
    }
    Ok(())
}

fn clean_lines(lines: Vec<InvoiceLine>) -> AppResult<Vec<InvoiceLine>> {
    let mut out = Vec::new();
    for l in lines {
        let description = l.description.trim().to_string();
        if description.is_empty() && l.unit_price_cents == 0 {
            continue; // línea vacía
        }
        if description.is_empty() {
            return Err(AppError::validation("Cada línea necesita un concepto"));
        }
        if l.quantity_centis == 0 {
            return Err(AppError::validation(format!("La cantidad de «{description}» no puede ser 0")));
        }
        out.push(InvoiceLine { description, ..l });
    }
    Ok(out)
}

fn to_json<T: Serialize>(value: &T) -> AppResult<String> {
    serde_json::to_string(value).map_err(|e| AppError::Internal(e.to_string()))
}

fn lines_from(json: &str) -> Vec<InvoiceLine> {
    serde_json::from_str(json).unwrap_or_default()
}

// ---------------------------------------------------------------------------
// Emisores
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct IssuerInput {
    pub name: String,
    pub tax_id: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub iban: Option<String>,
    pub series: String,
    pub next_number: i64,
    pub rect_series: String,
    pub next_rect_number: i64,
    pub vat_bp: i64,
    pub irpf_bp: i64,
    #[ts(type = "\"azul\" | \"verde\" | \"granate\" | \"naranja\" | \"gris\" | \"morado\"")]
    pub color: String,
    pub footer: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Issuer {
    pub id: i64,
    pub name: String,
    pub tax_id: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub iban: Option<String>,
    pub series: String,
    pub next_number: i64,
    pub rect_series: String,
    pub next_rect_number: i64,
    pub vat_bp: i64,
    pub irpf_bp: i64,
    #[ts(type = "\"azul\" | \"verde\" | \"granate\" | \"naranja\" | \"gris\" | \"morado\"")]
    pub color: String,
    pub footer: Option<String>,
    pub active: bool,
    /// Facturas emitidas (con alguna no se pueden cambiar las series hacia atrás).
    pub issued: i64,
}

const ISSUER_SELECT: &str = "SELECT i.id, i.name, i.tax_id, i.address, i.phone, i.email, i.iban, i.series, \
    i.next_number, i.rect_series, i.next_rect_number, i.vat_bp, i.irpf_bp, i.color, i.footer, i.active, \
    (SELECT COUNT(*) FROM invoices f WHERE f.issuer_id = i.id AND f.status = 'emitida') FROM invoice_issuers i";

fn issuer_from_row(r: &Row) -> rusqlite::Result<Issuer> {
    Ok(Issuer {
        id: r.get(0)?,
        name: r.get(1)?,
        tax_id: r.get(2)?,
        address: r.get(3)?,
        phone: r.get(4)?,
        email: r.get(5)?,
        iban: r.get(6)?,
        series: r.get(7)?,
        next_number: r.get(8)?,
        rect_series: r.get(9)?,
        next_rect_number: r.get(10)?,
        vat_bp: r.get(11)?,
        irpf_bp: r.get(12)?,
        color: r.get(13)?,
        footer: r.get(14)?,
        active: r.get(15)?,
        issued: r.get(16)?,
    })
}

pub fn get_issuer(conn: &Connection, id: i64) -> AppResult<Issuer> {
    conn.query_row(&format!("{ISSUER_SELECT} WHERE i.id = ?1"), [id], issuer_from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn list_issuers(conn: &Connection, include_inactive: bool) -> AppResult<Vec<Issuer>> {
    let filter = if include_inactive { "" } else { "WHERE i.active = 1" };
    let mut stmt = conn.prepare(&format!("{ISSUER_SELECT} {filter} ORDER BY i.active DESC, i.name"))?;
    let rows = stmt.query_map([], issuer_from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn validate_issuer(input: IssuerInput) -> AppResult<IssuerInput> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::validation("Pon el nombre de quien factura"));
    }
    if !COLORS.contains(&input.color.as_str()) {
        return Err(AppError::validation("Color no válido"));
    }
    if input.next_number < 1 || input.next_rect_number < 1 {
        return Err(AppError::validation("El siguiente número tiene que ser 1 o más"));
    }
    check_rate(input.vat_bp, "IVA")?;
    check_rate(input.irpf_bp, "IRPF")?;
    let series = input.series.trim().to_string();
    let rect_series = input.rect_series.trim().to_string();
    if rect_series.is_empty() || rect_series == series {
        return Err(AppError::validation(
            "Las rectificativas necesitan una serie propia, distinta de la normal (por ejemplo «R»)",
        ));
    }
    Ok(IssuerInput {
        name,
        tax_id: clean(input.tax_id).map(|t| t.to_uppercase()),
        address: clean(input.address),
        phone: clean(input.phone),
        email: clean(input.email),
        iban: clean(input.iban).map(|t| t.to_uppercase()),
        series,
        rect_series,
        footer: clean(input.footer),
        ..input
    })
}

pub fn create_issuer(conn: &Connection, input: IssuerInput) -> AppResult<Issuer> {
    let i = validate_issuer(input)?;
    conn.execute(
        "INSERT INTO invoice_issuers (name, tax_id, address, phone, email, iban, series, next_number, rect_series, \
         next_rect_number, vat_bp, irpf_bp, color, footer) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            i.name, i.tax_id, i.address, i.phone, i.email, i.iban, i.series, i.next_number, i.rect_series,
            i.next_rect_number, i.vat_bp, i.irpf_bp, i.color, i.footer
        ],
    )?;
    get_issuer(conn, conn.last_insert_rowid())
}

/// Número que ya está usado en una serie de un emisor.
fn number_taken(conn: &Connection, issuer_id: i64, number: &str) -> AppResult<bool> {
    Ok(conn
        .query_row("SELECT 1 FROM invoices WHERE issuer_id = ?1 AND number = ?2", params![issuer_id, number], |_| Ok(()))
        .optional()?
        .is_some())
}

pub fn update_issuer(conn: &Connection, id: i64, input: IssuerInput) -> AppResult<Issuer> {
    get_issuer(conn, id)?;
    let i = validate_issuer(input)?;
    for (series, n) in [(&i.series, i.next_number), (&i.rect_series, i.next_rect_number)] {
        if number_taken(conn, id, &format!("{series}{n}"))? {
            return Err(AppError::validation(format!(
                "Ya hay una factura con el número {series}{n}: el siguiente número tiene que ser uno sin usar"
            )));
        }
    }
    conn.execute(
        "UPDATE invoice_issuers SET name = ?1, tax_id = ?2, address = ?3, phone = ?4, email = ?5, iban = ?6, \
         series = ?7, next_number = ?8, rect_series = ?9, next_rect_number = ?10, vat_bp = ?11, irpf_bp = ?12, \
         color = ?13, footer = ?14 WHERE id = ?15",
        params![
            i.name, i.tax_id, i.address, i.phone, i.email, i.iban, i.series, i.next_number, i.rect_series,
            i.next_rect_number, i.vat_bp, i.irpf_bp, i.color, i.footer, id
        ],
    )?;
    get_issuer(conn, id)
}

pub fn set_issuer_active(conn: &Connection, id: i64, active: bool) -> AppResult<Issuer> {
    get_issuer(conn, id)?;
    conn.execute("UPDATE invoice_issuers SET active = ?1 WHERE id = ?2", params![active, id])?;
    get_issuer(conn, id)
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ClientInput {
    pub name: String,
    pub tax_id: Option<String>,
    pub address: Option<String>,
    pub email: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Client {
    pub id: i64,
    pub name: String,
    pub tax_id: Option<String>,
    pub address: Option<String>,
    pub email: Option<String>,
    pub notes: Option<String>,
    pub active: bool,
}

const CLIENT_SELECT: &str = "SELECT id, name, tax_id, address, email, notes, active FROM invoice_clients";

fn client_from_row(r: &Row) -> rusqlite::Result<Client> {
    Ok(Client {
        id: r.get(0)?,
        name: r.get(1)?,
        tax_id: r.get(2)?,
        address: r.get(3)?,
        email: r.get(4)?,
        notes: r.get(5)?,
        active: r.get(6)?,
    })
}

pub fn get_client(conn: &Connection, id: i64) -> AppResult<Client> {
    conn.query_row(&format!("{CLIENT_SELECT} WHERE id = ?1"), [id], client_from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn list_clients(conn: &Connection, include_inactive: bool) -> AppResult<Vec<Client>> {
    let filter = if include_inactive { "" } else { "WHERE active = 1" };
    let mut stmt = conn.prepare(&format!("{CLIENT_SELECT} {filter} ORDER BY active DESC, name"))?;
    let rows = stmt.query_map([], client_from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn validate_client(input: ClientInput) -> AppResult<ClientInput> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::validation("Pon el nombre del cliente"));
    }
    Ok(ClientInput {
        name,
        tax_id: clean(input.tax_id).map(|t| t.to_uppercase()),
        address: clean(input.address),
        email: clean(input.email),
        notes: clean(input.notes),
    })
}

pub fn create_client(conn: &Connection, input: ClientInput) -> AppResult<Client> {
    let c = validate_client(input)?;
    conn.execute(
        "INSERT INTO invoice_clients (name, tax_id, address, email, notes) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![c.name, c.tax_id, c.address, c.email, c.notes],
    )?;
    get_client(conn, conn.last_insert_rowid())
}

pub fn update_client(conn: &Connection, id: i64, input: ClientInput) -> AppResult<Client> {
    get_client(conn, id)?;
    let c = validate_client(input)?;
    conn.execute(
        "UPDATE invoice_clients SET name = ?1, tax_id = ?2, address = ?3, email = ?4, notes = ?5 WHERE id = ?6",
        params![c.name, c.tax_id, c.address, c.email, c.notes, id],
    )?;
    get_client(conn, id)
}

pub fn set_client_active(conn: &Connection, id: i64, active: bool) -> AppResult<Client> {
    get_client(conn, id)?;
    conn.execute("UPDATE invoice_clients SET active = ?1 WHERE id = ?2", params![active, id])?;
    get_client(conn, id)
}

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TemplateInput {
    pub name: String,
    pub issuer_id: i64,
    pub client_id: Option<i64>,
    pub lines: Vec<InvoiceLine>,
    pub vat_bp: i64,
    pub irpf_bp: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceTemplate {
    pub id: i64,
    pub name: String,
    pub issuer_id: i64,
    pub issuer_name: String,
    #[ts(type = "\"azul\" | \"verde\" | \"granate\" | \"naranja\" | \"gris\" | \"morado\"")]
    pub color: String,
    pub client_id: Option<i64>,
    pub client_name: Option<String>,
    pub lines: Vec<InvoiceLine>,
    pub vat_bp: i64,
    pub irpf_bp: i64,
    pub notes: Option<String>,
    /// Última factura hecha con este emisor y cliente: fecha y total.
    pub last_date: Option<String>,
    pub last_total_cents: Option<i64>,
}

const TEMPLATE_SELECT: &str = "SELECT t.id, t.name, t.issuer_id, i.name, i.color, t.client_id, c.name, t.lines, \
    t.vat_bp, t.irpf_bp, t.notes, \
    (SELECT f.issue_date FROM invoices f WHERE f.issuer_id = t.issuer_id AND f.client_id IS t.client_id \
       AND f.rectifies_id IS NULL ORDER BY f.issue_date DESC, f.id DESC LIMIT 1), \
    (SELECT f.total_cents FROM invoices f WHERE f.issuer_id = t.issuer_id AND f.client_id IS t.client_id \
       AND f.rectifies_id IS NULL ORDER BY f.issue_date DESC, f.id DESC LIMIT 1) \
    FROM invoice_templates t JOIN invoice_issuers i ON i.id = t.issuer_id \
    LEFT JOIN invoice_clients c ON c.id = t.client_id";

fn template_from_row(r: &Row) -> rusqlite::Result<InvoiceTemplate> {
    Ok(InvoiceTemplate {
        id: r.get(0)?,
        name: r.get(1)?,
        issuer_id: r.get(2)?,
        issuer_name: r.get(3)?,
        color: r.get(4)?,
        client_id: r.get(5)?,
        client_name: r.get(6)?,
        lines: lines_from(&r.get::<_, String>(7)?),
        vat_bp: r.get(8)?,
        irpf_bp: r.get(9)?,
        notes: r.get(10)?,
        last_date: r.get(11)?,
        last_total_cents: r.get(12)?,
    })
}

pub fn get_template(conn: &Connection, id: i64) -> AppResult<InvoiceTemplate> {
    conn.query_row(&format!("{TEMPLATE_SELECT} WHERE t.id = ?1"), [id], template_from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn list_templates(conn: &Connection) -> AppResult<Vec<InvoiceTemplate>> {
    let mut stmt = conn.prepare(&format!("{TEMPLATE_SELECT} WHERE i.active = 1 ORDER BY t.name"))?;
    let rows = stmt.query_map([], template_from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn validate_template(conn: &Connection, input: TemplateInput) -> AppResult<TemplateInput> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::validation("Ponle un nombre a la plantilla (p. ej. «Mensual Muebles del Sur»)"));
    }
    get_issuer(conn, input.issuer_id).map_err(|_| AppError::validation("Elige quién factura"))?;
    if let Some(c) = input.client_id {
        get_client(conn, c).map_err(|_| AppError::validation("El cliente no existe"))?;
    }
    check_rate(input.vat_bp, "IVA")?;
    check_rate(input.irpf_bp, "IRPF")?;
    Ok(TemplateInput { name, lines: clean_lines(input.lines)?, notes: clean(input.notes), ..input })
}

pub fn create_template(conn: &Connection, input: TemplateInput) -> AppResult<InvoiceTemplate> {
    let t = validate_template(conn, input)?;
    conn.execute(
        "INSERT INTO invoice_templates (name, issuer_id, client_id, lines, vat_bp, irpf_bp, notes) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![t.name, t.issuer_id, t.client_id, to_json(&t.lines)?, t.vat_bp, t.irpf_bp, t.notes],
    )?;
    get_template(conn, conn.last_insert_rowid())
}

pub fn update_template(conn: &Connection, id: i64, input: TemplateInput) -> AppResult<InvoiceTemplate> {
    get_template(conn, id)?;
    let t = validate_template(conn, input)?;
    conn.execute(
        "UPDATE invoice_templates SET name = ?1, issuer_id = ?2, client_id = ?3, lines = ?4, vat_bp = ?5, \
         irpf_bp = ?6, notes = ?7 WHERE id = ?8",
        params![t.name, t.issuer_id, t.client_id, to_json(&t.lines)?, t.vat_bp, t.irpf_bp, t.notes, id],
    )?;
    get_template(conn, id)
}

pub fn delete_template(conn: &Connection, id: i64) -> AppResult<i64> {
    let t = get_template(conn, id)?;
    crate::trash::delete(conn, "invoice_templates", id, &format!("Plantilla de factura «{}»", t.name))
}

// ---------------------------------------------------------------------------
// Facturas
// ---------------------------------------------------------------------------

/// Datos de quien factura o de a quién, tal como salen en la factura.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Party {
    pub name: String,
    pub tax_id: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub iban: Option<String>,
    pub footer: Option<String>,
    pub color: Option<String>,
}

impl From<&Issuer> for Party {
    fn from(i: &Issuer) -> Self {
        Party {
            name: i.name.clone(),
            tax_id: i.tax_id.clone(),
            address: i.address.clone(),
            phone: i.phone.clone(),
            email: i.email.clone(),
            iban: i.iban.clone(),
            footer: i.footer.clone(),
            color: Some(i.color.clone()),
        }
    }
}

impl From<&Client> for Party {
    fn from(c: &Client) -> Self {
        Party {
            name: c.name.clone(),
            tax_id: c.tax_id.clone(),
            address: c.address.clone(),
            email: c.email.clone(),
            ..Party::default()
        }
    }
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceInput {
    pub issuer_id: i64,
    pub client_id: i64,
    pub issue_date: String,
    #[ts(optional = nullable)]
    pub due_date: Option<String>,
    pub lines: Vec<InvoiceLine>,
    pub vat_bp: i64,
    pub irpf_bp: i64,
    #[ts(optional = nullable)]
    pub notes: Option<String>,
    #[ts(optional = nullable)]
    pub rectify_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Invoice {
    pub id: i64,
    pub issuer_id: i64,
    pub client_id: i64,
    #[ts(type = "\"borrador\" | \"emitida\"")]
    pub status: String,
    pub number: Option<String>,
    pub issue_date: String,
    pub due_date: Option<String>,
    pub lines: Vec<InvoiceLine>,
    pub vat_bp: i64,
    pub irpf_bp: i64,
    pub base_cents: i64,
    pub vat_cents: i64,
    pub irpf_cents: i64,
    pub total_cents: i64,
    pub notes: Option<String>,
    pub rectifies_id: Option<i64>,
    pub rectifies_number: Option<String>,
    pub rectifies_date: Option<String>,
    pub rectify_reason: Option<String>,
    /// Los datos que salen en la factura: los guardados al emitirla o, en un borrador, los de ahora.
    pub issuer: Party,
    pub client: Party,
    pub issued_at: Option<String>,
    pub paid_on: Option<String>,
    /// Número de las rectificativas emitidas de esta factura.
    pub rectified_by: Vec<String>,
}

const INVOICE_SELECT: &str = "SELECT f.id, f.issuer_id, f.client_id, f.status, f.number, f.issue_date, f.due_date, \
    f.lines, f.vat_bp, f.irpf_bp, f.base_cents, f.vat_cents, f.irpf_cents, f.total_cents, f.notes, f.rectifies_id, \
    r.number, r.issue_date, f.rectify_reason, f.issuer_data, f.client_data, f.issued_at, f.paid_on \
    FROM invoices f LEFT JOIN invoices r ON r.id = f.rectifies_id";

struct RawInvoice {
    invoice: Invoice,
    issuer_data: Option<String>,
    client_data: Option<String>,
}

fn invoice_from_row(r: &Row) -> rusqlite::Result<RawInvoice> {
    Ok(RawInvoice {
        invoice: Invoice {
            id: r.get(0)?,
            issuer_id: r.get(1)?,
            client_id: r.get(2)?,
            status: r.get(3)?,
            number: r.get(4)?,
            issue_date: r.get(5)?,
            due_date: r.get(6)?,
            lines: lines_from(&r.get::<_, String>(7)?),
            vat_bp: r.get(8)?,
            irpf_bp: r.get(9)?,
            base_cents: r.get(10)?,
            vat_cents: r.get(11)?,
            irpf_cents: r.get(12)?,
            total_cents: r.get(13)?,
            notes: r.get(14)?,
            rectifies_id: r.get(15)?,
            rectifies_number: r.get(16)?,
            rectifies_date: r.get(17)?,
            rectify_reason: r.get(18)?,
            issuer: Party::default(),
            client: Party::default(),
            issued_at: r.get(21)?,
            paid_on: r.get(22)?,
            rectified_by: Vec::new(),
        },
        issuer_data: r.get(19)?,
        client_data: r.get(20)?,
    })
}

fn hydrate(conn: &Connection, raw: RawInvoice) -> AppResult<Invoice> {
    let mut f = raw.invoice;
    let parse = |s: &Option<String>| s.as_deref().and_then(|j| serde_json::from_str::<Party>(j).ok());
    f.issuer = match parse(&raw.issuer_data) {
        Some(p) => p,
        None => Party::from(&get_issuer(conn, f.issuer_id)?),
    };
    f.client = match parse(&raw.client_data) {
        Some(p) => p,
        None => Party::from(&get_client(conn, f.client_id)?),
    };
    let mut stmt =
        conn.prepare("SELECT number FROM invoices WHERE rectifies_id = ?1 AND status = 'emitida' ORDER BY number")?;
    f.rectified_by = stmt.query_map([f.id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(f)
}

pub fn get_invoice(conn: &Connection, id: i64) -> AppResult<Invoice> {
    let raw = conn
        .query_row(&format!("{INVOICE_SELECT} WHERE f.id = ?1"), [id], invoice_from_row)
        .optional()?
        .ok_or(AppError::NotFound)?;
    hydrate(conn, raw)
}

/// Facturas con fecha en [from, to], las más recientes primero (los borradores, arriba).
pub fn list_invoices(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Invoice>> {
    parse_date(from, "desde")?;
    parse_date(to, "hasta")?;
    let mut stmt = conn.prepare(&format!(
        "{INVOICE_SELECT} WHERE f.issue_date BETWEEN ?1 AND ?2 \
         ORDER BY f.status = 'emitida', f.issue_date DESC, f.id DESC"
    ))?;
    let raws = stmt.query_map([from, to], invoice_from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    raws.into_iter().map(|r| hydrate(conn, r)).collect()
}

fn validate_invoice(conn: &Connection, input: InvoiceInput) -> AppResult<(InvoiceInput, Totals)> {
    get_issuer(conn, input.issuer_id).map_err(|_| AppError::validation("Elige quién factura"))?;
    get_client(conn, input.client_id).map_err(|_| AppError::validation("Elige el cliente"))?;
    parse_date(&input.issue_date, "fecha de la factura")?;
    let due_date = clean_date(input.due_date, "vencimiento")?;
    if due_date.as_deref().is_some_and(|d| d < input.issue_date.as_str()) {
        return Err(AppError::validation("El vencimiento es anterior a la fecha de la factura"));
    }
    check_rate(input.vat_bp, "IVA")?;
    check_rate(input.irpf_bp, "IRPF")?;
    let lines = clean_lines(input.lines)?;
    let t = totals(&lines, input.vat_bp, input.irpf_bp);
    Ok((
        InvoiceInput {
            due_date,
            lines,
            notes: clean(input.notes),
            rectify_reason: clean(input.rectify_reason),
            ..input
        },
        t,
    ))
}

/// Crea un borrador.
pub fn create_invoice(conn: &Connection, input: InvoiceInput) -> AppResult<Invoice> {
    let (f, t) = validate_invoice(conn, input)?;
    conn.execute(
        "INSERT INTO invoices (issuer_id, client_id, issue_date, due_date, lines, vat_bp, irpf_bp, base_cents, \
         vat_cents, irpf_cents, total_cents, notes) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            f.issuer_id, f.client_id, f.issue_date, f.due_date, to_json(&f.lines)?, f.vat_bp, f.irpf_bp,
            t.base_cents, t.vat_cents, t.irpf_cents, t.total_cents, f.notes
        ],
    )?;
    get_invoice(conn, conn.last_insert_rowid())
}

fn draft(conn: &Connection, id: i64) -> AppResult<Invoice> {
    let f = get_invoice(conn, id)?;
    if f.status != "borrador" {
        return Err(AppError::validation("Esta factura ya está emitida: no se puede cambiar. Haz una rectificativa."));
    }
    Ok(f)
}

/// Cambia un borrador. Una rectificativa sigue siéndolo (de la misma factura).
pub fn update_invoice(conn: &Connection, id: i64, input: InvoiceInput) -> AppResult<Invoice> {
    let old = draft(conn, id)?;
    let (f, t) = validate_invoice(conn, input)?;
    if old.rectifies_id.is_some() && f.issuer_id != old.issuer_id {
        return Err(AppError::validation("Una rectificativa es del mismo emisor que la factura que corrige"));
    }
    conn.execute(
        "UPDATE invoices SET issuer_id = ?1, client_id = ?2, issue_date = ?3, due_date = ?4, lines = ?5, vat_bp = ?6, \
         irpf_bp = ?7, base_cents = ?8, vat_cents = ?9, irpf_cents = ?10, total_cents = ?11, notes = ?12, \
         rectify_reason = ?13 WHERE id = ?14",
        params![
            f.issuer_id, f.client_id, f.issue_date, f.due_date, to_json(&f.lines)?, f.vat_bp, f.irpf_bp,
            t.base_cents, t.vat_cents, t.irpf_cents, t.total_cents, f.notes,
            if old.rectifies_id.is_some() { f.rectify_reason } else { None }, id
        ],
    )?;
    get_invoice(conn, id)
}

/// Manda un borrador a la papelera.
pub fn delete_invoice(conn: &Connection, id: i64) -> AppResult<i64> {
    let f = draft(conn, id)?;
    let summary = format!("Borrador de factura · {} · {}", f.client.name, fmt_date(&f.issue_date));
    crate::trash::delete(conn, "invoices", id, &summary)
}

/// Lo que falta para poder emitir una factura completa (datos que pide la ley).
fn missing_data(issuer: &Issuer, client: &Client) -> Option<String> {
    let mut missing = Vec::new();
    if issuer.tax_id.is_none() {
        missing.push(format!("el NIF/CIF de {}", issuer.name));
    }
    if issuer.address.is_none() {
        missing.push(format!("la dirección de {}", issuer.name));
    }
    if client.tax_id.is_none() {
        missing.push(format!("el NIF/CIF de {}", client.name));
    }
    if client.address.is_none() {
        missing.push(format!("la dirección de {}", client.name));
    }
    (!missing.is_empty()).then(|| format!("Para emitirla falta {}", missing.join(", ")))
}

/// Emite un borrador: le da el siguiente número de su serie, guarda los datos del emisor y del
/// cliente tal como están hoy y la bloquea.
pub fn issue_invoice(conn: &Connection, id: i64) -> AppResult<Invoice> {
    let f = draft(conn, id)?;
    if f.lines.is_empty() {
        return Err(AppError::validation("La factura no tiene ninguna línea"));
    }
    if f.rectifies_id.is_none() && f.total_cents <= 0 {
        return Err(AppError::validation("El total tiene que ser mayor que 0 (para devolver dinero, haz una rectificativa)"));
    }
    if f.rectifies_id.is_some() && f.rectify_reason.is_none() {
        return Err(AppError::validation("Explica el motivo de la rectificación"));
    }
    let issuer = get_issuer(conn, f.issuer_id)?;
    let client = get_client(conn, f.client_id)?;
    if let Some(msg) = missing_data(&issuer, &client) {
        return Err(AppError::validation(msg));
    }
    let rect = f.rectifies_id.is_some();
    let series = if rect { &issuer.rect_series } else { &issuer.series };
    // Dentro de una serie, los números van en el orden de las fechas.
    let later: Option<(String, String)> = conn
        .query_row(
            "SELECT number, issue_date FROM invoices WHERE issuer_id = ?1 AND status = 'emitida' \
             AND (rectifies_id IS NOT NULL) = ?2 AND issue_date > ?3 ORDER BY issue_date DESC LIMIT 1",
            params![issuer.id, rect, f.issue_date],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    if let Some((n, d)) = later {
        return Err(AppError::validation(format!(
            "Ya hay una factura posterior de {} (la {n}, del {}): los números tienen que ir en orden de fecha. \
             Ponle fecha del {} o posterior.",
            issuer.name,
            fmt_date(&d),
            fmt_date(&d)
        )));
    }
    let (mut next, column) =
        if rect { (issuer.next_rect_number, "next_rect_number") } else { (issuer.next_number, "next_number") };
    while number_taken(conn, issuer.id, &format!("{series}{next}"))? {
        next += 1;
    }
    let number = format!("{series}{next}");

    let tx = crate::util::Atomic::begin(conn)?;
    tx.execute(
        "UPDATE invoices SET status = 'emitida', number = ?1, issuer_data = ?2, client_data = ?3, \
         issued_at = datetime('now', 'localtime') WHERE id = ?4",
        params![number, to_json(&Party::from(&issuer))?, to_json(&Party::from(&client))?, id],
    )?;
    tx.execute(&format!("UPDATE invoice_issuers SET {column} = ?1 WHERE id = ?2"), params![next + 1, issuer.id])?;
    tx.commit()?;
    get_invoice(conn, id)
}

/// Prepara una rectificativa (borrador) que anula la factura: las mismas líneas en negativo.
/// Se puede editar antes de emitirla para dejar solo la diferencia.
pub fn rectify_invoice(conn: &Connection, id: i64) -> AppResult<Invoice> {
    let f = get_invoice(conn, id)?;
    if f.status != "emitida" {
        return Err(AppError::validation("Un borrador se corrige editándolo, sin rectificativa"));
    }
    if f.rectifies_id.is_some() {
        return Err(AppError::validation("No se puede rectificar una rectificativa: rectifica la factura original"));
    }
    let lines: Vec<InvoiceLine> = f
        .lines
        .iter()
        .map(|l| InvoiceLine { unit_price_cents: -l.unit_price_cents, ..l.clone() })
        .collect();
    let t = totals(&lines, f.vat_bp, f.irpf_bp);
    let today = crate::util::today().format(DATE_FMT).to_string();
    conn.execute(
        "INSERT INTO invoices (issuer_id, client_id, issue_date, lines, vat_bp, irpf_bp, base_cents, vat_cents, \
         irpf_cents, total_cents, rectifies_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            f.issuer_id, f.client_id, today.max(f.issue_date.clone()), to_json(&lines)?, f.vat_bp, f.irpf_bp,
            t.base_cents, t.vat_cents, t.irpf_cents, t.total_cents, id
        ],
    )?;
    get_invoice(conn, conn.last_insert_rowid())
}

/// Marca una factura emitida como cobrada (con fecha) o como pendiente (`None`).
pub fn set_paid(conn: &Connection, id: i64, paid_on: Option<String>) -> AppResult<Invoice> {
    let f = get_invoice(conn, id)?;
    if f.status != "emitida" {
        return Err(AppError::validation("Primero emite la factura"));
    }
    let paid_on = clean_date(paid_on, "fecha de cobro")?;
    conn.execute("UPDATE invoices SET paid_on = ?1 WHERE id = ?2", params![paid_on, id])?;
    get_invoice(conn, id)
}

/// Fecha propuesta para la factura del mes: el último día del mes; los primeros días de un mes,
/// el último del mes anterior (la factura de lo trabajado el mes pasado).
pub fn suggested_date(today: NaiveDate) -> NaiveDate {
    let first = today.with_day(1).expect("día 1");
    if today.day() <= 10 {
        first - Duration::days(1)
    } else {
        let next = if first.month() == 12 {
            NaiveDate::from_ymd_opt(first.year() + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(first.year(), first.month() + 1, 1)
        };
        next.expect("mes siguiente") - Duration::days(1)
    }
}

/// «{mes}» en un concepto se cambia por el mes de la factura: «Servicios de {mes}» →
/// «Servicios de diciembre de 2026».
fn fill_month(text: &str, date: NaiveDate) -> String {
    text.replace("{mes}", &format!("{} de {}", MONTHS[date.month0() as usize], date.year()))
}

/// Crea un borrador a partir de una plantilla, con la fecha indicada o la propuesta.
pub fn invoice_from_template(conn: &Connection, template_id: i64, date: Option<String>) -> AppResult<Invoice> {
    let t = get_template(conn, template_id)?;
    let client_id = t
        .client_id
        .ok_or_else(|| AppError::validation("La plantilla no tiene cliente: elige uno en la plantilla"))?;
    let date = match clean_date(date, "fecha")? {
        Some(d) => parse_date(&d, "fecha")?,
        None => suggested_date(crate::util::today()),
    };
    let lines = t
        .lines
        .iter()
        .map(|l| InvoiceLine { description: fill_month(&l.description, date), ..l.clone() })
        .collect();
    create_invoice(
        conn,
        InvoiceInput {
            issuer_id: t.issuer_id,
            client_id,
            issue_date: date.format(DATE_FMT).to_string(),
            due_date: None,
            lines,
            vat_bp: t.vat_bp,
            irpf_bp: t.irpf_bp,
            notes: t.notes.map(|n| fill_month(&n, date)),
            rectify_reason: None,
        },
    )
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct InvoicePdf {
    pub mime: String,
    pub data_base64: String,
    /// Nombre propuesto al guardarlo.
    pub file_name: String,
}

/// El PDF de la factura, para verlo en la aplicación.
pub fn pdf(conn: &Connection, id: i64) -> AppResult<InvoicePdf> {
    use base64::Engine;
    let f = get_invoice(conn, id)?;
    Ok(InvoicePdf {
        mime: "application/pdf".into(),
        data_base64: base64::engine::general_purpose::STANDARD.encode(crate::invoice_pdf::render(&f)),
        file_name: file_name(&f),
    })
}

/// Guarda el PDF de la factura en `path`.
pub fn save_pdf(conn: &Connection, id: i64, path: &std::path::Path) -> AppResult<()> {
    let f = get_invoice(conn, id)?;
    std::fs::write(path, crate::invoice_pdf::render(&f))?;
    Ok(())
}

/// Nombre de archivo para guardar el PDF: «Factura 9 - Muebles del Sur.pdf».
pub fn file_name(f: &Invoice) -> String {
    let what = if f.rectifies_id.is_some() { "Factura rectificativa" } else { "Factura" };
    let number = f.number.clone().unwrap_or_else(|| "borrador".into());
    let name = format!("{what} {number} - {}", f.client.name);
    let safe: String = name.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) { '-' } else { c }).collect();
    format!("{safe}.pdf")
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::open_in_memory;

    pub fn issuer(name: &str, irpf_bp: i64) -> IssuerInput {
        IssuerInput {
            name: name.into(),
            tax_id: Some("12345678Z".into()),
            address: Some("Calle Mayor 1\n41001 Sevilla".into()),
            phone: None,
            email: None,
            iban: Some("ES00 0000 0000 0000 0000 0000".into()),
            series: String::new(),
            next_number: 1,
            rect_series: "R".into(),
            next_rect_number: 1,
            vat_bp: 2100,
            irpf_bp,
            color: "azul".into(),
            footer: None,
        }
    }

    pub fn client(name: &str) -> ClientInput {
        ClientInput {
            name: name.into(),
            tax_id: Some("B00000000".into()),
            address: Some("Polígono Sur, nave 3\n41000 Sevilla".into()),
            email: None,
            notes: None,
        }
    }

    pub fn line(description: &str, price_cents: i64) -> InvoiceLine {
        InvoiceLine { description: description.into(), quantity_centis: 100, unit_price_cents: price_cents }
    }

    fn invoice(issuer_id: i64, client_id: i64, date: &str, price_cents: i64) -> InvoiceInput {
        InvoiceInput {
            issuer_id,
            client_id,
            issue_date: date.into(),
            due_date: None,
            lines: vec![line("Servicios prestados", price_cents)],
            vat_bp: 2100,
            irpf_bp: 100,
            notes: None,
            rectify_reason: None,
        }
    }

    #[test]
    fn totals_match_the_invoices_made_by_hand() {
        // Autónomo en módulos: 21 % de IVA y 1 % de retención.
        let t = totals(&[line("Servicios", 355_000)], 2100, 100);
        assert_eq!((t.base_cents, t.vat_cents, t.irpf_cents, t.total_cents), (355_000, 74_550, 3_550, 426_000));
        let t = totals(&[line("Servicios", 405_000)], 2100, 100);
        assert_eq!(t.total_cents, 486_000);
        // Sociedad: sin retención; el IVA se redondea al céntimo.
        let t = totals(&[line("Trabajos realizados", 8_526_640)], 2100, 0);
        assert_eq!((t.vat_cents, t.total_cents), (1_790_594, 10_317_234));
        // Cantidades con decimales y en negativo (rectificativa).
        let half = InvoiceLine { description: "Horas".into(), quantity_centis: 150, unit_price_cents: 2_333 };
        assert_eq!(line_amount(&half), 3_500);
        assert_eq!(totals(&[line("Anula", -355_000)], 2100, 100).total_cents, -426_000);
    }

    #[test]
    fn issuing_numbers_in_order_and_locks_the_invoice() {
        let conn = open_in_memory().unwrap();
        let mut input = issuer("José García", 100);
        input.next_number = 9; // venía de Word con la 8
        let me = create_issuer(&conn, input).unwrap().id;
        let shop = create_client(&conn, client("Muebles del Sur S.L.")).unwrap().id;

        let a = create_invoice(&conn, invoice(me, shop, "2026-11-30", 355_000)).unwrap();
        assert_eq!((a.status.as_str(), a.number.as_deref(), a.total_cents), ("borrador", None, 426_000));
        let a = issue_invoice(&conn, a.id).unwrap();
        assert_eq!(a.number.as_deref(), Some("9"));
        assert_eq!(get_issuer(&conn, me).unwrap().next_number, 10);

        // Emitida: ni se cambia ni se borra, ni siquiera saltándose el programa.
        assert!(update_invoice(&conn, a.id, invoice(me, shop, "2026-11-30", 1)).is_err());
        assert!(delete_invoice(&conn, a.id).is_err());
        assert!(conn.execute("UPDATE invoices SET total_cents = 1 WHERE id = ?1", [a.id]).is_err());
        assert!(conn.execute("DELETE FROM invoices WHERE id = ?1", [a.id]).is_err());
        // Cambiar la dirección del cliente no cambia la factura emitida.
        let mut moved = client("Muebles del Sur S.L.");
        moved.address = Some("Otra calle".into());
        update_client(&conn, shop, moved).unwrap();
        assert!(get_invoice(&conn, a.id).unwrap().client.address.unwrap().starts_with("Polígono"));
        // Cobrada sí se puede marcar.
        assert_eq!(set_paid(&conn, a.id, Some("2026-12-10".into())).unwrap().paid_on.as_deref(), Some("2026-12-10"));

        // Una factura con fecha anterior a la última emitida no puede tomar el número siguiente.
        let late = create_invoice(&conn, invoice(me, shop, "2026-11-15", 10_000)).unwrap();
        let err = issue_invoice(&conn, late.id).unwrap_err();
        assert!(err.to_string().contains("orden de fecha"), "{err}");
        // Un borrador se borra (a la papelera).
        delete_invoice(&conn, late.id).unwrap();

        // Rectificativa: serie propia, en negativo, con motivo.
        let r = rectify_invoice(&conn, a.id).unwrap();
        assert_eq!((r.total_cents, r.rectifies_number.as_deref()), (-426_000, Some("9")));
        assert!(issue_invoice(&conn, r.id).is_err(), "pide el motivo");
        let mut fix = invoice(me, shop, &r.issue_date, -355_000);
        fix.rectify_reason = Some("Importe equivocado".into());
        update_invoice(&conn, r.id, fix).unwrap();
        let r = issue_invoice(&conn, r.id).unwrap();
        assert_eq!(r.number.as_deref(), Some("R1"));
        assert_eq!(get_invoice(&conn, a.id).unwrap().rectified_by, vec!["R1".to_string()]);
        // La numeración normal sigue a lo suyo.
        let b = create_invoice(&conn, invoice(me, shop, "2026-12-31", 405_000)).unwrap();
        assert_eq!(issue_invoice(&conn, b.id).unwrap().number.as_deref(), Some("10"));
        // No se puede volver a un número ya usado.
        let mut back = issuer("José García", 100);
        back.next_number = 9;
        assert!(update_issuer(&conn, me, back).is_err());
    }

    #[test]
    fn cannot_issue_without_the_data_the_law_asks_for() {
        let conn = open_in_memory().unwrap();
        let me = create_issuer(&conn, issuer("Transportes Demo S.L.U.", 0)).unwrap().id;
        let mut bare = client("Cliente sin datos");
        bare.tax_id = None;
        let c = create_client(&conn, bare).unwrap().id;
        let f = create_invoice(&conn, invoice(me, c, "2026-11-30", 100_000)).unwrap();
        let err = issue_invoice(&conn, f.id).unwrap_err();
        assert!(err.to_string().contains("NIF/CIF de Cliente sin datos"), "{err}");
    }

    #[test]
    fn a_template_makes_this_months_draft() {
        let conn = open_in_memory().unwrap();
        let me = create_issuer(&conn, issuer("José García", 100)).unwrap().id;
        let shop = create_client(&conn, client("Muebles del Sur S.L.")).unwrap().id;
        let t = create_template(
            &conn,
            TemplateInput {
                name: "Mensual".into(),
                issuer_id: me,
                client_id: Some(shop),
                lines: vec![line("Servicios de transporte de {mes}", 355_000), line("", 0)],
                vat_bp: 2100,
                irpf_bp: 100,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(t.lines.len(), 1, "las líneas vacías no se guardan");
        let f = invoice_from_template(&conn, t.id, Some("2026-11-30".into())).unwrap();
        assert_eq!(f.lines[0].description, "Servicios de transporte de noviembre de 2026");
        assert_eq!(f.total_cents, 426_000);
        assert_eq!(get_template(&conn, t.id).unwrap().last_total_cents, Some(426_000));

        let d = |s: &str| NaiveDate::parse_from_str(s, DATE_FMT).unwrap();
        assert_eq!(suggested_date(d("2026-12-03")), d("2026-11-30"));
        assert_eq!(suggested_date(d("2026-12-15")), d("2026-12-31"));
        assert_eq!(suggested_date(d("2027-02-20")), d("2027-02-28"));
    }
}
