import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import ts from "typescript";
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const source=read("../db/stores.ts"),predicate=source.slice(source.indexOf("export function storeCurrentSql"),source.indexOf("export function storePlanIsCurrent"));
const stores=data(ts.transpileModule(predicate+"\nexport async function ensureStoreTables(){}",{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const code=read("../db/store-promo-catalog.ts").replace('from "./stores"','from '+JSON.stringify(stores)).replace('from "./listing-slugs"','from '+JSON.stringify(data("export async function ensureAllListingSlugs(){}"))).replaceAll('await import("cloudflare:workers")',"({env:globalThis.__storePromoEnv})");
const module=await import(data(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
test("store promotions query honors the active subscription predicate, accent search, category and pagination",async()=>{
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec(`CREATE TABLE portal_virtual_stores(id TEXT,slug TEXT,name TEXT,active INTEGER,is_demo INTEGER,access_enabled INTEGER,plan_code TEXT,payment_verified INTEGER,plan_started_at TEXT,plan_ends_at TEXT);
 CREATE TABLE portal_store_listings(id TEXT,slug TEXT,store_id TEXT,title TEXT,description TEXT,category TEXT,subcategory TEXT,price_cents INTEGER,cover_image TEXT,images_json TEXT,status TEXT,featured INTEGER,created_at TEXT);
 INSERT INTO portal_virtual_stores VALUES ('real','real','Loja Real',1,0,1,'store-free',0,NULL,NULL), ('demo','demo','Modelo',1,1,1,'store-free',0,NULL,NULL), ('unpaid','unpaid','Não paga',1,0,1,'store-pro',0,'2000-01-01','2099-01-01'), ('expired','expired','Vencida',1,0,1,'store-pro',1,'2000-01-01','2001-01-01');
 INSERT INTO portal_store_listings VALUES ('a','palio','real','FIAT Pálio','Descrição','Veículos','Carros',100000,'/x.webp','[]','active',0,'2000-01-01'), ('b','exemplo','demo','Pálio demo','Descrição','Veículos','Carros',100,'/x.webp','[]','active',1,'2000-01-02'), ('c','sem-pagamento','unpaid','Pálio não pago','Descrição','Veículos','Carros',200,'/x.webp','[]','active',1,'2000-01-02'), ('d','expirada','expired','Pálio vencido','Descrição','Veículos','Carros',300,'/x.webp','[]','active',1,'2000-01-02'), ('e','rascunho','real','Pálio rascunho','Descrição','Veículos','Carros',100,'/x.webp','[]','draft',1,'2000-01-02');`);
 globalThis.__storePromoEnv={DB:{prepare(sql){let params=[];const query={bind(...args){params=args;return query;},async first(){return sqlite.prepare(sql).get(...params)||null;},async all(){return {results:sqlite.prepare(sql).all(...params)};}};return query;}}};
 try{
  assert.deepEqual(await module.listStorePromoCategories(),["Veículos"]);
  const result=await module.listStorePromoCatalog({q:"FIAT Palio",category:"Veiculos",sort:"price-asc",page:1,limit:1});assert.equal(result.total,1);assert.equal(result.items[0].slug,"palio");assert.equal(result.items[0].storeName,"Loja Real");
  assert.equal((await module.listStorePromoCatalog({category:"Inexistente"})).total,0);
 }finally{sqlite.close();delete globalThis.__storePromoEnv;}
});
