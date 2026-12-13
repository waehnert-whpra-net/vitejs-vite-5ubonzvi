-- Übergabe/Rückgabe: "durch wen" (Mitarbeiter-Kontakt) bei Einzelnutzungen
ALTER TABLE property_usages
  ADD COLUMN IF NOT EXISTS handover_by_contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS return_by_contact_id   uuid REFERENCES contacts(id) ON DELETE SET NULL;

-- Übergabe/Rückgabe auch beim Gastro-Event
ALTER TABLE group_usages
  ADD COLUMN IF NOT EXISTS handover_date  date,
  ADD COLUMN IF NOT EXISTS handover_time  time,
  ADD COLUMN IF NOT EXISTS handover_notes text,
  ADD COLUMN IF NOT EXISTS handover_by_contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS return_date    date,
  ADD COLUMN IF NOT EXISTS return_time    time,
  ADD COLUMN IF NOT EXISTS return_notes   text,
  ADD COLUMN IF NOT EXISTS return_by_contact_id   uuid REFERENCES contacts(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
