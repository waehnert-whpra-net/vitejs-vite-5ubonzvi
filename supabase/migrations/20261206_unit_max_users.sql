-- Neue Spalte max_users für Einheiten ohne Betten (z.B. Seminarräume)
-- Bestimmt die maximale Nutzerzahl bei GastroEvents
ALTER TABLE property_units ADD COLUMN IF NOT EXISTS max_users integer DEFAULT NULL;
