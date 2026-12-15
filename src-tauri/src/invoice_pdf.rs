//! El PDF de una factura: franja de color del emisor arriba, sus datos a la izquierda y «FACTURA»
//! con número y fecha a la derecha; un recuadro con el cliente y otro con la forma de pago; la
//! tabla de conceptos; los totales con el total destacado; observaciones y pie.
//! Los borradores llevan «BORRADOR» de fondo.

use crate::invoices::{line_amount, Invoice};
use crate::pdf::{self, tint, wrap, Page, Rgb, BLACK, GRAY, LIGHT, PAGE_H, PAGE_W, WHITE};
use crate::util::{fmt_date, fmt_euros};

const LEFT: f64 = 50.0;
const RIGHT: f64 = PAGE_W - 50.0;
/// Hasta dónde se dibuja contenido antes del pie.
const BOTTOM: f64 = PAGE_H - 80.0;

pub fn color(name: Option<&str>) -> Rgb {
    match name.unwrap_or("azul") {
        "verde" => (5, 150, 105),
        "granate" => (159, 18, 57),
        "naranja" => (234, 88, 12),
        "gris" => (55, 65, 81),
        "morado" => (124, 58, 237),
        _ => (37, 99, 235),
    }
}

/// 2100 → «21 %», 150 → «1,5 %».
pub fn fmt_rate(bp: i64) -> String {
    let whole = bp / 100;
    let frac = bp % 100;
    if frac == 0 {
        format!("{whole} %")
    } else {
        format!("{whole},{} %", format!("{frac:02}").trim_end_matches('0'))
    }
}

/// 100 → «1», 150 → «1,5».
fn fmt_quantity(centis: i64) -> String {
    let sign = if centis < 0 { "-" } else { "" };
    let c = centis.abs();
    if c % 100 == 0 {
        format!("{sign}{}", c / 100)
    } else {
        format!("{sign}{},{}", c / 100, format!("{:02}", c % 100).trim_end_matches('0'))
    }
}

struct Writer {
    pages: Vec<Page>,
    accent: Rgb,
    draft: bool,
    footer: Vec<String>,
}

impl Writer {
    fn page(&mut self) -> &mut Page {
        self.pages.last_mut().expect("siempre hay una página")
    }

    fn new_page(&mut self) {
        let mut p = Page::default();
        if self.draft {
            p.watermark("BORRADOR", 110.0, (238, 240, 243));
        }
        p.rect(0.0, 0.0, PAGE_W, 8.0, self.accent);
        self.pages.push(p);
    }

    /// Pie de todas las páginas, con «Página X de N» si hay más de una.
    fn finish(mut self) -> Vec<Page> {
        let total = self.pages.len();
        let accent = self.accent;
        for (i, p) in self.pages.iter_mut().enumerate() {
            let mut y = PAGE_H - 62.0;
            p.line(LEFT, y, RIGHT, y, 0.8, tint(accent, 0.5));
            y += 14.0;
            for line in &self.footer {
                p.text(LEFT, y, 8.0, false, GRAY, line);
                y += 10.0;
            }
            if total > 1 {
                p.text_right(RIGHT, PAGE_H - 48.0, 8.0, false, GRAY, &format!("Página {} de {total}", i + 1));
            }
        }
        std::mem::take(&mut self.pages)
    }
}

fn table_header(p: &mut Page, y: f64, accent: Rgb) -> f64 {
    p.rect(LEFT, y, RIGHT - LEFT, 22.0, accent);
    let base = y + 14.5;
    p.text(LEFT + 10.0, base, 9.0, true, WHITE, "CONCEPTO");
    p.text_right(365.0, base, 9.0, true, WHITE, "CANTIDAD");
    p.text_right(450.0, base, 9.0, true, WHITE, "PRECIO");
    p.text_right(RIGHT - 10.0, base, 9.0, true, WHITE, "IMPORTE");
    y + 22.0
}

/// Dibuja datos con líneas de 9 pt desde `y`; devuelve dónde acaba.
fn small_lines(p: &mut Page, x: f64, mut y: f64, width: f64, lines: &[String]) -> f64 {
    for l in lines {
        for w in wrap(l, 9.0, false, width) {
            p.text(x, y, 9.0, false, GRAY, &w);
            y += 12.0;
        }
    }
    y
}

fn party_lines(tax_id: &Option<String>, address: &Option<String>, extra: &[Option<String>]) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(t) = tax_id {
        out.push(format!("NIF/CIF: {t}"));
    }
    if let Some(a) = address {
        out.extend(a.lines().map(str::to_string));
    }
    let extra: Vec<&str> = extra.iter().flatten().map(String::as_str).collect();
    if !extra.is_empty() {
        out.push(extra.join(" · "));
    }
    out
}

