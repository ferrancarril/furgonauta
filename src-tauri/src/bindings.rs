//! Tipos de TypeScript generados desde los structs de Rust (ts-rs) en `src/bindings.ts`.
//! Se regenera al pasar los tests (`cargo test` o `npm run bindings`): si cambia un struct,
//! el frontend deja de compilar hasta que se adapta, en lugar de fallar en tiempo de ejecución.

#[cfg(test)]
mod tests {
    use std::path::Path;

    use ts_rs::TS;

    use crate::absences::{Absence, AbsenceInput, VacationSummary};
    use crate::analytics::{Analytics, CategoryStat, EmployeeStat, MonthStat, VehicleStat};
    use crate::attachments::Photo;
    use crate::backup::{BackupStatus, ExportResult, LocalCopy};
    use crate::documents::{Document, DocumentInput};
    use crate::exports::GestoriaPackage;
    use crate::imports::{ImportPreview, ImportResult, PreviewRow};
    use crate::commands::AppInfo;
    use crate::dashboard::{Alert, Dashboard, VehicleKm};
    use crate::employees::{Employee, EmployeeInput, EmployeeListItem, PayrollEntry, PayrollRow};
    use crate::expenses::{Expense, ExpenseInput};
    use crate::fuel::{
        CashBalance, CashHandoutInput, CashMovementInput, FuelSummary, HandoutPerson, HandoutPlan, LedgerEntry, Ticket,
        TicketInput, VehicleFuel,
    };
    use crate::odometer::{DailyRow, Reading, ReadingEntry};
    use crate::teams::{Team, TeamInput};
    use crate::special_jobs::{JobPerson, JobVehicle, JobVehicleInput, SpecialJob, SpecialJobInput};
    use crate::calendar::{DayCount, Holiday, HolidayInput, HolidayPlace, HolidayProposal, ProposedHoliday, WorkSettings};
    use crate::trash::TrashItem;
    use crate::settings::TutorialState;
    use crate::coverage::{Coverage, DayPlan, FreePerson, Gap, Parked, Seat, VehicleDay};
    use crate::invoices::{
        Client, ClientInput, Invoice, InvoiceInput, InvoiceLine, InvoicePdf, InvoiceTemplate, Issuer, IssuerInput, Party,
        TemplateInput, Totals,
    };
    use crate::vehicles::{Vehicle, VehicleInput, VehicleListItem};

    macro_rules! decls {
        ($($t:ty),* $(,)?) => { vec![$(<$t as TS>::decl()),*] };
    }

    #[test]
    fn export_typescript_bindings() {
        let decls = decls![
            AppInfo, Dashboard, Alert, VehicleKm,
            VehicleInput, Vehicle, VehicleListItem, DailyRow, ReadingEntry, Reading,
            EmployeeInput, Employee, EmployeeListItem, PayrollRow, PayrollEntry,
            TicketInput, Ticket, Photo, CashMovementInput, CashBalance, LedgerEntry, VehicleFuel, FuelSummary,
            CashHandoutInput, HandoutPerson, HandoutPlan,
            InvoiceLine, Totals, IssuerInput, Issuer, ClientInput, Client, TemplateInput, InvoiceTemplate, Party,
            InvoiceInput, Invoice, InvoicePdf,
            TutorialState,
            FreePerson,
            Gap,
            Parked,
            Coverage,
            Seat,
            VehicleDay,
            DayPlan,
            ExpenseInput, Expense, TeamInput, Team, AbsenceInput, Absence, VacationSummary,
            MonthStat, VehicleStat, CategoryStat, EmployeeStat, Analytics, TrashItem,
            BackupStatus, LocalCopy, ExportResult,
            GestoriaPackage, ImportPreview, PreviewRow, ImportResult,
            Document, DocumentInput,
            JobVehicleInput, SpecialJobInput, JobVehicle, JobPerson, SpecialJob,
            Holiday, HolidayInput, WorkSettings, DayCount, HolidayPlace, HolidayProposal, ProposedHoliday,
        ];
        // Los enteros de Rust (i64) caben de sobra en un number de JavaScript para estos datos.
        let body = decls
            .iter()
            .map(|d| format!("export {}", d.replace("bigint", "number")))
            .collect::<Vec<_>>()
            .join("\n\n");
        let out = format!(
            "// Generado por src-tauri/src/bindings.rs (ts-rs) al pasar los tests. No editar a mano.\n\n{body}\n"
        );
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/bindings.ts");
        if std::fs::read_to_string(&path).ok().as_deref() != Some(out.as_str()) {
            std::fs::write(&path, out).expect("no se pudo escribir src/bindings.ts");
        }
    }
}
