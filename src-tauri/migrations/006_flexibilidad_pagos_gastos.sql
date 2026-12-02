-- Más flexibilidad para casos reales:
-- * Combustible pagado por el jefe u otro medio (sin trabajador): forma de pago 'otro'.
-- * Gastos: más categorías, devoluciones/abonos (importe negativo) y gastos pagados por un
--   trabajador con el efectivo que se le entregó (descuentan de su saldo, como los tickets).
-- SQLite no permite cambiar un CHECK: se reconstruyen las dos tablas. Nadie las referencia, así
-- que se pueden borrar y renombrar dentro de la transacción de la migración.

CREATE TABLE fuel_tickets_new (
    id              INTEGER PRIMARY KEY,
    ticket_date     TEXT    NOT NULL,
    vehicle_id      INTEGER NOT NULL REFERENCES vehicles (id),
    employee_id     INTEGER REFERENCES employees (id),
    -- efectivo: con el dinero entregado a un trabajador · tarjeta: tarjeta de la empresa ·
    -- otro: lo pagó el jefe de su bolsillo, transferencia, cuenta en la gasolinera…
    payment         TEXT    NOT NULL CHECK (payment IN ('efectivo', 'tarjeta', 'otro')),
    amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
    liters_centis   INTEGER CHECK (liters_centis > 0),
    station         TEXT,
    invoice_number  TEXT,
    with_invoice    INTEGER NOT NULL DEFAULT 0,
    photo_file      TEXT,
    notes           TEXT,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (payment <> 'efectivo' OR employee_id IS NOT NULL)
);
INSERT INTO fuel_tickets_new (id, ticket_date, vehicle_id, employee_id, payment, amount_cents,
    liters_centis, station, invoice_number, with_invoice, photo_file, notes, created_at)
SELECT id, ticket_date, vehicle_id, employee_id, payment, amount_cents,
    liters_centis, station, invoice_number, with_invoice, photo_file, notes, created_at
FROM fuel_tickets;
DROP TABLE fuel_tickets;
ALTER TABLE fuel_tickets_new RENAME TO fuel_tickets;
CREATE INDEX idx_fuel_date ON fuel_tickets (ticket_date);
CREATE INDEX idx_fuel_vehicle_date ON fuel_tickets (vehicle_id, ticket_date);
CREATE INDEX idx_fuel_employee ON fuel_tickets (employee_id);

CREATE TABLE expenses_new (
    id              INTEGER PRIMARY KEY,
    expense_date    TEXT    NOT NULL,
    category        TEXT    NOT NULL CHECK (category IN (
                        'mantenimiento', 'reparacion', 'neumaticos', 'itv', 'tacografo', 'adblue',
                        'peajes', 'parking', 'lavado', 'multas', 'seguros', 'impuestos',
                        'alquiler_vehiculos', 'danos', 'dietas', 'formacion', 'telefonia',
                        'suministros', 'alquiler_local', 'gestoria', 'bancos', 'material', 'otros')),
    vehicle_id      INTEGER REFERENCES vehicles (id),
    employee_id     INTEGER REFERENCES employees (id),
    -- Negativo = devolución o abono (p. ej. una multa anulada o un reembolso del seguro).
    amount_cents    INTEGER NOT NULL CHECK (amount_cents <> 0),
    description     TEXT,
    supplier        TEXT,
    invoice_number  TEXT,
    with_invoice    INTEGER NOT NULL DEFAULT 0,
    photo_file      TEXT,
    notes           TEXT,
    -- 1 = lo pagó el trabajador con el efectivo entregado: descuenta de su saldo.
    paid_with_cash  INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (paid_with_cash = 0 OR (employee_id IS NOT NULL AND amount_cents > 0))
);
INSERT INTO expenses_new (id, expense_date, category, vehicle_id, employee_id, amount_cents,
    description, supplier, invoice_number, with_invoice, photo_file, notes, created_at)
SELECT id, expense_date, category, vehicle_id, employee_id, amount_cents,
    description, supplier, invoice_number, with_invoice, photo_file, notes, created_at
FROM expenses;
DROP TABLE expenses;
ALTER TABLE expenses_new RENAME TO expenses;
CREATE INDEX idx_expenses_date ON expenses (expense_date);
CREATE INDEX idx_expenses_vehicle_date ON expenses (vehicle_id, expense_date);
CREATE INDEX idx_expenses_employee ON expenses (employee_id);
