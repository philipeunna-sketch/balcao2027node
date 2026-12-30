CREATE TABLE `portal_deals` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`merchant` text NOT NULL,
	`source_url` text NOT NULL,
	`source_key` text NOT NULL,
	`affiliate_url` text DEFAULT '' NOT NULL,
	`image_url` text DEFAULT '' NOT NULL,
	`price_cents` integer,
	`price_note` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'Manual' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`found_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`published_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `portal_deals_source_key_idx` ON `portal_deals` (`source_key`);--> statement-breakpoint
CREATE INDEX `portal_deals_public_idx` ON `portal_deals` (`status`,`published_at`);