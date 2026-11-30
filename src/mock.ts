// Modo demo: solo en `npm run dev` abierto en un navegador normal (fuera de Tauri).
// Datos de ejemplo en memoria para poder ver y diseñar la interfaz sin el backend.
// La lógica real (validaciones, cálculos) vive en Rust; esto es una aproximación.
import dayjs from "dayjs";

import type {
  Absence,
  AbsenceInput,
  Alert,
  Analytics,
  Api,
  CashBalance,
  CashKind,
  Employee,
  EmployeeInput,
  Expense,
  ExpenseCategory,
  ExpenseInput,
  FuelSummary,
  LedgerEntry,
  Reading,
  Team,
  TeamInput,
  Ticket,
  TicketInput,
  Vehicle,
  VehicleInput,
  VehicleListItem,
} from "./api";

const iso = (d: dayjs.Dayjs) => d.format("YYYY-MM-DD");
const today = () => dayjs().startOf("day");
const todayIso = () => iso(today());
const rel = (days: number) => iso(today().add(days, "day"));
const stamp = () => dayjs().format("YYYY-MM-DD HH:mm:ss");
const notFound = "No se ha encontrado el registro";

// Aleatorio con semilla: los datos de demo son iguales en cada recarga.
let seed = 20261130;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

const DAYS_OF_HISTORY = 210;
let nextId = 1;

// --- Vehículos y km ----------------------------------------------------------

const vehicles: Vehicle[] = [];
const readings: { id: number; vehicleId: number; date: string; km: number }[] = [];

function addVehicle(input: Partial<VehicleInput> & { plate: string }, startKm: number, kmPerDay: number) {
  const v: Vehicle = {
    brand: null, model: null, kind: "camion", ownership: "renting", monthlyCostCents: null,
    registrationDate: null, contractStart: null, contractEnd: null, contractKmPerYear: null,
    itvDue: null, insuranceCompany: null, insuranceDue: null, insuranceAnnualCents: null,
    tachographDue: null, notes: null,
    ...input,
    id: nextId++, active: true, createdAt: iso(today().subtract(DAYS_OF_HISTORY, "day")) + " 09:00:00", updatedAt: stamp(),
  };
  vehicles.push(v);
  let km = startKm;
  for (let d = DAYS_OF_HISTORY; d >= 1; d--) {
    const day = today().subtract(d, "day");
    if (day.day() === 0) continue; // domingos sin servicio
    km += Math.round(kmPerDay * (0.7 + rnd() * 0.6));
    readings.push({ id: nextId++, vehicleId: v.id, date: iso(day), km });
  }
}

addVehicle({ plate: "4821LKM", brand: "Iveco", model: "Daily 35S16", ownership: "renting", monthlyCostCents: 89000, registrationDate: "2022-04-12", contractStart: "2022-04-12", contractEnd: "2027-04-12", contractKmPerYear: 40000, itvDue: rel(12), insuranceDue: rel(140), insuranceAnnualCents: 145000 }, 148200, 165);
addVehicle({ plate: "7390MBN", brand: "Mercedes-Benz", model: "Sprinter 316", kind: "furgoneta", ownership: "renting", monthlyCostCents: 76000, registrationDate: "2023-09-01", contractStart: "2023-09-01", contractEnd: rel(25), contractKmPerYear: 35000, itvDue: rel(300), insuranceAnnualCents: 120000 }, 82300, 120);
addVehicle({ plate: "2215KZP", brand: "Renault", model: "Master", ownership: "leasing", monthlyCostCents: 64000, registrationDate: "2021-02-20", itvDue: rel(-4), insuranceAnnualCents: 110000 }, 201400, 140);
addVehicle({ plate: "9034LTR", brand: "Iveco", model: "Eurocargo 75E", ownership: "propio", registrationDate: "2018-06-15", itvDue: rel(90), tachographDue: rel(20), insuranceAnnualCents: 210000 }, 312000, 110);
addVehicle({ plate: "5567MGH", brand: "Ford", model: "Transit", kind: "furgoneta", ownership: "renting", monthlyCostCents: 69000, registrationDate: "2024-01-10", contractStart: "2024-01-10", contractEnd: "2028-01-10", contractKmPerYear: 30000, insuranceAnnualCents: 115000 }, 41000, 95);
addVehicle({ plate: "1188LDS", brand: "Volkswagen", model: "Crafter", kind: "furgoneta", ownership: "propio", registrationDate: "2020-11-03", itvDue: rel(200), insuranceAnnualCents: 98000 }, 176500, 130);

const plateOf = (id: number | null) => vehicles.find((v) => v.id === id)?.plate ?? null;
const sorted = (vehicleId: number) =>
  readings.filter((r) => r.vehicleId === vehicleId).sort((a, b) => a.date.localeCompare(b.date));

function kmBetween(vehicleId: number, from: string, to: string) {
  const all = sorted(vehicleId);
  const inRange = all.filter((r) => r.date >= from && r.date <= to);
  if (inRange.length === 0) return 0;
  const before = all.filter((r) => r.date < from).at(-1);
  return inRange.at(-1)!.km - (before ?? inRange[0]).km;
}

