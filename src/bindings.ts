// Generado por src-tauri/src/bindings.rs (ts-rs) al pasar los tests. No editar a mano.

export type AppInfo = { version: string, dataDir: string, backupDir: string, demo: boolean, };

export type Dashboard = { today: string, activeVehicles: number, kmThisMonth: number, 
/**
 * Cuotas mensuales + seguros prorrateados de los vehículos activos.
 */
monthlyFixedCostCents: number, 
/**
 * Vehículos con los km al día: con lectura del último día de trabajo (`readings_due`) o posterior,
 * o parados ese día porque faltaba todo su equipo.
 */
readingsUpToDate: number, 
/**
 * El último día de trabajo antes de hoy: lo que se mira por la mañana es de ese día.
 */
readingsDue: string, fuelThisMonthCents: number, expensesThisMonthCents: number, 
/**
 * Efectivo entregado a trabajadores aún sin justificar con tickets.
 */
cashPendingCents: number, cashPendingPeople: number, activeEmployees: number, 
/**
 * Nombres de quienes faltan hoy (vacaciones, baja…).
 */
absentToday: Array<string>, alerts: Array<Alert>, kmByVehicle: Array<VehicleKm>, };

export type Alert = { 
/**
 * "danger" (vencido / excedido) o "warning" (próximo).
 */
severity: "danger" | "warning", 
/**
 * Matrícula o nombre del trabajador.
 */
subject: string, vehicleId: number | null, employeeId: number | null, message: string, dueDate: string | null, 
/**
 * Días hasta el vencimiento (negativo si ya pasó). Sirve para ordenar.
 */
days: number | null, };

export type VehicleKm = { vehicleId: number, plate: string, km: number, };

export type VehicleInput = { plate: string, brand: string | null, model: string | null, kind: "furgoneta" | "camion" | "otro", fuelType: "diesel" | "gasolina" | "electrico" | "hibrido" | "glp" | "gnc" | "otro", vin: string | null, mmaKg: number | null, purchaseDate: string | null, purchasePriceCents: number | null, ownership: "propio" | "renting" | "leasing", 
/**
 * Cuota de renting/leasing o letra de la financiación si es propio.
 */
monthlyCostCents: number | null, registrationDate: string | null, contractStart: string | null, contractEnd: string | null, contractKmPerYear: number | null, itvDue: string | null, insuranceCompany: string | null, insuranceDue: string | null, insuranceAnnualCents: number | null, 
/**
 * Lleva tacógrafo (camiones de más de 3.500 kg). Si no, no se pide ni se avisa de su revisión.
 */
hasTachograph: boolean, tachographDue: string | null, notes: string | null, 
/**
 * Si cambian la cuota/letra o el seguro, desde qué fecha valen los importes nuevos
 * (por defecto, hoy). Los meses anteriores conservan los importes antiguos.
 */
costsFrom?: string | null, };

export type Vehicle = { id: number, plate: string, brand: string | null, model: string | null, kind: "furgoneta" | "camion" | "otro", fuelType: "diesel" | "gasolina" | "electrico" | "hibrido" | "glp" | "gnc" | "otro", vin: string | null, mmaKg: number | null, purchaseDate: string | null, purchasePriceCents: number | null, ownership: "propio" | "renting" | "leasing", monthlyCostCents: number | null, registrationDate: string | null, contractStart: string | null, contractEnd: string | null, contractKmPerYear: number | null, itvDue: string | null, insuranceCompany: string | null, insuranceDue: string | null, insuranceAnnualCents: number | null, hasTachograph: boolean, tachographDue: string | null, notes: string | null, active: boolean, 
/**
 * Día en que salió de la flota (si está de baja).
 */
deactivatedOn: string | null, createdAt: string, updatedAt: string, };

