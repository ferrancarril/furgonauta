// Llamadas al backend en Rust (src-tauri/src/commands.rs).
// Los tipos vienen de src/bindings.ts, generado desde los structs de Rust: no se copian a mano.
import { invoke } from "@tauri-apps/api/core";

import type {
  Absence,
  AbsenceInput,
  Coverage,
  DayPlan,
  Analytics,
  AppInfo,
  BackupStatus,
  CashBalance,
  CashHandoutInput,
  Client,
  ClientInput,
  CashMovementInput,
  DailyRow,
  Dashboard,
  Document,
  DocumentInput,
  Employee,
  EmployeeInput,
  EmployeeListItem,
  Expense,
  ExpenseInput,
  ExportResult,
  FuelSummary,
  GestoriaPackage,
  HandoutPlan,
  Invoice,
  InvoiceInput,
  InvoicePdf,
  InvoiceTemplate,
  Issuer,
  IssuerInput,
  ImportPreview,
  ImportResult,
  LedgerEntry,
  PayrollEntry,
  PayrollRow,
  Photo,
  Reading,
  ReadingEntry,
  DayCount,
  Holiday,
  HolidayInput,
  HolidayPlace,
  HolidayProposal,
  WorkSettings,
  SpecialJob,
  SpecialJobInput,
  Team,
  TeamInput,
  TemplateInput,
  Ticket,
  TicketInput,
  TrashItem,
  TutorialState,
  VacationSummary,
  Vehicle,
  VehicleInput,
  VehicleListItem,
} from "./bindings";

export type * from "./bindings";

// Uniones de valores cerrados, sacadas de los tipos generados.
export type VehicleKind = Vehicle["kind"];
export type Ownership = Vehicle["ownership"];
export type FuelType = Vehicle["fuelType"];
export type Role = Employee["role"];
export type ContractType = NonNullable<Employee["contractType"]>;
export type AbsenceKind = Absence["kind"];
export type Payment = Ticket["payment"];
export type CashKind = CashMovementInput["kind"];
export type ExpenseCategory = Expense["category"];
export type DocumentOwner = Document["ownerType"];

export type ExportKind = "km" | "combustible" | "gastos" | "nominas" | "facturas" | "vehiculos" | "trabajadores" | "analisis" | "todo";
export type ImportKind = "vehiculos" | "trabajadores" | "km" | "combustible" | "gastos";

/** Id del elemento en la papelera, para poder deshacer un borrado. */
export type TrashId = number;