function listItem(v: Vehicle): VehicleListItem {
  const last = sorted(v.id).at(-1);
  return {
    ...v,
    lastKm: last?.km ?? null,
    lastReadingDate: last?.date ?? null,
    kmThisMonth: kmBetween(v.id, iso(today().startOf("month")), iso(today().endOf("month"))),
  };
}

const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), 120));

// --- Trabajadores ------------------------------------------------------------

const STAFF: [string, Employee["role"], number][] = [
  ["Antonio Ruiz", "conductor", 265000], ["Manuel López", "conductor", 258000], ["David Fernández", "conductor", 262000],
  ["Javier Moreno", "conductor", 255000], ["Sergio Martín", "conductor", 251000], ["Pablo Jiménez", "conductor", 249000],
  ["Iván Romero", "ayudante", 215000], ["Raúl Navarro", "ayudante", 212000], ["Óscar Gil", "ayudante", 210000],
  ["Rubén Serrano", "ayudante", 208000], ["Adrián Molina", "ayudante", 206000], ["Carmen Ortega", "oficina", 230000],
];
const employees: Employee[] = STAFF.map(([name, role, cost], i) => ({
  id: nextId++, name, dni: null, phone: `6${String(10000000 + i * 1234567).slice(0, 8)}`, notes: null, role,
  contractType: i === 10 ? "temporal" : "indefinido", hireDate: iso(today().subtract(400 + i * 90, "day")),
  contractEnd: i === 10 ? rel(45) : null, monthlyCostCents: cost, vacationDaysPerYear: 30,
  licenseTypes: role === "conductor" ? "B, C" : role === "ayudante" ? "B" : null,
  licenseExpiry: role === "conductor" ? rel(300 + i * 40) : null,
  capExpiry: role === "conductor" ? (i === 1 ? rel(18) : rel(500 + i * 30)) : null,
  tachographCardExpiry: role === "conductor" ? (i === 3 ? rel(-2) : rel(200 + i * 50)) : null,
  active: true, createdAt: stamp(), updatedAt: stamp(),
}));
const employeeName = (id: number | null) => employees.find((e) => e.id === id)?.name ?? null;

// --- Equipos ----------------------------------------------------------------

const teams: (TeamInput & { id: number })[] = vehicles.map((v, i) => ({
  id: nextId++, vehicleId: v.id, driverId: employees[i].id, helperId: i < 5 ? employees[6 + i].id : null,
  startDate: iso(today().subtract(DAYS_OF_HISTORY, "day")), endDate: null, notes: null,
}));

function toTeam(t: (typeof teams)[number]): Team {
  return { ...t, plate: plateOf(t.vehicleId) ?? "?", driverName: employeeName(t.driverId) ?? "?", helperName: employeeName(t.helperId) };
}
const teamsOn = (date: string) => teams.filter((t) => t.startDate <= date && (t.endDate == null || t.endDate >= date));

// --- Ausencias ----------------------------------------------------------------

const absences: (AbsenceInput & { id: number })[] = [
  { id: nextId++, employeeId: employees[1].id, kind: "vacaciones", startDate: rel(-120), endDate: rel(-106), notes: null },
  { id: nextId++, employeeId: employees[4].id, kind: "vacaciones", startDate: rel(-75), endDate: rel(-61), notes: null },
  { id: nextId++, employeeId: employees[7].id, kind: "baja", startDate: rel(-2), endDate: rel(4), notes: "Lumbalgia" },
  { id: nextId++, employeeId: employees[2].id, kind: "vacaciones", startDate: rel(3), endDate: rel(10), notes: null },
  { id: nextId++, employeeId: employees[9].id, kind: "permiso", startDate: rel(-30), endDate: rel(-29), notes: "Mudanza" },
];
const daysOf = (s: string, e: string) => dayjs(e).diff(dayjs(s), "day") + 1;
function toAbsence(a: (typeof absences)[number]): Absence {
  return { ...a, employeeName: employeeName(a.employeeId) ?? "?", days: daysOf(a.startDate, a.endDate) };
}
function absenceDays(employeeId: number, kind: string, from: string, to: string) {
  return absences
    .filter((a) => a.employeeId === employeeId && a.kind === kind && a.startDate <= to && a.endDate >= from)
    .reduce((s, a) => s + daysOf(a.startDate > from ? a.startDate : from, a.endDate < to ? a.endDate : to), 0);
}

// --- Efectivo y tickets -------------------------------------------------------

const cash: { id: number; employeeId: number; date: string; kind: CashKind; amountCents: number; notes: string | null; createdAt: string }[] = [];
const tickets: (TicketInput & { id: number; photo: { mime: string; dataBase64: string } | null; createdAt: string })[] = [];
const STATIONS = ["Repsol Getafe", "Cepsa Leganés", "BP Fuenlabrada", "Galp Alcorcón"];