export type VehicleListItem = { lastKm: number | null, lastReadingDate: string | null, kmThisMonth: number, id: number, plate: string, brand: string | null, model: string | null, kind: "furgoneta" | "camion" | "otro", fuelType: "diesel" | "gasolina" | "electrico" | "hibrido" | "glp" | "gnc" | "otro", vin: string | null, mmaKg: number | null, purchaseDate: string | null, purchasePriceCents: number | null, ownership: "propio" | "renting" | "leasing", monthlyCostCents: number | null, registrationDate: string | null, contractStart: string | null, contractEnd: string | null, contractKmPerYear: number | null, itvDue: string | null, insuranceCompany: string | null, insuranceDue: string | null, insuranceAnnualCents: number | null, hasTachograph: boolean, tachographDue: string | null, notes: string | null, active: boolean, 
/**
 * Día en que salió de la flota (si está de baja).
 */
deactivatedOn: string | null, createdAt: string, updatedAt: string, };

export type DailyRow = { vehicleId: number, plate: string, brand: string | null, model: string | null, km: number | null, previousKm: number | null, previousDate: string | null, nextKm: number | null, nextDate: string | null, 
/**
 * La lectura de ese día es un reinicio del cuentakilómetros.
 */
reset: boolean, };

export type ReadingEntry = { vehicleId: number, 
/**
 * None borra la lectura de ese día si existía.
 */
km: number | null, };

export type Reading = { id: number, readingDate: string, km: number, 
/**
 * Km recorridos desde la lectura anterior (None si es la primera o un reinicio).
 */
delta: number | null, 
/**
 * En esta lectura se cambió o se puso a cero el cuentakilómetros.
 */
reset: boolean, };

export type EmployeeInput = { name: string, dni: string | null, phone: string | null, notes: string | null, role: "conductor" | "ayudante" | "oficina" | "otro", contractType: ("indefinido" | "temporal" | "fijo_discontinuo" | "autonomo" | "otro") | null, hireDate: string | null, contractEnd: string | null, monthlyCostCents: number | null, vacationDaysPerYear: number, licenseTypes: string | null, licenseExpiry: string | null, 
/**
 * Conduce vehículos de más de 3.500 kg: necesita CAP y tarjeta de tacógrafo.
 */
professionalDriver: boolean, capExpiry: string | null, tachographCardExpiry: string | null, 
/**
 * Días de la semana que trabaja (1 = lunes … 7 = domingo), p. ej. "12345" o "123456".
 */
workDays: string, 
/**
 * Cómo se cuentan sus vacaciones: "naturales", "laborables" o None (como la empresa).
 */
vacationCounting: "naturales" | "laborables" | null, 
/**
 * Días de asuntos propios al año que le da el convenio.
 */
personalDaysPerYear: number, 
/**
 * Si cambia el coste mensual, desde qué fecha vale (por defecto, hoy).
 */
costsFrom?: string | null, };

export type Employee = { id: number, name: string, dni: string | null, phone: string | null, notes: string | null, role: "conductor" | "ayudante" | "oficina" | "otro", contractType: ("indefinido" | "temporal" | "fijo_discontinuo" | "autonomo" | "otro") | null, hireDate: string | null, contractEnd: string | null, monthlyCostCents: number | null, vacationDaysPerYear: number, licenseTypes: string | null, licenseExpiry: string | null, professionalDriver: boolean, capExpiry: string | null, tachographCardExpiry: string | null, workDays: string, vacationCounting: "naturales" | "laborables" | null, personalDaysPerYear: number, active: boolean, 
/**
 * Día en que dejó la empresa (si está archivado).
 */
deactivatedOn: string | null, createdAt: string, updatedAt: string, };

export type EmployeeListItem = { 
/**
 * Efectivo entregado pendiente de justificar (negativo: la empresa le debe).
 */
cashBalanceCents: number, 
/**
 * Matrícula del equipo en el que está hoy.
 */
teamPlate: string | null, 
/**
 * Días de vacaciones que le quedan este año (contando las ya planificadas).
 */
vacationDaysLeft: number, 
/**
 * Ausencia de hoy ("vacaciones", "baja"…), si la hay.
 */
absentToday: ("vacaciones" | "asuntos_propios" | "permiso" | "baja" | "nacimiento" | "no_retribuido" | "otro") | null, id: number, name: string, dni: string | null, phone: string | null, notes: string | null, role: "conductor" | "ayudante" | "oficina" | "otro", contractType: ("indefinido" | "temporal" | "fijo_discontinuo" | "autonomo" | "otro") | null, hireDate: string | null, contractEnd: string | null, monthlyCostCents: number | null, vacationDaysPerYear: number, licenseTypes: string | null, licenseExpiry: string | null, professionalDriver: boolean, capExpiry: string | null, tachographCardExpiry: string | null, workDays: string, vacationCounting: "naturales" | "laborables" | null, personalDaysPerYear: number, active: boolean, 
/**
 * Día en que dejó la empresa (si está archivado).
 */
deactivatedOn: string | null, createdAt: string, updatedAt: string, };

