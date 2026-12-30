-- Create an institutional account only if the requested advertiser does not exist.
-- Internal identifier is not a CPF/CNPJ. The random unusable hash gives no person credentials.
INSERT INTO portal_users(account_type,tax_id,email,name,whatsapp,is_admin,password_salt,password_hash,status,plan_code,plan_name,ad_limit,active_ads,verified_at,created_at,updated_at)
SELECT 'empresa','IMPORTADO:'||lower(hex(randomblob(16))),'balcao-anuncios@jornalbalcao.invalid','Balcão Anúncios','',0,hex(randomblob(32)),hex(randomblob(32)),'active','free-10','Plano Gratuito',10,0,'',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE EXISTS(SELECT 1 FROM portal_banners_pro WHERE deleted_at IS NULL) AND NOT EXISTS(SELECT 1 FROM portal_users WHERE lower(replace(replace(trim(name),'ã','a'),'ú','u'))='balcao anuncios' OR lower(email)='balcao-anuncios@jornalbalcao.invalid');
--> statement-breakpoint
INSERT OR IGNORE INTO portal_banner_pro_archive(id,kind,payload,archived_at)
SELECT 'managed-banner-20261230:'||id,'placement_migration',json_object('id',id,'before',json(payload)),strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM portal_banners_pro WHERE deleted_at IS NULL;
--> statement-breakpoint
UPDATE portal_banners_pro SET payload=json_set(payload,'$.billingUserId',CASE WHEN json_type(payload,'$.billingUserId') IS NULL THEN json_extract(payload,'$.userId') ELSE json_extract(payload,'$.billingUserId') END,'$.userId',(SELECT id FROM portal_users WHERE is_admin=0 AND (lower(replace(replace(trim(name),'ã','a'),'ú','u'))='balcao anuncios' OR (lower(email)='balcao-anuncios@jornalbalcao.invalid' AND name='Balcão Anúncios')) ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,id LIMIT 1))
WHERE deleted_at IS NULL AND EXISTS(SELECT 1 FROM portal_users WHERE is_admin=0 AND (lower(replace(replace(trim(name),'ã','a'),'ú','u'))='balcao anuncios' OR (lower(email)='balcao-anuncios@jornalbalcao.invalid' AND name='Balcão Anúncios')));
--> statement-breakpoint
-- The mobile government campaign previously appeared in these top slots via fixed display.
-- Restore equivalent placement explicitly, retaining the historical desktop lateral metrics.
INSERT OR IGNORE INTO portal_banner_pro_placements(id,banner_id,placement,device)
SELECT b.id||':'||p.code,b.id,p.code,'mobile'
FROM portal_banners_pro b CROSS JOIN (SELECT 'CATEGORIA_TOPO_MOBILE' code UNION ALL SELECT 'DETALHE_TOPO_MOBILE') p
WHERE b.id='083a34a2-cf21-428c-af4b-eb982d81244a' AND b.deleted_at IS NULL AND json_extract(b.payload,'$.type')='script' AND instr(json_extract(b.payload,'$.scriptCode'),'eyJjciI6MjQ2NDQ1LCJjYSI6NzMyMSwicGwiOjE2OTMwMX0=')>0;
--> statement-breakpoint
DELETE FROM portal_banner_pro_placements WHERE banner_id='083a34a2-cf21-428c-af4b-eb982d81244a' AND placement='DETALHE_LATERAL_DESKTOP';
--> statement-breakpoint
UPDATE portal_banners_pro SET payload=json_set(payload,'$.placements',json((SELECT json_group_array(placement) FROM portal_banner_pro_placements WHERE banner_id=portal_banners_pro.id)))
WHERE id='083a34a2-cf21-428c-af4b-eb982d81244a' AND deleted_at IS NULL;

--> statement-breakpoint
INSERT OR IGNORE INTO portal_advertiser_slugs(slug,user_id,is_current)
SELECT 'balcao-anuncios',id,1 FROM portal_users WHERE is_admin=0 AND name='Balcão Anúncios' AND NOT EXISTS(SELECT 1 FROM portal_advertiser_slugs WHERE user_id=portal_users.id AND is_current=1) ORDER BY id LIMIT 1;