for (let d = DAYS_OF_HISTORY - 5; d >= 1; d -= 3) {
  const date = iso(today().subtract(d, "day"));
  vehicles.forEach((v, i) => {
    if ((d + i) % 2) return;
    const emp = employees[i % 6];
    cash.push({ id: nextId++, employeeId: emp.id, date, kind: "entrega", amountCents: 5000, notes: null, createdAt: stamp() });
    // El 2215KZP gasta bastante más que el resto (para que salga en el análisis).
    const liters = Math.round((2700 + rnd() * 600) * (v.plate === "2215KZP" ? 1.25 : 1));
    const price = 142 + Math.round(rnd() * 8) + Math.round((DAYS_OF_HISTORY - d) / 40);
    const amount = Math.min(5000, Math.round((liters * price) / 100));
    tickets.push({
      id: nextId++, ticketDate: date, vehicleId: v.id, employeeId: emp.id, payment: "efectivo",
      amountCents: amount, litersCentis: liters,
      station: STATIONS[(d + i) % STATIONS.length], invoiceNumber: d % 7 === 0 ? null : `F${2026000 + d * 10 + i}`,
      withInvoice: d % 7 !== 0, notes: null, photo: null, createdAt: stamp(),
    });
    // El cambio se devuelve casi siempre, salvo en los últimos días.
    if (d > 6 && amount < 5000) {
      cash.push({ id: nextId++, employeeId: emp.id, date, kind: "devolucion", amountCents: 5000 - amount, notes: null, createdAt: stamp() });
    }
  });
}
cash.push({ id: nextId++, employeeId: employees[0].id, date: todayIso(), kind: "entrega", amountCents: 5000, notes: null, createdAt: stamp() });
cash.push({ id: nextId++, employeeId: employees[2].id, date: rel(-1), kind: "entrega", amountCents: 10000, notes: null, createdAt: stamp() });

function toTicket(t: (typeof tickets)[number]): Ticket {
  const { photo, ...rest } = t;
  return { ...rest, plate: plateOf(t.vehicleId) ?? "?", employeeName: employeeName(t.employeeId), hasPhoto: photo != null };
}

function balances(): CashBalance[] {
  return [...employees].sort((a, b) => a.name.localeCompare(b.name)).map((e) => {
    const given = cash.filter((c) => c.employeeId === e.id && c.kind === "entrega").reduce((s, c) => s + c.amountCents, 0);
    const returned = cash.filter((c) => c.employeeId === e.id && c.kind === "devolucion").reduce((s, c) => s + c.amountCents, 0);
    const own = tickets.filter((t) => t.employeeId === e.id && t.payment === "efectivo");
    const spent = own.reduce((s, t) => s + t.amountCents, 0);
    const dates = [...cash.filter((c) => c.employeeId === e.id).map((c) => c.date), ...own.map((t) => t.ticketDate)].sort();
    return { employeeId: e.id, name: e.name, active: e.active, givenCents: given, returnedCents: returned, spentCents: spent, balanceCents: given - returned - spent, lastDate: dates.at(-1) ?? null };
  }).filter((b) => b.active || b.lastDate);
}

function fuelSummary(from: string, to: string): FuelSummary {
  const inRange = tickets.filter((t) => t.ticketDate >= from && t.ticketDate <= to);
  const sum = (xs: typeof inRange, f: (t: (typeof inRange)[number]) => number) => xs.reduce((s, t) => s + f(t), 0);
  const withLiters = inRange.filter((t) => t.litersCentis);
  const liters = sum(withLiters, (t) => t.litersCentis!);
  return {
    tickets: inRange.length,
    totalCents: sum(inRange, (t) => t.amountCents),
    cashCents: sum(inRange.filter((t) => t.payment === "efectivo"), (t) => t.amountCents),
    cardCents: sum(inRange.filter((t) => t.payment === "tarjeta"), (t) => t.amountCents),
    litersCentis: liters,
    avgCentsPerLiter: liters > 0 ? Math.floor((sum(withLiters, (t) => t.amountCents) * 100) / liters) : null,
    withoutInvoice: inRange.filter((t) => !t.withInvoice).length,
    byVehicle: vehicles
      .filter((v) => v.active || inRange.some((t) => t.vehicleId === v.id))
      .map((v) => {
        const own = inRange.filter((t) => t.vehicleId === v.id);
        const amount = sum(own, (t) => t.amountCents);
        const l = sum(own, (t) => t.litersCentis ?? 0);
        const km = kmBetween(v.id, from, to);
        return { vehicleId: v.id, plate: v.plate, tickets: own.length, amountCents: amount, litersCentis: l, km, litersPer100km: km > 0 && l > 0 ? l / km : null, centsPerKm: km > 0 && amount > 0 ? amount / km : null };
      })
      .sort((a, b) => b.amountCents - a.amountCents || a.plate.localeCompare(b.plate)),
  };
}

function checkTicket(input: TicketInput) {
  if (input.payment === "efectivo" && input.employeeId == null) throw "Indica qué trabajador pagó en efectivo";
  if (input.litersCentis) {
    const c = Math.floor((input.amountCents * 100) / input.litersCentis);
    if (c < 50 || c > 500) throw `Sale a ${(c / 100).toFixed(2).replace(".", ",")} €/litro: revisa el importe y los litros`;
  }
}

