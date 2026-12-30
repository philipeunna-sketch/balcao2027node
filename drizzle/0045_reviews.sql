CREATE TABLE IF NOT EXISTS portal_reviews (
 id TEXT PRIMARY KEY NOT NULL,target_kind TEXT NOT NULL,target_id TEXT NOT NULL,target_title TEXT NOT NULL,target_url TEXT NOT NULL,user_id INTEGER NOT NULL,author_name TEXT NOT NULL,rating INTEGER NOT NULL CONSTRAINT portal_reviews_rating_check CHECK(rating BETWEEN 1 AND 5),comment TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',revision TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,moderated_at TEXT,moderated_by INTEGER,reason TEXT);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS portal_reviews_user_target_idx ON portal_reviews(target_kind,target_id,user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_reviews_target_status_idx ON portal_reviews(target_kind,target_id,status,created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_reviews_status_idx ON portal_reviews(status,created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_review_media (id TEXT PRIMARY KEY NOT NULL,review_id TEXT NOT NULL,object_key TEXT NOT NULL UNIQUE,content_type TEXT NOT NULL,size INTEGER NOT NULL,kind TEXT NOT NULL,position INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_review_media_review_idx ON portal_review_media(review_id,position);
