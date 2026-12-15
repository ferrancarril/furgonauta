// Cuentas de las facturas en pantalla. Son las mismas que hace el programa al guardar
// (`invoices::totals` en Rust), que es el que manda.
import type { InvoiceLine, Issuer } from "../api";

export type InvoiceColor = Issuer["color"];

/** Colores de la franja de la factura (los mismos que en el PDF). */
export const INVOICE_COLORS: { value: InvoiceColor; label: string; hex: string }[] = [
  { value: "azul", label: "Azul", hex: "#2563eb" },
  { value: "verde", label: "Verde", hex: "#059669" },
  { value: "granate", label: "Granate", hex: "#9f1239" },
  { value: "naranja", label: "Naranja", hex: "#ea580c" },
  { value: "gris", label: "Gris", hex: "#374151" },
  { value: "morado", label: "Morado", hex: "#7c3aed" },
];
export const colorHex = (c: string | null | undefined) => INVOICE_COLORS.find((x) => x.value === c)?.hex ?? "#2563eb";

/** a / b redondeando la mitad hacia fuera, como en el programa. */
function roundDiv(a: number, b: number) {
  const r = Math.floor((Math.abs(a) * 2 + b) / (2 * b));
  return a < 0 ? -r : r;
}

export const lineAmount = (l: InvoiceLine) => roundDiv(l.quantityCentis * l.unitPriceCents, 100);

export function invoiceTotals(lines: InvoiceLine[], vatBp: number, irpfBp: number) {
  const baseCents = lines.reduce((s, l) => s + lineAmount(l), 0);
  const vatCents = roundDiv(baseCents * vatBp, 10_000);
  const irpfCents = roundDiv(baseCents * irpfBp, 10_000);
  return { baseCents, vatCents, irpfCents, totalCents: baseCents + vatCents - irpfCents };
}

/** 2100 → «21 %», 150 → «1,5 %». */
export const fmtRate = (bp: number) => `${(bp / 100).toLocaleString("es-ES", { maximumFractionDigits: 2 })} %`;

/** Retenciones de IRPF habituales, para elegir rápido. */
export const IRPF_CHOICES: { bp: number; label: string; hint: string }[] = [
  { bp: 0, label: "Sin retención", hint: "Sociedades (S.L., S.A.) y autónomos que no retienen" },
  { bp: 100, label: "1 %", hint: "Autónomo en módulos (estimación objetiva) en algunas actividades" },
  { bp: 700, label: "7 %", hint: "Profesional en sus primeros años" },
  { bp: 1500, label: "15 %", hint: "Profesional" },
];

/** Fecha propuesta para la factura del mes (igual que en el programa): último día del mes; los
 *  primeros diez días de un mes, el último del mes anterior. */
export function suggestedInvoiceDate(today = new Date()) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const end = today.getDate() <= 10 ? new Date(y, m, 0) : new Date(y, m + 1, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
}
