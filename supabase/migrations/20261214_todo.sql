-- ToDo-Liste + Zeiterfassung
-- Rechte (über den Rollennamen):
--   Super-Admin / Admin : alles, Zeiten auch für andere erfassen
--   Manager             : alle Aufgaben, eigene Zeiten
--   Mitarbeiter         : lesen; eigene Aufgaben + eigene Zeiten anlegen/ändern/löschen
--   Lesezugriff u. a.   : nur lesen
--   Saunameister        : kein Zugriff
-- Zusätzlich: Rolle "Mitarbeiter" darf Bereiche, Einheiten, Nutzungen und Gastro-Events NICHT ändern.

-- ── Hilfsfunktionen ────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_role_name()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.name
  FROM user_roles ur JOIN roles r ON r.id = ur.role_id
  WHERE ur.user_id = auth.uid()
    AND (ur.expires_at IS NULL OR ur.expires_at > now())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.todo_can_read()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.my_role_name() <> 'Saunameister', false);
$$;

CREATE OR REPLACE FUNCTION public.todo_can_write()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.my_role_name() IN ('Super-Admin', 'Admin', 'Manager', 'Mitarbeiter'), false);
$$;

CREATE OR REPLACE FUNCTION public.todo_is_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.my_role_name() IN ('Super-Admin', 'Admin', 'Manager'), false);
$$;

CREATE OR REPLACE FUNCTION public.todo_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.my_role_name() IN ('Super-Admin', 'Admin'), false);
$$;

-- ── Tabellen ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS todo_tasks (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  description        text NOT NULL,
  hours_budget       numeric(8,2),                       -- NULL = ohne Budget
  is_done            boolean NOT NULL DEFAULT false,
  is_active          boolean NOT NULL DEFAULT true,
  created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name    text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS todo_task_assignees (
  task_id    uuid NOT NULL REFERENCES todo_tasks(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES contacts(id)   ON DELETE CASCADE,
  PRIMARY KEY (task_id, contact_id)
);

CREATE TABLE IF NOT EXISTS todo_time_entries (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id            uuid NOT NULL REFERENCES todo_tasks(id) ON DELETE CASCADE,
  worker_contact_id  uuid NOT NULL REFERENCES contacts(id)   ON DELETE RESTRICT,
  work_date          date NOT NULL,
  hour_from          smallint NOT NULL CHECK (hour_from BETWEEN 0 AND 23),
  hour_to            smallint NOT NULL CHECK (hour_to BETWEEN 1 AND 24),
  notes              text,
  created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT todo_time_hours_order CHECK (hour_to > hour_from)
);

CREATE INDEX IF NOT EXISTS todo_time_entries_task_idx ON todo_time_entries (task_id, work_date, hour_from);
CREATE INDEX IF NOT EXISTS todo_time_entries_date_idx ON todo_time_entries (work_date);

CREATE TABLE IF NOT EXISTS todo_attachments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id       uuid REFERENCES todo_tasks(id)        ON DELETE CASCADE,
  time_entry_id uuid REFERENCES todo_time_entries(id) ON DELETE CASCADE,
  file_name     text NOT NULL,
  storage_path  text NOT NULL,
  mime_type     text,
  size_bytes    bigint,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT todo_attachments_exactly_one_parent
    CHECK ((task_id IS NOT NULL)::int + (time_entry_id IS NOT NULL)::int = 1)
);

CREATE INDEX IF NOT EXISTS todo_attachments_task_idx  ON todo_attachments (task_id);
CREATE INDEX IF NOT EXISTS todo_attachments_entry_idx ON todo_attachments (time_entry_id);

ALTER TABLE todo_tasks           ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_task_assignees  ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_time_entries    ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_attachments     ENABLE ROW LEVEL SECURITY;

-- ── Policies: Aufgaben ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "todo_tasks_select" ON todo_tasks;
DROP POLICY IF EXISTS "todo_tasks_insert" ON todo_tasks;
DROP POLICY IF EXISTS "todo_tasks_update" ON todo_tasks;
DROP POLICY IF EXISTS "todo_tasks_delete" ON todo_tasks;

CREATE POLICY "todo_tasks_select" ON todo_tasks FOR SELECT TO authenticated
  USING (public.todo_can_read());

CREATE POLICY "todo_tasks_insert" ON todo_tasks FOR INSERT TO authenticated
  WITH CHECK (public.todo_can_write() AND created_by_user_id = auth.uid());

CREATE POLICY "todo_tasks_update" ON todo_tasks FOR UPDATE TO authenticated
  USING      (public.todo_is_manager() OR (public.todo_can_write() AND created_by_user_id = auth.uid()))
  WITH CHECK (public.todo_is_manager() OR (public.todo_can_write() AND created_by_user_id = auth.uid()));

CREATE POLICY "todo_tasks_delete" ON todo_tasks FOR DELETE TO authenticated
  USING (public.todo_is_manager() OR (public.todo_can_write() AND created_by_user_id = auth.uid()));

-- ── Policies: Zuständige ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "todo_assignees_select" ON todo_task_assignees;
DROP POLICY IF EXISTS "todo_assignees_write"  ON todo_task_assignees;

CREATE POLICY "todo_assignees_select" ON todo_task_assignees FOR SELECT TO authenticated
  USING (public.todo_can_read());

CREATE POLICY "todo_assignees_write" ON todo_task_assignees FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM todo_tasks t WHERE t.id = task_id
      AND (public.todo_is_manager() OR (public.todo_can_write() AND t.created_by_user_id = auth.uid()))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM todo_tasks t WHERE t.id = task_id
      AND (public.todo_is_manager() OR (public.todo_can_write() AND t.created_by_user_id = auth.uid()))
  ));

