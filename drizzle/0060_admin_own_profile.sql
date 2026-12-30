-- Independent, private administrator presentation; never change login credentials or role.
CREATE TABLE IF NOT EXISTS portal_admin_profiles (admin_id INTEGER PRIMARY KEY NOT NULL REFERENCES portal_admins(id) ON DELETE CASCADE,display_name TEXT NOT NULL DEFAULT '',photo_key TEXT,photo_type TEXT,photo_size INTEGER,updated_at TEXT NOT NULL);
