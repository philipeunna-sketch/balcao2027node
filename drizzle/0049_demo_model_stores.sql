-- Seed exclusivamente demonstrativo; exige a identidade institucional previamente cadastrada.
-- Sem o e-mail institucional, só aceita a identidade corroborada pelo slug atual e pelo
-- histórico do banner original da migração 0041. Um homônimo por si só nunca é suficiente.
-- Não cria contas, não atualiza registros e não redefine planos de usuários.
WITH owner AS (
  SELECT MIN(u.id) AS id FROM portal_users u
  WHERE u.name='Balcão Anúncios' AND u.account_type='empresa' AND u.is_admin=0 AND u.status='active'
  AND (
    lower(trim(u.email))='balcao-anuncios@jornalbalcao.invalid'
    OR (
      NOT EXISTS(SELECT 1 FROM portal_users e WHERE lower(trim(e.email))='balcao-anuncios@jornalbalcao.invalid')
      AND EXISTS(SELECT 1 FROM portal_advertiser_slugs p WHERE p.slug='balcao-anuncios' AND p.user_id=u.id AND p.is_current=1)
      AND EXISTS(SELECT 1 FROM portal_banners_pro b JOIN portal_banner_pro_archive a ON a.id='managed-banner-20261230:'||b.id AND a.kind='placement_migration'
        WHERE b.deleted_at IS NULL AND CASE WHEN json_valid(b.payload) THEN json_extract(b.payload,'$.userId') END=u.id)
    )
  )
  HAVING COUNT(*)=1
), models(id,slug,name,type,description,logo,banner,color) AS (VALUES
  ('demo-balcao-technology','balcao-tecnologia-demonstracao','Balcão Tecnologia — Demonstração','general','Exemplo fictício de loja virtual do Jornal Balcão. Nenhum produto anunciado está à venda.','/demo-stores/tech-logo.svg','/demo-stores/tech-banner.svg','#0f766e'),
  ('demo-balcao-vehicles','balcao-veiculos-demonstracao','Balcão Veículos — Demonstração','vehicle','Exemplo fictício de loja virtual do Jornal Balcão. Nenhum veículo anunciado está à venda.','/demo-stores/vehicle-logo.svg','/demo-stores/vehicle-banner.svg','#be123c'))
INSERT OR IGNORE INTO portal_virtual_stores (id,user_id,slug,name,type,description,logo_url,banner_url,primary_color,secondary_color,plan_code,ad_limit,integration_type,email,phone,whatsapp,active,is_demo,created_at,updated_at)
SELECT models.id,owner.id,slug,name,type,description,logo,banner,color,'#111827','store-free',50,'manual','','','',1,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM models CROSS JOIN owner;
--> statement-breakpoint
WITH owner AS (
  SELECT MIN(u.id) AS id FROM portal_users u
  WHERE u.name='Balcão Anúncios' AND u.account_type='empresa' AND u.is_admin=0 AND u.status='active'
  AND (
    lower(trim(u.email))='balcao-anuncios@jornalbalcao.invalid'
    OR (
      NOT EXISTS(SELECT 1 FROM portal_users e WHERE lower(trim(e.email))='balcao-anuncios@jornalbalcao.invalid')
      AND EXISTS(SELECT 1 FROM portal_advertiser_slugs p WHERE p.slug='balcao-anuncios' AND p.user_id=u.id AND p.is_current=1)
      AND EXISTS(SELECT 1 FROM portal_banners_pro b JOIN portal_banner_pro_archive a ON a.id='managed-banner-20261230:'||b.id AND a.kind='placement_migration'
        WHERE b.deleted_at IS NULL AND CASE WHEN json_valid(b.payload) THEN json_extract(b.payload,'$.userId') END=u.id)
    )
  )
  HAVING COUNT(*)=1
), examples(id,store_id,store_slug,title,description,category,subcategory,image) AS (VALUES
  ('demo-balcao-tech-smartphone','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Smartphone 6,5 pol.','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Celulares e Telefonia','Celulares e smartphones','/demo-stores/tech-smartphone.svg'),
  ('demo-balcao-tech-notebook','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Notebook para trabalho','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Informática','Notebooks','/demo-stores/tech-notebook.svg'),
  ('demo-balcao-tech-headphones','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Fone de ouvido sem fio','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Eletrônicos, Áudio e Vídeo','Áudio e som','/demo-stores/tech-headphones.svg'),
  ('demo-balcao-tech-tablet','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Tablet para estudos','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Informática','Tablets','/demo-stores/tech-tablet.svg'),
  ('demo-balcao-tech-camera','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Câmera digital compacta','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Eletrônicos, Áudio e Vídeo','Câmeras e filmadoras','/demo-stores/tech-camera.svg'),
  ('demo-balcao-tech-watch','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Relógio inteligente','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Celulares e Telefonia','Smartwatches','/demo-stores/tech-watch.svg'),
  ('demo-balcao-tech-controller','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Controle de videogame','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Eletrônicos, Áudio e Vídeo','Videogames','/demo-stores/tech-controller.svg'),
  ('demo-balcao-tech-monitor','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Monitor para escritório','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Informática','Monitores','/demo-stores/tech-monitor.svg'),
  ('demo-balcao-tech-router','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Roteador para casa','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Informática','Peças e acessórios','/demo-stores/tech-router.svg'),
  ('demo-balcao-tech-keyboard','demo-balcao-technology','balcao-tecnologia-demonstracao','DEMONSTRAÇÃO — Teclado sem fio','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Informática','Peças e acessórios','/demo-stores/tech-keyboard.svg'),
  ('demo-balcao-vehicle-hatch','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Hatch compacto','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-hatch.svg'),
  ('demo-balcao-vehicle-sedan','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Sedã familiar','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-sedan.svg'),
  ('demo-balcao-vehicle-suv','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — SUV urbano','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-suv.svg'),
  ('demo-balcao-vehicle-pickup','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Picape cabine dupla','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-pickup.svg'),
  ('demo-balcao-vehicle-van','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Van de passageiros','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-van.svg'),
  ('demo-balcao-vehicle-moto','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Moto urbana','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Motos','/demo-stores/vehicle-moto.svg'),
  ('demo-balcao-vehicle-scooter','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Scooter compacta','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Motos','/demo-stores/vehicle-scooter.svg'),
  ('demo-balcao-vehicle-sport','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Cupê esportivo','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-sport.svg'),
  ('demo-balcao-vehicle-electric','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Veículo elétrico compacto','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Carros, vans e utilitários','/demo-stores/vehicle-electric.svg'),
  ('demo-balcao-vehicle-truck','demo-balcao-vehicles','balcao-veiculos-demonstracao','DEMONSTRAÇÃO — Caminhão leve','Exemplo fictício de apresentação de anúncio. Ilustração genérica; não representa estoque, preço, disponibilidade, negociação ou venda real.','Veículos','Caminhões','/demo-stores/vehicle-truck.svg'))
INSERT OR IGNORE INTO portal_store_listings (id,store_id,slug,title,description,category,subcategory,price_cents,address,cover_image,images_json,attributes_json,external_url,source,featured,status,created_at,updated_at)
SELECT e.id,e.store_id,NULL,e.title,e.description,e.category,e.subcategory,NULL,'',e.image,json_array(e.image),'{}',NULL,'demo',0,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM examples e JOIN portal_virtual_stores s ON s.id=e.store_id AND s.slug=e.store_slug AND s.is_demo=1 AND s.active=1 JOIN owner o ON s.user_id=o.id;
