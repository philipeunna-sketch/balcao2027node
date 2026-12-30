import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { pbkdf2Sync } from 'node:crypto';
import ts from 'typescript';

const moduleUrl = s => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
const cpf='52998224725',cpf2='11144477735',cnpj='11222333000181';
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE portal_users(id INTEGER PRIMARY KEY AUTOINCREMENT,account_type TEXT,tax_id TEXT UNIQUE,email TEXT UNIQUE,name TEXT,whatsapp TEXT,password_salt TEXT,password_hash TEXT,status TEXT,plan_code TEXT,plan_name TEXT,ad_limit INTEGER,active_ads INTEGER,verified_at TEXT,created_at TEXT,updated_at TEXT,is_admin INTEGER,profile_image_url TEXT);
CREATE TABLE portal_admins(id INTEGER PRIMARY KEY, email TEXT UNIQUE);
CREATE TABLE portal_leads(id TEXT PRIMARY KEY,name TEXT,email TEXT,whatsapp TEXT,status TEXT,updated_at TEXT,customer_id INTEGER);
CREATE TABLE portal_lead_events(id TEXT PRIMARY KEY,lead_id TEXT,event_type TEXT,detail TEXT,actor TEXT,created_at TEXT);
INSERT INTO portal_admins VALUES(1,'admin@example.org');`);
const DB = {
 prepare(sql) {
  let args=[];
  return {
   sql,bind(...values){args=values;return this;},
   async first(){return db.prepare(sql).get(...args)||null;},
   async all(){return {results:db.prepare(sql).all(...args),meta:{changes:0}};},
   async run(){const r=db.prepare(sql).run(...args);return {results:[],meta:{changes:Number(r.changes)}};}
  };
 },
 async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await (/^\s*SELECT/i.test(s.sql)?s.all():s.run()));db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}}
};
globalThis.__leadConversionEnv={DB};
const raw=readFileSync(new URL('../app/api/admin/leads/convert/route.ts',import.meta.url),'utf8')
 .replace('from "../../../../../lib/avatar-defaults"','from '+JSON.stringify(new URL('../lib/avatar-defaults.ts',import.meta.url).href))
 .replace('from "next/server"','from '+JSON.stringify(new URL('../node_modules/next/server.js',import.meta.url).href))
 .replace('from "../../../../../db/admin-auth"','from '+JSON.stringify(moduleUrl("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1,email:'admin@example.org'}:null;}")))
 .replace('from "../../../../../db/customer-auth"','from '+JSON.stringify(moduleUrl("export async function ensureCustomerTables(){};export const isValidCpf=s=>['52998224725','11144477735'].includes(s);export const isValidCnpj=s=>s==='11222333000181';")))
 .replace('from "../../../../../db/leads"','from '+JSON.stringify(moduleUrl("export async function ensureLeadsSchema(){return globalThis.__leadConversionEnv.DB}")))
 .replace('await import("cloudflare:workers")','({env:globalThis.__leadConversionEnv})');
const route=await import(moduleUrl(ts.transpileModule(raw,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
function lead(id,email,phone='31999993333'){db.prepare("INSERT INTO portal_leads(id,name,email,whatsapp,status,updated_at) VALUES(?,?,?,?,?,?)").run(id,'Lead '+id,email,phone,'negociacao','initial');}
function req(body,admin=true){return new Request('https://example.org/api/admin/leads/convert',{method:'POST',headers:admin?{'x-admin':'1','content-type':'application/json'}:{'content-type':'application/json'},body:JSON.stringify(body)});}
test('unauthorized, nonexistent, incomplete and invalid tax ID requests cannot create accounts',async()=>{
 lead('a','a@example.org');
 assert.equal((await route.POST(req({leadId:'a',accountType:'particular',taxId:cpf},false))).status,401);
 assert.equal((await route.POST(req({leadId:'unknown'}))).status,404);
 assert.equal((await route.POST(req({leadId:'a',accountType:'particular'}))).status,400);
 assert.equal((await route.POST(req({leadId:'a',accountType:'particular',taxId:'123'}))).status,400);
 assert.equal(db.prepare('SELECT count(*) c FROM portal_users').get().c,0);
});
test('blocked account uses lead defaults, conversion event is durable and repeat is idempotent',async()=>{
 const r=await route.POST(req({leadId:'a',accountType:'particular',taxId:cpf}));
 assert.equal(r.status,200);const result=await r.json();assert.deepEqual(result,{ok:true,customerId:1,existing:false,blocked:true,alreadyConverted:false});
 const account=db.prepare('SELECT * FROM portal_users WHERE id=1').get();
 assert.equal(account.status,'blocked');assert.equal(account.name,'Lead a');assert.equal(account.email,'a@example.org');assert.equal(account.whatsapp,'31999993333');assert.equal(account.verified_at,'');assert.equal(account.is_admin,0);
 assert.equal(Buffer.from(account.password_hash,'base64').length,32);
 assert.equal(db.prepare("SELECT status FROM portal_leads WHERE id='a'").get().status,'convertido');
 const events=db.prepare("SELECT event_type,actor,detail FROM portal_lead_events WHERE lead_id='a'").all();
 assert.deepEqual(events.map(e=>({...e})),[{event_type:'convertido',actor:'admin@example.org',detail:'Lead convertido em anunciante #1'}]);
 const repeat=await route.POST(req({leadId:'a'}));assert.equal(repeat.status,200);assert.equal((await repeat.json()).alreadyConverted,true);
 assert.equal(db.prepare("SELECT count(*) c FROM portal_lead_events WHERE lead_id='a'").get().c,1);
});
test('only verified exact identity links an existing account; administrative or partial matches are refused',async()=>{
 lead('b','a@example.org');
 const r=await route.POST(req({leadId:'b',accountType:'particular',taxId:cpf,password:'another-password'}));assert.equal(r.status,200);assert.equal((await r.json()).existing,true);
 assert.equal(db.prepare("SELECT name FROM portal_users WHERE id=1").get().name,'Lead a');
 lead('c','a@example.org');assert.equal((await route.POST(req({leadId:'c',accountType:'particular',taxId:cpf2}))).status,409);
 lead('d','different@example.org');assert.equal((await route.POST(req({leadId:'d',accountType:'particular',taxId:cpf}))).status,409);
 lead('admin','admin@example.org');assert.equal((await route.POST(req({leadId:'admin',accountType:'particular',taxId:cpf2}))).status,409);
 assert.equal(db.prepare('SELECT count(*) c FROM portal_users').get().c,1);
});
test('explicit password creates usable PBKDF2 credential; missing phone is completed from supplied value',async()=>{
 lead('e','e@example.org','');
 const password='valid-new-password';
 const r=await route.POST(req({leadId:'e',accountType:'empresa',taxId:cnpj,whatsapp:'+55 (31) 99999-3333',password}));
 assert.equal(r.status,200);const result=await r.json();assert.equal(result.blocked,false);
 const user=db.prepare('SELECT * FROM portal_users WHERE id=?').get(result.customerId);
 assert.equal(user.status,'active');assert.equal(user.whatsapp,'31999993333');
 assert.equal(user.password_hash,pbkdf2Sync(password,Buffer.from(user.password_salt,'base64'),100000,32,'sha256').toString('base64'));
 assert.equal(db.prepare("SELECT whatsapp FROM portal_leads WHERE id='e'").get().whatsapp,'31999993333');
 assert.equal(Object.prototype.hasOwnProperty.call(result,'password'),false);
});
test('transaction rollback on audit failure cannot leave an orphan account',async()=>{
 lead('f','f@example.org');
 db.exec("CREATE TRIGGER fail_conversion BEFORE INSERT ON portal_lead_events WHEN NEW.lead_id='f' BEGIN SELECT RAISE(ABORT,'forced failure'); END;");
 const response=await route.POST(req({leadId:'f',accountType:'particular',taxId:cpf2}));
 assert.equal(response.status,500);
 assert.equal(db.prepare("SELECT count(*) c FROM portal_users WHERE email='f@example.org'").get().c,0);
 assert.equal(db.prepare("SELECT customer_id FROM portal_leads WHERE id='f'").get().customer_id,null);
});
test.after(()=>{db.close();delete globalThis.__leadConversionEnv;});
