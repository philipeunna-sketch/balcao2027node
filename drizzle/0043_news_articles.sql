CREATE TABLE IF NOT EXISTS `portal_news_articles` (
 `id` integer PRIMARY KEY NOT NULL,
 `slug` text NOT NULL UNIQUE,
 `source_key` text UNIQUE,
 `source_slug` text,
 `source_url` text UNIQUE,
 `article_json` text NOT NULL,
 `category_key` text DEFAULT '' NOT NULL,
 `published_at` text NOT NULL,
 `modified_at` text NOT NULL,
 `editor_edited_at` text,
 `deleted_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `portal_news_articles_active_date_idx` ON `portal_news_articles` (`deleted_at`,`published_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `portal_news_articles_category_date_idx` ON `portal_news_articles` (`deleted_at`,`category_key`,`published_at`);
