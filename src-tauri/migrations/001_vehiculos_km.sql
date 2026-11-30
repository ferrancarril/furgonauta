-- Vehículos de la flota.
-- Importes en céntimos (INTEGER) para evitar errores de redondeo.
-- Fechas como texto ISO 'YYYY-MM-DD'.
CREATE TABLE vehicles (
    id                      INTEGER PRIMARY KEY,
    plate                   TEXT    NOT NULL UNIQUE,
    brand                   TEXT,
    model                   TEXT,
    kind                    TEXT    NOT NULL DEFAULT 'camion'
                                    CHECK (kind IN ('furgoneta', 'camion', 'otro')),
    ownership               TEXT    NOT NULL
                                    CHECK (ownership IN ('propio', 'renting', 'leasing')),
    monthly_cost_cents      INTEGER CHECK (monthly_cost_cents >= 0),
    registration_date       TEXT,
    contract_start          TEXT,
    contract_end            TEXT,
    contract_km_per_year    INTEGER CHECK (contract_km_per_year > 0),
    itv_due                 TEXT,
    insurance_company       TEXT,
    insurance_due           TEXT,
    insurance_annual_cents  INTEGER CHECK (insurance_annual_cents >= 0),
    tachograph_due          TEXT,
    notes                   TEXT,
    active                  INTEGER NOT NULL DEFAULT 1,
    created_at              TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at              TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Lectura diaria del cuentakilómetros: una por vehículo y día.
CREATE TABLE odometer_readings (
    id            INTEGER PRIMARY KEY,
    vehicle_id    INTEGER NOT NULL REFERENCES vehicles (id) ON DELETE CASCADE,
    reading_date  TEXT    NOT NULL,
    km            INTEGER NOT NULL CHECK (km >= 0),
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (vehicle_id, reading_date)
);

CREATE INDEX idx_odometer_vehicle_date ON odometer_readings (vehicle_id, reading_date);
