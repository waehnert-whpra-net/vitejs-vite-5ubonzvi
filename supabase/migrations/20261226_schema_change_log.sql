-- Änderungsprotokoll für die Datenbankstruktur (DDL): wer/was/wann
-- Erfasst CREATE / ALTER / DROP / GRANT / COMMENT usw. (Tabellen, Spalten, Policies, Funktionen, Trigger, Views, Indizes ...)
-- Erfasst NICHT: Änderungen an Daten (Zeilen), Edge-Function-Deployments, Rollen-/Passwortänderungen.
-- Voraussetzung: public.my_role_name() aus 20261214_todo.sql

CREATE TABLE IF NOT EXISTS public.schema_change_log (
  id               bigserial PRIMARY KEY,
  at               timestamptz NOT NULL DEFAULT now(),
  event            text NOT NULL,          -- ddl_command_end | sql_drop
  command_tag      text,                   -- z. B. CREATE TABLE, ALTER TABLE, DROP POLICY
  object_type      text,
  schema_name      text,
  object_identity  text,                   -- z. B. public.todo_tasks
  session_role     text,                   -- Anmelderolle der Verbindung (im Dashboard: postgres)
  active_role      text,                   -- aktive Rolle (SET ROLE)
  application_name text,
  client_addr      inet,
  query            text                    -- gekürzter SQL-Text
);

CREATE INDEX IF NOT EXISTS schema_change_log_at_idx ON public.schema_change_log (at DESC);

ALTER TABLE public.schema_change_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.schema_change_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.schema_change_log TO authenticated;
GRANT ALL ON TABLE public.schema_change_log TO service_role;

DROP POLICY IF EXISTS "schema_change_log_select" ON public.schema_change_log;
CREATE POLICY "schema_change_log_select" ON public.schema_change_log
  FOR SELECT TO authenticated
  USING (COALESCE(public.my_role_name(), '') = 'Super-Admin');

-- Einträge sind unveränderlich (Update, Delete, Truncate werden abgelehnt)
CREATE OR REPLACE FUNCTION public.schema_change_log_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Das Änderungsprotokoll ist unveränderlich';
END;
$$;

DROP TRIGGER IF EXISTS schema_change_log_no_change ON public.schema_change_log;
CREATE TRIGGER schema_change_log_no_change
  BEFORE UPDATE OR DELETE ON public.schema_change_log
  FOR EACH ROW EXECUTE FUNCTION public.schema_change_log_immutable();

DROP TRIGGER IF EXISTS schema_change_log_no_truncate ON public.schema_change_log;
CREATE TRIGGER schema_change_log_no_truncate
  BEFORE TRUNCATE ON public.schema_change_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.schema_change_log_immutable();

-- Event-Trigger-Funktion: schreibt jede Strukturänderung ins Protokoll.
-- Fehler beim Protokollieren blockieren NIE die eigentliche Änderung (nur Warnung).
CREATE OR REPLACE FUNCTION public.log_schema_change()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  r record;
  q text;
BEGIN
  BEGIN
    q := left(current_query(), 5000);

    IF TG_EVENT = 'ddl_command_end' THEN
      FOR r IN SELECT * FROM pg_event_trigger_ddl_commands() LOOP
        CONTINUE WHEN r.in_extension;
        CONTINUE WHEN COALESCE(r.schema_name, '') LIKE 'pg\_temp%';
        INSERT INTO public.schema_change_log
          (event, command_tag, object_type, schema_name, object_identity,
           session_role, active_role, application_name, client_addr, query)
        VALUES
          (TG_EVENT, r.command_tag, r.object_type, r.schema_name, r.object_identity,
           session_user, current_setting('role', true), current_setting('application_name', true),
           inet_client_addr(), q);
      END LOOP;

    ELSIF TG_EVENT = 'sql_drop' THEN
      FOR r IN SELECT * FROM pg_event_trigger_dropped_objects() LOOP
        CONTINUE WHEN r.is_temporary;
        INSERT INTO public.schema_change_log
          (event, command_tag, object_type, schema_name, object_identity,
           session_role, active_role, application_name, client_addr, query)
        VALUES
          (TG_EVENT, 'DROP', r.object_type, r.schema_name, r.object_identity,
           session_user, current_setting('role', true), current_setting('application_name', true),
           inet_client_addr(), q);
      END LOOP;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'schema_change_log: Protokollierung fehlgeschlagen: %', SQLERRM;
  END;
END;
$$;

DROP EVENT TRIGGER IF EXISTS log_ddl_changes;
CREATE EVENT TRIGGER log_ddl_changes ON ddl_command_end EXECUTE FUNCTION public.log_schema_change();

DROP EVENT TRIGGER IF EXISTS log_ddl_drops;
CREATE EVENT TRIGGER log_ddl_drops ON sql_drop EXECUTE FUNCTION public.log_schema_change();
