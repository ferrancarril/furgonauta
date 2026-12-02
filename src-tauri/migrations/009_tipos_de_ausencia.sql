-- Ausencias más detalladas, como las distingue la ley y los convenios:
-- * asuntos_propios: días de libre disposición (solo si los da el convenio; tienen saldo anual).
-- * permiso: permisos retribuidos del art. 37 del Estatuto (boda, fallecimiento, hospitalización,
--   mudanza, deber público…), con el motivo en `reason`.
-- * nacimiento: nacimiento y cuidado de menor (lo paga la Seguridad Social).
-- * no_retribuido: permiso sin sueldo.
-- `reason` guarda el motivo (p. ej. «Fallecimiento de familiar» o, en una baja, «Accidente de trabajo»).
-- SQLite no permite cambiar un CHECK: se reconstruye la tabla (nadie la referencia).

CREATE TABLE absences_new (
    id           INTEGER PRIMARY KEY,
    employee_id  INTEGER NOT NULL REFERENCES employees (id),
    kind         TEXT    NOT NULL CHECK (kind IN (
                     'vacaciones', 'asuntos_propios', 'permiso', 'baja', 'nacimiento', 'no_retribuido', 'otro')),
    reason       TEXT,
    start_date   TEXT    NOT NULL,
    end_date     TEXT    NOT NULL,
    notes        TEXT,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (end_date >= start_date)
);
INSERT INTO absences_new (id, employee_id, kind, start_date, end_date, notes, created_at)
SELECT id, employee_id, kind, start_date, end_date, notes, created_at FROM absences;
DROP TABLE absences;
ALTER TABLE absences_new RENAME TO absences;
CREATE INDEX idx_absences_employee ON absences (employee_id, start_date);

-- Cómo se cuentan las vacaciones de esta persona: NULL = como diga la empresa.
ALTER TABLE employees ADD COLUMN vacation_counting TEXT
    CHECK (vacation_counting IN ('naturales', 'laborables'));
-- Días de asuntos propios al año que le da el convenio (0 si no tiene).
ALTER TABLE employees ADD COLUMN personal_days_per_year INTEGER NOT NULL DEFAULT 0
    CHECK (personal_days_per_year >= 0);
