-- Beleginhalt: gespeicherter Entwurf pro Nutzung / Gastro-Event (unabhängig von erstellten Belegen)
-- Voraussetzung: public.my_role_name() aus 20261214_todo.sql
CREATE TABLE IF NOT EXISTS document_drafts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usage_id       uuid UNIQUE REFERENCES property_usages(id) ON DELETE CASCADE,
  group_usage_id uuid UNIQUE REFERENCES group_usages(id)    ON DELETE CASCADE,
  content        jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by_name text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_drafts_one_owner CHECK (
    (usage_id IS NOT NULL AND group_usage_id IS NULL) OR
    (usage_id IS NULL AND group_usage_id IS NOT NULL)
  )
);

ALTER TABLE document_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "document_drafts_select" ON document_drafts;
DROP POLICY IF EXISTS "document_drafts_write"  ON document_drafts;

-- Lesen: alle außer Saunameister
CREATE POLICY "document_drafts_select" ON document_drafts
  FOR SELECT TO authenticated
  USING (COALESCE(public.my_role_name(), '') <> 'Saunameister');

-- Schreiben: Super-Admin, Admin, Manager
CREATE POLICY "document_drafts_write" ON document_drafts
  FOR ALL TO authenticated
  USING (COALESCE(public.my_role_name(), '') IN ('Super-Admin', 'Admin', 'Manager'))
  WITH CHECK (COALESCE(public.my_role_name(), '') IN ('Super-Admin', 'Admin', 'Manager'));
