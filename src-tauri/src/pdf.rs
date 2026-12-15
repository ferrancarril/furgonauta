//! Generador de PDF mínimo, sin dependencias: texto con las fuentes Helvetica que trae cualquier
//! lector de PDF (con tildes, eñes y €), rectángulos y líneas. Suficiente para una factura.
//!
//! Las coordenadas se dan desde arriba a la izquierda, en puntos (A4 = 595 × 842).

use std::fmt::Write as _;

pub const PAGE_W: f64 = 595.28;
pub const PAGE_H: f64 = 841.89;

pub type Rgb = (u8, u8, u8);
pub const BLACK: Rgb = (17, 24, 39);
pub const GRAY: Rgb = (107, 114, 128);
pub const LIGHT: Rgb = (229, 231, 235);
pub const WHITE: Rgb = (255, 255, 255);

/// Mezcla un color con blanco (`amount` = 0: el color; 1: blanco).
pub fn tint(c: Rgb, amount: f64) -> Rgb {
    let mix = |v: u8| (v as f64 + (255.0 - v as f64) * amount).round() as u8;
    (mix(c.0), mix(c.1), mix(c.2))
}

// Anchos (milésimas del cuerpo) de los caracteres 32..=126 de Helvetica y Helvetica-Bold.
const HELVETICA: [u16; 95] = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // espacio .. /
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, // 0 .. 9
    278, 278, 584, 584, 584, 556, 1015, // : .. @
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667,
    944, 667, 667, 611, // A .. Z
    278, 278, 278, 469, 556, 333, // [ .. `
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500,
    722, 500, 500, 500, // a .. z
    334, 260, 334, 584, // { .. ~
];
const HELVETICA_BOLD: [u16; 95] = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, //
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, //
    333, 333, 584, 584, 584, 611, 975, //
    722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667,
    944, 667, 667, 611, //
    333, 278, 333, 584, 556, 333, //
    556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556,
    778, 556, 556, 500, //
    389, 280, 389, 584, //
];

/// Código WinAnsi de un carácter ('?' si no está).
fn win_ansi(c: char) -> u8 {
    match c {
        ' '..='~' => c as u8,
        '\u{a0}'..='\u{ff}' => c as u32 as u8,
        '€' => 0x80,
        '‚' => 0x82,
        '„' => 0x84,
        '…' => 0x85,
        '‘' => 0x91,
        '’' => 0x92,
        '“' => 0x93,
        '”' => 0x94,
        '•' => 0x95,
        '–' => 0x96,
        '—' => 0x97,
        '™' => 0x99,
        '\t' => b' ',
        _ => b'?',
    }
}

/// Letra sin tilde, para tomar su ancho.
fn base_letter(code: u8) -> Option<u8> {
    Some(match code {
        0xC0..=0xC5 => b'A',
        0xC7 => b'C',
        0xC8..=0xCB => b'E',
        0xCC..=0xCF => b'I',
        0xD1 => b'N',
        0xD2..=0xD6 | 0xD8 => b'O',
        0xD9..=0xDC => b'U',
        0xDD => b'Y',
        0xE0..=0xE5 => b'a',
        0xE7 => b'c',
        0xE8..=0xEB => b'e',
        0xF1 => b'n',
        0xF2..=0xF6 | 0xF8 => b'o',
        0xF9..=0xFC => b'u',
        0xFD | 0xFF => b'y',
        _ => return None,
    })
}

fn char_width(code: u8, bold: bool) -> u16 {
    let table = if bold { &HELVETICA_BOLD } else { &HELVETICA };
    match code {
        32..=126 => table[(code - 32) as usize],
        0xEC..=0xEF => 278, // í ì î ï
        0x80 | 0x96 => 556,
        0x85 | 0x97 | 0x99 => 1000,
        0x91 | 0x92 => {
            if bold {
                278
            } else {
                222
            }
        }
        0x93 | 0x94 => {
            if bold {
                500
            } else {
                333
            }
        }
        0x95 => 350,
        0xA0 | 0xB7 => 278,
        0xA1 | 0xB4 => 333,
        0xBF => 611,
        0xAA => 370,
        0xBA => 365,
        0xAB | 0xBB => 556,
        0xB0 => 400,
        _ => base_letter(code).map(|b| table[(b - 32) as usize]).unwrap_or(556),
    }
}

