CREATE TABLE IF NOT EXISTS `portal_advertiser_verifications` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`email_verified` integer DEFAULT 0 NOT NULL,
	`whatsapp_verified` integer DEFAULT 0 NOT NULL,
	`profile_verified` integer DEFAULT 0 NOT NULL,
	`email_fingerprint` text,
	`whatsapp_fingerprint` text,
	`profile_fingerprint` text,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL
);
