-- Only empty advertiser images are replaced. Existing photos, timestamps,
-- verification, passwords, identities and administrator accounts remain untouched.
UPDATE portal_users SET profile_image_url=CASE
 WHEN lower(trim(email))='achadinhos@jornalbalcao.invalid' AND account_type='empresa' AND name='Achadinhos Balcão' THEN '/assets/achadinhos-avatar.svg'
 WHEN lower(trim(email)) IN ('importacao@balcao.com','importacao@balcao.com.br','importacao@palcao.com.br') AND (plan_code='import-unlimited' OR tax_id='IMPORTADOR-SISTEMA') THEN '/assets/avatars/balcao.svg'
 ELSE '/assets/avatars/neutral.svg' END
 WHERE COALESCE(is_admin,0)=0 AND (profile_image_url IS NULL OR trim(profile_image_url)='');