export type PayrollRow = { employeeId: number, name: string, role: "conductor" | "ayudante" | "oficina" | "otro", 
/**
 * Coste mensual habitual de la ficha, para comparar o rellenar.
 */
estimateCents: number | null, 
/**
 * Coste apuntado para ese mes.
 */
costCents: number | null, };

export type PayrollEntry = { employeeId: number, 
/**
 * None borra lo apuntado ese mes.
 */
costCents: number | null, };

export type TicketInput = { ticketDate: string, vehicleId: number, employeeId: number | null, payment: "efectivo" | "tarjeta" | "otro", amountCents: number, litersCentis: number | null, station: string | null, invoiceNumber: string | null, withInvoice: boolean, notes: string | null, };

export type Ticket = { id: number, ticketDate: string, vehicleId: number, plate: string, employeeId: number | null, employeeName: string | null, payment: "efectivo" | "tarjeta" | "otro", amountCents: number, litersCentis: number | null, station: string | null, invoiceNumber: string | null, withInvoice: boolean, hasPhoto: boolean, notes: string | null, createdAt: string, };

export type Photo = { mime: string, dataBase64: string, };

export type CashMovementInput = { employeeId: number, movementDate: string, kind: "entrega" | "devolucion", amountCents: number, notes: string | null, };

export type CashBalance = { employeeId: number, name: string, active: boolean, givenCents: number, returnedCents: number, 
/**
 * Tickets y gastos (parking, peajes…) pagados con el efectivo por el trabajador.
 */
spentCents: number, 
/**
 * Pendiente de justificar o devolver. Negativo: la empresa le debe dinero.
 */
balanceCents: number, lastDate: string | null, };

export type LedgerEntry = { date: string, 
/**
 * "entrega", "devolucion", "ticket" (combustible) o "gasto" (otro gasto pagado con el efectivo).
 */
kind: "entrega" | "devolucion" | "ticket" | "gasto", description: string, 
/**
 * Efecto sobre el saldo: + entrega, − ticket, − gasto, − devolución.
 */
amountCents: number, 
/**
 * Saldo después de este apunte.
 */
balanceCents: number, movementId: number | null, ticketId: number | null, expenseId: number | null, };

export type VehicleFuel = { vehicleId: number, plate: string, tickets: number, amountCents: number, litersCentis: number, km: number, litersPer100km: number | null, centsPerKm: number | null, };

export type FuelSummary = { tickets: number, totalCents: number, cashCents: number, cardCents: number, 
/**
 * Pagado por el jefe u otro medio.
 */
otherCents: number, litersCentis: number, 
/**
 * Precio medio, solo con los tickets que llevan litros.
 */
avgCentsPerLiter: number | null, withoutInvoice: number, byVehicle: Array<VehicleFuel>, };

export type CashHandoutInput = { employeeIds: Array<number>, movementDate: string, amountCents: number, notes: string | null, };

export type HandoutPerson = { employeeId: number, name: string, role: "conductor" | "ayudante" | "oficina" | "otro", 
/**
 * Dónde trabaja ese día: matrícula del equipo o «nombre» del trabajo especial.
 */
workingIn: string | null, 
/**
 * Tipo de ausencia si ese día no viene (vacaciones, baja…).
 */
absent: string | null, 
/**
 * Ese día no le toca trabajar (festivo o día libre).
 */
dayOff: boolean, 
/**
 * Lo que ya se le ha entregado ese mismo día.
 */
givenCents: number, 
/**
 * Lo que tiene pendiente de justificar ahora mismo.
 */
balanceCents: number, 
/**
 * Se marca de entrada: le dieron la última vez (o conduce ese día, si nunca se ha dado) y
 * ese día trabaja, no está ausente y todavía no ha recibido nada.
 */
suggested: boolean, };