// --- Gastos -------------------------------------------------------------------

const expenses: (ExpenseInput & { id: number; photo: { mime: string; dataBase64: string } | null; createdAt: string })[] = [];
const addExpense = (daysAgo: number, category: ExpenseCategory, amount: number, vehicleIdx: number | null, description: string, supplier: string | null, employeeIdx: number | null = null) =>
  expenses.push({
    id: nextId++, expenseDate: rel(-daysAgo), category, vehicleId: vehicleIdx == null ? null : vehicles[vehicleIdx].id,
    employeeId: employeeIdx == null ? null : employees[employeeIdx].id, amountCents: amount, description, supplier,
    invoiceNumber: supplier ? `A-${1000 + expenses.length}` : null, withInvoice: !!supplier, notes: null, photo: null, createdAt: stamp(),
  });
for (let m = 0; m < 7; m++) {
  const base = m * 30 + 5;
  addExpense(base, "gestoria", 18000, null, "Cuota mensual gestoría", "Asesoría Pérez");
  addExpense(base + 2, "telefonia", 9500, null, "Móviles de empresa", "Movistar");
  addExpense(base + 8, "peajes", 3000 + Math.round(rnd() * 4000), m % 6, "Peajes del mes", "Vía-T");
  addExpense(base + 12, "lavado", 2500, (m + 2) % 6, "Lavado completo", "Lavacar Getafe");
}
addExpense(20, "reparacion", 148000, 2, "Embrague", "Talleres Martín");
addExpense(95, "reparacion", 62000, 2, "Alternador", "Talleres Martín");
addExpense(140, "neumaticos", 84000, 3, "4 neumáticos traseros", "Neumáticos Sur");
addExpense(60, "mantenimiento", 32000, 0, "Revisión 150.000 km", "Iveco Getafe");
addExpense(33, "mantenimiento", 27000, 4, "Cambio de aceite y filtros", "Ford Leganés");
addExpense(75, "itv", 9500, 1, "ITV anual", "ITV Leganés");
addExpense(15, "multas", 20000, 1, "Exceso de velocidad M-40", null, 1);
addExpense(110, "multas", 10000, 5, "Estacionamiento", null, 5);
addExpense(48, "multas", 20000, 1, "Exceso de velocidad A-4", null, 1);
addExpense(10, "material", 15600, null, "Mantas y cinchas", "Bricomart");

function toExpense(x: (typeof expenses)[number]): Expense {
  const { photo, ...rest } = x;
  return { ...rest, plate: plateOf(x.vehicleId), employeeName: employeeName(x.employeeId), hasPhoto: photo != null };
}

// --- Nóminas ------------------------------------------------------------------

const payroll = new Map<string, number>(); // "employeeId|YYYY-MM" -> céntimos
for (let m = 1; m <= 6; m++) {
  const month = today().subtract(m, "month").format("YYYY-MM");
  const extra = month.endsWith("-06") || month.endsWith("-12") ? 1.9 : 1; // pagas extra
  employees.forEach((e) => payroll.set(`${e.id}|${month}`, Math.round((e.monthlyCostCents ?? 0) * extra * (0.97 + rnd() * 0.08))));
}

function staffCost(month: string): [number, boolean] {
  const start = `${month}-01`;
  const end = dayjs(start).endOf("month").format("YYYY-MM-DD");
  let total = 0;
  let estimated = false;
  for (const e of employees) {
    const rec = payroll.get(`${e.id}|${month}`);
    if (rec != null) total += rec;
    else if (e.active && e.monthlyCostCents != null && (!e.hireDate || e.hireDate <= end) && (!e.contractEnd || e.contractEnd >= start)) {
      total += e.monthlyCostCents;
      estimated = true;
    }
  }
  return [total, estimated];
}

const fixedOf = (v: Vehicle) => (v.monthlyCostCents ?? 0) + Math.floor((v.insuranceAnnualCents ?? 0) / 12);

