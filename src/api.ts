// Tipos y llamadas al backend en Rust (src-tauri/src/commands.rs).
import { invoke } from "@tauri-apps/api/core";

export type VehicleKind = "furgoneta" | "camion" | "otro";
export type Ownership = "propio" | "renting" | "leasing";

export interface VehicleInput {
  plate: string;
  brand: string | null;
  model: string | null;
  kind: VehicleKind;
  ownership: Ownership;
  monthlyCostCents: number | null;
  registrationDate: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  contractKmPerYear: number | null;
  itvDue: string | null;
  insuranceCompany: string | null;
  insuranceDue: string | null;
  insuranceAnnualCents: number | null;
  tachographDue: string | null;
  notes: string | null;
}

export interface Vehicle extends VehicleInput {
  id: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleListItem extends Vehicle {
  lastKm: number | null;
  lastReadingDate: string | null;
  kmThisMonth: number;
}

export interface DailyRow {
  vehicleId: number;
  plate: string;
  brand: string | null;
  model: string | null;
  km: number | null;
  previousKm: number | null;
  previousDate: string | null;
  nextKm: number | null;
  nextDate: string | null;
}

export interface ReadingEntry {
  vehicleId: number;
  km: number | null;
}

export interface Reading {
  id: number;
  readingDate: string;
  km: number;
  delta: number | null;
}

export interface Alert {
  severity: "danger" | "warning";
  /** Matrícula o nombre del trabajador. */
  subject: string;
  vehicleId: number | null;
  employeeId: number | null;
  message: string;
  dueDate: string | null;
  days: number | null;
}

export type Role = "conductor" | "ayudante" | "oficina" | "otro";
export type ContractType = "indefinido" | "temporal" | "fijo_discontinuo" | "autonomo" | "otro";

export interface EmployeeInput {
  name: string;
  dni: string | null;
  phone: string | null;
  notes: string | null;
  role: Role;
  contractType: ContractType | null;
  hireDate: string | null;
  contractEnd: string | null;
  monthlyCostCents: number | null;
  vacationDaysPerYear: number;
  licenseTypes: string | null;
  licenseExpiry: string | null;
  capExpiry: string | null;
  tachographCardExpiry: string | null;
}

export interface Employee extends EmployeeInput {
  id: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeListItem extends Employee {
  cashBalanceCents: number;
  teamPlate: string | null;
  vacationDaysLeft: number;
  absentToday: AbsenceKind | null;
}

export interface PayrollRow {
  employeeId: number;
  name: string;
  role: Role;
  estimateCents: number | null;
  costCents: number | null;
}

export interface PayrollEntry {
  employeeId: number;
  costCents: number | null;
}

export type ExpenseCategory =
  | "mantenimiento" | "reparacion" | "neumaticos" | "itv" | "peajes" | "parking" | "multas"
  | "seguros" | "impuestos" | "lavado" | "telefonia" | "gestoria" | "material" | "otros";

export interface ExpenseInput {
  expenseDate: string;
  category: ExpenseCategory;
  vehicleId: number | null;
  employeeId: number | null;
  amountCents: number;
  description: string | null;
  supplier: string | null;
  invoiceNumber: string | null;
  withInvoice: boolean;
  notes: string | null;
}

export interface Expense extends ExpenseInput {
  id: number;
  plate: string | null;
  employeeName: string | null;
  hasPhoto: boolean;
  createdAt: string;
}

export interface TeamInput {
  vehicleId: number;
  driverId: number;
  helperId: number | null;
  startDate: string;
  endDate: string | null;
  notes: string | null;
}

export interface Team extends TeamInput {
  id: number;
  plate: string;
  driverName: string;
  helperName: string | null;
}

export type AbsenceKind = "vacaciones" | "baja" | "permiso" | "otro";

export interface AbsenceInput {
  employeeId: number;
  kind: AbsenceKind;
  startDate: string;
  endDate: string;
  notes: string | null;
}

export interface Absence extends AbsenceInput {
  id: number;
  employeeName: string;
  days: number;
}

export interface VacationSummary {
  employeeId: number;
  name: string;
  allowance: number;
  used: number;
  planned: number;
  left: number;
}

export interface MonthStat {
  month: string;
  km: number;
  fuelCents: number;
  litersCentis: number;
  avgFuelCentsPerLiter: number | null;
  expensesCents: number;
  vehicleFixedCents: number;
  staffCents: number;
  staffEstimated: boolean;
  totalCents: number;
  centsPerKm: number | null;
}

export interface VehicleStat {
  vehicleId: number;
  plate: string;
  km: number;
  fuelCents: number;
  litersCentis: number;
  expensesCents: number;
  fixedCents: number;
  totalCents: number;
  centsPerKm: number | null;
  litersPer100km: number | null;
}

export interface CategoryStat {
  category: ExpenseCategory;
  amountCents: number;
  count: number;
}

export interface EmployeeStat {
  employeeId: number;
  name: string;
  role: Role;
  costCents: number;
  costEstimated: boolean;
  vacationDays: number;
  sickDays: number;
  finesCents: number;
  finesCount: number;
}

export interface Analytics {
  fromMonth: string;
  toMonth: string;
  months: MonthStat[];
  vehicles: VehicleStat[];
  categories: CategoryStat[];
  employees: EmployeeStat[];
  totalCents: number;
  km: number;
  unassignedExpensesCents: number;
}

export type Payment = "efectivo" | "tarjeta";

export interface TicketInput {
  ticketDate: string;
  vehicleId: number;
  employeeId: number | null;
  payment: Payment;
  amountCents: number;
  /** Litros x 100 */
  litersCentis: number | null;
  station: string | null;
  invoiceNumber: string | null;
  withInvoice: boolean;
  notes: string | null;
}

export interface Ticket extends TicketInput {
  id: number;
  plate: string;
  employeeName: string | null;
  hasPhoto: boolean;
  createdAt: string;
}

export interface Photo {
  mime: string;
  dataBase64: string;
}

export interface VehicleFuel {
  vehicleId: number;
  plate: string;
  tickets: number;
  amountCents: number;
  litersCentis: number;
  km: number;
  litersPer100km: number | null;
  centsPerKm: number | null;
}

export interface FuelSummary {
  tickets: number;
  totalCents: number;
  cashCents: number;
  cardCents: number;
  litersCentis: number;
  avgCentsPerLiter: number | null;
  withoutInvoice: number;
  byVehicle: VehicleFuel[];
}

export type CashKind = "entrega" | "devolucion";

export interface CashMovementInput {
  employeeId: number;
  movementDate: string;
  kind: CashKind;
  amountCents: number;
  notes: string | null;
}

export interface CashBalance {
  employeeId: number;
  name: string;
  active: boolean;
  givenCents: number;
  returnedCents: number;
  spentCents: number;
  balanceCents: number;
  lastDate: string | null;
}

export interface LedgerEntry {
  date: string;
  kind: CashKind | "ticket";
  description: string;
  amountCents: number;
  balanceCents: number;
  movementId: number | null;
  ticketId: number | null;
}

export interface Dashboard {
  today: string;
  activeVehicles: number;
  kmThisMonth: number;
  monthlyFixedCostCents: number;
  readingsToday: number;
  fuelThisMonthCents: number;
  expensesThisMonthCents: number;
  cashPendingCents: number;
  cashPendingPeople: number;
  activeEmployees: number;
  absentToday: string[];
  alerts: Alert[];
  kmByVehicle: { vehicleId: number; plate: string; km: number }[];
}

export interface AppInfo {
  version: string;
  dataDir: string;
  backupDir: string;
}

const tauriApi = {
  appInfo: () => invoke<AppInfo>("app_info"),
  dashboard: () => invoke<Dashboard>("get_dashboard"),
  listVehicles: (includeInactive: boolean) =>
    invoke<VehicleListItem[]>("list_vehicles", { includeInactive }),
  createVehicle: (input: VehicleInput, currentKm: number | null) =>
    invoke<Vehicle>("create_vehicle", { input, currentKm }),
  updateVehicle: (id: number, input: VehicleInput) =>
    invoke<Vehicle>("update_vehicle", { id, input }),
  setVehicleActive: (id: number, active: boolean) =>
    invoke<Vehicle>("set_vehicle_active", { id, active }),
  dailyReadings: (date: string) => invoke<DailyRow[]>("daily_readings", { date }),
  saveDailyReadings: (date: string, entries: ReadingEntry[]) =>
    invoke<void>("save_daily_readings", { date, entries }),
  vehicleReadings: (vehicleId: number) => invoke<Reading[]>("vehicle_readings", { vehicleId }),
  deleteReading: (id: number) => invoke<void>("delete_reading", { id }),

  listEmployees: (includeInactive: boolean) =>
    invoke<EmployeeListItem[]>("list_employees", { includeInactive }),
  createEmployee: (input: EmployeeInput) => invoke<Employee>("create_employee", { input }),
  updateEmployee: (id: number, input: EmployeeInput) =>
    invoke<Employee>("update_employee", { id, input }),
  setEmployeeActive: (id: number, active: boolean) =>
    invoke<Employee>("set_employee_active", { id, active }),

  listFuelTickets: (from: string, to: string) => invoke<Ticket[]>("list_fuel_tickets", { from, to }),
  createFuelTicket: (input: TicketInput) => invoke<Ticket>("create_fuel_ticket", { input }),
  updateFuelTicket: (id: number, input: TicketInput) =>
    invoke<Ticket>("update_fuel_ticket", { id, input }),
  deleteFuelTicket: (id: number) => invoke<void>("delete_fuel_ticket", { id }),
  setTicketPhoto: (id: number, dataBase64: string, extension: string) =>
    invoke<Ticket>("set_ticket_photo", { id, dataBase64, extension }),
  getTicketPhoto: (id: number) => invoke<Photo>("get_ticket_photo", { id }),
  deleteTicketPhoto: (id: number) => invoke<Ticket>("delete_ticket_photo", { id }),
  fuelSummary: (from: string, to: string) => invoke<FuelSummary>("fuel_summary", { from, to }),

  cashBalances: () => invoke<CashBalance[]>("cash_balances"),
  employeeLedger: (employeeId: number) => invoke<LedgerEntry[]>("employee_ledger", { employeeId }),
  createCashMovement: (input: CashMovementInput) => invoke<number>("create_cash_movement", { input }),
  deleteCashMovement: (id: number) => invoke<void>("delete_cash_movement", { id }),

  listExpenses: (from: string, to: string) => invoke<Expense[]>("list_expenses", { from, to }),
  createExpense: (input: ExpenseInput) => invoke<Expense>("create_expense", { input }),
  updateExpense: (id: number, input: ExpenseInput) => invoke<Expense>("update_expense", { id, input }),
  deleteExpense: (id: number) => invoke<void>("delete_expense", { id }),
  setExpensePhoto: (id: number, dataBase64: string, extension: string) =>
    invoke<Expense>("set_expense_photo", { id, dataBase64, extension }),
  getExpensePhoto: (id: number) => invoke<Photo>("get_expense_photo", { id }),
  deleteExpensePhoto: (id: number) => invoke<Expense>("delete_expense_photo", { id }),

  payrollSheet: (month: string) => invoke<PayrollRow[]>("payroll_sheet", { month }),
  savePayroll: (month: string, entries: PayrollEntry[]) => invoke<void>("save_payroll", { month, entries }),

  listTeams: (includePast: boolean) => invoke<Team[]>("list_teams", { includePast }),
  teamOfVehicle: (vehicleId: number, date: string) => invoke<Team | null>("team_of_vehicle", { vehicleId, date }),
  createTeam: (input: TeamInput) => invoke<Team>("create_team", { input }),
  updateTeam: (id: number, input: TeamInput) => invoke<Team>("update_team", { id, input }),
  endTeam: (id: number, endDate: string) => invoke<Team>("end_team", { id, endDate }),
  deleteTeam: (id: number) => invoke<void>("delete_team", { id }),

  listAbsences: (from: string, to: string) => invoke<Absence[]>("list_absences", { from, to }),
  createAbsence: (input: AbsenceInput) => invoke<Absence>("create_absence", { input }),
  updateAbsence: (id: number, input: AbsenceInput) => invoke<Absence>("update_absence", { id, input }),
  deleteAbsence: (id: number) => invoke<void>("delete_absence", { id }),
  vacationSummary: (year: number) => invoke<VacationSummary[]>("vacation_summary", { year }),

  analytics: (fromMonth: string, toMonth: string) => invoke<Analytics>("get_analytics", { fromMonth, toMonth }),
};

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type Api = typeof tauriApi;

// Fuera de Tauri y en desarrollo se usan datos de ejemplo (ver mock.ts).
export const api: Api =
  !inTauri && import.meta.env.DEV ? (await import("./mock")).mockApi : tauriApi;

/** Los errores del backend llegan como texto ya traducido. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Error inesperado";
}
