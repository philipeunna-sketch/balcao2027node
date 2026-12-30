-- Date only, from the actual authenticated customer session. No manufactured historical activity.
ALTER TABLE portal_users ADD COLUMN last_access_at TEXT;
--> statement-breakpoint
UPDATE portal_users SET last_access_at=(SELECT substr(MAX(s.created_at),1,10) FROM portal_customer_sessions s WHERE s.user_id=portal_users.id)
WHERE last_access_at IS NULL AND EXISTS(SELECT 1 FROM portal_customer_sessions s WHERE s.user_id=portal_users.id);
