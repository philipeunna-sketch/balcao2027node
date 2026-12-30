import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const moduleUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
function compile(path,replacements={}){
 let source=readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('await import("cloudflare:workers")','({env:globalThis.__leadEmailEnv})');
 for(const [from,to] of Object.entries(replacements))source=source.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return moduleUrl(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
}
test('lead email drafts are read-only, SMTP sends require approval and use saved email, history/idempotency are reliable',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE portal_leads(id TEXT PRIMARY KEY,name TEXT,email TEXT,whatsapp TEXT,notes TEXT);INSERT INTO portal_leads VALUES('l1','Ana Exemplo','ana@example.invalid','31999999999','INTERNAL PRIVATE NOTES'),('l2','Sem e-mail','','31999999998','');`);
 const DB={prepare(query){let args=[];const q={bind(...v){args=v;return q},async run(){return{meta:{changes:sql.prepare(query).run(...args).changes}}},async first(){return sql.prepare(query).get(...args)||null},async all(){return{results:sql.prepare(query).all(...args)}}};return q;}};
 const ctx=globalThis.__leadEmailEnv={DB,aiCalls:[],smtpCalls:[],aiFail:false,enabled:true,fail:false};
 const replacements={
 "next/server":new URL('../node_modules/next/server.js',import.meta.url).href,
 "../../../../../db/admin-auth":moduleUrl("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1,email:'admin@example.invalid'}:null;}"),
 "../../../../../db/openai":moduleUrl("export async function requestOpenAI(input){const e=globalThis.__leadEmailEnv;e.aiCalls.push(input);if(e.aiFail)throw Error('simulated AI failure');return JSON.stringify({subject:'Proposta',body:'Olá, Ana! Vamos conversar.'});}"),
 "../../../../../db/transactional-email":moduleUrl("export async function readEmailTemplates(){return [{code:'usuario_boas_vindas',active:true,subject:'Boas-vindas, {{cliente.nome}}',body:'Olá, {{cliente.nome}}!',preheader:'Bem-vinda',buttonUrl:'',buttonLabel:''}]};"),
 "../../../../../db/settings":moduleUrl("export async function readPrivateSetting(){return globalThis.__leadEmailEnv.enabled;}"),
 "../../../../../db/smtp":moduleUrl("export async function sendSmtpMessages(messages){const e=globalThis.__leadEmailEnv;e.smtpCalls.push(...messages);return e.fail?{sent:0,failed:1}:{sent:1,failed:0};}"),
 "../../../../../lib/transactional-templates":compile('../lib/transactional-templates.ts'),
 "../../../../../lib/site-url":moduleUrl("export const SITE_URL='https://example.invalid';")
 };
 const route=await import(compile('../app/api/admin/leads/email/route.ts',replacements));
 const req=(data,admin=true,origin='https://example.invalid')=>new Request('https://example.invalid/api/admin/leads/email',{method:'POST',headers:{origin,...(admin?{'x-admin':'1'}:{}),'content-type':'application/json'},body:JSON.stringify({leadId:'l1',...data})});
 try{
  assert.equal((await route.POST(req({action:'draft',kind:'welcome'},false))).status,401);
  assert.equal((await route.POST(req({action:'draft',kind:'welcome'},true,'https://evil.invalid'))).status,403);
  assert.equal((await route.POST(req({action:'draft',leadId:'missing',kind:'welcome'}))).status,404);
  const welcome=await (await route.POST(req({action:'draft',kind:'welcome'}))).json();
  assert.equal(welcome.source,'template');assert.match(welcome.subject,/Ana Exemplo/);assert.equal(ctx.smtpCalls.length,0);
  const proposal=await (await route.POST(req({action:'draft',kind:'proposal',prompt:'Apresente o portal'}))).json();
  assert.equal(proposal.source,'ai');assert.equal(ctx.aiCalls.length,1);assert.doesNotMatch(JSON.stringify(ctx.aiCalls),/ana@example|31999999999|INTERNAL PRIVATE NOTES|Exemplo/);
  ctx.aiFail=true;const fallback=await (await route.POST(req({action:'draft',kind:'proposal'}))).json();assert.equal(fallback.source,'fallback');assert.ok(fallback.warning);assert.equal(ctx.smtpCalls.length,0);
  const approved={action:'send',confirmed:true,subject:'Proposta revisada',body:'<script>alert(1)</script>\nMensagem',requestId:'test-send-001',expectedTo:'ana@example.invalid',to:'attacker@example.invalid'};
  assert.equal((await route.POST(req({...approved,confirmed:false}))).status,400);
  assert.equal((await route.POST(req({...approved,subject:'Injeção\r\nBcc: evil@example.invalid'}))).status,400);
  assert.equal((await route.POST(req({...approved,expectedTo:'wrong@example.invalid'}))).status,409);
  assert.equal((await route.POST(req({...approved,leadId:'l2'}))).status,400);
  assert.equal(ctx.smtpCalls.length,0);
  const sent=await route.POST(req(approved));assert.equal(sent.status,200);assert.equal((await sent.json()).sent,true);
  assert.equal(ctx.smtpCalls.length,1);assert.equal(ctx.smtpCalls[0].to,'ana@example.invalid');
  assert.match(ctx.smtpCalls[0].html,/&lt;script&gt;/);assert.doesNotMatch(ctx.smtpCalls[0].html,/<script>/);
  assert.equal(sql.prepare("SELECT event_type FROM portal_lead_events").get().event_type,'email_sent');
  assert.equal((await (await route.POST(req(approved))).json()).duplicate,true);assert.equal(ctx.smtpCalls.length,1);
  ctx.fail=true;assert.equal((await route.POST(req({...approved,requestId:'test-send-002'}))).status,502);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM portal_lead_events WHERE event_type='email_failed'").get().n,1);
  assert.equal((await route.POST(req({...approved,requestId:'test-send-002'}))).status,409);assert.equal(ctx.smtpCalls.length,2);
  ctx.enabled=false;assert.equal((await route.POST(req({...approved,requestId:'test-send-003'}))).status,502);
  assert.equal(ctx.smtpCalls.length,2);assert.equal(sql.prepare("SELECT COUNT(*) n FROM portal_lead_events WHERE event_type='email_failed'").get().n,2);
 }finally{sql.close();delete globalThis.__leadEmailEnv;}
});
