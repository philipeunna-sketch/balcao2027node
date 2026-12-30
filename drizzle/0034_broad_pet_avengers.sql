CREATE TABLE `backup_history` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`owner` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text,
	`filename` text NOT NULL,
	`storage_path` text,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`record_count` integer DEFAULT 0 NOT NULL,
	`file_count` integer DEFAULT 0 NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`integrity_hash` text,
	`error` text,
	`metadata` text NOT NULL,
	`expires_at` text,
	`lock_until` integer DEFAULT 0 NOT NULL,
	`lock_token` text
);
--> statement-breakpoint
CREATE INDEX `backup_history_status_idx` ON `backup_history` (`status`);--> statement-breakpoint
CREATE INDEX `backup_history_created_idx` ON `backup_history` (`created_at`);