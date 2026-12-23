-- SharePoint-Verbindung: Zugangsdaten + Protokoll
-- Sicherheitskonzept:
--   * Tabelle sharepoint_settings: RLS aktiv, KEINE Policies, alle Rechte für anon/authenticated entzogen
--     -> nur die Edge Functions (service_role) kommen heran, nie das Frontend.
--   * Das Client-Secret liegt verschlüsselt im Supabase Vault (nur Referenz-ID in der Tabelle).
--   * Vault-Funktionen sind ausschließlich für service_role ausführbar.
--   * Protokoll (sharepoint_audit_log): nur Super-Admin darf lesen, Einträge sind unveränderlich.
-- Voraussetzung: public.my_role_name() aus 20261214_todo.sql

CREATE EXTENSION IF NOT EXISTS supabase_vault;

CREATE TABLE IF NOT EXISTS public.sharepoint_settings (
  id                    int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  tenant_id             text,
  client_id             text,
  client_secret_id      uuid,                 -- Referenz auf vault.secrets
  secret_expires_on     date,
  site_url              text,                 -- z. B. https://firma.sharepoint.com/sites/Akten
  drive_id              text,                 -- wird beim Prüfen automatisch ermittelt
  drive_web_url         text,
  sender_email          text,                 -- Absenderpostfach für Mails (optional)
  root_restriction      text,                 -- optional: Zugriff nur unterhalb dieses Ordners, z. B. /FLOX
  invoice_template_path text NOT NULL DEFAULT '/FLOX/Templates/Briefkopf_naf.docx',
  verified_at           timestamptz,
  verified_by_name      text,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  updated_by_name       text
);

INSERT INTO public.sharepoint_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.sharepoint_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sharepoint_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sharepoint_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.sharepoint_settings TO service_role;

-- Secret im Vault ablegen bzw. ersetzen (gibt das Secret nie zurück)
CREATE OR REPLACE FUNCTION public.sharepoint_store_secret(p_secret text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_secret IS NULL OR length(p_secret) < 8 THEN
    RAISE EXCEPTION 'Secret ungültig';
  END IF;
  SELECT client_secret_id INTO v_id FROM public.sharepoint_settings WHERE id = 1;
  IF v_id IS NULL THEN
    v_id := vault.create_secret(p_secret, 'flox_sharepoint_client_secret', 'FLOX SharePoint Client Secret');
    UPDATE public.sharepoint_settings SET client_secret_id = v_id WHERE id = 1;
  ELSE
    PERFORM vault.update_secret(v_id, p_secret);
  END IF;
END;
$$;

-- Secret lesen (nur Edge Functions mit service_role)
CREATE OR REPLACE FUNCTION public.sharepoint_read_secret()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT ds.decrypted_secret
  FROM vault.decrypted_secrets ds
  JOIN public.sharepoint_settings s ON s.client_secret_id = ds.id
  WHERE s.id = 1;
$$;

REVOKE ALL ON FUNCTION public.sharepoint_store_secret(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sharepoint_read_secret()      FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sharepoint_store_secret(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sharepoint_read_secret()      TO service_role;

-- Protokoll
CREATE TABLE IF NOT EXISTS public.sharepoint_audit_log (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  user_id     uuid,
  user_email  text,
  action      text NOT NULL,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb   -- niemals Secrets
);

ALTER TABLE public.sharepoint_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sharepoint_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sharepoint_audit_log TO authenticated;
GRANT ALL ON TABLE public.sharepoint_audit_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.sharepoint_audit_log_id_seq TO service_role;

DROP POLICY IF EXISTS "sharepoint_audit_select" ON public.sharepoint_audit_log;
CREATE POLICY "sharepoint_audit_select" ON public.sharepoint_audit_log
  FOR SELECT TO authenticated
  USING (COALESCE(public.my_role_name(), '') = 'Super-Admin');

-- Einträge sind unveränderlich
CREATE OR REPLACE FUNCTION public.sharepoint_audit_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Das SharePoint-Protokoll ist unveränderlich';
END;
$$;

DROP TRIGGER IF EXISTS sharepoint_audit_no_change ON public.sharepoint_audit_log;
CREATE TRIGGER sharepoint_audit_no_change
  BEFORE UPDATE OR DELETE ON public.sharepoint_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.sharepoint_audit_immutable();