export type HandoutPlan = { date: string, 
/**
 * El importe de la última entrega, para no tener que escribirlo cada día.
 */
amountCents: number, 
/**
 * Día de la última entrega anterior (de ahí salen los marcados).
 */
lastDate: string | null, people: Array<HandoutPerson>, };

export type InvoiceLine = { description: string, 
/**
 * Cantidad en centésimas (100 = 1).
 */
quantityCentis: number, unitPriceCents: number, };

export type Totals = { baseCents: number, vatCents: number, 
/**
 * Retención de IRPF (se resta del total).
 */
irpfCents: number, totalCents: number, };

export type IssuerInput = { name: string, taxId: string | null, address: string | null, phone: string | null, email: string | null, iban: string | null, series: string, nextNumber: number, rectSeries: string, nextRectNumber: number, vatBp: number, irpfBp: number, color: "azul" | "verde" | "granate" | "naranja" | "gris" | "morado", footer: string | null, };

export type Issuer = { id: number, name: string, taxId: string | null, address: string | null, phone: string | null, email: string | null, iban: string | null, series: string, nextNumber: number, rectSeries: string, nextRectNumber: number, vatBp: number, irpfBp: number, color: "azul" | "verde" | "granate" | "naranja" | "gris" | "morado", footer: string | null, active: boolean, 
/**
 * Facturas emitidas (con alguna no se pueden cambiar las series hacia atrás).
 */
issued: number, };

export type ClientInput = { name: string, taxId: string | null, address: string | null, email: string | null, notes: string | null, };

export type Client = { id: number, name: string, taxId: string | null, address: string | null, email: string | null, notes: string | null, active: boolean, };

export type TemplateInput = { name: string, issuerId: number, clientId: number | null, lines: Array<InvoiceLine>, vatBp: number, irpfBp: number, notes: string | null, };

export type InvoiceTemplate = { id: number, name: string, issuerId: number, issuerName: string, color: "azul" | "verde" | "granate" | "naranja" | "gris" | "morado", clientId: number | null, clientName: string | null, lines: Array<InvoiceLine>, vatBp: number, irpfBp: number, notes: string | null, 
/**
 * Última factura hecha con este emisor y cliente: fecha y total.
 */
lastDate: string | null, lastTotalCents: number | null, };

export type Party = { name: string, taxId: string | null, address: string | null, phone: string | null, email: string | null, iban: string | null, footer: string | null, color: string | null, };

export type InvoiceInput = { issuerId: number, clientId: number, issueDate: string, dueDate?: string | null, lines: Array<InvoiceLine>, vatBp: number, irpfBp: number, notes?: string | null, rectifyReason?: string | null, };

export type Invoice = { id: number, issuerId: number, clientId: number, status: "borrador" | "emitida", number: string | null, issueDate: string, dueDate: string | null, lines: Array<InvoiceLine>, vatBp: number, irpfBp: number, baseCents: number, vatCents: number, irpfCents: number, totalCents: number, notes: string | null, rectifiesId: number | null, rectifiesNumber: string | null, rectifiesDate: string | null, rectifyReason: string | null, 
/**
 * Los datos que salen en la factura: los guardados al emitirla o, en un borrador, los de ahora.
 */
issuer: Party, client: Party, issuedAt: string | null, paidOn: string | null, 
/**
 * Número de las rectificativas emitidas de esta factura.
 */
rectifiedBy: Array<string>, };

export type InvoicePdf = { mime: string, dataBase64: string, 
/**
 * Nombre propuesto al guardarlo.
 */
fileName: string, };

export type TutorialState = { seenVersion: string | null, done: Array<string>, 
/**
 * Si ya hay vehículos o trabajadores: alguien que ya usaba la aplicación.
 */
hasData: boolean, };

export type FreePerson = { id: number, name: string, role: "conductor" | "ayudante" | "oficina" | "otro", };

