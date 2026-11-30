-- Ajustes y marcas internas (p. ej. fecha de la última copia en USB).
CREATE TABLE settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
);

-- Fecha real en la que un vehículo sale de la flota o un trabajador deja la empresa.
-- Antes se deducía de updated_at, que cambia con cualquier edición.
ALTER TABLE vehicles ADD COLUMN deactivated_on TEXT;
ALTER TABLE employees ADD COLUMN deactivated_on TEXT;
UPDATE vehicles SET deactivated_on = substr(updated_at, 1, 10) WHERE active = 0;
UPDATE employees SET deactivated_on = substr(updated_at, 1, 10) WHERE active = 0;

-- Histórico de costes: cambiar una cuota o un sueldo no reescribe los meses pasados.
-- Cada fila vale desde `valid_from` hasta la siguiente fila del mismo vehículo/trabajador.
CREATE TABLE vehicle_cost_history (
    id                      INTEGER PRIMARY KEY,
    vehicle_id              INTEGER NOT NULL REFERENCES vehicles (id),
    valid_from              TEXT    NOT NULL,
    monthly_cost_cents      INTEGER,
    insurance_annual_cents  INTEGER,
    UNIQUE (vehicle_id, valid_from)
);
INSERT INTO vehicle_cost_history (vehicle_id, valid_from, monthly_cost_cents, insurance_annual_cents)
    SELECT id, '0001-01-01', monthly_cost_cents, insurance_annual_cents FROM vehicles;

CREATE TABLE employee_cost_history (
    id                  INTEGER PRIMARY KEY,
    employee_id         INTEGER NOT NULL REFERENCES employees (id),
    valid_from          TEXT    NOT NULL,
    monthly_cost_cents  INTEGER,
    UNIQUE (employee_id, valid_from)
);
INSERT INTO employee_cost_history (employee_id, valid_from, monthly_cost_cents)
    SELECT id, '0001-01-01', monthly_cost_cents FROM employees;

-- Papelera: al borrar, la fila entera se guarda aquí (JSON) y se puede restaurar.
CREATE TABLE trash (
    id          INTEGER PRIMARY KEY,
    table_name  TEXT    NOT NULL,
    row_id      INTEGER NOT NULL,
    summary     TEXT    NOT NULL,
    data        TEXT    NOT NULL,
    deleted_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Archivo de documentos: permiso de circulación, pólizas, contratos, DNI…
CREATE TABLE documents (
    id             INTEGER PRIMARY KEY,
    owner_type     TEXT    NOT NULL CHECK (owner_type IN ('vehiculo', 'trabajador', 'empresa')),
    owner_id       INTEGER,
    doc_type       TEXT    NOT NULL,
    title          TEXT    NOT NULL,
    file_name      TEXT    NOT NULL,
    original_name  TEXT    NOT NULL,
    expires_on     TEXT,
    notes          TEXT,
    created_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK ((owner_type = 'empresa') = (owner_id IS NULL))
);
CREATE INDEX idx_documents_owner ON documents (owner_type, owner_id);
