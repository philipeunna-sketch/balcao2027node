CREATE TABLE `portal_advertiser_slugs` (
	`slug` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`is_current` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `portal_advertiser_current_slug_idx` ON `portal_advertiser_slugs` (`user_id`) WHERE "portal_advertiser_slugs"."is_current"=1;--> statement-breakpoint
CREATE INDEX `portal_advertiser_slug_owner_idx` ON `portal_advertiser_slugs` (`user_id`);
