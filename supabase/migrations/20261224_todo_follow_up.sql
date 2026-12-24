-- ToDo: Wiedervorlagedatum
ALTER TABLE todo_tasks ADD COLUMN IF NOT EXISTS follow_up_date date;
