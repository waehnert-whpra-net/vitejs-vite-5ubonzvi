-- Neue Felder für Einheiten: Rechnungstext und Konditionen
ALTER TABLE property_units
  ADD COLUMN IF NOT EXISTS rechnungstext TEXT,
  ADD COLUMN IF NOT EXISTS konditionen   TEXT;
