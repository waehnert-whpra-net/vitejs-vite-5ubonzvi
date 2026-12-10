-- Saunameister darf Nutzungen der Sauna-Einheit anlegen (nur mit sich selbst als Verantwortlichem)
-- und Kontakte anlegen (nur "für alle sichtbar").
-- Voraussetzung: 20261210_saunameister_rls.sql und 20261210_saunameister_contacts_rls.sql wurden ausgeführt.
-- "Er selbst" = aktiver Kontakt, dessen email_main der Login-E-Mail-Adresse entspricht.

-- ── Eigener Kontakt ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_contact_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id
  FROM contacts c
  WHERE c.is_active
    AND c.email_main IS NOT NULL
    AND lower(trim(c.email_main)) = lower(trim(auth.jwt() ->> 'email'))
  ORDER BY c.created_at
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_contact()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('id', c.id, 'first_name', c.first_name, 'last_name', c.last_name)
  FROM contacts c
  WHERE c.id = public.my_contact_id();
$$;

GRANT EXECUTE ON FUNCTION public.my_contact_id()  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_contact() TO authenticated;

-- ── property_usages: Anlegen/Ändern nur mit sich selbst als Verantwortlichem ──────────────
DROP POLICY IF EXISTS "usages_insert_saunameister" ON property_usages;
DROP POLICY IF EXISTS "usages_update_saunameister" ON property_usages;

CREATE POLICY "usages_insert_saunameister"
  ON property_usages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_saunameister()
    AND public.is_sauna_unit(unit_id)
    AND created_by_user_id = auth.uid()
    AND responsible_contact_id = public.my_contact_id()
  );

CREATE POLICY "usages_update_saunameister"
  ON property_usages
  FOR UPDATE
  TO authenticated
  USING (
    public.is_saunameister()
    AND public.is_sauna_unit(unit_id)
    AND created_by_user_id = auth.uid()
  )
  WITH CHECK (
    public.is_saunameister()
    AND public.is_sauna_unit(unit_id)
    AND created_by_user_id = auth.uid()
    AND responsible_contact_id = public.my_contact_id()
  );

-- ── contacts: Saunameister legt Kontakte an (nur öffentlich, created_by = er selbst) ─────
DROP POLICY IF EXISTS "contacts_insert_saunameister" ON contacts;
DROP POLICY IF EXISTS "contacts_update_saunameister" ON contacts;

CREATE POLICY "contacts_insert_saunameister"
  ON contacts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_saunameister()
    AND COALESCE(visibility, 'public') = 'public'
    AND created_by = auth.uid()
  );

CREATE POLICY "contacts_update_saunameister"
  ON contacts
  FOR UPDATE
  TO authenticated
  USING (
    public.is_saunameister()
    AND created_by = auth.uid()
  )
  WITH CHECK (
    public.is_saunameister()
    AND COALESCE(visibility, 'public') = 'public'
    AND created_by = auth.uid()
  );

-- ── Zusatztabellen des Kontakts (Kontaktarten, Adressen, Kommunikation, Beziehungen) ─────
-- Lesen: wenn der Kontakt für Saunameister sichtbar ist (öffentlich)
-- Schreiben: nur bei selbst angelegten Kontakten
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['contact_type_assignments','contact_addresses','contact_communications','contact_relations']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_read_saunameister',  t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_write_saunameister', t);

    EXECUTE format($f$
      CREATE POLICY %I ON %I FOR SELECT TO authenticated
      USING (
        public.is_saunameister()
        AND EXISTS (
          SELECT 1 FROM contacts c
          WHERE c.id = %I.contact_id AND COALESCE(c.visibility, 'public') = 'public'
        )
      )$f$, t || '_read_saunameister', t, t);

    EXECUTE format($f$
      CREATE POLICY %I ON %I FOR ALL TO authenticated
      USING (
        public.is_saunameister()
        AND EXISTS (SELECT 1 FROM contacts c WHERE c.id = %I.contact_id AND c.created_by = auth.uid())
      )
      WITH CHECK (
        public.is_saunameister()
        AND EXISTS (SELECT 1 FROM contacts c WHERE c.id = %I.contact_id AND c.created_by = auth.uid())
      )$f$, t || '_write_saunameister', t, t, t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