-- ── Policies: Zeiterfassung ────────────────────────────────────────────────────────────
-- Zeiten für andere erfassen darf nur der Admin; alle anderen nur für den eigenen Kontakt.
DROP POLICY IF EXISTS "todo_time_select" ON todo_time_entries;
DROP POLICY IF EXISTS "todo_time_insert" ON todo_time_entries;
DROP POLICY IF EXISTS "todo_time_update" ON todo_time_entries;
DROP POLICY IF EXISTS "todo_time_delete" ON todo_time_entries;

CREATE POLICY "todo_time_select" ON todo_time_entries FOR SELECT TO authenticated
  USING (public.todo_can_read());

CREATE POLICY "todo_time_insert" ON todo_time_entries FOR INSERT TO authenticated
  WITH CHECK (
    public.todo_can_write()
    AND created_by_user_id = auth.uid()
    AND (public.todo_is_admin() OR worker_contact_id = public.my_contact_id())
  );

CREATE POLICY "todo_time_update" ON todo_time_entries FOR UPDATE TO authenticated
  USING      (public.todo_is_admin() OR (public.todo_can_write() AND worker_contact_id = public.my_contact_id()))
  WITH CHECK (public.todo_is_admin() OR (public.todo_can_write() AND worker_contact_id = public.my_contact_id()));

CREATE POLICY "todo_time_delete" ON todo_time_entries FOR DELETE TO authenticated
  USING (public.todo_is_admin() OR (public.todo_can_write() AND worker_contact_id = public.my_contact_id()));

-- ── Policies: Dateianhänge ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "todo_attachments_select" ON todo_attachments;
DROP POLICY IF EXISTS "todo_attachments_write"  ON todo_attachments;

CREATE POLICY "todo_attachments_select" ON todo_attachments FOR SELECT TO authenticated
  USING (public.todo_can_read());

CREATE POLICY "todo_attachments_write" ON todo_attachments FOR ALL TO authenticated
  USING (
    (task_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM todo_tasks t WHERE t.id = task_id
        AND (public.todo_is_manager() OR (public.todo_can_write() AND t.created_by_user_id = auth.uid()))))
    OR
    (time_entry_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM todo_time_entries e WHERE e.id = time_entry_id
        AND (public.todo_is_admin() OR (public.todo_can_write() AND e.worker_contact_id = public.my_contact_id()))))
  )
  WITH CHECK (
    (task_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM todo_tasks t WHERE t.id = task_id
        AND (public.todo_is_manager() OR (public.todo_can_write() AND t.created_by_user_id = auth.uid()))))
    OR
    (time_entry_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM todo_time_entries e WHERE e.id = time_entry_id
        AND (public.todo_is_admin() OR (public.todo_can_write() AND e.worker_contact_id = public.my_contact_id()))))
  );

-- ── Storage: privater Bucket "todo-files", Pfad = task|entry/<id>/<datei> ───────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('todo-files', 'todo-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "todo_files_select" ON storage.objects;
DROP POLICY IF EXISTS "todo_files_insert" ON storage.objects;
DROP POLICY IF EXISTS "todo_files_delete" ON storage.objects;

CREATE POLICY "todo_files_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'todo-files' AND public.todo_can_read());

CREATE POLICY "todo_files_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'todo-files' AND public.todo_can_write());

CREATE POLICY "todo_files_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'todo-files' AND public.todo_can_write());

-- ── Rolle "Mitarbeiter": Bereiche, Einheiten, Nutzungen, Gastro-Events nur lesen ───────
-- RESTRICTIVE-Policies wirken zusätzlich zu allen bestehenden Policies (UND-Verknüpfung).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['property_areas', 'property_units', 'property_usages', 'group_usages'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "mitarbeiter_readonly_ins" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "mitarbeiter_readonly_upd" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "mitarbeiter_readonly_del" ON %I', t);
    EXECUTE format('CREATE POLICY "mitarbeiter_readonly_ins" ON %I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.my_role_name() IS DISTINCT FROM ''Mitarbeiter'')', t);
    EXECUTE format('CREATE POLICY "mitarbeiter_readonly_upd" ON %I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.my_role_name() IS DISTINCT FROM ''Mitarbeiter'') WITH CHECK (public.my_role_name() IS DISTINCT FROM ''Mitarbeiter'')', t);
    EXECUTE format('CREATE POLICY "mitarbeiter_readonly_del" ON %I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.my_role_name() IS DISTINCT FROM ''Mitarbeiter'')', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
