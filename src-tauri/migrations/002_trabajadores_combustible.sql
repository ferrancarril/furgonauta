-- Trabajadores (datos básicos; contrato, carnets y vacaciones llegarán en otra migración).
CREATE TABLE employees (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    dni         TEXT,
    phone       TEXT,
    notes       TEXT,
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Dinero en efectivo que la empresa entrega a un trabajador (entrega)
-- o que el trabajador devuelve (devolucion). Siempre en positivo; el tipo da el signo.
CREATE TABLE cash_movements (
    id             INTEGER PRIMARY KEY,
    employee_id    INTEGER NOT NULL REFERENCES employees (id),
    movement_date  TEXT    NOT NULL,
    kind           TEXT    NOT NULL CHECK (kind IN ('entrega', 'devolucion')),
    amount_cents   INTEGER NOT NULL CHECK (amount_cents > 0),
    notes          TEXT,
    created_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX idx_cash_employee_date ON cash_movements (employee_id, movement_date);

-- Tickets / facturas de gasolinera. Si se paga en efectivo, lo paga un trabajador
-- con el dinero entregado y descuenta de su saldo.
CREATE TABLE fuel_tickets (
    id              INTEGER PRIMARY KEY,
    ticket_date     TEXT    NOT NULL,
    vehicle_id      INTEGER NOT NULL REFERENCES vehicles (id),
    employee_id     INTEGER REFERENCES employees (id),
    payment         TEXT    NOT NULL CHECK (payment IN ('efectivo', 'tarjeta')),
    amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
    -- Litros x 100 (45,32 l -> 4532).
    liters_centis   INTEGER CHECK (liters_centis > 0),
    station         TEXT,
    invoice_number  TEXT,
    with_invoice    INTEGER NOT NULL DEFAULT 0,
    -- Nombre del archivo dentro de la carpeta de adjuntos.
    photo_file      TEXT,
    notes           TEXT,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (payment <> 'efectivo' OR employee_id IS NOT NULL)
);

CREATE INDEX idx_fuel_date ON fuel_tickets (ticket_date);
CREATE INDEX idx_fuel_vehicle_date ON fuel_tickets (vehicle_id, ticket_date);
CREATE INDEX idx_fuel_employee ON fuel_tickets (employee_id);
