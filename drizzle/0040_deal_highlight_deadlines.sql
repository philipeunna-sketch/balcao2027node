ALTER TABLE portal_deals ADD COLUMN highlight_until text;
--> statement-breakpoint
CREATE INDEX portal_deals_highlight_idx ON portal_deals (status,highlight_until);
