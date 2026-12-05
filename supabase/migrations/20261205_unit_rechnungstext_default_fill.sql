-- Rechnungstext für alle Einheiten befüllen, die noch keinen haben
UPDATE property_units
SET rechnungstext = 'Übernachtung Einheit ' || name
WHERE rechnungstext IS NULL
  AND name IS NOT NULL;
