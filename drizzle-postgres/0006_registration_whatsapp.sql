ALTER TABLE portal_registration_verifications ADD COLUMN IF NOT EXISTS verification_channel text NOT NULL DEFAULT 'legacy';
--> statement-breakpoint
ALTER TABLE portal_registration_verifications ADD COLUMN IF NOT EXISTS whatsapp_accepted_at text;
--> statement-breakpoint
ALTER TABLE portal_registration_verifications ADD COLUMN IF NOT EXISTS resend_count integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE portal_registration_verifications ADD COLUMN IF NOT EXISTS last_delivery_attempt_at text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_registration_delivery_limits (scope_hash text PRIMARY KEY NOT NULL, attempts integer NOT NULL DEFAULT 0, expires_at text NOT NULL);
