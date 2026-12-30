import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import ts from "typescript";
import {emptyPublicProfile,normalizePublicProfile} from "../lib/public-profile.ts";
const url=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const transpile=source=>url(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const serviceSrc=readFileSync(new URL("../db/advertiser-verifications.ts",import.meta.url),"utf8")
 .replace('from "../lib/public-profile"','from '+JSON.stringify(new URL("../lib/public-profile.ts",import.meta.url).href))
 .replace('from "../lib/customer-import"','from '+JSON.stringify(new URL("../lib/customer-import.ts",import.meta.url).href))
 .replace('await import("cloudflare:workers")','({env:globalThis.__verificationEnv})');
const serviceUrl=transpile(serviceSrc);
const service=await import(serviceUrl);
const migration=readFileSync(new URL("../drizzle/0042_advertiser_verifications.sql",import.meta.url),"utf8");
const defaults={emailVerified:false,whatsappVerified:false,profileVerified:false};
function setup(){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,whatsapp TEXT,profile_image_url TEXT,status TEXT,is_admin INTEGER,plan_code TEXT,tax_id TEXT); CREATE TABLE portal_public_profiles(user_id INTEGER PRIMARY KEY,payload TEXT); CREATE TABLE portal_listings(id TEXT,slug TEXT,user_id INTEGER,status TEXT,whatsapp TEXT); CREATE TABLE portal_virtual_stores(id TEXT,user_id INTEGER,active INTEGER,is_demo INTEGER,plan_started_at TEXT,plan_ends_at TEXT,whatsapp TEXT); CREATE TABLE portal_store_listings(id TEXT,slug TEXT,store_id TEXT,status TEXT); INSERT INTO portal_users VALUES(1,'Ana','ana@example.org','31999993333',NULL,'active',0,'free-10','doc'),(2,'Bloqueado','blocked@example.org','31999994444',NULL,'blocked',0,'free-10','doc'); INSERT INTO portal_listings VALUES('l','anuncio-a',1,'active','31999995555'),('b','anuncio-b',2,'active','31999994444'); INSERT INTO portal_virtual_stores VALUES('s',1,1,0,NULL,NULL,'31999995555'); INSERT INTO portal_store_listings VALUES('p','produto-a','s','active');");
 sqlite.exec(migration);
 const p=emptyPublicProfile();p.name="Ana pública";p.visible.name=true;p.whatsapp="31988001122";p.visible.whatsapp=true;
 sqlite.prepare("INSERT INTO portal_public_profiles VALUES(?,?)").run(1,JSON.stringify(p));
 const DB={prepare(query){let args=[];return{bind(...values){args=values;return this},async first(){return sqlite.prepare(query).get(...args)||null;},async run(){const r=sqlite.prepare(query).run(...args);return{meta:{changes:r.changes}}}}}};
 globalThis.__verificationEnv={DB};
 return {sqlite,p,close(){sqlite.close();delete globalThis.__verificationEnv;}};
}
test("admin verifications start false, update independently and are bound to current values",async()=>{
 const {sqlite,p,close}=setup();
 try{
  assert.deepEqual(await service.readAdvertiserVerification(1),defaults);
  assert.deepEqual(await service.verificationForListing("anuncio-a"),defaults);
  assert.deepEqual(await service.setAdvertiserVerification(1,{emailVerified:true},9),{...defaults,emailVerified:true});
  assert.deepEqual(await service.setAdvertiserVerification(1,{whatsappVerified:true,profileVerified:true},9),{emailVerified:true,whatsappVerified:true,profileVerified:true});
  const stored=sqlite.prepare("SELECT * FROM portal_advertiser_verifications WHERE user_id=1").get();assert.equal(stored.updated_by,"admin:9");assert.match(stored.email_fingerprint,/^[a-f0-9]{64}$/);assert.notEqual(stored.email_fingerprint,"ana@example.org");
  for(const id of ["anuncio-a","l","produto-a","store:s:p"])assert.deepEqual(await service.verificationForListing(id),{emailVerified:true,whatsappVerified:true,profileVerified:true});
  sqlite.prepare("UPDATE portal_users SET email=? WHERE id=1").run("new@example.org");
  assert.deepEqual(await service.readAdvertiserVerification(1),{emailVerified:false,whatsappVerified:true,profileVerified:true});
  p.whatsapp="31999990000";sqlite.prepare("UPDATE portal_public_profiles SET payload=? WHERE user_id=1").run(JSON.stringify(p));
  assert.deepEqual(await service.readAdvertiserVerification(1),{emailVerified:false,whatsappVerified:false,profileVerified:true});
  await service.setAdvertiserVerification(1,{profileVerified:true},9);assert.equal((await service.readAdvertiserVerification(1)).whatsappVerified,false,"unmodified flag cannot be implicitly re-certified");
  p.name="Outro nome";sqlite.prepare("UPDATE portal_public_profiles SET payload=? WHERE user_id=1").run(JSON.stringify(p));
  assert.deepEqual(await service.verificationForListing("anuncio-a"),defaults);
  // Legacy listing uses its own number: a verified registered WhatsApp must not certify a different CTA.
  sqlite.prepare("DELETE FROM portal_public_profiles WHERE user_id=1").run();
  await service.setAdvertiserVerification(1,{whatsappVerified:true},9);
  assert.equal((await service.readAdvertiserVerification(1)).whatsappVerified,true);
  assert.equal((await service.verificationForListing("anuncio-a")).whatsappVerified,false);
  sqlite.prepare("UPDATE portal_listings SET whatsapp=? WHERE id='l'").run("5531999993333");
  assert.equal((await service.verificationForListing("anuncio-a")).whatsappVerified,true);
  p.visible.whatsapp=false;sqlite.prepare("INSERT INTO portal_public_profiles VALUES(?,?)").run(1,JSON.stringify(p));
  assert.equal((await service.readAdvertiserVerification(1)).whatsappVerified,true);
  assert.equal((await service.verificationForListing("anuncio-a")).whatsappVerified,false);
  await service.setAdvertiserVerification(2,{emailVerified:true},9);assert.deepEqual(await service.verificationForListing("anuncio-b"),defaults);
  assert.deepEqual(await service.verificationForListing("not-a-listing"),defaults);
  assert.equal(Object.hasOwn(normalizePublicProfile({emailVerified:true,profileVerified:true,whatsappVerified:true}),"emailVerified"),false);
 }finally{close();}
});
test("verification writes require authenticated admin, same origin and explicit booleans; public payload is flags only",async()=>{
 const {sqlite,close}=setup();
 try{
  const source=readFileSync(new URL("../app/api/admin/user-verification/route.ts",import.meta.url),"utf8")
  .replace('from "next/server"','from '+JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href))
  .replace('from "../../../../db/admin-auth"','from '+JSON.stringify(url("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:9}:null;}")))
  .replace('from "../../../../db/advertiser-verifications"','from '+JSON.stringify(serviceUrl))
  .replace('from "../../../../db/user-history"','from '+JSON.stringify(url('export const adminHistoryActor=a=>"admin:"+a.id;export async function recordUserHistoryEvent(event){globalThis.__verificationAudit.push(event);if(globalThis.__verificationAuditFail)throw Error("audit unavailable");}')));
  globalThis.__verificationAudit=[];
  const route=await import(transpile(source));
  const req=(method,body,admin=true,origin="https://example.org",id=1)=>new Request("https://example.org/api/admin/user-verification?userId="+id,{method,headers:{origin,...(admin?{"x-admin":"1"}:{}),"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await route.GET(req("GET",null,false))).status,401);
  assert.equal((await route.PUT(req("PUT",{emailVerified:true},false))).status,401);
  assert.equal((await route.PUT(req("PUT",{emailVerified:true},true,"https://evil.example"))).status,403);
  assert.equal((await route.PUT(req("PUT",{emailVerified:"true"}))).status,400);
  assert.equal((await route.PUT(req("PUT",{emailVerified:true,email:"different@example.org"}))).status,400);
  const result=await route.PUT(req("PUT",{emailVerified:true}));assert.equal(result.status,200);const payload=await result.json();assert.deepEqual(payload,{verification:{...defaults,emailVerified:true}});assert.doesNotMatch(JSON.stringify(payload),/fingerprint|@example|updated_by/);
  assert.equal(globalThis.__verificationAudit.length,1);assert.deepEqual(globalThis.__verificationAudit[0],{userId:1,type:"account_verification_updated",detail:"Verificações salvas: e-mail verificado.",actor:"admin:9"});
  assert.equal(sqlite.prepare("SELECT count(*) n FROM portal_advertiser_verifications").get().n,1);
  assert.equal((await route.GET(req("GET",null,true,"https://example.org",999))).status,404);
  globalThis.__verificationAuditFail=true;const updated=await route.PUT(req("PUT",{emailVerified:false}));assert.equal(updated.status,200);assert.match((await updated.json()).warning,/histórico/);
  assert.deepEqual((await route.GET(req("GET"))).status,200);
  assert.deepEqual(await service.verificationForListing("anuncio-a"),defaults);
 }finally{close();delete globalThis.__verificationAudit;delete globalThis.__verificationAuditFail;}
});
test("migration creates only verification table and listing endpoint exposes booleans separately",()=>{
 assert.match(migration,/CREATE TABLE IF NOT EXISTS `portal_advertiser_verifications`/);
 assert.doesNotMatch(migration,/ALTER TABLE|DROP TABLE|portal_leads|portal_invoices/);
 const route=readFileSync(new URL("../app/api/listing-profile/route.ts",import.meta.url),"utf8");
 assert.match(route,/verificationForListing\(id\)/);assert.match(route,/\{profile,advertiserSlug,verification(?:,advertiserCard)?\}/);
});

test("branded avatar artwork migration preserves prior valid identity fingerprint, not a changed style or custom upload",async()=>{
 const {sqlite,p,close}=setup();
 try{
  p.avatar="/assets/avatars/female.svg";p.visible.avatar=true;sqlite.prepare("UPDATE portal_public_profiles SET payload=? WHERE user_id=1").run(JSON.stringify(p));
  sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run("/assets/avatars/male.svg");
  // Simulate the pre-migration hash, built using exact old asset paths.
  const old=JSON.stringify(["Ana","/assets/avatars/male.svg",["name","avatar","description"].map(field=>[field,p[field],p.visible[field]])]);
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(old))),x=>x.toString(16).padStart(2,"0")).join("");
  sqlite.prepare("INSERT INTO portal_advertiser_verifications(user_id,profile_verified,profile_fingerprint,updated_at,updated_by) VALUES(1,1,?,'before','admin:9')").run(fingerprint);
  p.avatar="/assets/avatars/female-polo-v2.webp";sqlite.prepare("UPDATE portal_public_profiles SET payload=? WHERE user_id=1").run(JSON.stringify(p));sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run("/assets/avatars/male-polo-v2.webp");
  assert.equal((await service.readAdvertiserVerification(1)).profileVerified,true);assert.equal(sqlite.prepare("SELECT profile_fingerprint FROM portal_advertiser_verifications WHERE user_id=1").get().profile_fingerprint,fingerprint);
  sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run("/assets/avatars/female-polo-v2.webp");assert.equal((await service.readAdvertiserVerification(1)).profileVerified,false);
  sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run("/api/media/profile-images%2Fphoto.webp");assert.equal((await service.readAdvertiserVerification(1)).profileVerified,false);
 }finally{close();}
});

