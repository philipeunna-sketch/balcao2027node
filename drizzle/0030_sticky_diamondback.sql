CREATE TABLE `portal_banner_pro_archive` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`archived_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `portal_banner_pro_events` (
	`id` text PRIMARY KEY NOT NULL,
	`banner_id` text NOT NULL,
	`placement` text NOT NULL,
	`device` text NOT NULL,
	`event_type` text NOT NULL,
	`session_id` text NOT NULL,
	`page_path` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `portal_banner_pro_events_report_idx` ON `portal_banner_pro_events` (`banner_id`,`created_at`,`event_type`);--> statement-breakpoint
CREATE INDEX `portal_banner_pro_events_slot_idx` ON `portal_banner_pro_events` (`placement`,`device`,`created_at`);--> statement-breakpoint
CREATE TABLE `portal_banner_pro_placements` (
	`id` text PRIMARY KEY NOT NULL,
	`banner_id` text NOT NULL,
	`placement` text NOT NULL,
	`device` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `portal_banner_pro_placement_unique` ON `portal_banner_pro_placements` (`banner_id`,`placement`);--> statement-breakpoint
CREATE INDEX `portal_banner_pro_placement_lookup` ON `portal_banner_pro_placements` (`placement`,`device`,`banner_id`);--> statement-breakpoint
CREATE TABLE `portal_banner_pro_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `portal_banners_pro` (
	`id` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`status` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `portal_banners_pro_schedule_idx` ON `portal_banners_pro` (`status`,`start_at`,`end_at`);