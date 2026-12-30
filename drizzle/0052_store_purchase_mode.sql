ALTER TABLE portal_virtual_stores ADD COLUMN purchase_mode TEXT NOT NULL DEFAULT 'classified' CONSTRAINT portal_virtual_stores_purchase_mode_check CHECK(purchase_mode IN ('classified','affiliate'));
--> statement-breakpoint
UPDATE portal_virtual_stores SET purchase_mode='affiliate' WHERE is_demo=0 AND EXISTS(SELECT 1 FROM portal_store_listings l WHERE l.store_id=portal_virtual_stores.id AND (LOWER(TRIM(l.external_url)) LIKE 'https://_%' OR LOWER(TRIM(l.external_url)) LIKE 'http://_%'));
