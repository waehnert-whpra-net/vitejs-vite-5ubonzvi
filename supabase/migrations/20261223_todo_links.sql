-- ToDo: Aufgabe mit genau einer Einheit, Nutzung oder einem Gastro-Event verknüpfen
-- Die bestehenden RLS-Regeln für todo_tasks gelten unverändert (zeilenbasiert).

ALTER TABLE todo_tasks
  ADD COLUMN IF NOT EXISTS unit_id        uuid REFERENCES property_units(id)  ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS usage_id       uuid REFERENCES property_usages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS group_usage_id uuid REFERENCES group_usages(id)    ON DELETE SET NULL;

ALTER TABLE todo_tasks DROP CONSTRAINT IF EXISTS todo_tasks_single_link;
ALTER TABLE todo_tasks ADD CONSTRAINT todo_tasks_single_link
  CHECK (num_nonnulls(unit_id, usage_id, group_usage_id) <= 1);

CREATE INDEX IF NOT EXISTS todo_tasks_unit_idx  ON todo_tasks (unit_id)        WHERE unit_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS todo_tasks_usage_idx ON todo_tasks (usage_id)       WHERE usage_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS todo_tasks_group_idx ON todo_tasks (group_usage_id) WHERE group_usage_id IS NOT NULL;
