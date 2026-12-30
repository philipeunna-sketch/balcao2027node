import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {DatabaseSync} from 'node:sqlite';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const source=readFileSync(new URL('../db/advertisers.ts',import.meta.url),'utf8')
 .replace('"../lib/public-profile"',JSON.stringify(new URL('../lib/public-profile.ts',import.meta.url).href))
 .replace('await import("cloudflare:workers")','({env:globalThis.__advertiserEnv})');
const service=await import(url(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
test('Advertiser URLs are exclusive, preserve aliases, block private accounts and sort actual profile visits',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,name TEXT,status TEXT,is_admin INTEGER,email TEXT,profile_image_url TEXT,created_at TEXT); CREATE TABLE portal_public_profiles(user_id INTEGER,payload TEXT); CREATE TABLE portal_listings(id TEXT,slug TEXT,user_id INTEGER,status TEXT); CREATE TABLE portal_virtual_stores(id TEXT,user_id INTEGER,active INTEGER,is_demo INTEGER,plan_started_at TEXT,plan_ends_at TEXT); CREATE TABLE portal_store_listings(id TEXT,slug TEXT,store_id TEXT,status TEXT); CREATE TABLE portal_analytics_pageviews(path TEXT);");
 db.exec(readFileSync(new URL('../drizzle/0038_advertiser_slugs.sql',import.meta.url),'utf8'));
 const put=db.prepare("INSERT INTO portal_users VALUES(?,?,?,?,?,?,?)");
 put.run(1,'João Silva','active',0,'one@example.invalid','/api/media/profile-images%2Fone.jpg','2025-01-01');
 put.run(2,'Joao Silva','active',0,'two@example.invalid',null,'2025-02-01');
 put.run(3,'Conta privada','blocked',0,'blocked@example.invalid','private.jpg','2025-03-01');
 put.run(4,'Administrador','active',1,'admin@example.invalid',null,'2025-04-01');
 put.run(5,'Nome privado','active',0,'private@example.invalid','private.jpg','2025-05-01');
 put.run(6,'Loja Teste','active',0,'store@example.invalid',null,'2025-06-01');
 db.prepare('INSERT INTO portal_public_profiles VALUES (?,?)').run(5,JSON.stringify({name:'Nome privado',avatar:'/api/media/profile-images%2Fprivate.jpg',visible:{name:false,avatar:false}}));
 db.exec("INSERT INTO portal_listings VALUES('a','a-slug',1,'active'),('b','b-slug',2,'active'); INSERT INTO portal_virtual_stores VALUES('s',6,1,0,NULL,NULL); INSERT INTO portal_store_listings VALUES('p','store-prod','s','active'); INSERT INTO portal_analytics_pageviews VALUES('/anunciante/joao-silva-2'),('/anunciante/joao-silva-2?ref=1'),('/anunciantes/joao-silva');");
 let writes=0;
 const adapter={prepare(sql){let args=[];return{sql,bind(...v){args=v;return this},async run(){writes++;return {meta:db.prepare(sql).run(...args)}},async first(){return db.prepare(sql).get(...args)||null;},async all(){return {results:db.prepare(sql).all(...args)}}}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const st of stmts)results.push(await (st.sql.startsWith('SELECT')?st.all():st.run()));db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 globalThis.__advertiserEnv={DB:adapter};
 try{
  assert.equal(await service.ensureAdvertiserSlug(2),'joao-silva-2');
  assert.equal(await service.ensureAdvertiserSlug(1),'joao-silva');
  assert.equal((await service.getAdvertiserBySlug('joao-silva')).id,1);
  assert.equal(await service.getAdvertiserBySlug('conta-privada'),null);
  assert.equal(await service.getAdvertiserBySlug('administrador'),null);
  assert.equal((await service.getAdvertiserBySlug('nome-privado')).name,'Anunciante');
  assert.equal((await service.getAdvertiserBySlug('nome-privado')).profileImageUrl,'/assets/avatars/neutral-user-v3.svg');
  await assert.rejects(()=>service.setAdvertiserSlug(2,'joao-silva'),/já pertence/);
  assert.equal(await service.setAdvertiserSlug(2,'João Classificados'),'joao-classificados');
  assert.equal((await service.getAdvertiserBySlug('joao-silva-2')).slug,'joao-classificados');
  assert.equal(await service.advertiserSlugForListing('b-slug'),'joao-classificados');
  assert.equal(await service.advertiserSlugForListing('store-prod'),'loja-teste');
  const before=writes;
  const recent=await service.listAdvertisers('recentes',1);assert.deepEqual(recent.items.map(x=>x.slug),['loja-teste','joao-classificados','joao-silva']);
  const old=await service.listAdvertisers('antigos',1);assert.deepEqual(old.items.map(x=>x.slug),['joao-silva','joao-classificados','loja-teste']);
  const popular=await service.listAdvertisers('acessados',1);assert.equal(popular.items[0].slug,'joao-classificados');assert.equal(popular.items[1].slug,'joao-silva');
  assert.equal(writes,before,'directory reads must not perform redundant writes');
  const search=await service.listAdvertisers('antigos',1,1,'JOÃO  silva');assert.equal(search.total,2);assert.equal(search.items[0].slug,'joao-silva');
  assert.equal((await service.listAdvertisers('antigos',2,1,'joao silva')).items[0].slug,'joao-classificados');
  assert.equal((await service.listAdvertisers('recentes',1,24,'Nome privado')).total,0);
  assert.equal((await service.listAdvertisers('recentes',1,24,'inexistente')).total,0);
  assert.equal(old.items[0].profileImageUrl,'/api/media/profile-images%2Fone.jpg');
  assert.deepEqual(Object.keys(old.items[0]).sort(),['name','profileImageUrl','slug']);
  assert.equal((await service.listAdvertisers('recentes',2,2)).items.length,1);
  db.prepare("UPDATE portal_users SET name='Nome alterado' WHERE id=2").run();assert.equal(await service.ensureAdvertiserSlug(2),'joao-classificados');
 }finally{db.close();delete globalThis.__advertiserEnv;}
});

test('legacy active advertisers keep their public URL ahead of older blocked names',()=>{
 const result=service.allocateAdvertiserSlugs([{id:1,name:'Mesmo Nome',publicPriority:0,createdAt:'2024-01-01'},{id:2,name:'Mesmo Nome',publicPriority:1,createdAt:'2025-01-01'}],[]);
 assert.equal(result.get(2),'mesmo-nome');assert.equal(result.get(1),'mesmo-nome-1');
});
