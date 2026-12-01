-- ============================================================
-- Einleitungssatz + Schlusssatz für Belegtypen
-- ============================================================
-- Freier Text der nach der Anrede ({{EINLEITUNGSSATZ}}) bzw.
-- vor der Grußformel ({{SCHLUSSSATZ}}) im Beleg erscheint.
-- Der Schlusssatz ersetzt den bisherigen {{ZAHLUNGSHINWEIS}}.

ALTER TABLE document_types
  ADD COLUMN IF NOT EXISTS einleitungssatz TEXT,
  ADD COLUMN IF NOT EXISTS schlusssatz     TEXT;
