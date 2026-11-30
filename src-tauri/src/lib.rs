mod absences;
mod analytics;
mod attachments;
mod backup;
mod bindings;
mod commands;
mod dashboard;
mod db;
mod documents;
mod employees;
mod error;
mod expenses;
mod exports;
mod fuel;
mod imports;
mod odometer;
mod seed;
mod settings;
mod teams;
mod trash;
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
    /// Archivo de documentos (permisos, pólizas, contratos…).
    pub documents_dir: PathBuf,
    /// Abierta con `--demo`: datos inventados.
    pub demo: bool,
}

pub fn run() {
    tauri::Builder::default()
        // Si ya está abierta, un segundo doble clic trae la ventana al frente en lugar de
        // abrir otra copia que compita por la base de datos.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // %APPDATA%\es.gestiontransportes.app en Windows. GESTION_DATA_DIR permite usar otra
            // carpeta (pruebas automáticas) sin tocar los datos reales.
            let base_dir = match std::env::var_os("GESTION_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            // Modo demostración (`--demo`): datos inventados en una carpeta aparte.
            let demo = std::env::args().any(|a| a == "--demo")
                || std::env::var_os("GESTION_DEMO").is_some();
            let data_dir = if demo { base_dir.join("demo") } else { base_dir };
            std::fs::create_dir_all(&data_dir)?;
            let backup_dir = data_dir.join("copias");

            let conn = db::open(&data_dir.join("datos.sqlite"), &backup_dir)?;
            if demo {
                seed::seed_if_empty(&conn)?;
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_title("Gestión Transportes — DEMOSTRACIÓN");
                }
            }
            // Un fallo en la copia no impide trabajar, pero queda anotado y se avisa en Inicio.
            backup::daily_and_record(&conn, &backup_dir);

            let attachments_dir = data_dir.join("adjuntos");
            let ticket_photos_dir = attachments_dir.join("tickets");
            let expense_photos_dir = attachments_dir.join("gastos");
            let documents_dir = attachments_dir.join("documentos");
            // Lo que lleva más de 90 días en la papelera se elimina del todo, con sus archivos.
            if let Err(e) = trash::purge(
                &conn,
                trash::KEEP_DAYS,
                &[
                    ("fuel_tickets", &ticket_photos_dir),
                    ("expenses", &expense_photos_dir),
                    ("documents", &documents_dir),
                ],
            ) {
                eprintln!("No se pudo vaciar la papelera antigua: {e}");
            }
            app.manage(AppState {
                db: Mutex::new(conn),
                ticket_photos_dir,
                expense_photos_dir,
                documents_dir,
                data_dir,
                backup_dir,
                demo,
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
            commands::list_trash,
            commands::restore_from_trash,
            commands::backup_status,
            commands::export_backup,
            commands::restore_backup_file,
            commands::restore_local_copy,
            commands::list_documents,
            commands::create_document,
            commands::update_document,
            commands::delete_document,
            commands::document_path,
            commands::export_excel,
            commands::gestoria_package,
            commands::import_template,
            commands::import_preview,
            commands::import_commit,
            commands::get_analytics,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación");
}