/// Ancho de un texto en puntos.
pub fn text_width(s: &str, size: f64, bold: bool) -> f64 {
    s.chars().map(|c| char_width(win_ansi(c), bold) as f64).sum::<f64>() * size / 1000.0
}

/// Parte un texto en líneas que caben en `max` puntos (respeta los saltos de línea).
pub fn wrap(s: &str, size: f64, bold: bool, max: f64) -> Vec<String> {
    let mut lines = Vec::new();
    for para in s.lines() {
        let mut line = String::new();
        for word in para.split_whitespace() {
            let candidate = if line.is_empty() { word.to_string() } else { format!("{line} {word}") };
            if text_width(&candidate, size, bold) <= max || line.is_empty() {
                line = candidate;
            } else {
                lines.push(std::mem::take(&mut line));
                line = word.to_string();
            }
        }
        lines.push(line);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn literal(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('(');
    for c in s.chars() {
        match win_ansi(c) {
            b'(' => out.push_str("\\("),
            b')' => out.push_str("\\)"),
            b'\\' => out.push_str("\\\\"),
            b if b < 0x80 => out.push(b as char),
            b => {
                let _ = write!(out, "\\{b:03o}");
            }
        }
    }
    out.push(')');
    out
}

fn rgb(c: Rgb) -> String {
    format!("{:.3} {:.3} {:.3}", c.0 as f64 / 255.0, c.1 as f64 / 255.0, c.2 as f64 / 255.0)
}

/// Una página: se va dibujando y luego se juntan en [`render`].
#[derive(Default)]
pub struct Page {
    ops: String,
}

impl Page {
    pub fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, color: Rgb) {
        let _ = writeln!(self.ops, "{} rg {x:.2} {:.2} {w:.2} {h:.2} re f", rgb(color), PAGE_H - y - h);
    }

    pub fn line(&mut self, x1: f64, y1: f64, x2: f64, y2: f64, width: f64, color: Rgb) {
        let _ = writeln!(
            self.ops,
            "{} RG {width:.2} w {x1:.2} {:.2} m {x2:.2} {:.2} l S",
            rgb(color),
            PAGE_H - y1,
            PAGE_H - y2
        );
    }

    /// Texto con la línea base en `y`.
    pub fn text(&mut self, x: f64, y: f64, size: f64, bold: bool, color: Rgb, s: &str) {
        let font = if bold { "F2" } else { "F1" };
        let _ = writeln!(
            self.ops,
            "BT /{font} {size:.2} Tf {} rg {x:.2} {:.2} Td {} Tj ET",
            rgb(color),
            PAGE_H - y,
            literal(s)
        );
    }

    /// Texto que termina en `x`.
    pub fn text_right(&mut self, x: f64, y: f64, size: f64, bold: bool, color: Rgb, s: &str) {
        self.text(x - text_width(s, size, bold), y, size, bold, color, s);
    }

    /// Texto grande y girado de fondo (p. ej. «BORRADOR»).
    pub fn watermark(&mut self, s: &str, size: f64, color: Rgb) {
        let (sin, cos) = 35f64.to_radians().sin_cos();
        let w = text_width(s, size, true);
        let (cx, cy) = (PAGE_W / 2.0, PAGE_H / 2.0);
        let (x, y) = (cx - cos * w / 2.0 + sin * size / 3.0, cy - sin * w / 2.0 - cos * size / 3.0);
        let _ = writeln!(
            self.ops,
            "BT /F2 {size:.2} Tf {} rg {cos:.4} {sin:.4} {:.4} {cos:.4} {x:.2} {y:.2} Tm {} Tj ET",
            rgb(color),
            -sin,
            literal(s)
        );
    }
}

/// Junta las páginas en un PDF.
pub fn render(pages: &[Page], title: &str) -> Vec<u8> {
    let mut objects: Vec<String> = Vec::new();
    // 1 catálogo, 2 páginas, 3 y 4 fuentes, 5 información; después, página y contenido de cada una.
    let kids: Vec<String> = (0..pages.len()).map(|i| format!("{} 0 R", 6 + i * 2)).collect();
    objects.push("<< /Type /Catalog /Pages 2 0 R >>".into());
    objects.push(format!("<< /Type /Pages /Kids [{}] /Count {} >>", kids.join(" "), pages.len()));
    for font in ["Helvetica", "Helvetica-Bold"] {
        objects.push(format!("<< /Type /Font /Subtype /Type1 /BaseFont /{font} /Encoding /WinAnsiEncoding >>"));
    }
    objects.push(format!("<< /Title {} /Producer (Furgonauta) >>", literal(title)));
    for (i, page) in pages.iter().enumerate() {
        objects.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] \
             /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {} 0 R >>",
            7 + i * 2
        ));
        objects.push(format!("<< /Length {} >>\nstream\n{}endstream", page.ops.len(), page.ops));
    }

    let mut out: Vec<u8> = b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n".to_vec();
    let mut offsets = Vec::new();
    for (i, obj) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n{obj}\nendobj\n", i + 1).as_bytes());
    }
    let xref = out.len();
    let mut tail = format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1);
    for o in offsets {
        let _ = writeln!(tail, "{o:010} 00000 n ");
    }
    let _ = write!(tail, "trailer\n<< /Size {} /Root 1 0 R /Info 5 0 R >>\nstartxref\n{xref}\n%%EOF\n", objects.len() + 1);
    out.extend_from_slice(tail.as_bytes());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn widths_and_wrapping() {
        // Los números miden todos lo mismo, así que las columnas de importes quedan alineadas.
        assert_eq!(text_width("1.234,56 €", 10.0, false), text_width("9.999,99 €", 10.0, false));
        assert_eq!(text_width("Ñ", 10.0, true), text_width("N", 10.0, true));
        let lines = wrap("Servicios de transporte y montaje de muebles en diciembre", 10.0, false, 120.0);
        assert!(lines.len() > 1 && lines.iter().all(|l| text_width(l, 10.0, false) <= 120.0), "{lines:?}");
        assert_eq!(wrap("Calle Mayor 1\n41001 Sevilla", 9.0, false, 500.0).len(), 2);
    }

    #[test]
    fn writes_a_valid_pdf_with_spanish_text() {
        let mut p = Page::default();
        p.text(50.0, 50.0, 12.0, true, BLACK, "Factura nº 9 (diciembre) — 1.234,56 €");
        p.rect(50.0, 60.0, 100.0, 20.0, tint((37, 99, 235), 0.9));
        let pdf = render(&[p], "Prueba");
        let s = String::from_utf8_lossy(&pdf);
        assert!(s.starts_with("%PDF-1.4") && s.trim_end().ends_with("%%EOF"));
        // º, — y € en octal (WinAnsi) y los paréntesis escapados.
        assert!(s.contains(r"Factura n\272 9 \(diciembre\) \227 1.234,56 \200"), "{s}");
        // La tabla xref apunta a donde empieza cada objeto (en bytes).
        let find = |needle: &[u8]| pdf.windows(needle.len()).rposition(|w| w == needle).unwrap();
        let after = find(b"startxref\n") + b"startxref\n".len();
        let xref_at: usize = std::str::from_utf8(&pdf[after..]).unwrap().lines().next().unwrap().parse().unwrap();
        assert!(pdf[xref_at..].starts_with(b"xref"));
        let table = std::str::from_utf8(&pdf[xref_at..]).unwrap();
        let first: usize = table.lines().nth(3).unwrap()[..10].parse().unwrap();
        assert!(pdf[first..].starts_with(b"1 0 obj"));
    }
}