pub fn render(f: &Invoice) -> Vec<u8> {
    let accent = color(f.issuer.color.as_deref());
    let rect = f.rectifies_id.is_some();
    let footer = f.issuer.footer.as_deref().map(|t| wrap(t, 8.0, false, RIGHT - LEFT)).unwrap_or_default();
    let mut w = Writer { pages: Vec::new(), accent, draft: f.status != "emitida", footer };
    w.new_page();

    // --- Cabecera: emisor a la izquierda, título y datos de la factura a la derecha -----------
    let p = w.page();
    let mut y = 62.0;
    for line in wrap(&f.issuer.name, 17.0, true, 290.0) {
        p.text(LEFT, y, 17.0, true, BLACK, &line);
        y += 20.0;
    }
    let left_end = small_lines(
        p,
        LEFT,
        y - 4.0,
        290.0,
        &party_lines(&f.issuer.tax_id, &f.issuer.address, &[f.issuer.phone.clone(), f.issuer.email.clone()]),
    );

    let (title, size) = if rect { ("FACTURA RECTIFICATIVA", 17.0) } else { ("FACTURA", 28.0) };
    p.text_right(RIGHT, 66.0, size, true, accent, title);
    let mut ry = 92.0;
    let number = f.number.clone().unwrap_or_else(|| "Sin emitir".into());
    let mut meta = vec![("Número", number), ("Fecha", fmt_date(&f.issue_date))];
    if let Some(d) = &f.due_date {
        meta.push(("Vencimiento", fmt_date(d)));
    }
    for (label, value) in meta {
        p.text(390.0, ry, 9.0, false, GRAY, label);
        p.text_right(RIGHT, ry, 10.5, true, BLACK, &value);
        ry += 16.0;
    }

    // --- Cliente y forma de pago ---------------------------------------------------------------
    let top = left_end.max(ry) + 14.0;
    let client = party_lines(&f.client.tax_id, &f.client.address, &[]);
    let client_name = wrap(&f.client.name, 11.0, true, 240.0);
    let client_h = 30.0 + client_name.len() as f64 * 14.0 + client.len() as f64 * 12.0;
    let pay_lines: Vec<String> = f.issuer.iban.iter().flat_map(|i| ["Transferencia bancaria".to_string(), i.clone()]).collect();
    let box_h = client_h.max(if pay_lines.is_empty() { 0.0 } else { 30.0 + pay_lines.len() as f64 * 12.0 });

    p.rect(LEFT, top, 265.0, box_h, tint(accent, 0.92));
    p.rect(LEFT, top, 3.0, box_h, accent);
    p.text(LEFT + 14.0, top + 17.0, 8.0, true, accent, "FACTURAR A");
    let mut cy = top + 33.0;
    for l in &client_name {
        p.text(LEFT + 14.0, cy, 11.0, true, BLACK, l);
        cy += 14.0;
    }
    small_lines(p, LEFT + 14.0, cy, 240.0, &client);

    if !pay_lines.is_empty() {
        let x = 335.0;
        p.rect(x, top, RIGHT - x, box_h, (249, 250, 251));
        p.text(x + 12.0, top + 17.0, 8.0, true, accent, "FORMA DE PAGO");
        let mut py = top + 33.0;
        for (i, l) in pay_lines.iter().enumerate() {
            // El IBAN, en negrita y sin partir.
            p.text(x + 12.0, py, if i == 0 { 9.0 } else { 9.5 }, i > 0, BLACK, l);
            py += 13.0;
        }
    }
    y = top + box_h + 22.0;

    if rect {
        let mut note = format!(
            "Rectifica la factura {} del {}.",
            f.rectifies_number.as_deref().unwrap_or("—"),
            f.rectifies_date.as_deref().map(fmt_date).unwrap_or_default()
        );
        if let Some(r) = &f.rectify_reason {
            note.push_str(&format!(" Motivo: {r}"));
        }
        for l in wrap(&note, 9.5, false, RIGHT - LEFT) {
            p.text(LEFT, y, 9.5, false, BLACK, &l);
            y += 13.0;
        }
        y += 8.0;
    }

    // --- Conceptos ------------------------------------------------------------------------------
    y = table_header(p, y, accent);
    for line in &f.lines {
        let desc = wrap(&line.description, 10.0, false, 265.0);
        let h = desc.len() as f64 * 13.0 + 12.0;
        if y + h > BOTTOM {
            w.new_page();
            y = table_header(w.page(), 50.0, accent);
        }
        let p = w.page();
        let base = y + 16.0;
        for (i, d) in desc.iter().enumerate() {
            p.text(LEFT + 10.0, base + i as f64 * 13.0, 10.0, false, BLACK, d);
        }
        p.text_right(365.0, base, 10.0, false, BLACK, &fmt_quantity(line.quantity_centis));
        p.text_right(450.0, base, 10.0, false, BLACK, &fmt_euros(line.unit_price_cents));
        p.text_right(RIGHT - 10.0, base, 10.0, true, BLACK, &fmt_euros(line_amount(line)));
        y += h;
        p.line(LEFT, y, RIGHT, y, 0.6, LIGHT);
    }

    // --- Totales y observaciones -------------------------------------------------------------------
    let mut rows = vec![("Base imponible".to_string(), f.base_cents), (format!("IVA {}", fmt_rate(f.vat_bp)), f.vat_cents)];
    if f.irpf_bp > 0 {
        rows.push((format!("Retención IRPF {}", fmt_rate(f.irpf_bp)), -f.irpf_cents));
    }
    let notes = f.notes.as_deref().map(|n| wrap(n, 9.0, false, 250.0)).unwrap_or_default();
    // Alto de los totales (filas y recuadro del total) o de las observaciones.
    let needed = (rows.len() as f64 * 18.0 + 40.0).max(notes.len() as f64 * 12.0 + 26.0);
    y += 18.0;
    if y + needed > BOTTOM {
        w.new_page();
        y = 50.0;
    }
    let p = w.page();
    let x = 335.0;
    let mut ty = y + 8.0;
    for (label, cents) in &rows {
        p.text(x + 10.0, ty, 10.0, false, GRAY, label);
        p.text_right(RIGHT - 10.0, ty, 10.0, false, BLACK, &fmt_euros(*cents));
        ty += 18.0;
    }
    ty -= 4.0;
    p.rect(x, ty, RIGHT - x, 34.0, accent);
    p.text(x + 12.0, ty + 22.0, 11.0, true, WHITE, "TOTAL");
    p.text_right(RIGHT - 12.0, ty + 22.5, 15.0, true, WHITE, &fmt_euros(f.total_cents));

    if !notes.is_empty() {
        p.text(LEFT, y + 8.0, 8.0, true, accent, "OBSERVACIONES");
        let mut ny = y + 22.0;
        for l in &notes {
            p.text(LEFT, ny, 9.0, false, BLACK, l);
            ny += 12.0;
        }
    }

    let title = match &f.number {
        Some(n) => format!("{title} {n} · {}", f.issuer.name),
        None => format!("Borrador de factura · {}", f.issuer.name),
    };
    let pages = w.finish();
    pdf::render(&pages, &title)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::invoices::{self, tests::*, InvoiceInput};

    #[test]
    fn rates_and_quantities() {
        assert_eq!(fmt_rate(2100), "21 %");
        assert_eq!(fmt_rate(150), "1,5 %");
        assert_eq!(fmt_rate(1025), "10,25 %");
        assert_eq!(fmt_quantity(100), "1");
        assert_eq!(fmt_quantity(250), "2,5");
        assert_eq!(fmt_quantity(-100), "-1");
    }

    #[test]
    fn invoice_pdf_has_what_the_law_asks_for() {
        let conn = open_in_memory().unwrap();
        let me = invoices::create_issuer(&conn, issuer("José García", 100)).unwrap().id;
        let shop = invoices::create_client(&conn, client("Muebles del Sur S.L.")).unwrap().id;
        // Muchas líneas, para que haga falta una segunda página.
        let lines = (1..=40).map(|i| line(&format!("Porte número {i} con montaje"), 10_000)).collect();
        let input = InvoiceInput {
            issuer_id: me,
            client_id: shop,
            issue_date: "2026-11-30".into(),
            due_date: Some("2026-12-15".into()),
            lines,
            vat_bp: 2100,
            irpf_bp: 100,
            notes: Some("Gracias por su confianza".into()),
            rectify_reason: None,
        };
        let f = invoices::create_invoice(&conn, input).unwrap();
        let draft = String::from_utf8_lossy(&render(&f)).into_owned();
        assert!(draft.contains("(BORRADOR)"));

        let f = invoices::issue_invoice(&conn, f.id).unwrap();
        let pdf = render(&f);
        let s = String::from_utf8_lossy(&pdf);
        assert!(!s.contains("(BORRADOR)"));
        for needed in [
            "(FACTURA)",
            "(1)",
            "(30/11/2026)",
            "(NIF/CIF: 12345678Z)",
            "(NIF/CIF: B00000000)",
            "(Retenci\\363n IRPF 1 %)",
            "(4.800,00 \\200)",
            "(ES00 0000 0000 0000 0000 0000)",
            "/Count 2",
            "(P\\341gina 2 de 2)",
        ] {
            assert!(s.contains(needed), "falta {needed}");
        }
    }
}
