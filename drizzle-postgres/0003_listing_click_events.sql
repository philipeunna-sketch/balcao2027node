CREATE TABLE IF NOT EXISTS "portal_listing_click_events" (
 "event_id" text PRIMARY KEY NOT NULL,
 "listing_id" text NOT NULL,
 "occurred_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "portal_listing_click_listing_idx" ON "portal_listing_click_events" USING btree ("listing_id","occurred_at");
--> statement-breakpoint
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='portal_virtual_stores' AND column_name='purchase_mode') THEN
  ALTER TABLE "portal_virtual_stores" ADD COLUMN "purchase_mode" text NOT NULL DEFAULT 'classified';
  UPDATE "portal_virtual_stores" s SET "purchase_mode"='affiliate' WHERE s.is_demo=0 AND EXISTS(SELECT 1 FROM "portal_store_listings" l WHERE l.store_id=s.id AND (LOWER(TRIM(l.external_url)) LIKE 'https://_%' OR LOWER(TRIM(l.external_url)) LIKE 'http://_%'));
 END IF;
END $$;
