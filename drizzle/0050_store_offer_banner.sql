-- Separate offers artwork from the existing storefront header; no existing photos/data changed.
ALTER TABLE portal_virtual_stores ADD COLUMN offer_banner_url TEXT;