test("registration contact proof is independent, matches the actual registered number, and never marks email on welcome delivery",async()=>{
 const {sqlite,close}=setup();
 try{
  sqlite.prepare("DELETE FROM portal_public_profiles WHERE user_id=1").run();
  await service.recordRegistrationContactVerification(1,{whatsapp:"31999990000"});
  assert.deepEqual(await service.readAdvertiserVerification(1),defaults);
  await service.recordRegistrationContactVerification(2,{whatsapp:"31999994444"});
  assert.deepEqual(await service.readAdvertiserVerification(2),defaults);
  await service.setAdvertiserVerification(1,{profileVerified:true},9);
  await service.recordRegistrationContactVerification(1,{whatsapp:"+55 (31) 99999-3333"});
  assert.deepEqual(await service.readAdvertiserVerification(1),{emailVerified:false,whatsappVerified:true,profileVerified:true});
  await service.recordRegistrationContactVerification(1,{email:"different@example.org"});
  assert.equal((await service.readAdvertiserVerification(1)).emailVerified,false);
  await service.recordRegistrationContactVerification(1,{email:"ana@example.org"});
  assert.deepEqual(await service.readAdvertiserVerification(1),{emailVerified:true,whatsappVerified:true,profileVerified:true});
  sqlite.prepare("UPDATE portal_users SET whatsapp=? WHERE id=1").run("31999998888");
  assert.equal((await service.readAdvertiserVerification(1)).whatsappVerified,false);
 }finally{close();}
});

