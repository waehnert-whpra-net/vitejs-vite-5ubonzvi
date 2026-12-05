-- 1. property_units: konditionen → klauseln umbenennen
ALTER TABLE property_units
  RENAME COLUMN konditionen TO klauseln;

-- 2. articles: Klausel-Feld hinzufügen
ALTER TABLE articles
  ADD COLUMN IF NOT EXISTS klausel TEXT;

-- 3. property_units: Verknüpfung zu einem Stammartikel
ALTER TABLE property_units
  ADD COLUMN IF NOT EXISTS article_id UUID REFERENCES articles(id) ON DELETE SET NULL;
