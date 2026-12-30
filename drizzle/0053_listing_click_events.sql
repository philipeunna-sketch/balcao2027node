-- Only new, consented internal listing card clicks; existing contact/video analytics are untouched.
CREATE TABLE IF NOT EXISTS portal_listing_click_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  listing_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_listing_click_listing_idx ON portal_listing_click_events(listing_id,occurred_at);
