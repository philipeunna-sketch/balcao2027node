import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

test('audited repair backs up original records, resolves conflicts and keeps unrelated rows',()=>{
 const db=new DatabaseSync(':memory:');
 const dir=new URL('../drizzle/',import.meta.url);
 for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.sql')&&!n.startsWith('0033_')).sort())db.exec(fs.readFileSync(new URL(name,dir),'utf8'));
 const fixture={"id":"25435d98-deda-414e-907c-f51ae9529d91","title":"Casa 2 Quartos em Ribeirão das Neves!! Próximo ao comércio e Br 040","slug":"otima-casa-a-venda-ribeirao-das-neves-proximo-ao-comercio-e-br-040","newSlug":"casa-2-quartos-em-ribeirao-das-neves-proximo-ao-comercio-e-br-040"};
 const seed=db.prepare("INSERT INTO portal_listings(id,user_id,title,description,negotiation_type,category,subcategory,negotiable,address,display_name,whatsapp,attributes_json,features_json,images_json,cover_image,publication_type,status,created_at,updated_at,slug) VALUES(?,0,?,'Descrição original','Venda','Imóveis','',1,'BH','Anunciante','','{}','[]','[]','/foto.jpg','free','active','2026-01-01','2026-01-01',?)");
 seed.run(fixture.id,fixture.title,fixture.slug);seed.run('unrelated','Outro anúncio',fixture.newSlug);
 db.prepare('INSERT INTO portal_listing_slugs VALUES(?,?,?)').run('listing:'+fixture.id,fixture.slug,'2026-01-01');
 db.prepare('INSERT INTO portal_listing_slugs VALUES(?,?,?)').run('listing:unrelated',fixture.newSlug,'2026-01-01');
 const before=db.prepare('SELECT * FROM portal_listings WHERE id=?').get(fixture.id);
 const untouched=db.prepare("SELECT * FROM portal_listings WHERE id='unrelated'").get();
 db.exec(fs.readFileSync(new URL('0033_repair_audited_slugs.sql',dir),'utf8'));
 assert.deepEqual(db.prepare('SELECT * FROM portal_slug_backup_20261116 WHERE id=?').get(fixture.id),before);
 assert.equal(db.prepare('SELECT slug FROM portal_listings WHERE id=?').get(fixture.id).slug,fixture.newSlug+'-2');
 assert.deepEqual(db.prepare("SELECT * FROM portal_listings WHERE id='unrelated'").get(),untouched);
 assert.equal(db.prepare('SELECT source_key FROM portal_listing_slug_history WHERE slug=?').get(fixture.slug).source_key,'listing:'+fixture.id);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM portal_slug_repair_20261116').get().n,1);
 db.close();
});
