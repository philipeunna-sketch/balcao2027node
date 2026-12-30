-- Data only: exact former selectable presets become the corresponding branded WebP.
-- Keep uploaded images, institutional avatars and all account timestamps intact.
UPDATE portal_users SET profile_image_url=CASE profile_image_url
 WHEN '/assets/avatars/neutral.svg' THEN '/assets/avatars/neutral-polo-v2.webp'
 WHEN '/assets/avatars/male.svg' THEN '/assets/avatars/male-polo-v2.webp'
 WHEN '/assets/avatars/female.svg' THEN '/assets/avatars/female-polo-v2.webp' END
 WHERE profile_image_url IN ('/assets/avatars/neutral.svg','/assets/avatars/male.svg','/assets/avatars/female.svg');
--> statement-breakpoint
-- The original institutional exceptions apply only to genuinely missing avatars.
UPDATE portal_users SET profile_image_url=CASE
 WHEN lower(trim(email))='achadinhos@jornalbalcao.invalid' AND account_type='empresa' AND name='Achadinhos Balcão' THEN '/assets/achadinhos-avatar.svg'
 WHEN lower(trim(email)) IN ('importacao@balcao.com','importacao@balcao.com.br','importacao@palcao.com.br') AND (plan_code='import-unlimited' OR tax_id='IMPORTADOR-SISTEMA') THEN '/assets/avatars/balcao.svg'
 ELSE '/assets/avatars/neutral-polo-v2.webp' END
 WHERE COALESCE(is_admin,0)=0 AND (profile_image_url IS NULL OR trim(profile_image_url)='');
--> statement-breakpoint
-- Only the existing avatar key is changed. Keep explicit visibility and other fields unchanged.
-- The CASE guard protects mixed or malformed legacy JSON from aborting the migration.
UPDATE portal_public_profiles SET payload=json_set(payload,'$.avatar',CASE json_extract(payload,'$.avatar')
 WHEN '/assets/avatars/neutral.svg' THEN '/assets/avatars/neutral-polo-v2.webp'
 WHEN '/assets/avatars/male.svg' THEN '/assets/avatars/male-polo-v2.webp'
 WHEN '/assets/avatars/female.svg' THEN '/assets/avatars/female-polo-v2.webp' END)
 WHERE CASE WHEN json_valid(payload) THEN json_extract(payload,'$.avatar') IN ('/assets/avatars/neutral.svg','/assets/avatars/male.svg','/assets/avatars/female.svg') ELSE 0 END;
