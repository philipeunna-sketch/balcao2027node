CREATE TABLE IF NOT EXISTS portal_video_click_events(event_id TEXT PRIMARY KEY NOT NULL,listing_id TEXT NOT NULL,event_type TEXT NOT NULL,contact_field TEXT,occurred_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_video_click_listing_idx ON portal_video_click_events(listing_id,occurred_at);
