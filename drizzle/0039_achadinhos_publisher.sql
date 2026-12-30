ALTER TABLE portal_deals ADD COLUMN user_id integer;
--> statement-breakpoint
ALTER TABLE portal_deals ADD COLUMN is_demo integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX portal_deals_advertiser_idx ON portal_deals (user_id,status,published_at);
