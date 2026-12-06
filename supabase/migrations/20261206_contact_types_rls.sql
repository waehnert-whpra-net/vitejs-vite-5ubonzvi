-- RLS-Policies für contact_types
-- Alle eingeloggten Nutzer dürfen lesen
-- Schreiben (insert/update/delete) nur für Admins (Nutzer mit einer Rolle in user_roles)

-- Sicherstellen dass RLS aktiviert ist
ALTER TABLE contact_types ENABLE ROW LEVEL SECURITY;

-- Alte Policies entfernen falls vorhanden
DROP POLICY IF EXISTS "contact_types_select" ON contact_types;
DROP POLICY IF EXISTS "contact_types_insert" ON contact_types;
DROP POLICY IF EXISTS "contact_types_update" ON contact_types;
DROP POLICY IF EXISTS "contact_types_delete" ON contact_types;

-- SELECT: alle authentifizierten Nutzer dürfen lesen
CREATE POLICY "contact_types_select"
  ON contact_types
  FOR SELECT
  TO authenticated
  USING (true);

-- INSERT/UPDATE/DELETE: nur Nutzer mit einer Rolle in user_roles (= hat Zugang zur App)
CREATE POLICY "contact_types_insert"
  ON contact_types
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_roles WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "contact_types_update"
  ON contact_types
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_roles WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "contact_types_delete"
  ON contact_types
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_roles WHERE user_id = auth.uid()
    )
  );
