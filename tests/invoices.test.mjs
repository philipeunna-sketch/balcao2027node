import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const compile=(path,replacements={})=>{let source=readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('await import("cloudflare:workers")','({env:globalThis.__invoiceEnv})');for(const[a,b]of Object.entries(replacements))source=source.replaceAll(JSON.stringify(a),JSON.stringify(b));return moduleURL(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText)};
test('billing upgrades old tables, preserves ownership and distinguishes unknown amounts, with one invoice per PI',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE portal_invoices(id TEXT PRIMARY KEY,user_id INT,listing_id TEXT UNIQUE,invoice_number TEXT UNIQUE,listing_title TEXT,description TEXT,amount_cents INT,status TEXT,payment_method TEXT,issued_at TEXT,updated_at TEXT);
 CREATE TABLE portal_listings(id TEXT PRIMARY KEY,user_id INT,title TEXT,publication_type TEXT,payment_amount_cents INT,payment_status TEXT,payment_method TEXT,payment_provider TEXT,created_at TEXT,expires_at TEXT);
 CREATE TABLE portal_banners_pro(id TEXT PRIMARY KEY,payload TEXT,start_at TEXT,end_at TEXT,created_at TEXT,deleted_at TEXT);
 INSERT INTO portal_listings VALUES('free-1',1,'Teste grátis','free',0,NULL,NULL,NULL,'2026-12-29T20:00:00Z','2027-01-28T20:00:00Z'),('feature-2',2,'Anúncio de terceiro','featured',9900,'paid','PIX','mercadopago','2026-12-29T20:00:00Z','2027-01-28T20:00:00Z');
 INSERT INTO portal_invoices VALUES('inv-free-1',1,'free-1','BL-LEGACY','Teste grátis','Anúncio grátis - validade de 30 dias',0,'paid',NULL,'2026-12-29T20:00:00Z','2026-12-29T20:00:00Z');`);
 const DB={prepare(query){let a=[];const q={bind(...v){a=v;return q;},async run(){return {meta:{changes:db.prepare(query).run(...a).changes}}},async all(){return {results:db.prepare(query).all(...a)}},async first(){return db.prepare(query).get(...a)||null}};return q;},async batch(statements){return Promise.all(statements.map(s=>s.run()));}};
 globalThis.__invoiceEnv={DB};
 try{
 const service=await import(compile('../db/invoices.ts'));
 await service.createListingInvoice({userId:1,listingId:'video-1',listingTitle:'Vídeo',publicationType:'video',amountCents:null,status:'paid',startsAt:'2026-12-29',endsAt:'2027-01-29'});
 for(const id of ['banner-1','banner-2'])db.prepare('INSERT INTO portal_banners_pro VALUES(?,?,?,?,?,NULL)').run(id,JSON.stringify({userId:1,name:'Banner',campaignName:'Campanha',pi:'PI-001',contractValue:125.5}),'2026-12-29T20:00:00Z','2027-02-01T20:00:00Z','2026-12-29T20:00:00Z');
 const invoices=await service.listUserInvoices(1);
 assert.equal(invoices.length,3);const free=invoices.find(i=>i.contractType==='free'),video=invoices.find(i=>i.contractType==='video'),banner=invoices.find(i=>i.contractType==='banner');
 assert.equal(free.invoiceNumber,'BL-LEGACY');assert.equal(free.status,'paid');assert.equal(free.amountDefined,true);assert.equal(free.endsAt,'2027-01-28T20:00:00Z');
 assert.equal(video.amountDefined,false);assert.equal(video.status,'pending');assert.equal(banner.amountCents,12550);assert.equal(banner.status,'pending');assert.equal(banner.amountDefined,true);
 assert.equal(await service.getUserInvoice('feature-2',1),null);assert.equal((await service.getUserInvoice('feature-2',2)).status,'paid');
 assert.equal((await service.listUserInvoices(1)).length,3);
 const pdf=await import(compile('../lib/invoice-pdf.ts',{'./site-url':moduleURL("export const SITE_URL='https://example.invalid';")}));
 const bytes=pdf.createInvoicePdf({invoiceNumber:'BL-TEST',customerName:'Nome Exemplo',customerTaxId:'000',listingTitle:'Banner',description:'Campanha',amount:'R$ 125,50',issuedAt:'29/12/2026',status:'PENDENTE',paymentMethod:'A definir',startsAt:'29/12/2026',endsAt:'01/02/2027'});
 const source=new TextDecoder().decode(bytes);assert.match(source,/^%PDF/);assert.match(source,/MediaBox \[0 0 595 842\]/);assert.match(source,/Inicio: 29\/12\/2026/);assert.match(source,/Fim: 01\/02\/2027/);
 }finally{db.close();delete globalThis.__invoiceEnv;}
});
