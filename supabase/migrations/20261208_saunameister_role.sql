-- Neue Rolle Saunameister
INSERT INTO roles (name, description, sort_order)
VALUES ('Saunameister', 'Sieht und verwaltet nur die Sauna-Einheit', 20)
ON CONFLICT (name) DO NOTHING;

-- UUID des Erstellers auf property_usages (für "eigene Nutzungen"-Check)
ALTER TABLE property_usages
  ADD COLUMN IF NOT EXISTS created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Bestehende Einträge: created_by_user_id auf NULL lassen (kein historischer Bezug nötig)
