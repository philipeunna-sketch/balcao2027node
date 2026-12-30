import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const moduleUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('only authenticated admins can block customers, sessions are erased, staff protected',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_users (id INTEGER,email TEXT,is_admin INTEGER,status TEXT,updated_at TEXT); INSERT INTO portal_users VALUES (1,'client@example.invalid',0,'active',''),(2,'staff@example.invalid',0,'active',''),(3,'pending@example.invalid',0,'pending',''); CREATE TABLE portal_admins(id INTEGER,email TEXT); INSERT INTO portal_admins VALUES (8,'staff@example.invalid'); CREATE TABLE portal_customer_sessions(user_id INTEGER); INSERT INTO portal_customer_sessions VALUES(1),(1),(2);");
 const DB={prepare(sql){let values=[];const q={bind(...v){values=v;return q},async first(){return db.prepare(sql).get(...values)},async run(){return db.prepare(sql).run(...values)}};return q},async batch(stmts){return Promise.all(stmts.map(s=>s.run()))}};
 globalThis.__customerStatusEnv={DB};
 globalThis.__customerStatusAudit=[];
 try{
 // Test the exact exported endpoint independently of unrelated registration dependencies.
 const full=readFileSync(new URL('../app/api/admin/users/route.ts',import.meta.url),'utf8');const start=full.indexOf('export async function PATCH');const end=full.indexOf('export const dynamic',start);const source='import {NextResponse} from '+JSON.stringify(new URL('../node_modules/next/server.js',import.meta.url).href)+';\nasync function getAdminFromRequest(r){return r.headers.get("x-admin")==="1"?{id:8,email:"admin@example.invalid"}:null;}\nconst adminHistoryActor=admin=>"admin:"+admin.id;async function recordUserHistoryEvent(event){if(globalThis.__customerStatusAuditFail)throw Error("audit unavailable");globalThis.__customerStatusAudit.push(event);}\n'+full.slice(start,end).replace('await import("cloudflare:workers")','({env:globalThis.__customerStatusEnv})');
 const route=await import(moduleUrl(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));const req=(id,status,admin=true)=>new Request('https://example.invalid',{method:'PATCH',headers:admin?{'x-admin':'1'}:{},body:JSON.stringify({id,status})});
 assert.equal((await route.PATCH(req(1,'blocked',false))).status,401);assert.equal((await route.PATCH(req(2,'blocked'))).status,403);
 assert.equal((await route.PATCH(req(3,'active'))).status,400);
 assert.equal((await route.PATCH(req(1,'blocked'))).status,200);assert.equal(db.prepare("SELECT status FROM portal_users WHERE id=1").get().status,'blocked');assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portal_customer_sessions WHERE user_id=1").get().n,0);assert.equal((await route.PATCH(req(1,'active'))).status,200);assert.equal(db.prepare("SELECT status FROM portal_users WHERE id=1").get().status,'active');
 assert.equal(globalThis.__customerStatusAudit.length,2);assert.ok(globalThis.__customerStatusAudit.every(e=>e.userId===1&&e.actor==='admin:8'&&e.type==='account_status_changed'));
 globalThis.__customerStatusAuditFail=true;const saved=await route.PATCH(req(1,'blocked'));assert.equal(saved.status,200);assert.match((await saved.json()).warning,/histórico/);assert.equal(db.prepare('SELECT status FROM portal_users WHERE id=1').get().status,'blocked');
 }finally{db.close();delete globalThis.__customerStatusEnv;delete globalThis.__customerStatusAudit;delete globalThis.__customerStatusAuditFail;}
});
