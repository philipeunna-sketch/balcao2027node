-- Preserve legacy pending challenges; all newly created public registrations
-- explicitly select WhatsApp and must have provider acceptance before validation.
ALTER TABLE portal_registration_verifications ADD COLUMN verification_channel TEXT NOT NULL DEFAULT 'legacy';
--> statement-breakpoint
ALTER TABLE portal_registration_verifications ADD COLUMN whatsapp_accepted_at TEXT;
--> statement-breakpoint
ALTER TABLE portal_registration_verifications ADD COLUMN resend_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE portal_registration_verifications ADD COLUMN last_delivery_attempt_at TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_registration_delivery_limits (scope_hash TEXT PRIMARY KEY NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL);
