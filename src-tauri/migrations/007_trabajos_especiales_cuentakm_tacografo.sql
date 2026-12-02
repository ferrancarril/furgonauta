-- Tacógrafo y CAP solo donde aplican: los vehículos de más de 3.500 kg llevan tacógrafo y sus
-- conductores necesitan CAP y tarjeta de tacógrafo; las furgonetas pequeñas, no.
-- Un «camión» de 3.500 kg (carrozado) no lo lleva: se decide por la MMA y, si no se sabe, por
-- el tipo.
ALTER TABLE vehicles ADD COLUMN has_tachograph INTEGER NOT NULL DEFAULT 0;
UPDATE vehicles SET has_tachograph = 1
 WHERE tachograph_due IS NOT NULL OR mma_kg > 3500 OR (mma_kg IS NULL AND kind = 'camion');

ALTER TABLE employees ADD COLUMN professional_driver INTEGER NOT NULL DEFAULT 0;
UPDATE employees SET professional_driver = 1
 WHERE cap_expiry IS NOT NULL OR tachograph_card_expiry IS NOT NULL;

-- 1 = en esta lectura se cambió o se puso a cero el cuentakilómetros: no se compara con las
-- anteriores y el salto no cuenta como kilómetros recorridos.
ALTER TABLE odometer_readings ADD COLUMN reset INTEGER NOT NULL DEFAULT 0;

-- Trabajos especiales: un grupo de personas (y vehículos) distinto del habitual durante unos
-- días, o varios equipos que trabajan juntos. No tocan los equipos habituales: esos días mandan
-- sobre ellos para las personas y vehículos que participan.
CREATE TABLE special_jobs (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    start_date  TEXT    NOT NULL,
    end_date    TEXT    NOT NULL,
    -- JSON: [{"vehicle_id": 1, "driver_id": 3}, ...] (driver_id puede ser null).
    vehicles    TEXT    NOT NULL DEFAULT '[]',
    -- JSON: [3, 5, 8]: todas las personas, conductores incluidos.
    people      TEXT    NOT NULL DEFAULT '[]',
    notes       TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (end_date >= start_date)
);
CREATE INDEX idx_special_jobs_dates ON special_jobs (start_date, end_date);
