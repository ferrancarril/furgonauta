//! Comandos que el frontend llama con `invoke`. Solo bloquean la conexión y delegan.

use std::sync::MutexGuard;

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use crate::dashboard::{self, Dashboard};
use crate::absences::{self, Absence, AbsenceInput, VacationSummary};
use crate::analytics::{self, Analytics};
use crate::attachments::Photo;
use crate::employees::{self, Employee, EmployeeInput, EmployeeListItem, PayrollEntry, PayrollRow};
use crate::error::{AppError, AppResult};
use crate::expenses::{self, Expense, ExpenseInput};
use crate::fuel::{self, CashBalance, CashMovementInput, FuelSummary, LedgerEntry, Ticket, TicketInput};
use crate::teams::{self, Team, TeamInput};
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    data_dir: String,
    backup_dir: String,
}

#[tauri::command]
pub fn app_info(state: State<AppState>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        data_dir: state.data_dir.to_string_lossy().into_owned(),
        backup_dir: state.backup_dir.to_string_lossy().into_owned(),
    }
}

#[tauri::command]
pub fn get_dashboard(state: State<AppState>) -> AppResult<Dashboard> {
    dashboard::build(&*db(&state)?, today())
}

#[tauri::command]
pub fn list_vehicles(state: State<AppState>, include_inactive: bool) -> AppResult<Vec<VehicleListItem>> {
    vehicles::list(&*db(&state)?, include_inactive)
}

#[tauri::command]
pub fn create_vehicle(
    state: State<AppState>,
    input: VehicleInput,
    current_km: Option<i64>,
) -> AppResult<Vehicle> {
    vehicles::create(&*db(&state)?, input, current_km)
}

#[tauri::command]
pub fn update_vehicle(state: State<AppState>, id: i64, input: VehicleInput) -> AppResult<Vehicle> {
    vehicles::update(&*db(&state)?, id, input)
}

#[tauri::command]
pub fn set_vehicle_active(state: State<AppState>, id: i64, active: bool) -> AppResult<Vehicle> {
    vehicles::set_active(&*db(&state)?, id, active)
}

#[tauri::command]
pub fn daily_readings(state: State<AppState>, date: String) -> AppResult<Vec<DailyRow>> {
    odometer::daily_sheet(&*db(&state)?, &date)
}

#[tauri::command]
pub fn save_daily_readings(
    state: State<AppState>,
    date: String,
    entries: Vec<ReadingEntry>,
) -> AppResult<()> {
    odometer::save_daily(&*db(&state)?, &date, &entries)
}

#[tauri::command]
pub fn vehicle_readings(state: State<AppState>, vehicle_id: i64) -> AppResult<Vec<Reading>> {
    odometer::history(&*db(&state)?, vehicle_id)
}

#[tauri::command]
pub fn delete_reading(state: State<AppState>, id: i64) -> AppResult<()> {
    odometer::delete(&*db(&state)?, id)
}

// --- Trabajadores ---------------------------------------------------------

#[tauri::command]
pub fn list_employees(state: State<AppState>, include_inactive: bool) -> AppResult<Vec<EmployeeListItem>> {
    employees::list(&*db(&state)?, include_inactive)
}

#[tauri::command]
pub fn create_employee(state: State<AppState>, input: EmployeeInput) -> AppResult<Employee> {
    employees::create(&*db(&state)?, input)
}

#[tauri::command]
pub fn update_employee(state: State<AppState>, id: i64, input: EmployeeInput) -> AppResult<Employee> {
    employees::update(&*db(&state)?, id, input)
}

#[tauri::command]
pub fn set_employee_active(state: State<AppState>, id: i64, active: bool) -> AppResult<Employee> {
    employees::set_active(&*db(&state)?, id, active)
}

// --- Combustible ----------------------------------------------------------

