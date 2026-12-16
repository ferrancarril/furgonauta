//! Comandos que el frontend llama con `invoke`. Solo bloquean la conexión y delegan.

use std::path::Path;
use std::sync::MutexGuard;

use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;
use tauri::State;

use crate::dashboard::{self, Dashboard};
use crate::absences::{self, Absence, AbsenceInput, VacationSummary};
use crate::calendar::{self, DayCount, Holiday, HolidayInput, HolidayPlace, HolidayProposal, WorkSettings};
use crate::analytics::{self, Analytics};
use crate::attachments::Photo;
use crate::backup::{self, BackupStatus, ExportResult};
use crate::documents::{self, Document, DocumentInput};
use crate::employees::{self, Employee, EmployeeInput, EmployeeListItem, PayrollEntry, PayrollRow};
use crate::error::{AppError, AppResult};
use crate::expenses::{self, Expense, ExpenseInput};
use crate::exports::{self, GestoriaPackage};
use crate::imports::{self, ImportPreview, ImportResult};
use crate::invoices::{
    self, Client, ClientInput, Invoice, InvoiceInput, InvoicePdf, InvoiceTemplate, Issuer, IssuerInput, TemplateInput,
};
use crate::fuel::{
    self, CashBalance, CashHandoutInput, CashMovementInput, FuelSummary, HandoutPlan, LedgerEntry, Ticket, TicketInput,
};
use crate::settings::{self, TutorialState};
use crate::special_jobs::{self, SpecialJob, SpecialJobInput};
use crate::teams::{self, Team, TeamInput};
use crate::trash::{self, TrashItem};
use crate::odometer::{self, DailyRow, Reading, ReadingEntry};
use crate::util::today;
use crate::vehicles::{self, Vehicle, VehicleInput, VehicleListItem};
use crate::AppState;

fn db<'a>(state: &'a State<AppState>) -> AppResult<MutexGuard<'a, Connection>> {
    state
        .db
        .lock()
        .map_err(|_| AppError::Internal("la base de datos está bloqueada".into()))
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    data_dir: String,
    backup_dir: String,
    demo: bool,
}

#[tauri::command]
pub fn app_info(state: State<AppState>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        data_dir: state.data_dir.to_string_lossy().into_owned(),
        backup_dir: state.backup_dir.to_string_lossy().into_owned(),
        demo: state.demo,
    }
}

#[tauri::command(async)]
pub fn get_dashboard(state: State<AppState>) -> AppResult<Dashboard> {
    dashboard::build(&*db(&state)?, today())
}

#[tauri::command(async)]
pub fn list_vehicles(state: State<AppState>, include_inactive: bool) -> AppResult<Vec<VehicleListItem>> {
    vehicles::list(&*db(&state)?, include_inactive)
}

#[tauri::command(async)]
pub fn create_vehicle(
    state: State<AppState>,
    input: VehicleInput,
    current_km: Option<i64>,
) -> AppResult<Vehicle> {
    vehicles::create(&*db(&state)?, input, current_km)
}

