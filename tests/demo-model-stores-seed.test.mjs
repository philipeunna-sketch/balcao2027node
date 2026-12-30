import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,existsSync} from 'node:fs';

const folder=new URL('../drizzle/',import.meta.url);
const seed=()=>readFileSync(new URL('0049_demo_model_stores.sql',folder),'utf8');
const addUser=(db,id,email,name='Balcão Anúncios',admin=0)=>db.prepare(`INSERT INTO portal_users(id,account_type,tax_id,email,name,whatsapp,is_admin,password_salt,password_hash,status,plan_code,plan_name,ad_limit,active_ads,verified_at,created_at,updated_at) VALUES(?,'empresa',?,?,?,'',?,'fixture','fixture','active','free-10','Plano Gratuito',10,0,'','2026-01-01','2026-01-01')`).run(id,'IMPORTADO:fixture-'+id,email,name,admin);
function fixture(){
  const db=new DatabaseSync(':memory:');
  for(const file of readdirSync(folder).filter(x=>x.endsWith('.sql')&&x<'0049_').sort())db.exec(readFileSync(new URL(file,folder),'utf8'));
  return db;
}

test('demo stores use only the exact institutional account, coexist with its real store, and do not duplicate',()=>{
  const db=fixture();
  try{
    addUser(db,7001,'balcao-anuncios@jornalbalcao.invalid');
    addUser(db,7002,'other@example.invalid');
    db.prepare(`INSERT INTO portal_virtual_stores(id,user_id,slug,name,type,active,is_demo,created_at,updated_at)VALUES('real-1',7001,'real-1','Loja real','general',1,0,'2026-01-01','2026-01-01')`).run();
    db.exec(seed());db.exec(seed());
    const stores=db.prepare(`SELECT * FROM portal_virtual_stores WHERE is_demo=1 ORDER BY id`).all();
    assert.equal(stores.length,2);
    for(const s of stores){assert.equal(s.user_id,7001);assert.equal(s.active,1);assert.match(s.name,/Demonstração/);for(const key of ['email','phone','whatsapp','address'])assert.equal(s[key],'');assert.equal(s.website_url,null);assert.equal(s.payment_verified,0);assert.ok(existsSync(new URL('../public'+s.logo_url,import.meta.url)));assert.ok(existsSync(new URL('../public'+s.banner_url,import.meta.url)));}
    const ads=db.prepare(`SELECT * FROM portal_store_listings WHERE source='demo'`).all();assert.equal(ads.length,20);
    for(const store of stores)assert.equal(ads.filter(x=>x.store_id===store.id).length,10);
    for(const ad of ads){assert.match(ad.title,/^DEMONSTRAÇÃO/);assert.equal(ad.price_cents,null);assert.equal(ad.address,'');assert.equal(ad.external_url,null);assert.equal(ad.status,'active');assert.equal(ad.featured,0);assert.deepEqual(JSON.parse(ad.images_json),[ad.cover_image]);assert.match(readFileSync(new URL('../public'+ad.cover_image,import.meta.url),'utf8'),/DEMONSTRAÇÃO/);}
    assert.equal(db.prepare(`SELECT name FROM portal_virtual_stores WHERE id='real-1'`).get().name,'Loja real');
    assert.throws(()=>db.prepare(`INSERT INTO portal_virtual_stores(id,user_id,slug,name,type,active,is_demo,created_at,updated_at)VALUES('real-2',7001,'real-2','Outra loja real','general',1,0,'2026-01-01','2026-01-01')`).run());
  }finally{db.close();}
});

test('a homonymous advertiser or an admin is not treated as the institutional owner',()=>{
  for (const [email,admin] of [['homonym@example.invalid',0],['balcao-anuncios@jornalbalcao.invalid',1]]){
    const db=fixture();try{addUser(db,7001,email,'Balcão Anúncios',admin);db.exec(seed());assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_virtual_stores WHERE is_demo=1').get().n,0);assert.equal(db.prepare("SELECT COUNT(*) n FROM portal_store_listings WHERE source='demo'").get().n,0);}finally{db.close();}
  }
});

test('a legacy account needs the canonical slug AND original 0041 banner archive evidence',()=>{
  const db=fixture();
  try{
    addUser(db,7001,'legacy-institution@example.invalid');
    addUser(db,7002,'homonym@example.invalid');
    db.prepare("INSERT INTO portal_advertiser_slugs(slug,user_id,is_current)VALUES('balcao-anuncios',7001,1)").run();
    db.prepare("INSERT INTO portal_banners_pro(id,payload,status,start_at,created_at,updated_at)VALUES('banner-fixture',?,'active','2026-01-01','2026-01-01','2026-01-01')").run(JSON.stringify({userId:7001,type:'image'}));
    db.exec(seed());
    assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_virtual_stores WHERE is_demo=1').get().n,0);
    db.prepare("INSERT INTO portal_banner_pro_archive(id,kind,payload,archived_at)VALUES('managed-banner-20261230:banner-fixture','placement_migration',?,'2026-12-30')").run(JSON.stringify({id:'banner-fixture',before:{userId:7002}}));
    db.exec(seed());
    assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_virtual_stores WHERE is_demo=1 AND user_id=7001').get().n,2);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM portal_virtual_stores WHERE is_demo=1 AND user_id=7002").get().n,0);
  }finally{db.close();}
});

test('an existing exact seed email blocks the legacy fallback instead of silently choosing another account',()=>{
  const db=fixture();try{
    addUser(db,7001,'legacy-institution@example.invalid');
    addUser(db,7002,'balcao-anuncios@jornalbalcao.invalid','Outra Pessoa');
    db.prepare("INSERT INTO portal_advertiser_slugs(slug,user_id,is_current)VALUES('balcao-anuncios',7001,1)").run();
    db.prepare("INSERT INTO portal_banners_pro(id,payload,status,start_at,created_at,updated_at)VALUES('banner-fixture',?,'active','2026-01-01','2026-01-01','2026-01-01')").run(JSON.stringify({userId:7001,type:'image'}));
    db.prepare("INSERT INTO portal_banner_pro_archive(id,kind,payload,archived_at)VALUES('managed-banner-20261230:banner-fixture','placement_migration','{}','2026-12-30')").run();
    db.exec(seed());assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_virtual_stores WHERE is_demo=1').get().n,0);
  }finally{db.close();}
});
