import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import ts from "typescript";
import {advertiserDates,publicListingLocality} from "../lib/advertiser-card.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const now=new Date("2026-12-30T12:00:00Z");
test("only real recorded dates are displayed and last access is coarse",()=>{
 assert.deepEqual(advertiserDates("2021-01-01","2026-12-27",now),{registeredSince:"janeiro de 2021",memberDuration:"5 anos",lastAccess:"Há 3 dias"});
 assert.equal(advertiserDates("2025-12-30",null,now).lastAccess,"");
 assert.equal(advertiserDates("invalid","2027-04-01",now).lastAccess,"");
 assert.equal(advertiserDates("2026-12-30","2026-12-30",now).lastAccess,"Hoje");
 assert.equal(advertiserDates("2025-01-01","2025-01-01",now).lastAccess,"Há mais de 60 dias");
});
test("locality omits street number, postal code and private full address",()=>{
 assert.equal(publicListingLocality("Rua das Flores, 234, Savassi, Belo Horizonte - MG, Brasil"),"Savassi, Belo Horizonte - MG");
 assert.equal(publicListingLocality("Rua A, 234, Belo Horizonte, Minas Gerais, Brasil"),"Belo Horizonte - MG");
 assert.equal(publicListingLocality("Rua A, 234"),"");
 assert.equal(publicListingLocality("",{city:"Contagem",state:"MG",neighborhood:"Eldorado"}),"Eldorado, Contagem - MG");
});
test("access migration backfills only authenticated sessions, never invents access for imported user",()=>{
 const db=new DatabaseSync(":memory:");db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY);CREATE TABLE portal_customer_sessions(user_id INTEGER,created_at TEXT);INSERT INTO portal_users VALUES(1),(2);INSERT INTO portal_customer_sessions VALUES(1,'2026-12-20T10:20:00Z'),(1,'2026-12-27T18:00:00Z');");
 try{db.exec(read("drizzle/0059_advertiser_last_access.sql"));assert.equal(db.prepare("SELECT last_access_at FROM portal_users WHERE id=1").get().last_access_at,"2026-12-27");assert.equal(db.prepare("SELECT last_access_at FROM portal_users WHERE id=2").get().last_access_at,null);}finally{db.close();}
 assert.match(read("db/customer-auth.ts"),/recordAuthenticatedAccess\(customer.id,new Date\(\)\)/);
});
test("public advertiser card active-only query exposes dates/status booleans not contact or document values",async()=>{
 const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,email TEXT,whatsapp TEXT,tax_id TEXT,created_at TEXT,last_access_at TEXT,status TEXT,is_admin INTEGER);CREATE TABLE portal_listings(id TEXT,slug TEXT,user_id INTEGER,status TEXT);INSERT INTO portal_users VALUES(1,'contact@example.org','31999995555','52998224725','2023-05-01','2026-12-30','active',0),(2,'old@example.org','31000000000','IMPORTADO:fixture','2020-01-01',NULL,'active',0);INSERT INTO portal_listings VALUES('a','alpha',1,'active'),('b','beta',2,'active'),('inactive','removed',1,'removed');");
 globalThis.__advertiserCardDb={prepare(sql){const stmt=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},async first(){return stmt.get(...args)||null;}}}};
 const mocked=data("export const env={DB:globalThis.__advertiserCardDb};"),auth=data("export const isValidCpf=x=>x==='52998224725';export const isValidCnpj=()=>false;");
 const input=read("db/advertiser-card.ts").replace('"../lib/advertiser-card"',JSON.stringify(new URL("../lib/advertiser-card.ts",import.meta.url).href)).replace('"../lib/customer-import"',JSON.stringify(new URL("../lib/customer-import.ts",import.meta.url).href)).replace('"./customer-auth"',JSON.stringify(auth)).replace('"cloudflare:workers"',JSON.stringify(mocked));
 const service=await import(data(ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText));
 try {
  const a=await service.advertiserCardForListing("alpha");assert.deepEqual(a.registeredFields,{email:true,phone:true,identity:true});assert.ok(!JSON.stringify(a).includes("contact@example.org"));assert.ok(!JSON.stringify(a).includes("52998224725"));
  const b=await service.advertiserCardForListing("beta");assert.equal(b.registeredFields.identity,false);assert.equal(b.registeredFields.phone,false);assert.equal(b.lastAccess,"");
 }finally{db.close();delete globalThis.__advertiserCardDb;}
});
