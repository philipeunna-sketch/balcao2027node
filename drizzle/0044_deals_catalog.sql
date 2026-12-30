CREATE TABLE IF NOT EXISTS portal_deal_categories (id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_deal_catalog (deal_id TEXT PRIMARY KEY NOT NULL,slug TEXT UNIQUE NOT NULL,description TEXT NOT NULL DEFAULT '',product_description TEXT NOT NULL DEFAULT '',images_json TEXT NOT NULL DEFAULT '[]',category_id TEXT NOT NULL DEFAULT '',portal_categories_json TEXT NOT NULL DEFAULT '[]',show_home INTEGER NOT NULL DEFAULT 1,show_detail INTEGER NOT NULL DEFAULT 0,show_category INTEGER NOT NULL DEFAULT 0,countdown_enabled INTEGER NOT NULL DEFAULT 1,publish_mode TEXT NOT NULL DEFAULT 'direct',access_count INTEGER NOT NULL DEFAULT 0,deleted_at TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_deal_catalog_category_idx ON portal_deal_catalog(category_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_deal_access_events (event_id TEXT PRIMARY KEY NOT NULL,deal_id TEXT NOT NULL,session_id TEXT NOT NULL,event_type TEXT NOT NULL,occurred_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_deal_access_deal_idx ON portal_deal_access_events(deal_id,session_id,event_type);
