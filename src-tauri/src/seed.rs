//! Datos de demostración (modo `--demo`): flota, plantilla y unos meses de actividad inventados.
//! Usa las mismas funciones que la app, así que la demo se comporta igual que los datos reales.

use chrono::{Datelike, Duration, Months, NaiveDate};
use rusqlite::{params, Connection};

use crate::absences::{self, AbsenceInput};
use crate::employees::{self, EmployeeInput, PayrollEntry};
use crate::error::AppResult;
use crate::expenses::{self, ExpenseInput};
use crate::fuel::{self, CashMovementInput, TicketInput};
use crate::teams::{self, TeamInput};
use crate::util::{today, DATE_FMT};
use crate::vehicles::{self, VehicleInput};

const DAYS: i64 = 210;

/// Generador pseudoaleatorio con semilla: la demo es igual cada vez.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (self.0 >> 11) as f64 / (1u64 << 53) as f64
    }
}

fn iso(d: NaiveDate) -> String {
    d.format(DATE_FMT).to_string()
}

/// Rellena una base de datos vacía. No hace nada si ya hay vehículos.
pub fn seed_if_empty(conn: &Connection) -> AppResult<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM vehicles", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }
    let now = today();
    let rel = |days: i64| Some(iso(now + Duration::days(days)));
    let start = now - Duration::days(DAYS);
    let mut rng = Rng(20261130);

    // --- Vehículos ---------------------------------------------------------------------
    let base = |plate: &str, brand: &str, model: &str| VehicleInput {
        plate: plate.into(),
        brand: Some(brand.into()),
        model: Some(model.into()),
        kind: "camion".into(),
        fuel_type: "diesel".into(),
        vin: None,
        mma_kg: Some(3500),
        purchase_date: None,
        purchase_price_cents: None,
        ownership: "renting".into(),
        monthly_cost_cents: None,
        registration_date: None,
        contract_start: None,
        contract_end: None,
        contract_km_per_year: None,
        itv_due: None,
        insurance_company: Some("Mapfre".into()),
        insurance_due: rel(160),
        insurance_annual_cents: None,
        has_tachograph: false,
        tachograph_due: None,
        notes: None,
        costs_from: None,
    };
    let fleet: Vec<(VehicleInput, i64, f64)> = vec![
        (
            VehicleInput {
                monthly_cost_cents: Some(89_000),
                registration_date: Some("2022-04-12".into()),
                contract_start: Some("2022-04-12".into()),
                contract_end: Some("2027-04-12".into()),
                contract_km_per_year: Some(40_000),
                itv_due: rel(12),
                insurance_annual_cents: Some(145_000),
                ..base("4821LKM", "Iveco", "Daily 35S16")
            },
            148_200,
            165.0,
        ),
        (
            VehicleInput {
                kind: "furgoneta".into(),
                monthly_cost_cents: Some(76_000),
                registration_date: Some("2023-09-01".into()),
                contract_start: Some("2023-09-01".into()),
                contract_end: rel(25),
                contract_km_per_year: Some(35_000),
                itv_due: rel(300),
                insurance_annual_cents: Some(120_000),
                ..base("7390MBN", "Mercedes-Benz", "Sprinter 316")
            },
            82_300,
            120.0,
        ),
        (
            VehicleInput {
                ownership: "leasing".into(),
                monthly_cost_cents: Some(64_000),
                registration_date: Some("2021-02-20".into()),
                contract_start: Some("2021-02-20".into()),
                itv_due: rel(-4),
                insurance_annual_cents: Some(110_000),
                ..base("2215KZP", "Renault", "Master")
            },
            201_400,
            140.0,
        ),
        (
            VehicleInput {
                ownership: "propio".into(),
                mma_kg: Some(7490),
                registration_date: Some("2018-06-15".into()),
                purchase_date: Some("2018-06-15".into()),
                purchase_price_cents: Some(5_400_000),
                itv_due: rel(90),
                has_tachograph: true,
                tachograph_due: rel(20),
                insurance_annual_cents: Some(210_000),
                ..base("9034LTR", "Iveco", "Eurocargo 75E")
            },
            312_000,
            110.0,
        ),
        (
            VehicleInput {
                kind: "furgoneta".into(),
                monthly_cost_cents: Some(69_000),
                registration_date: Some("2024-01-10".into()),
                contract_start: Some("2024-01-10".into()),
                contract_end: Some("2028-01-10".into()),
                contract_km_per_year: Some(30_000),
                insurance_annual_cents: Some(115_000),
                ..base("5567MGH", "Ford", "Transit")
            },
            41_000,
            95.0,
        ),
        (
            VehicleInput {
                kind: "furgoneta".into(),
                ownership: "propio".into(),
                registration_date: Some("2020-11-03".into()),
                purchase_date: Some("2023-03-01".into()),
                purchase_price_cents: Some(2_850_000),
                monthly_cost_cents: Some(52_000),
                contract_start: Some("2023-04-01".into()),
                contract_end: Some("2027-03-01".into()),
                itv_due: rel(200),
                insurance_annual_cents: Some(98_000),
                ..base("1188LDS", "Volkswagen", "Crafter")
            },
            176_500,
            130.0,
        ),
    ];

    // Las altas abren sus propias transacciones; solo se agrupan las inserciones masivas.
    let tx = conn;
    let mut vehicle_ids = Vec::new();
    for (input, start_km, per_day) in fleet {
        let v = vehicles::create(tx, input, None)?;
        // Que la demo cuente costes desde el principio del histórico.
        tx.execute(
            "UPDATE vehicles SET created_at = ?1 WHERE id = ?2",
            params![format!("{} 09:00:00", iso(start)), v.id],
        )?;
        let readings = crate::util::Atomic::begin(conn)?;
        let mut km = start_km;
        let mut day = start;
        while day < now {
            if day.weekday().num_days_from_monday() != 6 {
                km += (per_day * (0.7 + rng.next() * 0.6)).round() as i64;
                readings.execute(
                    "INSERT INTO odometer_readings (vehicle_id, reading_date, km) VALUES (?1, ?2, ?3)",
                    params![v.id, iso(day), km],
                )?;
            }
            day += Duration::days(1);
        }
        readings.commit()?;
        vehicle_ids.push(v.id);
    }

    // --- Plantilla -----------------------------------------------------------------------
    let staff = [
        ("Antonio Ruiz", "conductor", 265_000),
        ("Manuel López", "conductor", 258_000),
        ("David Fernández", "conductor", 262_000),
        ("Javier Moreno", "conductor", 255_000),
        ("Sergio Martín", "conductor", 251_000),
        ("Pablo Jiménez", "conductor", 249_000),
        ("Iván Romero", "ayudante", 215_000),
        ("Raúl Navarro", "ayudante", 212_000),
        ("Óscar Gil", "ayudante", 210_000),
        ("Rubén Serrano", "ayudante", 208_000),
        ("Adrián Molina", "ayudante", 206_000),
        ("Carmen Ortega", "oficina", 230_000),
    ];
    let mut employee_ids = Vec::new();
    for (i, (name, role, cost)) in staff.iter().enumerate() {
        let driver = *role == "conductor";
        let e = employees::create(
            tx,
            EmployeeInput {
                name: (*name).into(),
                dni: None,
                phone: Some(format!("6{:08}", 10_000_000 + i * 1_234_567)),
                notes: None,
                role: (*role).into(),
                contract_type: Some(if i == 10 { "temporal" } else { "indefinido" }.into()),
                hire_date: Some(iso(now - Duration::days(400 + i as i64 * 90))),
                contract_end: if i == 10 { rel(45) } else { None },
                monthly_cost_cents: Some(*cost),
                vacation_days_per_year: 30,
                license_types: Some(if driver { "B, C" } else { "B" }.into()),
                license_expiry: driver.then(|| iso(now + Duration::days(300 + i as i64 * 40))),
                professional_driver: driver,
                // Algunos ayudantes trabajan también los sábados.
                work_days: if matches!(i, 7 | 8) { "123456" } else { crate::calendar::DEFAULT_WORK_DAYS }.into(),
                vacation_counting: None,
                // El convenio de ejemplo da 2 días de asuntos propios al año.
                personal_days_per_year: 2,
                cap_expiry: driver.then(|| if i == 1 { rel(18) } else { rel(500 + i as i64 * 30) }).flatten(),
                tachograph_card_expiry: driver
                    .then(|| if i == 3 { rel(-2) } else { rel(200 + i as i64 * 50) })
                    .flatten(),
                costs_from: None,
            },
        )?;
        employee_ids.push(e.id);
    }

    // --- Equipos: conductor + ayudante por vehículo ---------------------------------------
    for (i, vid) in vehicle_ids.iter().enumerate() {
        teams::create(
            tx,
            TeamInput {
                vehicle_id: *vid,
                driver_id: employee_ids[i],
                helper_id: (i < 5).then(|| employee_ids[6 + i]),
                start_date: iso(start),
                end_date: None,
                notes: None,
                kind: None,
            },
        )?;
    }

    // --- Ausencias -------------------------------------------------------------------------
    for (who, kind, reason, from, to, notes) in [
        (1, "vacaciones", None, -120, -106, None),
        (4, "vacaciones", None, -75, -61, None),
        (7, "baja", Some("Enfermedad común"), -2, 4, Some("Lumbalgia")),
        (2, "vacaciones", None, 3, 10, None),
        (9, "permiso", Some("Traslado de domicilio"), -30, -30, None),
        (5, "permiso", Some("Fallecimiento de un familiar"), -50, -49, Some("Abuela")),
        (3, "asuntos_propios", None, 20, 20, None),
    ] {
        absences::create(
            tx,
            AbsenceInput {
                employee_id: employee_ids[who],
                kind: kind.into(),
                reason: reason.map(String::from),
                start_date: rel(from).unwrap(),
                end_date: rel(to).unwrap(),
                notes: notes.map(String::from),
            },
        )?;
    }

    // --- Una sustitución: mientras David está de vacaciones, Pablo lleva su furgoneta ---------
    teams::create(
        tx,
        TeamInput {
            vehicle_id: vehicle_ids[2],
            driver_id: employee_ids[5],
            helper_id: Some(employee_ids[8]),
            start_date: rel(3).unwrap(),
            end_date: rel(10),
            notes: Some("Vacaciones de David".into()),
            kind: Some(teams::SUBSTITUTION.into()),
        },
    )?;

    // --- Calendario laboral: festivos habituales de Sevilla este año y el siguiente, y uno de empresa
    for year in [now.year(), now.year() + 1] {
        let usual = crate::calendar::propose_holidays(tx, "sevilla", year)?.days;
        let mut days: Vec<_> = usual
            .into_iter()
            .map(|p| crate::calendar::HolidayInput { holiday_date: p.holiday_date, name: p.name, scope: p.scope })
            .collect();
        days.push(crate::calendar::HolidayInput {
            holiday_date: format!("{year}-12-24"),
            name: "Nochebuena (la da la empresa)".into(),
            scope: "empresa".into(),
        });
        crate::calendar::add_holidays(tx, "sevilla", days)?;
    }

    // --- Un trabajo especial: dos equipos juntos en una mudanza grande ------------------------
    crate::special_jobs::create(
        tx,
        crate::special_jobs::SpecialJobInput {
            name: "Mudanza de oficinas".into(),
            start_date: rel(14).unwrap(),
            end_date: rel(15).unwrap(),
            vehicles: vec![
                crate::special_jobs::JobVehicleInput { vehicle_id: vehicle_ids[0], driver_id: Some(employee_ids[0]) },
                crate::special_jobs::JobVehicleInput { vehicle_id: vehicle_ids[1], driver_id: Some(employee_ids[1]) },
            ],
            people: vec![employee_ids[6], employee_ids[7]],
            notes: Some("Cliente: oficinas del polígono, 3.ª planta".into()),
        },
    )?;

    // --- Facturas: el jefe como autónomo y su sociedad facturan cada mes a un cliente ---------
    {
        use crate::invoices::{self as inv, ClientInput, InvoiceLine, IssuerInput, TemplateInput};
        let issuer = |name: &str, tax_id: &str, irpf_bp: i64, series: &str, color: &str, iban: &str, footer: Option<&str>| IssuerInput {
            name: name.into(),
            tax_id: Some(tax_id.into()),
            address: Some("Polígono Industrial El Pino, nave 12\n41016 Sevilla".into()),
            phone: Some("600 000 000".into()),
            email: None,
            iban: Some(iban.into()),
            series: series.into(),
            next_number: 7,
            rect_series: format!("R{series}"),
            next_rect_number: 1,
            vat_bp: 2100,
            irpf_bp,
            color: color.into(),
            footer: footer.map(String::from),
        };
        let me = inv::create_issuer(tx, issuer("Luis Ejemplo Pérez", "12345678Z", 100, "", "azul", "ES00 0000 0000 0000 0000 0001", None))?;
        let company = inv::create_issuer(
            tx,
            issuer(
                "Transportes Demo S.L.U.",
                "B00000000",
                0,
                "A-",
                "verde",
                "ES00 0000 0000 0000 0000 0002",
                Some("Inscrita en el Registro Mercantil de Sevilla. Datos inventados para la demostración."),
            ),
        )?;
        let client = inv::create_client(
            tx,
            ClientInput {
                name: "Grandes Almacenes Demo S.A.".into(),
                tax_id: Some("A00000000".into()),
                address: Some("Avenida del Ejemplo 1\n41001 Sevilla".into()),
                email: Some("proveedores@ejemplo.invalid".into()),
                notes: None,
            },
        )?;
        inv::create_client(
            tx,
            ClientInput {
                name: "Muebles del Sur S.L.".into(),
                tax_id: Some("B11111111".into()),
                address: Some("Calle Inventada 5\n41700 Dos Hermanas".into()),
                email: None,
                notes: None,
            },
        )?;
        let template = |name: &str, issuer_id: i64, concept: &str, cents: i64, irpf_bp: i64| TemplateInput {
            name: name.into(),
            issuer_id,
            client_id: Some(client.id),
            lines: vec![InvoiceLine { description: concept.into(), quantity_centis: 100, unit_price_cents: cents }],
            vat_bp: 2100,
            irpf_bp,
            notes: None,
        };
        let t_me = inv::create_template(
            tx,
            template("Mensual · Luis → Grandes Almacenes", me.id, "Servicios de transporte y montaje de {mes}", 355_000, 100),
        )?;
        let t_company = inv::create_template(
            tx,
            template("Mensual · S.L.U. → Grandes Almacenes", company.id, "Repartos de muebles y electrodomésticos de {mes}", 8_526_640, 0),
        )?;
        // Las tres últimas facturas de cada mes, emitidas; la última, sin cobrar.
        let first_of_month = now.with_day(1).expect("día 1");
        for back in (1..=3).rev() {
            let month_end = first_of_month - Months::new(back - 1) - Duration::days(1);
            for t in [&t_me, &t_company] {
                let f = inv::invoice_from_template(tx, t.id, Some(iso(month_end)))?;
                let f = inv::issue_invoice(tx, f.id)?;
                if back > 1 {
                    inv::set_paid(tx, f.id, Some(iso(month_end + Duration::days(20))))?;
                }
            }
        }
    }

    // --- Combustible: 50 € en mano, ticket y devolución del cambio --------------------------
    let bulk = crate::util::Atomic::begin(conn)?;
    let stations = ["Repsol Getafe", "Cepsa Leganés", "BP Fuenlabrada", "Galp Alcorcón"];
    let mut d = DAYS - 5;
    while d >= 1 {
        let date = iso(now - Duration::days(d));
        for (i, vid) in vehicle_ids.iter().enumerate() {
            if (d + i as i64) % 2 != 0 {
                continue;
            }
            let who = employee_ids[i];
            let cash = |kind: &str, amount: i64| CashMovementInput {
                employee_id: who,
                movement_date: date.clone(),
                kind: kind.into(),
                amount_cents: amount,
                notes: None,
            };
            fuel::create_cash_movement(&bulk, cash("entrega", 5_000))?;
            let factor = if i == 2 { 1.25 } else { 1.0 };
            let liters = ((2_700.0 + rng.next() * 600.0) * factor).round() as i64;
            let price = 142 + (rng.next() * 8.0).round() as i64 + (DAYS - d) / 40;
            let amount = (liters * price / 100).min(5_000);
            let invoiced = d % 7 != 0;
            fuel::create_ticket(
                &bulk,
                TicketInput {
                    ticket_date: date.clone(),
                    vehicle_id: *vid,
                    employee_id: Some(who),
                    payment: "efectivo".into(),
                    amount_cents: amount,
                    liters_centis: Some(liters),
                    station: Some(stations[((d + i as i64) % 4) as usize].into()),
                    invoice_number: invoiced.then(|| format!("F{}", 2_026_000 + d * 10 + i as i64)),
                    with_invoice: invoiced,
                    notes: None,
                },
            )?;
            if d > 6 && amount < 5_000 {
                fuel::create_cash_movement(&bulk, cash("devolucion", 5_000 - amount))?;
            }
        }
        d -= 3;
    }

    // --- Gastos ------------------------------------------------------------------------------
    let expense = |days_ago: i64, category: &str, amount: i64, vehicle: Option<usize>, description: &str, supplier: Option<&str>, employee: Option<usize>| {
        expenses::create(
            &bulk,
            ExpenseInput {
                expense_date: iso(now - Duration::days(days_ago)),
                category: category.into(),
                vehicle_id: vehicle.map(|i| vehicle_ids[i]),
                employee_id: employee.map(|i| employee_ids[i]),
                amount_cents: amount,
                description: Some(description.into()),
                supplier: supplier.map(String::from),
                invoice_number: supplier.map(|_| format!("A-{}", 1000 + days_ago)),
                with_invoice: supplier.is_some(),
                notes: None,
                paid_with_cash: false,
            },
        )
        .map(|_| ())
    };
    for m in 0..7 {
        let b = m * 30 + 5;
        expense(b, "gestoria", 18_000, None, "Cuota mensual gestoría", Some("Asesoría Pérez"), None)?;
        expense(b + 2, "telefonia", 9_500, None, "Móviles de empresa", Some("Movistar"), None)?;
        expense(b + 8, "peajes", 3_000 + (rng.next() * 4_000.0) as i64, Some((m % 6) as usize), "Peajes del mes", Some("Vía-T"), None)?;
        expense(b + 12, "lavado", 2_500, Some(((m + 2) % 6) as usize), "Lavado completo", Some("Lavacar Getafe"), None)?;
    }
    expense(20, "reparacion", 148_000, Some(2), "Embrague", Some("Talleres Martín"), None)?;
    expense(95, "reparacion", 62_000, Some(2), "Alternador", Some("Talleres Martín"), None)?;
    expense(140, "neumaticos", 84_000, Some(3), "4 neumáticos traseros", Some("Neumáticos Sur"), None)?;
    expense(60, "mantenimiento", 32_000, Some(0), "Revisión 150.000 km", Some("Iveco Getafe"), None)?;
    expense(33, "mantenimiento", 27_000, Some(4), "Cambio de aceite y filtros", Some("Ford Leganés"), None)?;
    expense(75, "itv", 9_500, Some(1), "ITV anual", Some("ITV Leganés"), None)?;
    expense(15, "multas", 20_000, Some(1), "Exceso de velocidad M-40", None, Some(1))?;
    expense(110, "multas", 10_000, Some(5), "Estacionamiento", None, Some(5))?;
    expense(48, "multas", 20_000, Some(1), "Exceso de velocidad A-4", None, Some(1))?;
    expense(10, "material", 15_600, None, "Mantas y cinchas", Some("Bricomart"), None)?;
    expense(12, "alquiler_vehiculos", 42_000, None, "Furgoneta de sustitución (3 días)", Some("Alquileres Sur"), None)?;
    expense(26, "danos", 18_000, None, "Reclamación: mesa rayada en una entrega", None, Some(3))?;
    // Una multa anulada tras recurso: devolución (importe negativo).
    expense(40, "multas", -10_000, Some(5), "Multa anulada tras recurso", None, Some(5))?;
    // Parking pagado por un trabajador con el efectivo que se le dio.
    expenses::create(
        &bulk,
        ExpenseInput {
            expense_date: iso(now - Duration::days(4)),
            category: "parking".into(),
            vehicle_id: Some(vehicle_ids[0]),
            employee_id: Some(employee_ids[0]),
            amount_cents: 650,
            description: Some("Parking en el centro para una entrega".into()),
            supplier: None,
            invoice_number: None,
            with_invoice: false,
            notes: None,
            paid_with_cash: true,
        },
    )?;
    // Combustible que pagó el jefe de su bolsillo (sin trabajador).
    fuel::create_ticket(
        &bulk,
        TicketInput {
            ticket_date: iso(now - Duration::days(9)),
            vehicle_id: vehicle_ids[1],
            employee_id: None,
            payment: "otro".into(),
            amount_cents: 6_000,
            liters_centis: Some(4_100),
            station: Some("Cepsa Pinto".into()),
            invoice_number: None,
            with_invoice: false,
            notes: Some("Lo pagué yo".into()),
        },
    )?;

    bulk.commit()?;

    // --- Nóminas de los últimos meses (con pagas extra en junio y diciembre) ---------------------
    for back in 1..=6 {
        let month_day = now.checked_sub_months(Months::new(back)).expect("fecha válida");
        let month = month_day.format("%Y-%m").to_string();
        let extra = if month.ends_with("-06") || month.ends_with("-12") { 1.9 } else { 1.0 };
        let entries: Vec<PayrollEntry> = staff
            .iter()
            .zip(&employee_ids)
            .map(|((_, _, cost), id)| PayrollEntry {
                employee_id: *id,
                cost_cents: Some((*cost as f64 * extra * (0.97 + rng.next() * 0.08)).round() as i64),
            })
            .collect();
        employees::save_payroll(tx, &month, &entries)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn demo_data_loads_and_is_not_duplicated() {
        let conn = open_in_memory().unwrap();
        seed_if_empty(&conn).unwrap();
        seed_if_empty(&conn).unwrap();
        let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
        assert_eq!(count("SELECT COUNT(*) FROM vehicles"), 6);
        assert_eq!(count("SELECT COUNT(*) FROM employees"), 12);
        assert!(count("SELECT COUNT(*) FROM fuel_tickets") > 100);
        assert!(count("SELECT COUNT(*) FROM payroll") >= 60);
        // El análisis debe funcionar con los datos de demo.
        let to = today().format("%Y-%m").to_string();
        let from = (today() - Duration::days(150)).format("%Y-%m").to_string();
        let a = crate::analytics::build(&conn, &from, &to).unwrap();
        assert!(a.total_cents > 0 && a.km > 0);
    }
}
