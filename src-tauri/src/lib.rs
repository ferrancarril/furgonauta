mod absences;
mod analytics;
mod attachments;
mod backup;
mod commands;
mod dashboard;
mod db;
mod employees;
mod error;
mod expenses;
mod fuel;
mod odometer;
mod teams;
mod util;
mod vehicles;

use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;
use tauri::Manager;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub data_dir: PathBuf,
    pub backup_dir: PathBuf,
    /// Fotos y PDF de los tickets de combustible.
    pub ticket_photos_dir: PathBuf,
    /// Fotos y PDF de las facturas de gastos.
    pub expense_photos_dir: PathBuf,
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // %APPDATA%\es.gestiontransportes.app en Windows
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let backup_dir = data_dir.join("copias");

            let conn = db::open(&data_dir.join("datos.sqlite"))?;
            if let Err(e) = backup::daily(&conn, &backup_dir) {
                // Un fallo en la copia no debe impedir trabajar.
                eprintln!("No se pudo hacer la copia de seguridad diaria: {e}");
            }

            let attachments_dir = data_dir.join("adjuntos");
            app.manage(AppState {
                db: Mutex::new(conn),
                ticket_photos_dir: attachments_dir.join("tickets"),
                expense_photos_dir: attachments_dir.join("gastos"),
                data_dir,
                backup_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::get_dashboard,
            commands::list_vehicles,
            commands::create_vehicle,
            commands::update_vehicle,
            commands::set_vehicle_active,
            commands::daily_readings,
            commands::save_daily_readings,
            commands::vehicle_readings,
            commands::delete_reading,
            commands::list_employees,
            commands::create_employee,
            commands::update_employee,
            commands::set_employee_active,
            commands::list_fuel_tickets,
            commands::create_fuel_ticket,
            commands::update_fuel_ticket,
            commands::delete_fuel_ticket,
            commands::set_ticket_photo,
            commands::get_ticket_photo,
            commands::delete_ticket_photo,
            commands::fuel_summary,
            commands::cash_balances,
            commands::employee_ledger,
            commands::create_cash_movement,
            commands::delete_cash_movement,
            commands::list_expenses,
            commands::create_expense,
            commands::update_expense,
            commands::delete_expense,
            commands::set_expense_photo,
            commands::get_expense_photo,
            commands::delete_expense_photo,
            commands::payroll_sheet,
            commands::save_payroll,
            commands::list_teams,
            commands::team_of_vehicle,
            commands::create_team,
            commands::update_team,
            commands::end_team,
            commands::delete_team,
            commands::list_absences,
            commands::create_absence,
            commands::update_absence,
            commands::delete_absence,
            commands::vacation_summary,
            commands::get_analytics,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación");
}
