import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
const source=readFileSync(new URL('../db/user-history.ts',import.meta.url),'utf8');
const mod=await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64')}`);
const route=readFileSync(new URL('../app/api/admin/user-history/route.ts',import.meta.url),'utf8');

test('actual SQLite history scopes every source to numeric owner, orders and paginates chronologically',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE portal_users(id INTEGER PRIMARY KEY,created_at TEXT,updated_at TEXT);
 CREATE TABLE portal_listings(id TEXT,user_id INTEGER,title TEXT,created_at TEXT,updated_at TEXT);
 CREATE TABLE portal_virtual_stores(id TEXT,user_id INTEGER,name TEXT,is_demo INTEGER,created_at TEXT,updated_at TEXT);
 CREATE TABLE portal_store_listings(id TEXT,store_id TEXT,title TEXT,created_at TEXT,updated_at TEXT);
 CREATE TABLE portal_invoices(id TEXT,user_id INTEGER,invoice_number TEXT,listing_title TEXT,issued_at TEXT,updated_at TEXT,status TEXT);
 CREATE TABLE portal_payments(id TEXT,user_id INTEGER,amount_cents INTEGER,created_at TEXT,updated_at TEXT,paid_at TEXT,status TEXT);
 CREATE TABLE portal_store_renewal_requests(id TEXT,user_id INTEGER,requested_plan_code TEXT,created_at TEXT,updated_at TEXT,paid_at TEXT,status TEXT);`);
 db.exec(readFileSync(new URL('../drizzle/0051_user_history.sql',import.meta.url),'utf8'));
 db.exec(`INSERT INTO portal_users VALUES(1,'2026-01-01','2026-01-02'),(2,'2026-01-01','2026-01-01');
 INSERT INTO portal_listings VALUES('l1',1,'Anúncio correto','2026-01-03','2026-01-03'),('l2',2,'SEGREDO','2026-01-03','2026-01-04');
 INSERT INTO portal_virtual_stores VALUES('s1',1,'Loja correta',0,'2026-01-04','2026-01-04'),('s2',2,'SEGREDO',0,'2026-01-04','2026-01-04'),('demo',1,'MODELO',1,'2026-01-04','2026-01-04');
 INSERT INTO portal_store_listings VALUES('p1','s1','Produto correto','2026-01-05','2026-01-05'),('p2','s2','SEGREDO','2026-01-05','2026-01-06'),('p3','demo','MODELO','2026-01-05','2026-01-05');
 INSERT INTO portal_invoices VALUES('i1',1,'001','Fatura correta','2026-01-06','2026-01-07','paid'),('i2',2,'999','SEGREDO','2026-01-06','2026-01-07','paid');
 INSERT INTO portal_payments VALUES('pay1',1,9900,'2026-01-07','2026-01-08','2026-01-08','paid'),('pay2',2,10000,'2026-01-07','2026-01-07',NULL,'pending');
 INSERT INTO portal_store_renewal_requests VALUES('r1',1,'store-pro','2026-01-09','2026-01-09',NULL,'pending'),('r2',2,'store-unlimited','2026-01-09','2026-01-09',NULL,'pending');
 INSERT INTO portal_user_history VALUES('n1',1,'note','Anotação correta','Administrador #5','2026-01-10'),('n2',2,'note','SEGREDO','Administrador #5','2026-01-11');`);
 const sql=mod.USER_HISTORY_CTE+` SELECT id,type,detail,actor,source,createdAt FROM events WHERE julianday(createdAt) IS NOT NULL ORDER BY julianday(createdAt) DESC,id DESC LIMIT ? OFFSET ?`;
 const rows=db.prepare(sql).all(1,100,0);assert.equal(rows.length,11);assert.equal(rows[0].id,'n1');assert.equal(rows[0].actor,'Administrador #5');assert.equal(rows[0].source,'recorded');assert.ok(rows.slice(1).every(row=>row.source==='derived'&&row.actor===null));assert.ok(!JSON.stringify(rows).includes('SEGREDO'));assert.ok(!JSON.stringify(rows).includes('MODELO'));
 assert.equal(rows.filter(r=>r.type==='payment_paid').length,1);assert.equal(rows.filter(r=>r.type==='payment_updated').length,0);
 assert.deepEqual(db.prepare(sql).all(1,3,3),rows.slice(3,6));assert.equal(db.prepare(sql).all(99,100,0).length,0);
});

test('history uses bounded plain text, strict numeric IDs, no HTML rendering or forged actor',()=>{
 for(const invalid of ['1e3',' 2','2.1','01','-1','1 OR 1=1',Number.MAX_SAFE_INTEGER+1,null])assert.equal(mod.validHistoryUserId(invalid),null);
 assert.equal(mod.validHistoryUserId('42'),42);assert.equal(mod.validHistoryUserId(42),42);
 assert.equal(mod.cleanHistoryText(' \u0000Olá\u202e\nMundo '),'Olá\nMundo');assert.equal(mod.cleanHistoryText('x'.repeat(5000)).length,4000);assert.equal(mod.cleanHistoryText({x:'nota'}),'');
 assert.match(route,/getAdminFromRequestReadOnly\(request\)/);assert.match(route,/getAdminFromRequest\(request\)/);assert.match(route,/!origin\|\|/);assert.match(route,/size>MAX_BODY/);assert.match(route,/type:"note",detail,actor:adminHistoryActor\(admin\)/);assert.doesNotMatch(route,/export async function (DELETE|PUT|PATCH)/);assert.doesNotMatch(source,/(UPDATE|DELETE FROM) portal_user_history/i);
});

test('note retries write exactly one row, preserve timestamp and reject conflicting reuse',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE portal_users (id INTEGER PRIMARY KEY); INSERT INTO portal_users VALUES(1),(2)');
 globalThis.__historyDb={prepare(sql){let args=[];const stmt={bind(...v){args=v;return stmt;},async run(){return {meta:{changes:db.prepare(sql).run(...args).changes}};},async first(){return db.prepare(sql).get(...args)||null;}};return stmt;},async batch(stmts){return Promise.all(stmts.map(s=>s.run()));}};
 try{const compiled=ts.transpileModule(source.replace('await import("cloudflare:workers")','({env:{DB:globalThis.__historyDb}})'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;const service=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
 const note={userId:1,type:'note',detail:'Registro administrativo',actor:'Administrador #9',requestId:'d883ad1d-b447-4d9e-8a90-4f07153f0241'};const first=await service.recordUserHistoryEvent(note),retry=await service.recordUserHistoryEvent(note);
 assert.deepEqual({...retry},first);assert.equal(db.prepare('SELECT count(*) n FROM portal_user_history').get().n,1);
 await assert.rejects(()=>service.recordUserHistoryEvent({...note,userId:2}),/HISTORY_REQUEST_CONFLICT/);await assert.rejects(()=>service.recordUserHistoryEvent({...note,detail:'Outro conteúdo'}),/HISTORY_REQUEST_CONFLICT/);
 assert.equal(db.prepare('SELECT count(*) n FROM portal_user_history').get().n,1);
 }finally{delete globalThis.__historyDb;db.close();}
});