export type Gap = { employeeId: number, employeeName: string, 
/**
 * Qué hace en el equipo: conductor o ayudante; «trabajo» si es en un trabajo especial.
 */
role: "conductor" | "ayudante" | "trabajo", absenceId: number, absenceKind: "vacaciones" | "asuntos_propios" | "permiso" | "baja" | "nacimiento" | "no_retribuido" | "otro", absenceReason: string | null, 
/**
 * El equipo (fijo o sustitución) en el que falta.
 */
teamId: number | null, teamKind: "fijo" | "sustitucion" | null, 
/**
 * O el trabajo especial en el que falta.
 */
jobId: number | null, jobName: string | null, vehicleId: number | null, plate: string | null, 
/**
 * El compañero de equipo esos días, para proponerlo en la sustitución.
 */
partnerId: number | null, partnerName: string | null, startDate: string, endDate: string, 
/**
 * Días de trabajo sin cubrir en el tramo.
 */
days: number, 
/**
 * Conductores y ayudantes que esos días están libres: sin ausencia, sin equipo y sin trabajo.
 */
available: Array<FreePerson>, };

export type Parked = { teamId: number, teamKind: "fijo" | "sustitucion", vehicleId: number, plate: string, people: Array<string>, startDate: string, endDate: string, 
/**
 * Días de trabajo que se queda parado.
 */
days: number, };

export type Coverage = { gaps: Array<Gap>, parked: Array<Parked>, };

export type Seat = { employeeId: number, name: string, 
/**
 * Por qué no está, si no está: «ausente» (vacaciones, baja…), «en_otro» (va en otro vehículo o
 * en un trabajo especial) o «libra» (ese día no le toca trabajar).
 */
missing: "ausente" | "en_otro" | "libra" | null, 
/**
 * El detalle: la clase de ausencia, o la matrícula o el trabajo donde está.
 */
detail: string | null, };

export type VehicleDay = { vehicleId: number, plate: string, 
/**
 * completo, sin_ayudante, sin_conductor, parado (no va nadie), descanso (a nadie de su equipo
 * le toca trabajar), trabajo (está en un trabajo especial) o sin_equipo.
 */
status: "completo" | "sin_ayudante" | "sin_conductor" | "parado" | "descanso" | "trabajo" | "sin_equipo", 
/**
 * «fijo» o «sustitucion»: de dónde sale el equipo de ese día.
 */
teamKind: "fijo" | "sustitucion" | null, teamId: number | null, driver: Seat | null, helper: Seat | null, jobName: string | null, };

export type DayPlan = { date: string, 
/**
 * Si a alguien de la plantilla le toca trabajar ese día (si no, es festivo o fin de semana).
 */
working: boolean, vehicles: Array<VehicleDay>, 
/**
 * Conductores y ayudantes que trabajan ese día, sin ausencia, sin equipo y sin trabajo.
 */
free: Array<FreePerson>, };

export type ExpenseInput = { expenseDate: string, category: "mantenimiento" | "reparacion" | "neumaticos" | "itv" | "tacografo" | "adblue" | "peajes" | "parking" | "lavado" | "multas" | "seguros" | "impuestos" | "alquiler_vehiculos" | "danos" | "dietas" | "formacion" | "telefonia" | "suministros" | "alquiler_local" | "gestoria" | "bancos" | "material" | "otros", vehicleId: number | null, employeeId: number | null, 
/**
 * Negativo para una devolución o abono.
 */
amountCents: number, description: string | null, supplier: string | null, invoiceNumber: string | null, withInvoice: boolean, notes: string | null, 
/**
 * Lo pagó el trabajador con el efectivo entregado: descuenta de su saldo.
 */
paidWithCash: boolean, };

export type Expense = { id: number, expenseDate: string, category: "mantenimiento" | "reparacion" | "neumaticos" | "itv" | "tacografo" | "adblue" | "peajes" | "parking" | "lavado" | "multas" | "seguros" | "impuestos" | "alquiler_vehiculos" | "danos" | "dietas" | "formacion" | "telefonia" | "suministros" | "alquiler_local" | "gestoria" | "bancos" | "material" | "otros", vehicleId: number | null, plate: string | null, employeeId: number | null, employeeName: string | null, amountCents: number, description: string | null, supplier: string | null, invoiceNumber: string | null, withInvoice: boolean, hasPhoto: boolean, notes: string | null, paidWithCash: boolean, createdAt: string, };

