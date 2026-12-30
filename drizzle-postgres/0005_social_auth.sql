-- OAuth states and completion grants expire; durable identities are client-app scoped.
CREATE TABLE IF NOT EXISTS portal_social_auth_flows (state_hash TEXT PRIMARY KEY NOT NULL,browser_hash TEXT NOT NULL,provider TEXT NOT NULL,client_id TEXT NOT NULL,verifier TEXT NOT NULL,nonce TEXT NOT NULL,return_to TEXT NOT NULL,expires_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_social_identities (provider TEXT NOT NULL,client_id TEXT NOT NULL,subject TEXT NOT NULL,user_id INTEGER NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(provider,client_id,subject));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_social_auth_grants (token_hash TEXT PRIMARY KEY NOT NULL,provider TEXT NOT NULL,client_id TEXT NOT NULL,subject TEXT NOT NULL,email TEXT NOT NULL,name TEXT NOT NULL,authoritative_email INTEGER NOT NULL,return_to TEXT NOT NULL,mode TEXT NOT NULL,pending_id TEXT,email_code_hash TEXT,attempts INTEGER NOT NULL DEFAULT 0,busy INTEGER NOT NULL DEFAULT 0,expires_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_social_link_attempts (attempt_key TEXT PRIMARY KEY NOT NULL,attempts INTEGER NOT NULL,expires_at TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS portal_social_identity_user_idx ON portal_social_identities(provider,client_id,user_id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS portal_social_grants_identity_idx ON portal_social_auth_grants(provider,client_id,subject);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_social_flows_expiry_idx ON portal_social_auth_flows(expires_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_social_grants_expiry_idx ON portal_social_auth_grants(expires_at);