function analytics(fromMonth: string, toMonth: string): Analytics {
  const months: string[] = [];
  for (let m = dayjs(`${fromMonth}-01`); m.format("YYYY-MM") <= toMonth; m = m.add(1, "month")) months.push(m.format("YYYY-MM"));
  const from = `${months[0]}-01`;
  const to = dayjs(`${months.at(-1)}-01`).endOf("month").format("YYYY-MM-DD");
  const inMonth = (d: string, m: string) => d.startsWith(m);
  const monthStats = months.map((m) => {
    const s = `${m}-01`;
    const e = dayjs(s).endOf("month").format("YYYY-MM-DD");
    const km = vehicles.reduce((acc, v) => acc + kmBetween(v.id, s, e), 0);
    const ts = tickets.filter((t) => inMonth(t.ticketDate, m));
    const fuelCents = ts.reduce((a, t) => a + t.amountCents, 0);
    const liters = ts.reduce((a, t) => a + (t.litersCentis ?? 0), 0);
    const expensesCents = expenses.filter((x) => inMonth(x.expenseDate, m)).reduce((a, x) => a + x.amountCents, 0);
    const fixed = vehicles.reduce((a, v) => a + fixedOf(v), 0);
    const [staffCents, staffEstimated] = staffCost(m);
    const total = fuelCents + expensesCents + fixed + staffCents;
    return {
      month: m, km, fuelCents, litersCentis: liters, avgFuelCentsPerLiter: liters > 0 ? Math.floor((fuelCents * 100) / liters) : null,
      expensesCents, vehicleFixedCents: fixed, staffCents, staffEstimated, totalCents: total, centsPerKm: km > 0 ? total / km : null,
    };
  });
  const inRange = (d: string) => d >= from && d <= to;
  const vehicleStats = vehicles.map((v) => {
    const ts = tickets.filter((t) => t.vehicleId === v.id && inRange(t.ticketDate));
    const fuelCents = ts.reduce((a, t) => a + t.amountCents, 0);
    const liters = ts.reduce((a, t) => a + (t.litersCentis ?? 0), 0);
    const expensesCents = expenses.filter((x) => x.vehicleId === v.id && inRange(x.expenseDate)).reduce((a, x) => a + x.amountCents, 0);
    const fixed = fixedOf(v) * months.length;
    const km = kmBetween(v.id, from, to);
    const total = fuelCents + expensesCents + fixed;
    return { vehicleId: v.id, plate: v.plate, km, fuelCents, litersCentis: liters, expensesCents, fixedCents: fixed, totalCents: total, centsPerKm: km > 0 ? total / km : null, litersPer100km: km > 0 && liters > 0 ? liters / km : null };
  }).sort((a, b) => b.totalCents - a.totalCents);
  const catMap = new Map<ExpenseCategory, { amountCents: number; count: number }>();
  expenses.filter((x) => inRange(x.expenseDate)).forEach((x) => {
    const c = catMap.get(x.category) ?? { amountCents: 0, count: 0 };
    catMap.set(x.category, { amountCents: c.amountCents + x.amountCents, count: c.count + 1 });
  });
  const employeeStats = employees.map((e) => {
    let cost = 0;
    let estimated = false;
    months.forEach((m) => {
      const rec = payroll.get(`${e.id}|${m}`);
      if (rec != null) cost += rec;
      else if (e.monthlyCostCents) {
        cost += e.monthlyCostCents;
        estimated = true;
      }
    });
    const fines = expenses.filter((x) => x.category === "multas" && x.employeeId === e.id && inRange(x.expenseDate));
    return {
      employeeId: e.id, name: e.name, role: e.role, costCents: cost, costEstimated: estimated,
      vacationDays: absenceDays(e.id, "vacaciones", from, to), sickDays: absenceDays(e.id, "baja", from, to),
      finesCents: fines.reduce((a, x) => a + x.amountCents, 0), finesCount: fines.length,
    };
  });
  return {
    fromMonth: months[0], toMonth: months.at(-1)!, months: monthStats, vehicles: vehicleStats,
    categories: [...catMap.entries()].map(([category, c]) => ({ category, ...c })).sort((a, b) => b.amountCents - a.amountCents),
    employees: employeeStats, totalCents: monthStats.reduce((a, m) => a + m.totalCents, 0), km: monthStats.reduce((a, m) => a + m.km, 0),
    unassignedExpensesCents: expenses.filter((x) => x.vehicleId == null && inRange(x.expenseDate)).reduce((a, x) => a + x.amountCents, 0),
  };
}

function dueAlert(subject: string, vehicleId: number | null, employeeId: number | null, label: string, due: string | null): Alert | null {
  if (!due) return null;
  const days = dayjs(due).diff(today(), "day");
  if (days > 30) return null;
  return {
    severity: days <= 0 ? "danger" : "warning", subject, vehicleId, employeeId, dueDate: due, days,
    message: days < 0 ? `${label}: vencido hace ${-days} días` : days === 0 ? `${label}: vence hoy` : `${label}: vence en ${days} días`,
  };
}

const find = <T extends { id: number }>(xs: T[], id: number) => {
  const x = xs.find((y) => y.id === id);
  if (!x) throw notFound;
  return x;
};
const removeById = <T extends { id: number }>(xs: T[], id: number) => {
  const i = xs.findIndex((x) => x.id === id);
  if (i >= 0) xs.splice(i, 1);
};
const mimeOf = (ext: string) => (ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : "image/jpeg");

