-- Add responsible_contact_id to property_usages (single usages, not just GastroEvents)
ALTER TABLE property_usages
  ADD COLUMN IF NOT EXISTS responsible_contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL;