test("new illustrated neutral and restricted institutional default preserve existing verified fingerprint",async()=>{const {sqlite,p,close}=setup();try{const old="/assets/avatars/neutral-polo-v2.webp",neutral="/assets/avatars/neutral-user-v3.svg",female="/assets/avatars/female-polo-v2.webp";sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run(old);p.avatar=old;p.visible.avatar=true;sqlite.prepare("UPDATE portal_public_profiles SET payload=? WHERE user_id=1").run(JSON.stringify(p));await service.setAdvertiserVerification(1,{profileVerified:true},9);const fp=sqlite.prepare("SELECT profile_fingerprint FROM portal_advertiser_verifications WHERE user_id=1").get().profile_fingerprint;sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run(neutral);p.avatar=neutral;sqlite.prepare("UPDATE portal_public_profiles SET payload=? WHERE user_id=1").run(JSON.stringify(p));assert.equal((await service.readAdvertiserVerification(1)).profileVerified,true);sqlite.prepare("UPDATE portal_users SET profile_image_url=? WHERE id=1").run(female);assert.equal((await service.readAdvertiserVerification(1)).profileVerified,false);sqlite.prepare("UPDATE portal_users SET email='importacao@balcao.com',plan_code='import-unlimited' WHERE id=1").run();assert.equal((await service.readAdvertiserVerification(1)).profileVerified,true);assert.equal(sqlite.prepare("SELECT profile_fingerprint FROM portal_advertiser_verifications WHERE user_id=1").get().profile_fingerprint,fp);}finally{close();}});