export type TeamInput = { vehicleId: number, driverId: number, helperId: number | null, startDate: string, endDate: string | null, notes: string | null, 
/**
 * "fijo" o "sustitucion". Al crear, si falta: sustitución si tiene fecha de fin. Al editar
 * no se cambia.
 */
kind?: "fijo" | "sustitucion", };

export type Team = { id: number, vehicleId: number, plate: string, driverId: number, driverName: string, helperId: number | null, helperName: string | null, startDate: string, endDate: string | null, notes: string | null, kind: "fijo" | "sustitucion", };

export type AbsenceInput = { employeeId: number, kind: "vacaciones" | "asuntos_propios" | "permiso" | "baja" | "nacimiento" | "no_retribuido" | "otro", 
/**
 * Motivo: p. ej. «Fallecimiento de familiar» en un permiso o «Accidente de trabajo» en una baja.
 */
reason: string | null, startDate: string, endDate: string, notes: string | null, };

export type Absence = { id: number, employeeId: number, employeeName: string, kind: "vacaciones" | "asuntos_propios" | "permiso" | "baja" | "nacimiento" | "no_retribuido" | "otro", reason: string | null, startDate: string, endDate: string, 
/**
 * Días naturales.
 */
days: number, 
/**
 * Días que habría trabajado: sin sus días libres ni festivos.
 */
workingDays: number, notes: string | null, };

export type VacationSummary = { employeeId: number, name: string, allowance: number, 
/**
 * Días ya disfrutados este año (hasta hoy).
 */
used: number, 
/**
 * Días apuntados a partir de mañana.
 */
planned: number, left: number, 
/**
 * En qué se cuentan sus vacaciones: "naturales" o "laborables".
 */
unit: "naturales" | "laborables", 
/**
 * Días de asuntos propios al año según el convenio (0 si no tiene).
 */
personalAllowance: number, 
/**
 * Días de asuntos propios apuntados este año (laborables, también los planificados).
 */
personalTaken: number, };

export type MonthStat = { month: string, km: number, fuelCents: number, litersCentis: number, avgFuelCentsPerLiter: number | null, expensesCents: number, 
/**
 * Cuotas de renting/leasing/préstamo y seguros prorrateados.
 */
vehicleFixedCents: number, staffCents: number, 
/**
 * Algún trabajador sin nómina apuntada: se ha usado su coste habitual.
 */
staffEstimated: boolean, totalCents: number, centsPerKm: number | null, };

export type VehicleStat = { vehicleId: number, plate: string, km: number, fuelCents: number, litersCentis: number, expensesCents: number, fixedCents: number, totalCents: number, centsPerKm: number | null, litersPer100km: number | null, };

export type CategoryStat = { category: "mantenimiento" | "reparacion" | "neumaticos" | "itv" | "tacografo" | "adblue" | "peajes" | "parking" | "lavado" | "multas" | "seguros" | "impuestos" | "alquiler_vehiculos" | "danos" | "dietas" | "formacion" | "telefonia" | "suministros" | "alquiler_local" | "gestoria" | "bancos" | "material" | "otros", amountCents: number, count: number, };

export type EmployeeStat = { employeeId: number, name: string, role: "conductor" | "ayudante" | "oficina" | "otro", costCents: number, costEstimated: boolean, vacationDays: number, sickDays: number, finesCents: number, finesCount: number, };

export type Analytics = { fromMonth: string, toMonth: string, months: Array<MonthStat>, vehicles: Array<VehicleStat>, categories: Array<CategoryStat>, employees: Array<EmployeeStat>, totalCents: number, km: number, 
/**
 * Gastos sin vehículo asignado (gestoría, teléfono…): no se reparten por vehículo.
 */
unassignedExpensesCents: number, };

export type TrashItem = { id: number, tableName: string, summary: string, deletedAt: string, };