export const api = {
  appInfo: () => invoke<AppInfo>("app_info"),
  dashboard: () => invoke<Dashboard>("get_dashboard"),

  listVehicles: (includeInactive: boolean) => invoke<VehicleListItem[]>("list_vehicles", { includeInactive }),
  createVehicle: (input: VehicleInput, currentKm: number | null) =>
    invoke<Vehicle>("create_vehicle", { input, currentKm }),
  updateVehicle: (id: number, input: VehicleInput) => invoke<Vehicle>("update_vehicle", { id, input }),
  /** Retirar de la flota (en una fecha, por defecto hoy) o volver a activar. */
  setVehicleActive: (id: number, active: boolean, date: string | null = null) =>
    invoke<Vehicle>("set_vehicle_active", { id, active, date }),
  dailyReadings: (date: string) => invoke<DailyRow[]>("daily_readings", { date }),
  previousWorkDay: (date: string) => invoke<string>("previous_work_day", { date }),
  saveDailyReadings: (date: string, entries: ReadingEntry[]) => invoke<void>("save_daily_readings", { date, entries }),
  vehicleReadings: (vehicleId: number) => invoke<Reading[]>("vehicle_readings", { vehicleId }),
  deleteReading: (id: number) => invoke<TrashId>("delete_reading", { id }),
  resetOdometer: (vehicleId: number, date: string, km: number) =>
    invoke<Reading>("reset_odometer", { vehicleId, date, km }),

  listEmployees: (includeInactive: boolean) => invoke<EmployeeListItem[]>("list_employees", { includeInactive }),
  createEmployee: (input: EmployeeInput) => invoke<Employee>("create_employee", { input }),
  updateEmployee: (id: number, input: EmployeeInput) => invoke<Employee>("update_employee", { id, input }),
  /** Archivar (deja la empresa en una fecha, por defecto hoy) o volver a activar. */
  setEmployeeActive: (id: number, active: boolean, date: string | null = null) =>
    invoke<Employee>("set_employee_active", { id, active, date }),

  listFuelTickets: (from: string, to: string) => invoke<Ticket[]>("list_fuel_tickets", { from, to }),
  createFuelTicket: (input: TicketInput) => invoke<Ticket>("create_fuel_ticket", { input }),
  updateFuelTicket: (id: number, input: TicketInput) => invoke<Ticket>("update_fuel_ticket", { id, input }),
  deleteFuelTicket: (id: number) => invoke<TrashId>("delete_fuel_ticket", { id }),
  setTicketPhoto: (id: number, dataBase64: string, extension: string) =>
    invoke<Ticket>("set_ticket_photo", { id, dataBase64, extension }),
  getTicketPhoto: (id: number) => invoke<Photo>("get_ticket_photo", { id }),
  deleteTicketPhoto: (id: number) => invoke<Ticket>("delete_ticket_photo", { id }),
  fuelSummary: (from: string, to: string) => invoke<FuelSummary>("fuel_summary", { from, to }),

  cashBalances: () => invoke<CashBalance[]>("cash_balances"),
  employeeLedger: (employeeId: number) => invoke<LedgerEntry[]>("employee_ledger", { employeeId }),
  createCashMovement: (input: CashMovementInput) => invoke<number>("create_cash_movement", { input }),
  deleteCashMovement: (id: number) => invoke<TrashId>("delete_cash_movement", { id }),
  cashHandoutPlan: (date: string) => invoke<HandoutPlan>("cash_handout_plan", { date }),
  giveCash: (input: CashHandoutInput) => invoke<number[]>("give_cash", { input }),
  deleteCashMovements: (ids: number[]) => invoke<void>("delete_cash_movements", { ids }),

  listInvoiceIssuers: (includeInactive: boolean) => invoke<Issuer[]>("list_invoice_issuers", { includeInactive }),
  createInvoiceIssuer: (input: IssuerInput) => invoke<Issuer>("create_invoice_issuer", { input }),
  updateInvoiceIssuer: (id: number, input: IssuerInput) => invoke<Issuer>("update_invoice_issuer", { id, input }),
  setInvoiceIssuerActive: (id: number, active: boolean) => invoke<Issuer>("set_invoice_issuer_active", { id, active }),
  listInvoiceClients: (includeInactive: boolean) => invoke<Client[]>("list_invoice_clients", { includeInactive }),
  createInvoiceClient: (input: ClientInput) => invoke<Client>("create_invoice_client", { input }),
  updateInvoiceClient: (id: number, input: ClientInput) => invoke<Client>("update_invoice_client", { id, input }),
  setInvoiceClientActive: (id: number, active: boolean) => invoke<Client>("set_invoice_client_active", { id, active }),
  listInvoiceTemplates: () => invoke<InvoiceTemplate[]>("list_invoice_templates"),
  createInvoiceTemplate: (input: TemplateInput) => invoke<InvoiceTemplate>("create_invoice_template", { input }),
  updateInvoiceTemplate: (id: number, input: TemplateInput) =>
    invoke<InvoiceTemplate>("update_invoice_template", { id, input }),
  deleteInvoiceTemplate: (id: number) => invoke<TrashId>("delete_invoice_template", { id }),
  listInvoices: (from: string, to: string) => invoke<Invoice[]>("list_invoices", { from, to }),
  createInvoice: (input: InvoiceInput) => invoke<Invoice>("create_invoice", { input }),
  updateInvoice: (id: number, input: InvoiceInput) => invoke<Invoice>("update_invoice", { id, input }),
  deleteInvoice: (id: number) => invoke<TrashId>("delete_invoice", { id }),
  issueInvoice: (id: number) => invoke<Invoice>("issue_invoice", { id }),
  rectifyInvoice: (id: number) => invoke<Invoice>("rectify_invoice", { id }),
  setInvoicePaid: (id: number, paidOn: string | null) => invoke<Invoice>("set_invoice_paid", { id, paidOn }),
  invoiceFromTemplate: (templateId: number, date: string | null) =>
    invoke<Invoice>("invoice_from_template", { templateId, date }),
  invoicePdf: (id: number) => invoke<InvoicePdf>("invoice_pdf", { id }),
  saveInvoicePdf: (id: number, path: string) => invoke<void>("save_invoice_pdf", { id, path }),

  tutorialState: () => invoke<TutorialState>("tutorial_state"),
  setTutorialSeen: (version: string) => invoke<void>("set_tutorial_seen", { version }),
  markTutorialDone: (chapter: string) => invoke<void>("mark_tutorial_done", { chapter }),

  listExpenses: (from: string, to: string) => invoke<Expense[]>("list_expenses", { from, to }),
  createExpense: (input: ExpenseInput) => invoke<Expense>("create_expense", { input }),
  updateExpense: (id: number, input: ExpenseInput) => invoke<Expense>("update_expense", { id, input }),
  deleteExpense: (id: number) => invoke<TrashId>("delete_expense", { id }),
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
  deleteTeam: (id: number) => invoke<TrashId>("delete_team", { id }),

  listSpecialJobs: (includePast: boolean) => invoke<SpecialJob[]>("list_special_jobs", { includePast }),
  createSpecialJob: (input: SpecialJobInput) => invoke<SpecialJob>("create_special_job", { input }),
  updateSpecialJob: (id: number, input: SpecialJobInput) => invoke<SpecialJob>("update_special_job", { id, input }),
  deleteSpecialJob: (id: number) => invoke<TrashId>("delete_special_job", { id }),

  listAbsences: (from: string, to: string) => invoke<Absence[]>("list_absences", { from, to }),
  /** Ausencias que nadie cubre en los equipos y trabajos especiales, y vehículos parados porque falta todo su equipo. */
  teamCoverage: (from: string, to: string) => invoke<Coverage>("team_coverage", { from, to }),
  /** Cómo sale cada vehículo cada día: quién va, quién falta y por qué. */
  teamPlan: (from: string, to: string) => invoke<DayPlan[]>("team_plan", { from, to }),
  createAbsence: (input: AbsenceInput) => invoke<Absence>("create_absence", { input }),
  updateAbsence: (id: number, input: AbsenceInput) => invoke<Absence>("update_absence", { id, input }),
  deleteAbsence: (id: number) => invoke<TrashId>("delete_absence", { id }),
  vacationSummary: (year: number) => invoke<VacationSummary[]>("vacation_summary", { year }),

  listHolidays: (year: number) => invoke<Holiday[]>("list_holidays", { year }),
  saveHoliday: (input: HolidayInput) => invoke<Holiday>("save_holiday", { input }),
  deleteHoliday: (id: number) => invoke<TrashId>("delete_holiday", { id }),
  holidayPlaces: () => invoke<HolidayPlace[]>("holiday_places"),
  proposeHolidays: (place: string, year: number) => invoke<HolidayProposal>("propose_holidays", { place, year }),
  addHolidays: (place: string, days: HolidayInput[]) => invoke<number>("add_holidays", { place, days }),
  workSettings: () => invoke<WorkSettings>("work_settings"),
  setVacationCounting: (mode: WorkSettings["vacationCounting"]) => invoke<void>("set_vacation_counting", { mode }),
  suggestAbsenceEnd: (employeeId: number, start: string, days: number, working: boolean) =>
    invoke<string>("suggest_absence_end", { employeeId, start, days, working }),
  countAbsenceDays: (employeeId: number, from: string, to: string) =>
    invoke<DayCount>("count_absence_days", { employeeId, from, to }),

  listTrash: () => invoke<TrashItem[]>("list_trash"),
  restoreFromTrash: (id: TrashId) => invoke<void>("restore_from_trash", { id }),

  backupStatus: () => invoke<BackupStatus>("backup_status"),
  /** Copia completa (.zip) en la ruta elegida. */
  /** `closes`: el mes («YYYY-MM») que cierra, si es la copia de cada mes. */
  exportBackup: (path: string, closes: string | null = null) => invoke<ExportResult>("export_backup", { path, closes }),
  /** Restaura desde un archivo; devuelve el nombre de la copia previa de seguridad. */
  restoreBackupFile: (path: string) => invoke<string>("restore_backup_file", { path }),
  restoreLocalCopy: (fileName: string) => invoke<string>("restore_local_copy", { fileName }),

  listDocuments: (ownerType: DocumentOwner | null = null, ownerId: number | null = null) =>
    invoke<Document[]>("list_documents", { ownerType, ownerId }),
  /** Registra un documento copiando el archivo de `sourcePath`. */
  createDocument: (input: DocumentInput, sourcePath: string) => invoke<Document>("create_document", { input, sourcePath }),
  updateDocument: (id: number, input: DocumentInput) => invoke<Document>("update_document", { id, input }),
  deleteDocument: (id: number) => invoke<TrashId>("delete_document", { id }),
  documentPath: (id: number) => invoke<string>("document_path", { id }),

  exportExcel: (kind: ExportKind, from: string, to: string, path: string) =>
    invoke<void>("export_excel", { kind, from, to, path }),
  gestoriaPackage: (month: string, path: string) => invoke<GestoriaPackage>("gestoria_package", { month, path }),
  importTemplate: (kind: ImportKind, path: string) => invoke<void>("import_template", { kind, path }),
  importPreview: (kind: ImportKind, path: string) => invoke<ImportPreview>("import_preview", { kind, path }),
  importCommit: (kind: ImportKind, path: string) => invoke<ImportResult>("import_commit", { kind, path }),

  analytics: (fromMonth: string, toMonth: string) => invoke<Analytics>("get_analytics", { fromMonth, toMonth }),
};

export type Api = typeof api;

/** Los errores del backend llegan como texto ya traducido. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Error inesperado";
}
