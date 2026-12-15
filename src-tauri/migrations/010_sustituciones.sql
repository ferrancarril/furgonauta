-- Sustituciones: equipos de unos días que van por encima de los fijos sin cambiarlos.
-- Antes, un equipo con fecha de fin partía en dos los equipos que pisaba; el arreglo de esos
-- trozos lo hace `teams::repair_old_splits` justo después de esta migración.
ALTER TABLE teams ADD COLUMN kind TEXT NOT NULL DEFAULT 'fijo' CHECK (kind IN ('fijo', 'sustitucion'));
