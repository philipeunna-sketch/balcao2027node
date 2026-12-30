-- Data-only: replace the two exact old neutral defaults, never an uploaded image.
-- The approved long-haired Balcão portrait is restricted to the exact system importer identities.
UPDATE portal_users SET profile_image_url='/assets/avatars/female-polo-v2.webp'
 WHERE status='active' AND COALESCE(is_admin,0)=0
 AND lower(trim(email)) IN ('importacao@balcao.com','importacao@balcao.com.br','importacao@palcao.com.br')
 AND (plan_code='import-unlimited' OR tax_id='IMPORTADOR-SISTEMA')
 AND (profile_image_url IS NULL OR trim(profile_image_url)='' OR profile_image_url IN ('/assets/avatars/neutral.svg','/assets/avatars/neutral-polo-v2.webp'));
--> statement-breakpoint
UPDATE portal_users SET profile_image_url=CASE
 WHEN lower(trim(email))='achadinhos@jornalbalcao.invalid' AND account_type='empresa' AND name='Achadinhos Balcão' AND (profile_image_url IS NULL OR trim(profile_image_url)='') THEN '/assets/achadinhos-avatar.svg'
 ELSE '/assets/avatars/neutral-user-v3.svg' END
 WHERE status='active' AND COALESCE(is_admin,0)=0 AND (profile_image_url IS NULL OR trim(profile_image_url)='' OR profile_image_url IN ('/assets/avatars/neutral.svg','/assets/avatars/neutral-polo-v2.webp'));
--> statement-breakpoint
-- Only the exact prior neutral selection is changed. Respect explicit visibility and every other JSON field.
UPDATE portal_public_profiles SET payload=json_set(payload,'$.avatar','/assets/avatars/neutral-user-v3.svg')
 WHERE user_id IN (SELECT id FROM portal_users WHERE status='active' AND COALESCE(is_admin,0)=0)
 AND CASE WHEN json_valid(payload) THEN json_extract(payload,'$.avatar') IN ('/assets/avatars/neutral.svg','/assets/avatars/neutral-polo-v2.webp') ELSE 0 END;
