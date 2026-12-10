-- RLS für die Rolle "Saunameister"
-- Die bestehenden Policies (usages_read/usages_write, units_read/units_write) prüfen
-- user_has_permission(auth.uid(), 'contacts', ...). Die Rolle Saunameister hat dort
-- bewusst keine Rechte (sonst sähe sie ALLE Kontakte, Einheiten und Nutzungen).
-- Statt dessen kommen ZUSÄTZLICHE Policies (mehrere Policies wirken per OR), die nur die
-- Sauna-Einheit freigeben. Name der Einheit: 'Saunafloß und Ruheraum'.

-- ── Hilfsfunktionen (SECURITY DEFINER, damit keine Policy-Rekursion entsteht) ─────────────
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

CREATE OR REPLACE FUNCTION public.is_sauna_unit(p_unit_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM property_units
    WHERE id = p_unit_id
      AND name = 'Saunafloß und Ruheraum'
  );
$$;

-- ── property_units: Saunameister darf nur die Sauna-Einheit lesen ────────────────────────
DROP POLICY IF EXISTS "units_read_saunameister" ON property_units;
CREATE POLICY "units_read_saunameister"
  ON property_units
  FOR SELECT
  TO authenticated
  USING (public.is_saunameister() AND name = 'Saunafloß und Ruheraum');

-- ── property_usages: lesen = alle Sauna-Nutzungen; schreiben = nur eigene Sauna-Nutzungen ─
DROP POLICY IF EXISTS "usages_read_saunameister"   ON property_usages;
DROP POLICY IF EXISTS "usages_insert_saunameister" ON property_usages;
DROP POLICY IF EXISTS "usages_update_saunameister" ON property_usages;
DROP POLICY IF EXISTS "usages_delete_saunameister" ON property_usages;

CREATE POLICY "usages_read_saunameister"
  ON property_usages
  FOR SELECT
  TO authenticated
  USING (public.is_saunameister() AND public.is_sauna_unit(unit_id));

CREATE POLICY "usages_insert_saunameister"
  ON property_usages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_saunameister()
    AND public.is_sauna_unit(unit_id)
    AND created_by_user_id = auth.uid()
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
  );

CREATE POLICY "usages_delete_saunameister"
  ON property_usages
  FOR DELETE
  TO authenticated
  USING (
    public.is_saunameister()
    AND public.is_sauna_unit(unit_id)
    AND created_by_user_id = auth.uid()
  );

NOTIFY pgrst, 'reload schema';
