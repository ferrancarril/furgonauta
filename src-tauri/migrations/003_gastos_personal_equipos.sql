-- Gastos generales (todo lo que no es combustible ni cuota de vehículo ni nómina).
CREATE TABLE expenses (
    id              INTEGER PRIMARY KEY,
    expense_date    TEXT    NOT NULL,
    category        TEXT    NOT NULL CHECK (category IN (
                        'mantenimiento', 'reparacion', 'neumaticos', 'itv', 'peajes', 'parking',
                        'multas', 'seguros', 'impuestos', 'lavado', 'telefonia', 'gestoria',
                        'material', 'otros')),
    -- Vehículo al que se imputa (NULL = gasto general de la empresa).
    vehicle_id      INTEGER REFERENCES vehicles (id),
    -- Trabajador relacionado (p. ej. conductor responsable de una multa).
    employee_id     INTEGER REFERENCES employees (id),
    amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
    description     TEXT,
    supplier        TEXT,
    invoice_number  TEXT,
    with_invoice    INTEGER NOT NULL DEFAULT 0,
    photo_file      TEXT,
    notes           TEXT,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX idx_expenses_date ON expenses (expense_date);
CREATE INDEX idx_expenses_vehicle_date ON expenses (vehicle_id, expense_date);

-- Ficha completa del trabajador.
ALTER TABLE employees ADD COLUMN role TEXT NOT NULL DEFAULT 'conductor'
    CHECK (role IN ('conductor', 'ayudante', 'oficina', 'otro'));
ALTER TABLE employees ADD COLUMN contract_type TEXT
    CHECK (contract_type IN ('indefinido', 'temporal', 'fijo_discontinuo', 'autonomo', 'otro'));
ALTER TABLE employees ADD COLUMN hire_date TEXT;
ALTER TABLE employees ADD COLUMN contract_end TEXT;
-- Coste empresa mensual aproximado (bruto + Seguridad Social de empresa), según la gestoría.
ALTER TABLE employees ADD COLUMN monthly_cost_cents INTEGER CHECK (monthly_cost_cents >= 0);
-- Días naturales de vacaciones al año (30 por convenio general).
ALTER TABLE employees ADD COLUMN vacation_days_per_year INTEGER NOT NULL DEFAULT 30
    CHECK (vacation_days_per_year >= 0);
ALTER TABLE employees ADD COLUMN license_types TEXT;
ALTER TABLE employees ADD COLUMN license_expiry TEXT;
ALTER TABLE employees ADD COLUMN cap_expiry TEXT;
ALTER TABLE employees ADD COLUMN tachograph_card_expiry TEXT;

-- Coste real de cada nómina por mes ('YYYY-MM'), copiado del resumen de la gestoría.
CREATE TABLE payroll (
    id           INTEGER PRIMARY KEY,
    employee_id  INTEGER NOT NULL REFERENCES employees (id),
    month        TEXT    NOT NULL,
    cost_cents   INTEGER NOT NULL CHECK (cost_cents >= 0),
    notes        TEXT,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (employee_id, month)
);

-- Equipos: un vehículo con su conductor y ayudante durante un periodo.
CREATE TABLE teams (
    id          INTEGER PRIMARY KEY,
    vehicle_id  INTEGER NOT NULL REFERENCES vehicles (id),
    driver_id   INTEGER NOT NULL REFERENCES employees (id),
    helper_id   INTEGER REFERENCES employees (id),
    start_date  TEXT    NOT NULL,
    -- NULL = equipo vigente.
    end_date    TEXT,
    notes       TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (end_date IS NULL OR end_date >= start_date),
    CHECK (helper_id IS NULL OR helper_id <> driver_id)
);

CREATE INDEX idx_teams_vehicle ON teams (vehicle_id, start_date);

-- Vacaciones, bajas y permisos.
CREATE TABLE absences (
    id           INTEGER PRIMARY KEY,
    employee_id  INTEGER NOT NULL REFERENCES employees (id),
    kind         TEXT    NOT NULL CHECK (kind IN ('vacaciones', 'baja', 'permiso', 'otro')),
    start_date   TEXT    NOT NULL,
    end_date     TEXT    NOT NULL,
    notes        TEXT,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (end_date >= start_date)
);

CREATE INDEX idx_absences_employee ON absences (employee_id, start_date);
