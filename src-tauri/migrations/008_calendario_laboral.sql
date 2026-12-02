-- Calendario laboral: festivos y días que trabaja cada persona, para contar bien las vacaciones
-- (en días naturales o laborables, según se elija en los ajustes) y los días laborables perdidos.

CREATE TABLE holidays (
    id            INTEGER PRIMARY KEY,
    holiday_date  TEXT    NOT NULL UNIQUE,
    name          TEXT    NOT NULL,
    scope         TEXT    NOT NULL DEFAULT 'local'
                          CHECK (scope IN ('nacional', 'autonomico', 'local', 'empresa')),
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Días de la semana que trabaja: dígitos ISO (1 = lunes … 7 = domingo). Por defecto, de lunes a viernes.
ALTER TABLE employees ADD COLUMN work_days TEXT NOT NULL DEFAULT '12345';
