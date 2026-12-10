-- Interner Chat an Einzelnutzungen und Gastro-Events
-- Einträge mit Ersteller, Zeitpunkt, formatiertem Text (HTML) und beliebig vielen Dateianhängen.

CREATE OR REPLACE FUNCTION public.is_saunameister()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = 'Saunameister'
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  );
$$;

-- ── Tabellen ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS usage_chat_entries (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_usage_id  uuid REFERENCES property_usages(id) ON DELETE CASCADE,
  group_usage_id     uuid REFERENCES group_usages(id)    ON DELETE CASCADE,
  created_by_user_id uuid REFERENCES auth.users(id)      ON DELETE SET NULL,
  created_by_name    text,
  entry_at           timestamptz NOT NULL DEFAULT now(),
  body_html          text NOT NULL DEFAULT '',
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usage_chat_exactly_one_parent
    CHECK ((property_usage_id IS NOT NULL)::int + (group_usage_id IS NOT NULL)::int = 1)
);

CREATE INDEX IF NOT EXISTS usage_chat_entries_usage_idx ON usage_chat_entries (property_usage_id, entry_at);
CREATE INDEX IF NOT EXISTS usage_chat_entries_group_idx ON usage_chat_entries (group_usage_id, entry_at);

CREATE TABLE IF NOT EXISTS usage_chat_attachments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id     uuid NOT NULL REFERENCES usage_chat_entries(id) ON DELETE CASCADE,
  file_name    text NOT NULL,
  storage_path text NOT NULL,
  mime_type    text,
  size_bytes   bigint,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS usage_chat_attachments_entry_idx ON usage_chat_attachments (entry_id);

ALTER TABLE usage_chat_entries     ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_chat_attachments ENABLE ROW LEVEL SECURITY;

-- ── Policies: Einträge ─────────────────────────────────────────────────────────────────
-- Lesen: wer die Nutzung sehen darf (die RLS von property_usages greift in der Unterabfrage mit);
--        Gastro-Event-Chats nur mit Leserecht auf Stammdaten (nicht für Saunameister).
DROP POLICY IF EXISTS "chat_entries_select" ON usage_chat_entries;
DROP POLICY IF EXISTS "chat_entries_insert" ON usage_chat_entries;
DROP POLICY IF EXISTS "chat_entries_update" ON usage_chat_entries;
DROP POLICY IF EXISTS "chat_entries_delete" ON usage_chat_entries;

CREATE POLICY "chat_entries_select"
  ON usage_chat_entries FOR SELECT TO authenticated
  USING (
    (property_usage_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM property_usages u WHERE u.id = property_usage_id))
    OR
    (group_usage_id IS NOT NULL
      AND user_has_permission(auth.uid(), 'contacts', 'read')
      AND EXISTS (SELECT 1 FROM group_usages g WHERE g.id = group_usage_id))
  );

-- Schreiben: nur als man selbst; Schreibrecht auf Stammdaten oder Saunameister (nur an sichtbaren Nutzungen)
CREATE POLICY "chat_entries_insert"
  ON usage_chat_entries FOR INSERT TO authenticated
  WITH CHECK (
    created_by_user_id = auth.uid()
    AND (
      (property_usage_id IS NOT NULL
        AND (user_has_permission(auth.uid(), 'contacts', 'write') OR public.is_saunameister())
        AND EXISTS (SELECT 1 FROM property_usages u WHERE u.id = property_usage_id))
      OR
      (group_usage_id IS NOT NULL
        AND user_has_permission(auth.uid(), 'contacts', 'write')
        AND EXISTS (SELECT 1 FROM group_usages g WHERE g.id = group_usage_id))
    )
  );

-- Ändern/Löschen: nur der Ersteller
CREATE POLICY "chat_entries_update"
  ON usage_chat_entries FOR UPDATE TO authenticated
  USING (created_by_user_id = auth.uid())
  WITH CHECK (created_by_user_id = auth.uid());

CREATE POLICY "chat_entries_delete"
  ON usage_chat_entries FOR DELETE TO authenticated
  USING (created_by_user_id = auth.uid());

-- ── Policies: Anhänge ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "chat_attachments_select" ON usage_chat_attachments;
DROP POLICY IF EXISTS "chat_attachments_write"  ON usage_chat_attachments;

CREATE POLICY "chat_attachments_select"
  ON usage_chat_attachments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM usage_chat_entries e WHERE e.id = entry_id));

CREATE POLICY "chat_attachments_write"
  ON usage_chat_attachments FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM usage_chat_entries e WHERE e.id = entry_id AND e.created_by_user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM usage_chat_entries e WHERE e.id = entry_id AND e.created_by_user_id = auth.uid()));

-- ── Storage: privater Bucket, Pfad = <entry_id>/<datei> ───────────────────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('usage-chat', 'usage-chat', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "usage_chat_files_select" ON storage.objects;
DROP POLICY IF EXISTS "usage_chat_files_insert" ON storage.objects;
DROP POLICY IF EXISTS "usage_chat_files_delete" ON storage.objects;

CREATE POLICY "usage_chat_files_select"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'usage-chat'
    AND EXISTS (SELECT 1 FROM usage_chat_entries e WHERE e.id::text = (storage.foldername(name))[1])
  );

CREATE POLICY "usage_chat_files_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'usage-chat'
    AND EXISTS (
      SELECT 1 FROM usage_chat_entries e
      WHERE e.id::text = (storage.foldername(name))[1] AND e.created_by_user_id = auth.uid()
    )
  );

CREATE POLICY "usage_chat_files_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'usage-chat'
    AND EXISTS (
      SELECT 1 FROM usage_chat_entries e
      WHERE e.id::text = (storage.foldername(name))[1] AND e.created_by_user_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
