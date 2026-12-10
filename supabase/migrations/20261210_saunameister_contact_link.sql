-- Feste Zuordnung Benutzer -> Kontakt (Nutzer & Rechte), hat Vorrang vor der E-Mail-Suche
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.my_contact_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    -- 1. feste Zuordnung im Benutzerprofil
    (SELECT up.contact_id FROM user_profiles up WHERE up.id = auth.uid()),
    -- 2. Fallback: Kontakt mit passender E-Mail (Haupt-E-Mail vor Kommunikationsdaten)
    (
      SELECT c.id
      FROM contacts c
      WHERE COALESCE(c.is_active, true)
        AND (
          lower(trim(c.email_main)) = lower(trim(auth.jwt() ->> 'email'))
          OR EXISTS (
            SELECT 1 FROM contact_communications cc
            WHERE cc.contact_id = c.id
              AND lower(trim(cc.value)) = lower(trim(auth.jwt() ->> 'email'))
          )
        )
      ORDER BY
        (lower(trim(c.email_main)) = lower(trim(auth.jwt() ->> 'email'))) DESC NULLS LAST,
        c.created_at
      LIMIT 1
    )
  );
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

-- Für die Seite "Nutzer & Rechte" (nur Super-Admin)
CREATE OR REPLACE FUNCTION public.get_user_contact(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.name = 'Super-Admin'
  ) THEN
    RAISE EXCEPTION 'Nur Super-Admins dürfen Kontaktzuordnungen sehen';
  END IF;

  RETURN (
    SELECT jsonb_build_object('id', c.id, 'first_name', c.first_name, 'last_name', c.last_name)
    FROM user_profiles up
    JOIN contacts c ON c.id = up.contact_id
    WHERE up.id = p_user_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_user_contact(p_user_id uuid, p_contact_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.name = 'Super-Admin'
  ) THEN
    RAISE EXCEPTION 'Nur Super-Admins dürfen Kontaktzuordnungen ändern';
  END IF;

  INSERT INTO user_profiles (id, contact_id)
  VALUES (p_user_id, p_contact_id)
  ON CONFLICT (id) DO UPDATE SET contact_id = EXCLUDED.contact_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.my_contact_id()                  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_contact()                 TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_contact(uuid)           TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_contact(uuid, uuid)     TO authenticated;

NOTIFY pgrst, 'reload schema';