#[tauri::command(async)]
pub fn update_vehicle(state: State<AppState>, id: i64, input: VehicleInput) -> AppResult<Vehicle> {
    vehicles::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn set_vehicle_active(
    state: State<AppState>,
    id: i64,
    active: bool,
    date: Option<String>,
) -> AppResult<Vehicle> {
    vehicles::set_active(&*db(&state)?, id, active, date)
}

#[tauri::command(async)]
pub fn daily_readings(state: State<AppState>, date: String) -> AppResult<Vec<DailyRow>> {
    odometer::daily_sheet(&*db(&state)?, &date)
}

/// Cómo sale cada vehículo cada día entre dos fechas: quién va, quién falta y por qué.
#[tauri::command(async)]
pub fn team_plan(state: State<AppState>, from: String, to: String) -> AppResult<Vec<crate::coverage::DayPlan>> {
    let (f, t) = (crate::util::parse_date(&from, "desde")?, crate::util::parse_date(&to, "hasta")?);
    crate::coverage::plan(&*db(&state)?, f, t)
}

/// Ausencias sin cubrir y vehículos parados (todo su equipo falta) entre dos fechas.
#[tauri::command(async)]
pub fn team_coverage(state: State<AppState>, from: String, to: String) -> AppResult<crate::coverage::Coverage> {
    let (f, t) = (crate::util::parse_date(&from, "desde")?, crate::util::parse_date(&to, "hasta")?);
    crate::coverage::check(&*db(&state)?, f, t)
}

/// El último día de trabajo antes de `date`: de él son los km que se miran por la mañana.
#[tauri::command(async)]
pub fn previous_work_day(state: State<AppState>, date: String) -> AppResult<String> {
    let day = crate::util::parse_date(&date, "fecha")?;
    Ok(calendar::previous_work_day(&*db(&state)?, day)?.format(crate::util::DATE_FMT).to_string())
}

#[tauri::command(async)]
pub fn save_daily_readings(
    state: State<AppState>,
    date: String,
    entries: Vec<ReadingEntry>,
) -> AppResult<()> {
    odometer::save_daily(&*db(&state)?, &date, &entries)
}

#[tauri::command(async)]
pub fn vehicle_readings(state: State<AppState>, vehicle_id: i64) -> AppResult<Vec<Reading>> {
    odometer::history(&*db(&state)?, vehicle_id)
}

#[tauri::command(async)]
pub fn delete_reading(state: State<AppState>, id: i64) -> AppResult<i64> {
    odometer::delete(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn reset_odometer(state: State<AppState>, vehicle_id: i64, date: String, km: i64) -> AppResult<Reading> {
    odometer::reset_odometer(&*db(&state)?, vehicle_id, &date, km)
}

// --- Trabajadores ---------------------------------------------------------

#[tauri::command(async)]
pub fn list_employees(state: State<AppState>, include_inactive: bool) -> AppResult<Vec<EmployeeListItem>> {
    employees::list(&*db(&state)?, include_inactive)
}

#[tauri::command(async)]
pub fn create_employee(state: State<AppState>, input: EmployeeInput) -> AppResult<Employee> {
    employees::create(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_employee(state: State<AppState>, id: i64, input: EmployeeInput) -> AppResult<Employee> {
    employees::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn set_employee_active(
    state: State<AppState>,
    id: i64,
    active: bool,
    date: Option<String>,
) -> AppResult<Employee> {
    employees::set_active(&*db(&state)?, id, active, date)
}

// --- Combustible ----------------------------------------------------------

#[tauri::command(async)]
pub fn list_fuel_tickets(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Ticket>> {
    fuel::list_tickets(&*db(&state)?, &from, &to)
}

#[tauri::command(async)]
pub fn create_fuel_ticket(state: State<AppState>, input: TicketInput) -> AppResult<Ticket> {
    fuel::create_ticket(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_fuel_ticket(state: State<AppState>, id: i64, input: TicketInput) -> AppResult<Ticket> {
    fuel::update_ticket(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_fuel_ticket(state: State<AppState>, id: i64) -> AppResult<i64> {
    fuel::delete_ticket(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn set_ticket_photo(
    state: State<AppState>,
    id: i64,
    data_base64: String,
    extension: String,
) -> AppResult<Ticket> {
    fuel::set_ticket_photo(&*db(&state)?, &state.ticket_photos_dir, id, &data_base64, &extension)
}

#[tauri::command(async)]
pub fn get_ticket_photo(state: State<AppState>, id: i64) -> AppResult<Photo> {
    fuel::get_ticket_photo(&*db(&state)?, &state.ticket_photos_dir, id)
}

#[tauri::command(async)]
pub fn delete_ticket_photo(state: State<AppState>, id: i64) -> AppResult<Ticket> {
    fuel::delete_ticket_photo(&*db(&state)?, &state.ticket_photos_dir, id)
}

#[tauri::command(async)]
pub fn fuel_summary(state: State<AppState>, from: String, to: String) -> AppResult<FuelSummary> {
    fuel::summary(&*db(&state)?, &from, &to)
}

#[tauri::command(async)]
pub fn cash_balances(state: State<AppState>) -> AppResult<Vec<CashBalance>> {
    fuel::cash_balances(&*db(&state)?)
}

#[tauri::command(async)]
pub fn employee_ledger(state: State<AppState>, employee_id: i64) -> AppResult<Vec<LedgerEntry>> {
    fuel::employee_ledger(&*db(&state)?, employee_id)
}

#[tauri::command(async)]
pub fn create_cash_movement(state: State<AppState>, input: CashMovementInput) -> AppResult<i64> {
    fuel::create_cash_movement(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn delete_cash_movement(state: State<AppState>, id: i64) -> AppResult<i64> {
    fuel::delete_cash_movement(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn cash_handout_plan(state: State<AppState>, date: String) -> AppResult<HandoutPlan> {
    fuel::handout_plan(&*db(&state)?, &date)
}

#[tauri::command(async)]
pub fn give_cash(state: State<AppState>, input: CashHandoutInput) -> AppResult<Vec<i64>> {
    fuel::give_cash(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn delete_cash_movements(state: State<AppState>, ids: Vec<i64>) -> AppResult<()> {
    fuel::delete_cash_movements(&*db(&state)?, &ids)
}

// --- Gastos ---------------------------------------------------------------

#[tauri::command(async)]
pub fn list_expenses(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Expense>> {
    expenses::list(&*db(&state)?, &from, &to)
}

#[tauri::command(async)]
pub fn create_expense(state: State<AppState>, input: ExpenseInput) -> AppResult<Expense> {
    expenses::create(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_expense(state: State<AppState>, id: i64, input: ExpenseInput) -> AppResult<Expense> {
    expenses::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_expense(state: State<AppState>, id: i64) -> AppResult<i64> {
    expenses::delete(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn set_expense_photo(
    state: State<AppState>,
    id: i64,
    data_base64: String,
    extension: String,
) -> AppResult<Expense> {
    expenses::set_photo(&*db(&state)?, &state.expense_photos_dir, id, &data_base64, &extension)
}

#[tauri::command(async)]
pub fn get_expense_photo(state: State<AppState>, id: i64) -> AppResult<Photo> {
    expenses::get_photo(&*db(&state)?, &state.expense_photos_dir, id)
}

#[tauri::command(async)]
pub fn delete_expense_photo(state: State<AppState>, id: i64) -> AppResult<Expense> {
    expenses::delete_photo(&*db(&state)?, &state.expense_photos_dir, id)
}

// --- Nóminas --------------------------------------------------------------

#[tauri::command(async)]
pub fn payroll_sheet(state: State<AppState>, month: String) -> AppResult<Vec<PayrollRow>> {
    employees::payroll_sheet(&*db(&state)?, &month)
}

#[tauri::command(async)]
pub fn save_payroll(state: State<AppState>, month: String, entries: Vec<PayrollEntry>) -> AppResult<()> {
    employees::save_payroll(&*db(&state)?, &month, &entries)
}

// --- Equipos --------------------------------------------------------------

#[tauri::command(async)]
pub fn list_teams(state: State<AppState>, include_past: bool) -> AppResult<Vec<Team>> {
    teams::list(&*db(&state)?, include_past)
}

#[tauri::command(async)]
pub fn team_of_vehicle(state: State<AppState>, vehicle_id: i64, date: String) -> AppResult<Option<Team>> {
    teams::of_vehicle_on(&*db(&state)?, vehicle_id, &date)
}

#[tauri::command(async)]
pub fn create_team(state: State<AppState>, input: TeamInput) -> AppResult<Team> {
    teams::create(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_team(state: State<AppState>, id: i64, input: TeamInput) -> AppResult<Team> {
    teams::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn end_team(state: State<AppState>, id: i64, end_date: String) -> AppResult<Team> {
    teams::end(&*db(&state)?, id, &end_date)
}

#[tauri::command(async)]
pub fn delete_team(state: State<AppState>, id: i64) -> AppResult<i64> {
    teams::delete(&*db(&state)?, id)
}

// --- Trabajos especiales ---------------------------------------------------

#[tauri::command(async)]
pub fn list_special_jobs(state: State<AppState>, include_past: bool) -> AppResult<Vec<SpecialJob>> {
    special_jobs::list(&*db(&state)?, include_past)
}

#[tauri::command(async)]
pub fn create_special_job(state: State<AppState>, input: SpecialJobInput) -> AppResult<SpecialJob> {
    special_jobs::create(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_special_job(state: State<AppState>, id: i64, input: SpecialJobInput) -> AppResult<SpecialJob> {
    special_jobs::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_special_job(state: State<AppState>, id: i64) -> AppResult<i64> {
    special_jobs::delete(&*db(&state)?, id)
}

// --- Vacaciones y bajas ---------------------------------------------------

#[tauri::command(async)]
pub fn list_absences(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Absence>> {
    absences::list(&*db(&state)?, &from, &to)
}

#[tauri::command(async)]
pub fn create_absence(state: State<AppState>, input: AbsenceInput) -> AppResult<Absence> {
    absences::create(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_absence(state: State<AppState>, id: i64, input: AbsenceInput) -> AppResult<Absence> {
    absences::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_absence(state: State<AppState>, id: i64) -> AppResult<i64> {
    absences::delete(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn vacation_summary(state: State<AppState>, year: i32) -> AppResult<Vec<VacationSummary>> {
    absences::vacation_summary(&*db(&state)?, year)
}

// --- Calendario laboral -----------------------------------------------------

#[tauri::command(async)]
pub fn list_holidays(state: State<AppState>, year: i32) -> AppResult<Vec<Holiday>> {
    calendar::list_holidays(&*db(&state)?, year)
}

#[tauri::command(async)]
pub fn save_holiday(state: State<AppState>, input: HolidayInput) -> AppResult<Holiday> {
    calendar::save_holiday(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn delete_holiday(state: State<AppState>, id: i64) -> AppResult<i64> {
    calendar::delete_holiday(&*db(&state)?, id)
}

#[tauri::command]
pub fn holiday_places() -> Vec<HolidayPlace> {
    calendar::holiday_places()
}

#[tauri::command(async)]
pub fn propose_holidays(state: State<AppState>, place: String, year: i32) -> AppResult<HolidayProposal> {
    calendar::propose_holidays(&*db(&state)?, &place, year)
}

#[tauri::command(async)]
pub fn add_holidays(state: State<AppState>, place: String, days: Vec<HolidayInput>) -> AppResult<usize> {
    calendar::add_holidays(&*db(&state)?, &place, days)
}

#[tauri::command(async)]
pub fn work_settings(state: State<AppState>) -> AppResult<WorkSettings> {
    calendar::work_settings(&*db(&state)?)
}

#[tauri::command(async)]
pub fn set_vacation_counting(state: State<AppState>, mode: String) -> AppResult<()> {
    calendar::set_vacation_counting(&*db(&state)?, &mode)
}

#[tauri::command(async)]
pub fn count_absence_days(state: State<AppState>, employee_id: i64, from: String, to: String) -> AppResult<DayCount> {
    calendar::count_days(&*db(&state)?, employee_id, &from, &to)
}

#[tauri::command(async)]
pub fn suggest_absence_end(
    state: State<AppState>,
    employee_id: i64,
    start: String,
    days: i64,
    working: bool,
) -> AppResult<String> {
    calendar::end_after(&*db(&state)?, employee_id, &start, days, working)
}

// --- Papelera -------------------------------------------------------------

#[tauri::command(async)]
pub fn list_trash(state: State<AppState>) -> AppResult<Vec<TrashItem>> {
    trash::list(&*db(&state)?)
}

#[tauri::command(async)]
pub fn restore_from_trash(state: State<AppState>, id: i64) -> AppResult<()> {
    trash::restore(&*db(&state)?, id)
}

// --- Copias de seguridad --------------------------------------------------

#[tauri::command(async)]
pub fn backup_status(state: State<AppState>) -> AppResult<BackupStatus> {
    backup::status(&*db(&state)?, &state.backup_dir)
}

/// Copia completa (.zip) en la ruta elegida por el usuario.
#[tauri::command(async)]
pub fn export_backup(state: State<AppState>, path: String, closes: Option<String>) -> AppResult<ExportResult> {
    backup::export_external(&*db(&state)?, &state.data_dir, Path::new(&path), closes.as_deref())
}

/// Restaura desde un archivo elegido por el usuario (.zip o .sqlite). Devuelve el nombre
/// de la copia de seguridad que se hizo antes de restaurar.
#[tauri::command(async)]
pub fn restore_backup_file(state: State<AppState>, path: String) -> AppResult<String> {
    backup::restore(&state.db, &state.data_dir, &state.backup_dir, Path::new(&path))
}

/// Restaura una copia de la carpeta de copias (diaria, previa a actualizar o a restaurar).
#[tauri::command(async)]
pub fn restore_local_copy(state: State<AppState>, file_name: String) -> AppResult<String> {
    let path = backup::local_copy_path(&state.backup_dir, &file_name)?;
    backup::restore(&state.db, &state.data_dir, &state.backup_dir, &path)
}

// --- Documentos -----------------------------------------------------------

#[tauri::command(async)]
pub fn list_documents(
    state: State<AppState>,
    owner_type: Option<String>,
    owner_id: Option<i64>,
) -> AppResult<Vec<Document>> {
    documents::list(&*db(&state)?, owner_type.as_deref(), owner_id)
}

/// Registra un documento copiando el archivo elegido (`source_path`).
#[tauri::command(async)]
pub fn create_document(state: State<AppState>, input: DocumentInput, source_path: String) -> AppResult<Document> {
    documents::create(&*db(&state)?, &state.documents_dir, input, Path::new(&source_path))
}

#[tauri::command(async)]
pub fn update_document(state: State<AppState>, id: i64, input: DocumentInput) -> AppResult<Document> {
    documents::update(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_document(state: State<AppState>, id: i64) -> AppResult<i64> {
    documents::delete(&*db(&state)?, id)
}

/// Ruta completa del archivo, para abrirlo con el programa de Windows.
#[tauri::command(async)]
pub fn document_path(state: State<AppState>, id: i64) -> AppResult<String> {
    Ok(documents::path(&*db(&state)?, &state.documents_dir, id)?.to_string_lossy().into_owned())
}

// --- Importar y exportar --------------------------------------------------

/// Exporta a Excel (`kind`: km, combustible, gastos, nominas, facturas, vehiculos, trabajadores, analisis, todo).
#[tauri::command(async)]
pub fn export_excel(state: State<AppState>, kind: String, from: String, to: String, path: String) -> AppResult<()> {
    exports::export_excel(&*db(&state)?, &kind, &from, &to, Path::new(&path))
}

#[tauri::command(async)]
pub fn gestoria_package(state: State<AppState>, month: String, path: String) -> AppResult<GestoriaPackage> {
    exports::gestoria_package(
        &*db(&state)?,
        &month,
        &state.ticket_photos_dir,
        &state.expense_photos_dir,
        Path::new(&path),
    )
}

#[tauri::command(async)]
pub fn import_template(kind: String, path: String) -> AppResult<()> {
    imports::write_template(&kind, Path::new(&path))
}

#[tauri::command(async)]
pub fn import_preview(state: State<AppState>, kind: String, path: String) -> AppResult<ImportPreview> {
    imports::preview(&*db(&state)?, &kind, Path::new(&path))
}

#[tauri::command(async)]
pub fn import_commit(state: State<AppState>, kind: String, path: String) -> AppResult<ImportResult> {
    imports::commit(&*db(&state)?, &kind, Path::new(&path))
}

// --- Análisis -------------------------------------------------------------

#[tauri::command(async)]
pub fn get_analytics(state: State<AppState>, from_month: String, to_month: String) -> AppResult<Analytics> {
    analytics::build(&*db(&state)?, &from_month, &to_month)
}

// --- Facturas -------------------------------------------------------------

#[tauri::command(async)]
pub fn list_invoice_issuers(state: State<AppState>, include_inactive: bool) -> AppResult<Vec<Issuer>> {
    invoices::list_issuers(&*db(&state)?, include_inactive)
}

#[tauri::command(async)]
pub fn create_invoice_issuer(state: State<AppState>, input: IssuerInput) -> AppResult<Issuer> {
    invoices::create_issuer(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_invoice_issuer(state: State<AppState>, id: i64, input: IssuerInput) -> AppResult<Issuer> {
    invoices::update_issuer(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn set_invoice_issuer_active(state: State<AppState>, id: i64, active: bool) -> AppResult<Issuer> {
    invoices::set_issuer_active(&*db(&state)?, id, active)
}

#[tauri::command(async)]
pub fn list_invoice_clients(state: State<AppState>, include_inactive: bool) -> AppResult<Vec<Client>> {
    invoices::list_clients(&*db(&state)?, include_inactive)
}

#[tauri::command(async)]
pub fn create_invoice_client(state: State<AppState>, input: ClientInput) -> AppResult<Client> {
    invoices::create_client(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_invoice_client(state: State<AppState>, id: i64, input: ClientInput) -> AppResult<Client> {
    invoices::update_client(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn set_invoice_client_active(state: State<AppState>, id: i64, active: bool) -> AppResult<Client> {
    invoices::set_client_active(&*db(&state)?, id, active)
}

#[tauri::command(async)]
pub fn list_invoice_templates(state: State<AppState>) -> AppResult<Vec<InvoiceTemplate>> {
    invoices::list_templates(&*db(&state)?)
}

#[tauri::command(async)]
pub fn create_invoice_template(state: State<AppState>, input: TemplateInput) -> AppResult<InvoiceTemplate> {
    invoices::create_template(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_invoice_template(state: State<AppState>, id: i64, input: TemplateInput) -> AppResult<InvoiceTemplate> {
    invoices::update_template(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_invoice_template(state: State<AppState>, id: i64) -> AppResult<i64> {
    invoices::delete_template(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn list_invoices(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Invoice>> {
    invoices::list_invoices(&*db(&state)?, &from, &to)
}

#[tauri::command(async)]
pub fn create_invoice(state: State<AppState>, input: InvoiceInput) -> AppResult<Invoice> {
    invoices::create_invoice(&*db(&state)?, input)
}

#[tauri::command(async)]
pub fn update_invoice(state: State<AppState>, id: i64, input: InvoiceInput) -> AppResult<Invoice> {
    invoices::update_invoice(&*db(&state)?, id, input)
}

#[tauri::command(async)]
pub fn delete_invoice(state: State<AppState>, id: i64) -> AppResult<i64> {
    invoices::delete_invoice(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn issue_invoice(state: State<AppState>, id: i64) -> AppResult<Invoice> {
    invoices::issue_invoice(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn rectify_invoice(state: State<AppState>, id: i64) -> AppResult<Invoice> {
    invoices::rectify_invoice(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn set_invoice_paid(state: State<AppState>, id: i64, paid_on: Option<String>) -> AppResult<Invoice> {
    invoices::set_paid(&*db(&state)?, id, paid_on)
}

#[tauri::command(async)]
pub fn invoice_from_template(state: State<AppState>, template_id: i64, date: Option<String>) -> AppResult<Invoice> {
    invoices::invoice_from_template(&*db(&state)?, template_id, date)
}

#[tauri::command(async)]
pub fn invoice_pdf(state: State<AppState>, id: i64) -> AppResult<InvoicePdf> {
    invoices::pdf(&*db(&state)?, id)
}

#[tauri::command(async)]
pub fn save_invoice_pdf(state: State<AppState>, id: i64, path: String) -> AppResult<()> {
    invoices::save_pdf(&*db(&state)?, id, Path::new(&path))
}

// --- Recorrido guiado ---------------------------------------------------------

#[tauri::command(async)]
pub fn tutorial_state(state: State<AppState>) -> AppResult<TutorialState> {
    settings::tutorial_state(&*db(&state)?)
}

#[tauri::command(async)]
pub fn set_tutorial_seen(state: State<AppState>, version: String) -> AppResult<()> {
    settings::set_tutorial_seen(&*db(&state)?, &version)
}

#[tauri::command(async)]
pub fn mark_tutorial_done(state: State<AppState>, chapter: String) -> AppResult<()> {
    settings::mark_tutorial_done(&*db(&state)?, &chapter)
}
