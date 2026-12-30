import {resolveR2Fixture} from './r2-local-adapter-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {DatabaseSync} from 'node:sqlite';
import {normalizePublicProfile,visiblePublicProfile} from '../lib/public-profile.ts';
const mod=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const auth=mod("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:9}:null;}");
const customer=mod("export function readCustomerCookie(r){return r.headers.get('x-customer');} export async function getCustomerBySessionToken(v){return v==='1'?{id:1}:null;}");
const cache=new Map();
function compile(file){if(cache.has(file))return cache.get(file);let s=fs.readFileSync(new URL(file,import.meta.url),'utf8').replace(/await import\(['"]cloudflare:workers['"]\)/g,'({env:globalThis.__profileEnv})');s=resolveR2Fixture(s);s=s.replace(/from\s+(['"])([^'"]+)\1/g,(full,q,p)=>{if(p==='next/server')return 'from '+JSON.stringify(new URL('../node_modules/next/server.js',import.meta.url).href);if(!p.startsWith('.'))return full;const url=new URL((p.endsWith('.ts')?p:p+'.ts'),new URL(file,import.meta.url));return 'from '+JSON.stringify(url.pathname.endsWith('/db/admin-auth.ts')?auth:url.pathname.endsWith('/db/customer-auth.ts')?customer:compile(url.href));});const result=mod(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);cache.set(file,result);return result;}
function setup(){const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,status TEXT); INSERT INTO portal_users VALUES(1,'active'),(2,'active');CREATE TABLE portal_listings(id TEXT PRIMARY KEY,slug TEXT,user_id INTEGER,status TEXT); INSERT INTO portal_listings VALUES('ad','casa',1,'active'),('video','video-casa',1,'active'),('other','outra-casa',2,'active');");db.exec(fs.readFileSync(new URL('../drizzle/0031_cool_ego.sql',import.meta.url),'utf8'));const DB={prepare(sql){let args=[];const q={bind(...v){args=v;return q;},async first(){return db.prepare(sql).get(...args)||null;},async run(){return db.prepare(sql).run(...args);}};return q;}};globalThis.__profileEnv={DB,BUCKET:{async get(){return null;}}};return db;}
test('Public profile validates links and exposes only explicitly visible fields',()=>{const p=normalizePublicProfile({name:'Empresa',phone:'(31) 3330-9600',website:'https://example.com',email:'private@example.com',visible:{name:true}});assert.equal(p.phone,'3133309600');const v=visiblePublicProfile(p);assert.equal(v.name,'Empresa');assert.equal(v.phone,'');assert.equal(v.website,'');assert.equal(v.email,undefined);for(const raw of [{website:'javascript:alert(1)'},{website:'https://user:password@example.com'},{instagram:'https://instagram.com.evil.test/x'},{facebook:'https://evil.test'},{phone:'1'},{avatar:'/api/media/private.png'}])assert.throws(()=>normalizePublicProfile(raw));});
test('One persisted profile feeds ads and videos; updates propagate and never change other owners',async()=>{const db=setup(),service=await import(compile('../db/public-profiles.ts'));await assert.rejects(()=>service.requireContentOwner(0));await assert.rejects(()=>service.requireContentOwner(999));await service.savePublicProfile(1,{name:'Nome público',phone:'3133309600',visible:{name:true}},'admin:9');assert.equal((await service.profileForListing('casa')).name,'Nome público');assert.equal((await service.profileForListing('video-casa')).name,'Nome público');assert.equal((await service.profileForListing('ad')).phone,'');assert.equal(await service.profileForListing('other'),null);assert.equal(await service.profileForListing('unknown'),null);await service.savePublicProfile(1,{name:'Atualizado',visible:{name:true}},'customer:1');assert.equal((await service.profileForListing('video')).name,'Atualizado');assert.equal(db.prepare('SELECT updated_by FROM portal_public_profiles WHERE user_id=1').get().updated_by,'customer:1');assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_listings').get().n,3);await assert.rejects(()=>service.savePublicProfile(1,{avatar:'/api/media/profile-images%2Fmissing.png'},'admin:9'),/Foto não encontrada/);db.close();});
test('Profile APIs enforce ownership, share admin/customer persistence and reject cross-origin writes',async()=>{const db=setup(),route=await import(compile('../app/api/public-profile/route.ts'));const req=(query='',method='GET',data={},headers={})=>new Request('https://jornalbalcao.com.br/api/public-profile'+query,{method,headers:{origin:'https://jornalbalcao.com.br',...headers},...(method==='PUT'?{body:JSON.stringify(data)}:{})});assert.equal((await route.GET(req())).status,401);assert.notEqual((await route.PUT(req('?userId=2','PUT',{name:'Unauthorized'},{'x-customer':'1'}))).status,200);assert.notEqual((await route.PUT(req('','PUT',{},{'x-customer':'1',origin:'https://evil.test'}))).status,200);assert.equal((await route.PUT(req('?userId=1','PUT',{name:'Admin edit',visible:{name:true}},{'x-admin':'1'}))).status,200);assert.equal((await (await route.GET(req('','GET',{}, {'x-customer':'1'}))).json()).profile.name,'Admin edit');assert.equal((await route.PUT(req('','PUT',{userId:2,name:'Own edit',visible:{name:true}},{'x-customer':'1'}))).status,200);assert.equal((await (await route.GET(req('?userId=1','GET',{}, {'x-admin':'1'}))).json()).profile.name,'Own edit');assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_public_profiles WHERE user_id=2').get().n,0);db.close();});

test('LinkedIn and explicit public contact choices propagate while hidden fields remain private',()=>{
 const p=normalizePublicProfile({linkedin:'https://br.linkedin.com/in/anunciante',instagram:'https://instagram.com/anunciante',phone:'3133309600',whatsapp:'31999999999',website:'https://example.com',visible:{linkedin:true,instagram:false,phone:true,whatsapp:false,website:true}});
 const shown=visiblePublicProfile(p);
 assert.equal(shown.linkedin,'https://br.linkedin.com/in/anunciante');
 assert.equal(shown.phone,'3133309600');
 assert.equal(shown.website,'https://example.com/');
 assert.equal(shown.whatsapp,'');
 assert.equal(shown.instagram,'');
 assert.equal(shown.visible.whatsapp,false);
 assert.throws(()=>normalizePublicProfile({linkedin:'https://linkedin.com.evil.test/'}),/domínio oficial/);
 assert.throws(()=>normalizePublicProfile({linkedin:'javascript:alert(1)'}),/URL inválida/);
});
test('Store product public contact lookup requires matching store and product identifiers',async()=>{
 const db=setup(),service=await import(compile('../db/public-profiles.ts'));
 db.exec("CREATE TABLE portal_virtual_stores(id TEXT PRIMARY KEY,user_id INTEGER,active INTEGER,is_demo INTEGER,access_enabled INTEGER,plan_code TEXT,plan_started_at TEXT,plan_ends_at TEXT,payment_verified INTEGER); CREATE TABLE portal_store_listings(id TEXT,store_id TEXT,status TEXT); INSERT INTO portal_virtual_stores VALUES('store1',1,1,0,1,'store-free',NULL,NULL,0),('store2',2,1,0,1,'store-pro',NULL,NULL,0); INSERT INTO portal_store_listings VALUES('product1','store1','active'),('product2','store2','inactive'),('product3','store2','active');");
 await service.savePublicProfile(1,{linkedin:'https://linkedin.com/in/anunciante',visible:{linkedin:true}},'admin:9');
 assert.equal((await service.profileForListing('store:store1:product1')).linkedin,'https://linkedin.com/in/anunciante');
 assert.equal(await service.profileForListing('store:store2:product1'),null);
 assert.equal(await service.profileForListing('store:store2:product2'),null);assert.equal(await service.profileForListing('store:store2:product3'),null);
 db.close();
});

test('Advertiser contact links only expose configured public contacts and normalize Brazilian phones',async()=>{
 const {normalizePublicProfile,publicAdvertiserContacts}=await import('../lib/public-profile.ts');
 const profile=normalizePublicProfile({phone:'(31) 99999-8888',whatsapp:'5531999998888',website:'https://example.org',facebook:'https://facebook.com/example',instagram:'https://instagram.com/example',visible:{phone:true,whatsapp:true,website:true,facebook:true,instagram:false}});
 const links=publicAdvertiserContacts(profile);
 assert.deepEqual(links.map(link=>link.field),['phone','whatsapp','website','facebook']);
 assert.equal(links[0].href,'tel:+5531999998888');assert.equal(links[1].href,'https://wa.me/5531999998888');assert.equal(links[2].href,'https://example.org/');
 assert.equal(links[3].href,'https://facebook.com/example');
 assert.deepEqual(publicAdvertiserContacts(null),[]);
});

test("Stock avatar can be saved without object lookup and hidden stock stays private",async()=>{
 const db=setup(),service=await import(compile('../db/public-profiles.ts'));
 await service.savePublicProfile(1,{avatar:'/assets/avatars/male.svg',visible:{avatar:true}},'customer:1');
 assert.equal((await service.profileForListing('ad')).avatar,'/assets/avatars/male-polo-v2.webp');
 await service.savePublicProfile(1,{avatar:'/assets/avatars/female.svg',visible:{avatar:false}},'customer:1');
 const visible=await service.profileForListing('ad');assert.equal(visible.avatar,'');assert.equal(visible.visible.avatar,false);
 db.close();
});
