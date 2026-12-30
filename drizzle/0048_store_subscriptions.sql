ALTER TABLE portal_virtual_stores ADD COLUMN featured_limit INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE portal_virtual_stores ADD COLUMN payment_verified INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE portal_virtual_stores ADD COLUMN access_enabled INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
-- Preserve only previously authorized, dated legacy subscriptions. No new paid access is inferred.
UPDATE portal_virtual_stores SET payment_verified=2 WHERE is_demo=0 AND plan_code IN ('store-pro','store-unlimited') AND plan_started_at IS NOT NULL AND plan_ends_at IS NOT NULL AND julianday(plan_ends_at)>julianday(plan_started_at);
--> statement-breakpoint
UPDATE portal_virtual_stores SET access_enabled=active WHERE is_demo=0;
--> statement-breakpoint
UPDATE portal_virtual_stores SET active=0 WHERE is_demo=0 AND plan_code IN ('store-pro','store-unlimited') AND payment_verified=0;
--> statement-breakpoint
UPDATE portal_virtual_stores SET ad_limit=CASE plan_code WHEN 'store-free' THEN 50 WHEN 'store-pro' THEN 200 WHEN 'store-unlimited' THEN 999999 ELSE ad_limit END WHERE is_demo=0;
--> statement-breakpoint
DROP INDEX IF EXISTS portal_virtual_stores_user_id_unique;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS portal_virtual_stores_real_owner_idx ON portal_virtual_stores(user_id) WHERE is_demo=0;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN amount_cents INTEGER;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN payment_method TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN provider_reference TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN provider_status TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN expires_at TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN paid_at TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN period_start TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN period_end TEXT;
--> statement-breakpoint
ALTER TABLE portal_store_renewal_requests ADD COLUMN failure_reason TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS portal_store_renewals_provider_idx ON portal_store_renewal_requests(provider_reference) WHERE provider_reference IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_store_import_staging(import_id TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(import_id,id));
