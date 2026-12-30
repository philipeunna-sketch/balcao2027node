-- The running portal uses the modern setting_key and setting_value names.
SET search_path TO balcao, pg_catalog;
ALTER TABLE portal_settings RENAME COLUMN "key" TO setting_key;
ALTER TABLE portal_settings RENAME COLUMN "value" TO setting_value;
