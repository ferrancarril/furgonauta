mod absences;
mod analytics;
mod attachments;
mod backup;
mod bindings;
mod calendar;
mod commands;
mod coverage;
mod dashboard;
mod db;
mod documents;
mod employees;
mod error;
mod expenses;
mod exports;
mod fuel;
mod imports;
mod invoice_pdf;
mod invoices;
mod odometer;
mod pdf;
mod seed;
mod settings;
mod special_jobs;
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

/// Carpeta de datos de cuando la app se llamaba «Gestión Transportes».
const LEGACY_DIR_NAME: &str = "es.gestiontransportes.app";

/// Si existe la carpeta de datos del nombre antiguo y todavía no la del nuevo, la renombra para
/// que al actualizar no se abra la app vacía. Si no puede, la deja como está y lo anota.
fn adopt_legacy_data_dir(dir: &std::path::Path) {
    let Some(legacy) = dir.parent().map(|p| p.join(LEGACY_DIR_NAME)) else { return };
    if dir.exists() || !legacy.is_dir() {
        return;
    }
    if let Err(e) = std::fs::rename(&legacy, dir) {
        eprintln!("No se pudo mover {} a {}: {e}", legacy.display(), dir.display());
    }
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // %APPDATA%\es.furgonauta en Windows. FURGONAUTA_DATA_DIR permite usar otra carpeta
            // (pruebas automáticas) sin tocar los datos reales.
            let base_dir = match std::env::var_os("FURGONAUTA_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => {
                    let dir = app.path().app_data_dir()?;
                    adopt_legacy_data_dir(&dir);
                    dir
                }
            };
            // Modo demostración (`--demo`): datos inventados en una carpeta aparte.
            let demo = std::env::args().any(|a| a == "--demo")
                || std::env::var_os("FURGONAUTA_DEMO").is_some();
            let data_dir = if demo { base_dir.join("demo") } else { base_dir };
            std::fs::create_dir_all(&data_dir)?;
            let backup_dir = data_dir.join("copias");

            let conn = db::open(&data_dir.join("datos.sqlite"), &backup_dir)?;
            if demo {
                seed::seed_if_empty(&conn)?;
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_title("Furgonauta — DEMOSTRACIÓN");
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
            commands::previous_work_day,
            commands::team_coverage,
            commands::team_plan,
            commands::save_daily_readings,
            commands::vehicle_readings,
            commands::delete_reading,
            commands::reset_odometer,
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
            commands::cash_handout_plan,
            commands::give_cash,
            commands::delete_cash_movements,
            commands::list_invoice_issuers,
            commands::create_invoice_issuer,
            commands::update_invoice_issuer,
            commands::set_invoice_issuer_active,
            commands::list_invoice_clients,
            commands::create_invoice_client,
            commands::update_invoice_client,
            commands::set_invoice_client_active,
            commands::list_invoice_templates,
            commands::create_invoice_template,
            commands::update_invoice_template,
            commands::delete_invoice_template,
            commands::list_invoices,
            commands::create_invoice,
            commands::update_invoice,
            commands::delete_invoice,
            commands::issue_invoice,
            commands::rectify_invoice,
            commands::set_invoice_paid,
            commands::invoice_from_template,
            commands::invoice_pdf,
            commands::save_invoice_pdf,
            commands::tutorial_state,
            commands::set_tutorial_seen,
            commands::mark_tutorial_done,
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
            commands::list_special_jobs,
            commands::create_special_job,
            commands::update_special_job,
            commands::delete_special_job,
            commands::list_holidays,
            commands::save_holiday,
            commands::delete_holiday,
            commands::holiday_places,
            commands::propose_holidays,
            commands::add_holidays,
            commands::work_settings,
            commands::set_vacation_counting,
            commands::count_absence_days,
            commands::suggest_absence_end,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adopts_the_data_folder_of_the_old_name() {
        let root = std::env::temp_dir().join(format!("furgonauta-legacy-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let legacy = root.join(LEGACY_DIR_NAME);
        std::fs::create_dir_all(legacy.join("copias")).unwrap();
        std::fs::write(legacy.join("datos.sqlite"), "datos").unwrap();
        let new_dir = root.join("es.furgonauta");

        adopt_legacy_data_dir(&new_dir);
        assert_eq!(std::fs::read_to_string(new_dir.join("datos.sqlite")).unwrap(), "datos");
        assert!(new_dir.join("copias").is_dir() && !legacy.exists());

        // Si la carpeta nueva ya existe no se toca nada, aunque reaparezca una antigua.
        std::fs::create_dir_all(&legacy).unwrap();
        adopt_legacy_data_dir(&new_dir);
        assert!(legacy.exists() && new_dir.join("datos.sqlite").exists());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
