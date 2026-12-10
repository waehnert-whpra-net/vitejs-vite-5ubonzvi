-- Saunameister darf Kontakte lesen, die "für alle sichtbar" sind (visibility = 'public').
-- Zusätzliche SELECT-Policy; die bestehenden Contact-Policies bleiben unverändert.
-- Kontakte mit Sichtbarkeit 'internal' bleiben für den Saunameister unsichtbar.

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

DROP POLICY IF EXISTS "contacts_read_saunameister_public" ON contacts;
CREATE POLICY "contacts_read_saunameister_public"
  ON contacts
  FOR SELECT
  TO authenticated
  USING (
    public.is_saunameister()
    AND COALESCE(visibility, 'public') = 'public'
  );

NOTIFY pgrst, 'reload schema';