#[tauri::command]
pub fn list_fuel_tickets(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Ticket>> {
    fuel::list_tickets(&*db(&state)?, &from, &to)
}

#[tauri::command]
pub fn create_fuel_ticket(state: State<AppState>, input: TicketInput) -> AppResult<Ticket> {
    fuel::create_ticket(&*db(&state)?, input)
}

#[tauri::command]
pub fn update_fuel_ticket(state: State<AppState>, id: i64, input: TicketInput) -> AppResult<Ticket> {
    fuel::update_ticket(&*db(&state)?, id, input)
}

#[tauri::command]
pub fn delete_fuel_ticket(state: State<AppState>, id: i64) -> AppResult<()> {
    fuel::delete_ticket(&*db(&state)?, &state.ticket_photos_dir, id)
}

#[tauri::command]
pub fn set_ticket_photo(
    state: State<AppState>,
    id: i64,
    data_base64: String,
    extension: String,
) -> AppResult<Ticket> {
    fuel::set_ticket_photo(&*db(&state)?, &state.ticket_photos_dir, id, &data_base64, &extension)
}

#[tauri::command]
pub fn get_ticket_photo(state: State<AppState>, id: i64) -> AppResult<Photo> {
    fuel::get_ticket_photo(&*db(&state)?, &state.ticket_photos_dir, id)
}

#[tauri::command]
pub fn delete_ticket_photo(state: State<AppState>, id: i64) -> AppResult<Ticket> {
    fuel::delete_ticket_photo(&*db(&state)?, &state.ticket_photos_dir, id)
}

#[tauri::command]
pub fn fuel_summary(state: State<AppState>, from: String, to: String) -> AppResult<FuelSummary> {
    fuel::summary(&*db(&state)?, &from, &to)
}

#[tauri::command]
pub fn cash_balances(state: State<AppState>) -> AppResult<Vec<CashBalance>> {
    fuel::cash_balances(&*db(&state)?)
}

#[tauri::command]
pub fn employee_ledger(state: State<AppState>, employee_id: i64) -> AppResult<Vec<LedgerEntry>> {
    fuel::employee_ledger(&*db(&state)?, employee_id)
}

#[tauri::command]
pub fn create_cash_movement(state: State<AppState>, input: CashMovementInput) -> AppResult<i64> {
    fuel::create_cash_movement(&*db(&state)?, input)
}

#[tauri::command]
pub fn delete_cash_movement(state: State<AppState>, id: i64) -> AppResult<()> {
    fuel::delete_cash_movement(&*db(&state)?, id)
}

// --- Gastos ---------------------------------------------------------------

#[tauri::command]
pub fn list_expenses(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Expense>> {
    expenses::list(&*db(&state)?, &from, &to)
}

#[tauri::command]
pub fn create_expense(state: State<AppState>, input: ExpenseInput) -> AppResult<Expense> {
    expenses::create(&*db(&state)?, input)
}

#[tauri::command]
pub fn update_expense(state: State<AppState>, id: i64, input: ExpenseInput) -> AppResult<Expense> {
    expenses::update(&*db(&state)?, id, input)
}

#[tauri::command]
pub fn delete_expense(state: State<AppState>, id: i64) -> AppResult<()> {
    expenses::delete(&*db(&state)?, &state.expense_photos_dir, id)
}

#[tauri::command]
pub fn set_expense_photo(
    state: State<AppState>,
    id: i64,
    data_base64: String,
    extension: String,
) -> AppResult<Expense> {
    expenses::set_photo(&*db(&state)?, &state.expense_photos_dir, id, &data_base64, &extension)
}

#[tauri::command]
pub fn get_expense_photo(state: State<AppState>, id: i64) -> AppResult<Photo> {
    expenses::get_photo(&*db(&state)?, &state.expense_photos_dir, id)
}

#[tauri::command]
pub fn delete_expense_photo(state: State<AppState>, id: i64) -> AppResult<Expense> {
    expenses::delete_photo(&*db(&state)?, &state.expense_photos_dir, id)
}

// --- Nóminas --------------------------------------------------------------

#[tauri::command]
pub fn payroll_sheet(state: State<AppState>, month: String) -> AppResult<Vec<PayrollRow>> {
    employees::payroll_sheet(&*db(&state)?, &month)
}

#[tauri::command]
pub fn save_payroll(state: State<AppState>, month: String, entries: Vec<PayrollEntry>) -> AppResult<()> {
    employees::save_payroll(&*db(&state)?, &month, &entries)
}

// --- Equipos --------------------------------------------------------------

#[tauri::command]
pub fn list_teams(state: State<AppState>, include_past: bool) -> AppResult<Vec<Team>> {
    teams::list(&*db(&state)?, include_past)
}

#[tauri::command]
pub fn team_of_vehicle(state: State<AppState>, vehicle_id: i64, date: String) -> AppResult<Option<Team>> {
    teams::of_vehicle_on(&*db(&state)?, vehicle_id, &date)
}

#[tauri::command]
pub fn create_team(state: State<AppState>, input: TeamInput) -> AppResult<Team> {
    teams::create(&*db(&state)?, input)
}

#[tauri::command]
pub fn update_team(state: State<AppState>, id: i64, input: TeamInput) -> AppResult<Team> {
    teams::update(&*db(&state)?, id, input)
}

#[tauri::command]
pub fn end_team(state: State<AppState>, id: i64, end_date: String) -> AppResult<Team> {
    teams::end(&*db(&state)?, id, &end_date)
}

#[tauri::command]
pub fn delete_team(state: State<AppState>, id: i64) -> AppResult<()> {
    teams::delete(&*db(&state)?, id)
}

// --- Vacaciones y bajas ---------------------------------------------------

#[tauri::command]
pub fn list_absences(state: State<AppState>, from: String, to: String) -> AppResult<Vec<Absence>> {
    absences::list(&*db(&state)?, &from, &to)
}

#[tauri::command]
pub fn create_absence(state: State<AppState>, input: AbsenceInput) -> AppResult<Absence> {
    absences::create(&*db(&state)?, input)
}

#[tauri::command]
pub fn update_absence(state: State<AppState>, id: i64, input: AbsenceInput) -> AppResult<Absence> {
    absences::update(&*db(&state)?, id, input)
}

#[tauri::command]
pub fn delete_absence(state: State<AppState>, id: i64) -> AppResult<()> {
    absences::delete(&*db(&state)?, id)
}

#[tauri::command]
pub fn vacation_summary(state: State<AppState>, year: i32) -> AppResult<Vec<VacationSummary>> {
    absences::vacation_summary(&*db(&state)?, year)
}

// --- Análisis -------------------------------------------------------------

#[tauri::command]
pub fn get_analytics(state: State<AppState>, from_month: String, to_month: String) -> AppResult<Analytics> {
    analytics::build(&*db(&state)?, &from_month, &to_month)
}
