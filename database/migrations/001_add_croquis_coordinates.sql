-- Migración no destructiva para conservar las coordenadas relativas del croquis.
-- No ejecutar sobre una base existente sin respaldo y autorización.

ALTER TABLE reportes
    ADD COLUMN IF NOT EXISTS croquis_x DECIMAL(5,2) NULL AFTER longitud,
    ADD COLUMN IF NOT EXISTS croquis_y DECIMAL(5,2) NULL AFTER croquis_x;
