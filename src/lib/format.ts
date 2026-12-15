import dayjs from "dayjs";

const numberFmt = new Intl.NumberFormat("es-ES", { useGrouping: "always" });
const euroFmt = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  useGrouping: "always",
});

export const fmtNumber = (n: number) => numberFmt.format(n);

export const fmtKm = (n: number | null | undefined) =>
  n == null ? "—" : `${numberFmt.format(n)} km`;

export const fmtEuros = (cents: number | null | undefined) =>
  cents == null ? "—" : euroFmt.format(cents / 100);

export const fmtDate = (iso: string | null | undefined) =>
  iso ? dayjs(iso).format("DD/MM/YYYY") : "—";

/** "viernes 12/12": el día de la semana ayuda a no confundirse de día. */
export const fmtWeekday = (iso: string) => dayjs(iso).format("dddd D/M");

export const todayIso = () => dayjs().format("YYYY-MM-DD");

/** "3 años y 2 meses" desde una fecha ISO hasta hoy. */
export function ageFrom(iso: string | null): string {
  if (!iso) return "—";
  const months = dayjs().diff(dayjs(iso), "month");
  if (months < 0) return "—";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years === 1 ? "1 año" : `${years} años`;
  const m = rest === 1 ? "1 mes" : `${rest} meses`;
  if (years === 0) return m;
  if (rest === 0) return y;
  return `${y} y ${m}`;
}

/** Euros (número del formulario) -> céntimos para el backend. */
export const toCents = (euros: number | string | null | undefined) =>
  euros === "" || euros == null ? null : Math.round(Number(euros) * 100);

export const fromCents = (cents: number | null) => (cents == null ? "" : cents / 100);

const decimals = (n: number) =>
  new Intl.NumberFormat("es-ES", { minimumFractionDigits: n, maximumFractionDigits: n, useGrouping: "always" });
const litersFmt = decimals(2);
const decimalFmts = [decimals(0), decimals(1), decimals(2)];
const priceFmt = decimals(3);

/** Litros x 100 -> "45,32 l" */
export const fmtLiters = (centis: number | null | undefined) =>
  centis == null ? "—" : `${litersFmt.format(centis / 100)} l`;

/** Céntimos por litro -> "1,459 €/l" */
export const fmtPricePerLiter = (cents: number | null | undefined) =>
  cents == null ? "—" : `${priceFmt.format(cents / 100)} €/l`;

export const fmtDecimal = (n: number | null | undefined, suffix = "", digits: 0 | 1 | 2 = 1) =>
  n == null ? "—" : `${decimalFmts[digits].format(n)}${suffix}`;

/** Primer y último día del mes ("YYYY-MM") en ISO. */
export function monthRange(month: string): { from: string; to: string } {
  const d = dayjs(`${month}-01`);
  return { from: d.format("YYYY-MM-DD"), to: d.endOf("month").format("YYYY-MM-DD") };
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