export type BackupStatus = { dailyLast: string | null, dailyError: string | null, externalLast: string | null, externalPath: string | null, 
/**
 * Días desde la última copia en USB (None si nunca se ha hecho).
 */
daysSinceExternal: number | null, 
/**
 * Último mes («YYYY-MM») con su copia de cierre guardada en un USB.
 */
monthlyLast: string | null, 
/**
 * Mes («YYYY-MM») cuya copia de cierre falta, si falta.
 */
monthlyDue: string | null, backupDir: string, localCopies: Array<LocalCopy>, };

export type LocalCopy = { fileName: string, kind: "diaria" | "antes-de-actualizar" | "antes-de-restaurar", 
/**
 * Fecha (y hora si la hay) sacada del nombre del archivo.
 */
date: string, sizeBytes: number, };

export type ExportResult = { path: string, sizeBytes: number, files: number, };

export type GestoriaPackage = { path: string, expenses: number, tickets: number, invoicesAttached: number, 
/**
 * Gastos y tickets del mes sin factura: conviene pedirla para deducir el IVA.
 */
withoutInvoice: number, };

export type ImportPreview = { recognizedColumns: Array<string>, ignoredColumns: Array<string>, missingColumns: Array<string>, rows: Array<PreviewRow>, ok: number, errors: number, };

export type PreviewRow = { 
/**
 * Número de fila en el Excel (la cabecera es la 1).
 */
line: number, summary: string, error: string | null, };

export type ImportResult = { imported: number, skipped: number, };

export type Document = { id: number, ownerType: "vehiculo" | "trabajador" | "empresa", ownerId: number | null, 
/**
 * Matrícula, nombre del trabajador o «Empresa».
 */
ownerName: string, docType: string, title: string, originalName: string, expiresOn: string | null, notes: string | null, createdAt: string, };

export type DocumentInput = { ownerType: "vehiculo" | "trabajador" | "empresa", ownerId: number | null, docType: string, title: string, expiresOn: string | null, notes: string | null, };

export type JobVehicleInput = { vehicleId: number, 
/**
 * Quién lo conduce en este trabajo (si se sabe).
 */
driverId: number | null, };

export type SpecialJobInput = { name: string, startDate: string, endDate: string, vehicles: Array<JobVehicleInput>, 
/**
 * Todas las personas que participan. Los conductores se añaden solos si faltan.
 */
people: Array<number>, notes: string | null, };

export type JobVehicle = { vehicleId: number, plate: string, driverId: number | null, driverName: string | null, };

export type JobPerson = { employeeId: number, name: string, };

export type SpecialJob = { id: number, name: string, startDate: string, endDate: string, vehicles: Array<JobVehicle>, people: Array<JobPerson>, notes: string | null, };

export type Holiday = { id: number, holidayDate: string, name: string, scope: "nacional" | "autonomico" | "local" | "empresa", };

export type HolidayInput = { holidayDate: string, name: string, scope: "nacional" | "autonomico" | "local" | "empresa", };

export type WorkSettings = { vacationCounting: "naturales" | "laborables", 
/**
 * Sitio con el que se propusieron los festivos la última vez.
 */
holidayPlace: string, };

export type DayCount = { 
/**
 * Días de calendario.
 */
natural: number, 
/**
 * Días que esa persona habría trabajado: sin sus días libres ni festivos.
 */
working: number, 
/**
 * Lo que gastaría de vacaciones, según cómo se cuenten.
 */
vacation: number, 
/**
 * Festivos que caen en días que trabaja (no gastan vacaciones si se cuentan laborables).
 */
holidays: Array<Holiday>, };

export type HolidayPlace = { id: string, name: string, };

export type HolidayProposal = { place: string, year: number, 
/**
 * Comparada con lo publicado ese año: coincide.
 */
checked: boolean, days: Array<ProposedHoliday>, 
/**
 * Festivos nacionales, autonómicos o locales que ya están en la lista de ese año pero no en
 * la propuesta (p. ej. uno en domingo que se pasó al lunes). Los de empresa no salen.
 */
others: Array<Holiday>, };

export type ProposedHoliday = { holidayDate: string, name: string, scope: "nacional" | "autonomico" | "local" | "empresa", 
/**
 * Ya está en la lista de festivos.
 */
saved: boolean, };