export const mockApi: Api = {
  appInfo: () => delay({ version: "demo", dataDir: "(modo demo, sin guardar)", backupDir: "—" }),

  dashboard: async () => {
    const items = vehicles.filter((v) => v.active).map(listItem);
    const t = today();
    const alerts: Alert[] = [];
    for (const v of items) {
      const label = v.ownership === "propio" ? "Fin de contrato" : `Fin del ${v.ownership}`;
      for (const a of [
        dueAlert(v.plate, v.id, null, "ITV", v.itvDue), dueAlert(v.plate, v.id, null, "Seguro", v.insuranceDue),
        dueAlert(v.plate, v.id, null, "Revisión del tacógrafo", v.tachographDue), dueAlert(v.plate, v.id, null, label, v.contractEnd),
      ]) if (a) alerts.push(a);
    }
    for (const e of employees.filter((x) => x.active)) {
      for (const a of [
        dueAlert(e.name, null, e.id, "Carnet de conducir", e.licenseExpiry), dueAlert(e.name, null, e.id, "CAP", e.capExpiry),
        dueAlert(e.name, null, e.id, "Tarjeta de tacógrafo", e.tachographCardExpiry), dueAlert(e.name, null, e.id, "Fin de contrato", e.contractEnd),
      ]) if (a) alerts.push(a);
    }
    const horizon = rel(7);
    const upcoming = absences.filter((a) => a.startDate <= horizon && a.endDate >= todayIso());
    for (const a of upcoming) {
      const team = teamsOn(a.startDate > todayIso() ? a.startDate : todayIso()).find((x) => x.driverId === a.employeeId || x.helperId === a.employeeId);
      if (!team) continue;
      alerts.push({
        severity: "warning", subject: employeeName(a.employeeId) ?? "?", vehicleId: team.vehicleId, employeeId: a.employeeId, dueDate: a.startDate,
        days: Math.max(0, dayjs(a.startDate).diff(t, "day")),
        message: `${a.kind.charAt(0).toUpperCase() + a.kind.slice(1)} del ${dayjs(a.startDate).format("DD/MM/YYYY")} al ${dayjs(a.endDate).format("DD/MM/YYYY")}: el equipo de ${plateOf(team.vehicleId)} se queda incompleto`,
      });
    }
    alerts.sort((a, b) => (a.severity === b.severity ? (a.days ?? 999) - (b.days ?? 999) : a.severity === "danger" ? -1 : 1));
    const pending = balances().map((b) => b.balanceCents).filter((c) => c > 0);
    const ms = iso(t.startOf("month"));
    const me = iso(t.endOf("month"));
    return delay({
      today: iso(t),
      activeVehicles: items.length,
      kmThisMonth: items.reduce((s, v) => s + v.kmThisMonth, 0),
      monthlyFixedCostCents: items.reduce((s, v) => s + fixedOf(v), 0),
      readingsToday: items.filter((v) => v.lastReadingDate === iso(t)).length,
      fuelThisMonthCents: fuelSummary(ms, me).totalCents,
      expensesThisMonthCents: expenses.filter((x) => x.expenseDate >= ms && x.expenseDate <= me).reduce((s, x) => s + x.amountCents, 0),
      cashPendingCents: pending.reduce((s, c) => s + c, 0),
      cashPendingPeople: pending.length,
      activeEmployees: employees.filter((e) => e.active).length,
      absentToday: upcoming.filter((a) => a.startDate <= todayIso()).map((a) => employeeName(a.employeeId) ?? "?"),
      alerts,
      kmByVehicle: items.map((v) => ({ vehicleId: v.id, plate: v.plate, km: v.kmThisMonth })).sort((a, b) => b.km - a.km),
    });
  },

  listVehicles: (includeInactive) =>
    delay(vehicles.filter((v) => includeInactive || v.active).map(listItem).sort((a, b) => Number(b.active) - Number(a.active) || a.plate.localeCompare(b.plate))),
  createVehicle: async (input, currentKm) => {
    const plate = input.plate.replace(/[^a-z0-9]/gi, "").toUpperCase();
    if (vehicles.some((v) => v.plate === plate)) throw `Ya existe un vehículo con la matrícula ${plate}`;
    const v: Vehicle = { ...input, plate, id: nextId++, active: true, createdAt: stamp(), updatedAt: stamp() };
    vehicles.push(v);
    if (currentKm != null) readings.push({ id: nextId++, vehicleId: v.id, date: todayIso(), km: currentKm });
    return delay(v);
  },
  updateVehicle: async (id, input) => {
    const v = find(vehicles, id);
    Object.assign(v, input, { plate: input.plate.replace(/[^a-z0-9]/gi, "").toUpperCase() });
    return delay(v);
  },
  setVehicleActive: async (id, active) => {
    const v = find(vehicles, id);
    v.active = active;
    return delay(v);
  },

  dailyReadings: (date) =>
    delay(
      vehicles.filter((v) => v.active).sort((a, b) => a.plate.localeCompare(b.plate)).map((v) => {
        const all = sorted(v.id);
        const prev = all.filter((r) => r.date < date).at(-1);
        const next = all.find((r) => r.date > date);
        return {
          vehicleId: v.id, plate: v.plate, brand: v.brand, model: v.model,
          km: all.find((r) => r.date === date)?.km ?? null,
          previousKm: prev?.km ?? null, previousDate: prev?.date ?? null,
          nextKm: next?.km ?? null, nextDate: next?.date ?? null,
        };
      }),
    ),
  saveDailyReadings: async (date, entries) => {
    for (const e of entries) {
      const idx = readings.findIndex((r) => r.vehicleId === e.vehicleId && r.date === date);
      if (e.km == null) {
        if (idx >= 0) readings.splice(idx, 1);
        continue;
      }
      const prev = sorted(e.vehicleId).filter((r) => r.date < date).at(-1);
      if (prev && e.km < prev.km) throw `${plateOf(e.vehicleId)}: ${e.km} km es menos que la lectura anterior (${prev.km} km)`;
      if (idx >= 0) readings[idx].km = e.km;
      else readings.push({ id: nextId++, vehicleId: e.vehicleId, date, km: e.km });
    }
    return delay(undefined);
  },
  vehicleReadings: (vehicleId) => {
    const all = sorted(vehicleId);
    const rows: Reading[] = all.map((r, i) => ({ id: r.id, readingDate: r.date, km: r.km, delta: i > 0 ? r.km - all[i - 1].km : null }));
    return delay(rows.reverse());
  },
  deleteReading: async (id) => {
    removeById(readings, id);
    return delay(undefined);
  },

  listEmployees: (includeInactive) => {
    const bal = new Map(balances().map((b) => [b.employeeId, b.balanceCents]));
    const year = today().format("YYYY");
    return delay(
      employees
        .filter((e) => includeInactive || e.active)
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
        .map((e) => {
          const team = teamsOn(todayIso()).find((t) => t.driverId === e.id || t.helperId === e.id);
          const absent = absences.find((a) => a.employeeId === e.id && a.startDate <= todayIso() && a.endDate >= todayIso());
          return {
            ...e, cashBalanceCents: bal.get(e.id) ?? 0, teamPlate: team ? plateOf(team.vehicleId) : null,
            vacationDaysLeft: e.vacationDaysPerYear - absenceDays(e.id, "vacaciones", `${year}-01-01`, `${year}-12-31`),
            absentToday: absent?.kind ?? null,
          };
        }),
    );
  },
  createEmployee: async (input: EmployeeInput) => {
    if (!input.name.trim()) throw "Indica el nombre del trabajador";
    const e: Employee = { ...input, id: nextId++, active: true, createdAt: stamp(), updatedAt: stamp() };
    employees.push(e);
    return delay(e);
  },
  updateEmployee: async (id, input) => {
    const e = find(employees, id);
    Object.assign(e, input);
    return delay(e);
  },
  setEmployeeActive: async (id, active) => {
    const e = find(employees, id);
    e.active = active;
    return delay(e);
  },

  listFuelTickets: (from, to) =>
    delay(tickets.filter((t) => t.ticketDate >= from && t.ticketDate <= to).sort((a, b) => b.ticketDate.localeCompare(a.ticketDate) || b.id - a.id).map(toTicket)),
  createFuelTicket: async (input) => {
    checkTicket(input);
    const t = { ...input, withInvoice: input.withInvoice || !!input.invoiceNumber, id: nextId++, photo: null, createdAt: stamp() };
    tickets.push(t);
    return delay(toTicket(t));
  },
  updateFuelTicket: async (id, input) => {
    checkTicket(input);
    const t = find(tickets, id);
    Object.assign(t, input, { withInvoice: input.withInvoice || !!input.invoiceNumber });
    return delay(toTicket(t));
  },
  deleteFuelTicket: async (id) => {
    removeById(tickets, id);
    return delay(undefined);
  },
  setTicketPhoto: async (id, dataBase64, extension) => {
    const t = find(tickets, id);
    t.photo = { mime: mimeOf(extension), dataBase64 };
    return delay(toTicket(t));
  },
  getTicketPhoto: async (id) => {
    const p = find(tickets, id).photo;
    if (!p) throw notFound;
    return delay(p);
  },
  deleteTicketPhoto: async (id) => {
    const t = find(tickets, id);
    t.photo = null;
    return delay(toTicket(t));
  },
  fuelSummary: (from, to) => delay(fuelSummary(from, to)),

  cashBalances: () => delay(balances()),
  employeeLedger: (employeeId) => {
    const entries: (LedgerEntry & { order: string })[] = [
      ...cash.filter((c) => c.employeeId === employeeId).map((c) => ({
        date: c.date, order: c.createdAt, kind: c.kind,
        description: c.kind === "entrega" ? "Entrega de efectivo" : "Devolución a la empresa",
        amountCents: c.kind === "entrega" ? c.amountCents : -c.amountCents, balanceCents: 0, movementId: c.id, ticketId: null,
      })),
      ...tickets.filter((t) => t.employeeId === employeeId && t.payment === "efectivo").map((t) => ({
        date: t.ticketDate, order: t.createdAt, kind: "ticket" as const,
        description: `Combustible ${plateOf(t.vehicleId)}${t.station ? ` · ${t.station}` : ""}`,
        amountCents: -t.amountCents, balanceCents: 0, movementId: null, ticketId: t.id,
      })),
    ];
    entries.sort((a, b) => a.date.localeCompare(b.date) || a.order.localeCompare(b.order));
    let bal = 0;
    const out: LedgerEntry[] = entries.map(({ order: _order, ...e }) => ({ ...e, balanceCents: (bal += e.amountCents) }));
    return delay(out.reverse());
  },
  createCashMovement: async (input) => {
    const id = nextId++;
    cash.push({ id, employeeId: input.employeeId, date: input.movementDate, kind: input.kind, amountCents: input.amountCents, notes: input.notes, createdAt: stamp() });
    return delay(id);
  },
  deleteCashMovement: async (id) => {
    removeById(cash, id);
    return delay(undefined);
  },

  listExpenses: (from, to) =>
    delay(expenses.filter((x) => x.expenseDate >= from && x.expenseDate <= to).sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.id - a.id).map(toExpense)),
  createExpense: async (input) => {
    if (input.amountCents <= 0) throw "El importe debe ser mayor que 0";
    const x = { ...input, withInvoice: input.withInvoice || !!input.invoiceNumber, id: nextId++, photo: null, createdAt: stamp() };
    expenses.push(x);
    return delay(toExpense(x));
  },
  updateExpense: async (id, input) => {
    const x = find(expenses, id);
    Object.assign(x, input, { withInvoice: input.withInvoice || !!input.invoiceNumber });
    return delay(toExpense(x));
  },
  deleteExpense: async (id) => {
    removeById(expenses, id);
    return delay(undefined);
  },
  setExpensePhoto: async (id, dataBase64, extension) => {
    const x = find(expenses, id);
    x.photo = { mime: mimeOf(extension), dataBase64 };
    return delay(toExpense(x));
  },
  getExpensePhoto: async (id) => {
    const p = find(expenses, id).photo;
    if (!p) throw notFound;
    return delay(p);
  },
  deleteExpensePhoto: async (id) => {
    const x = find(expenses, id);
    x.photo = null;
    return delay(toExpense(x));
  },

  payrollSheet: (month) =>
    delay(
      employees.filter((e) => e.active).sort((a, b) => a.name.localeCompare(b.name)).map((e) => ({
        employeeId: e.id, name: e.name, role: e.role, estimateCents: e.monthlyCostCents, costCents: payroll.get(`${e.id}|${month}`) ?? null,
      })),
    ),
  savePayroll: async (month, entries) => {
    entries.forEach((e) => (e.costCents == null ? payroll.delete(`${e.employeeId}|${month}`) : payroll.set(`${e.employeeId}|${month}`, e.costCents)));
    return delay(undefined);
  },

  listTeams: (includePast) =>
    delay(teams.filter((t) => includePast || t.endDate == null || t.endDate >= todayIso()).map(toTeam).sort((a, b) => a.plate.localeCompare(b.plate))),
  teamOfVehicle: (vehicleId, date) => {
    const t = teamsOn(date).find((x) => x.vehicleId === vehicleId);
    return delay(t ? toTeam(t) : null);
  },
  createTeam: async (input) => {
    const dayBefore = iso(dayjs(input.startDate).subtract(1, "day"));
    teams
      .filter((t) => t.endDate == null && t.startDate < input.startDate && (t.vehicleId === input.vehicleId || [t.driverId, t.helperId].some((p) => p != null && (p === input.driverId || p === input.helperId))))
      .forEach((t) => (t.endDate = dayBefore));
    const t = { ...input, id: nextId++ };
    teams.push(t);
    return delay(toTeam(t));
  },
  updateTeam: async (id, input) => {
    const t = find(teams, id);
    Object.assign(t, input);
    return delay(toTeam(t));
  },
  endTeam: async (id, endDate) => {
    const t = find(teams, id);
    t.endDate = endDate;
    return delay(toTeam(t));
  },
  deleteTeam: async (id) => {
    removeById(teams, id);
    return delay(undefined);
  },

  listAbsences: (from, to) =>
    delay(absences.filter((a) => a.startDate <= to && a.endDate >= from).sort((a, b) => a.startDate.localeCompare(b.startDate)).map(toAbsence)),
  createAbsence: async (input) => {
    const clash = absences.find((a) => a.employeeId === input.employeeId && a.startDate <= input.endDate && a.endDate >= input.startDate);
    if (clash) throw `Ya tiene ${clash.kind} del ${dayjs(clash.startDate).format("DD/MM/YYYY")} al ${dayjs(clash.endDate).format("DD/MM/YYYY")} que se solapa con estas fechas`;
    const a = { ...input, id: nextId++ };
    absences.push(a);
    return delay(toAbsence(a));
  },
  updateAbsence: async (id, input) => {
    const a = find(absences, id);
    Object.assign(a, input);
    return delay(toAbsence(a));
  },
  deleteAbsence: async (id) => {
    removeById(absences, id);
    return delay(undefined);
  },
  vacationSummary: (year) => {
    const y = String(year);
    return delay(
      employees.filter((e) => e.active).sort((a, b) => a.name.localeCompare(b.name)).map((e) => {
        const total = absenceDays(e.id, "vacaciones", `${y}-01-01`, `${y}-12-31`);
        const used = absenceDays(e.id, "vacaciones", `${y}-01-01`, todayIso() < `${y}-12-31` ? todayIso() : `${y}-12-31`);
        return { employeeId: e.id, name: e.name, allowance: e.vacationDaysPerYear, used, planned: total - used, left: e.vacationDaysPerYear - total };
      }),
    );
  },

  analytics: (fromMonth, toMonth) => delay(analytics(fromMonth, toMonth)),
};
