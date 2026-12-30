-- A pending registration retains its selected preset until activation. Existing pending rows use the neutral fallback.
ALTER TABLE portal_registration_verifications ADD COLUMN profile_image_url TEXT;
