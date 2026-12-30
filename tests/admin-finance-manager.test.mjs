import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {financeFiltersFor,asFinancePreset} from "../lib/admin-finance.ts";
const encoded=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const routeSource=readFileSync(new URL("../app/api/admin/finance/route.ts",import.meta.url),"utf8");
const source=routeSource.replace('from "next/server"','from '+JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href)).replace('from "../../../../db/admin-auth"','from '+JSON.stringify(encoded("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1}:null;}"))).replace('await import("cloudflare:workers")','({env:globalThis.__financeEnv})');
const route=await import(encoded(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));

test("finance manager queries protected, paginated, real financial records separately",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec(`CREATE TABLE portal_users(id INTEGER PRIMARY KEY,name TEXT,email TEXT);INSERT INTO portal_users VALUES(1,'Conta Teste','owner@example.invalid');
 CREATE TABLE portal_listings(id TEXT PRIMARY KEY,user_id INTEGER,title TEXT,attributes_json TEXT,publication_type TEXT,status TEXT,payment_status TEXT,payment_amount_cents INTEGER,payment_method TEXT,created_at TEXT);
 INSERT INTO portal_listings VALUES('a',1,'Anúncio % teste','{}','featured','awaiting_payment','pending',5000,'PIX',datetime('now','-1 days')),
 ('b',1,'Pago','{}','featured','active','paid',7000,'COMMERCIAL',datetime('now','-2 days')),
 ('v',1,'Vídeo','{"videoUrl":"https://example.invalid"}','video','awaiting_payment','pending',10000,'PIX',datetime('now','-1 days')),
 ('x',1,'Recusado','{}','featured','rejected','pending',3000,'PIX',datetime('now','-1 days'));
 CREATE TABLE portal_invoices(id TEXT,invoice_number TEXT,user_id INTEGER,listing_id TEXT UNIQUE,listing_title TEXT,contract_type TEXT,amount_cents INTEGER,amount_defined INTEGER,status TEXT,payment_method TEXT,issued_at TEXT);
 INSERT INTO portal_invoices VALUES('ia','BL-A',1,'a','Anúncio % teste','featured',5000,1,'pending','PIX',datetime('now','-1 days')),
 ('ib','BL-B',1,'b','Pago','featured',7000,1,'paid','COMMERCIAL',datetime('now','-2 days')),
 ('ifree','BL-F',1,'free','Gratuito','free',0,1,'paid',NULL,datetime('now')),
 ('ibanner','BL-BA',1,'banner:1','Banner','banner',20000,1,'pending',NULL,datetime('now')),
 ('iundefined','BL-U',1,'banner:2','Sem valor','banner',0,0,'paid',NULL,datetime('now')),
 ('ivideo','BL-V',1,'video:v:1','Vídeo','video',10000,1,'pending',NULL,datetime('now'));
 CREATE TABLE portal_payments(id TEXT,user_id INTEGER,listing_id TEXT,provider_reference TEXT,amount_cents INTEGER,status TEXT,method TEXT,description TEXT,paid_at TEXT,expires_at TEXT,created_at TEXT);
 INSERT INTO portal_payments VALUES('pa',1,'a','pix-1',5000,'pending','PIX','Destaque',NULL,datetime('now','+2 days'),datetime('now')),
 ('pb',1,'b','commercial-1',7000,'paid','COMMERCIAL','Destaque',datetime('now','-1 days'),NULL,datetime('now','-2 days')),
 ('px',1,'a','pix-antigo',5000,'pending','PIX','Destaque',NULL,datetime('now','-1 days'),datetime('now','-2 days'));
 CREATE TABLE portal_virtual_stores(id TEXT,name TEXT);INSERT INTO portal_virtual_stores VALUES('s','Loja A');
 CREATE TABLE portal_store_renewal_requests(id TEXT,user_id INTEGER,store_id TEXT,requested_plan_code TEXT,status TEXT,created_at TEXT);INSERT INTO portal_store_renewal_requests VALUES('r',1,'s','store-pro','pending',datetime('now'));`);
 globalThis.__financeEnv={DB:{prepare(sql){let v=[];const q={bind(...values){v=values;return q},async first(){return db.prepare(sql).get(...v)},async all(){return {results:db.prepare(sql).all(...v)}}};return q}}};
 async function request(query="",authorized=true){const r=await route.GET(new Request("https://example.invalid/api/admin/finance?"+query,{headers:{"x-admin":authorized?"1":"0"}}));return {status:r.status,body:await r.json()};}
 try{
  assert.equal((await request("",false)).status,401);
  assert.equal((await request("source=invalid")).status,400);
  const pending=(await request("source=invoices&status=pending")).body;
  assert.equal(pending.total,4);assert.ok(pending.rows.some(row=>row.id==="iundefined"&&row.status==="pending"&&row.amountCents===null));
  assert.ok(pending.rows.some(row=>row.id==="ia"&&row.listingId==="a"));
  assert.equal((await request("source=invoices&status=paid")).body.total,1);
  assert.equal((await request("source=invoices&contract=banner&status=pending&definedOnly=1")).body.total,1);
  assert.equal((await request("source=invoices&contract=video&status=pending&definedOnly=1")).body.total,1);
  const payments=(await request("source=payments&status=pending")).body;assert.equal(payments.total,1);assert.equal(payments.rows[0].id,"pa");
  const listing=(await request("source=listings&contract=listing&status=pending")).body;assert.equal(listing.total,1);assert.equal(listing.rows[0].id,"a");
  const renewal=(await request("source=renewals&contract=store&status=pending")).body;assert.equal(renewal.total,1);assert.equal(renewal.rows[0].amountCents,null);
  assert.equal((await request("source=invoices&contract=store")).body.available,true);
  db.exec("INSERT INTO portal_invoices VALUES('store-invoice','BL-S',1,'store-renewal:r','Loja Profissional','store',9900,1,'pending','PIX',datetime('now')); INSERT INTO portal_payments VALUES('store-payment',1,'store-renewal:r','pix-store',9900,'pending','PIX','Mensalidade',NULL,datetime('now','+2 days'),datetime('now'))");
  assert.equal((await request("source=invoices&contract=store")).body.rows[0].amountCents,9900);
  assert.equal((await request("source=payments&contract=store")).body.rows[0].contractType,'store');
  assert.equal((await request("source=renewals&contract=store")).body.rows[0].amountCents,9900);
  assert.equal((await request("source=invoices&q="+encodeURIComponent("%"))).body.total,1);
  const insert=db.prepare("INSERT INTO portal_invoices VALUES(?,?,?,?,?,?,?,?,?,?,datetime('now'))");
  for(let n=0;n<65;n++)insert.run("more-"+n,"BL-MORE-"+n,1,"extra-"+n,"Lote", "banner",100,1,"paid",null);
  const page=(await request("source=invoices&status=paid&page=2")).body;assert.equal(page.total,66);assert.equal(page.rows.length,30);assert.equal(page.page,2);
  const clamped=(await request("source=invoices&status=paid&page=99")).body;assert.equal(clamped.page,3);assert.equal(clamped.rows.length,6);
  db.exec("DROP TABLE portal_store_renewal_requests");
  assert.equal((await request("source=renewals")).body.available,false);
 }finally{db.close();delete globalThis.__financeEnv;}
});

test("overview deep links select the corresponding real record source and status",()=>{
 assert.deepEqual(financeFiltersFor("pending"),{source:"invoices",contract:"all",status:"pending",definedOnly:false,q:""});
 assert.equal(financeFiltersFor("paid").status,"paid");
 assert.deepEqual(financeFiltersFor("banner"),{source:"invoices",contract:"banner",status:"pending",definedOnly:true,q:""});
 assert.equal(financeFiltersFor("video").contract,"video");
 assert.equal(financeFiltersFor("store").source,"renewals");
 assert.equal(financeFiltersFor("listing").source,"listings");
 assert.equal(asFinancePreset("invalid"),"all");
 const ui=readFileSync(new URL("../app/admin/finance-manager.tsx",import.meta.url),"utf8");
 assert.match(ui,/Valor não definido/);assert.match(ui,/\/api\/admin\/finance/);
 assert.match(ui,/\/editar-anuncio\//);assert.doesNotMatch(ui,/method:\s*["'](?:POST|PUT|DELETE)["']/);
});
