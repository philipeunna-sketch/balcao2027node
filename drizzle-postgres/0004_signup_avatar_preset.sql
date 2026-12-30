-- Keep the signup schema aligned on PostgreSQL without altering existing pending records.
ALTER TABLE portal_registration_verifications ADD COLUMN IF NOT EXISTS profile_image_url text;
