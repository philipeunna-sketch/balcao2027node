-- Append-only administrative account history. Existing data remains unchanged.
CREATE TABLE IF NOT EXISTS portal_user_history (
  id TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  detail TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_user_history_owner_created_idx ON portal_user_history(user_id,created_at,id);
