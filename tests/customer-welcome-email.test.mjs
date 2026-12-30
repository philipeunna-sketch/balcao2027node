import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const u=p=>new URL("../"+p,import.meta.url).href;
const compile=(src,imports={})=>data(ts.transpileModule(Object.entries(imports).reduce((s,[k,v])=>s.replaceAll(JSON.stringify(k),JSON.stringify(v)),src),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(import.meta.resolve("react/jsx-runtime"))));
const welcome=compile(read("lib/customer-welcome-email.ts"),{"./transactional-templates":u("lib/transactional-templates.ts"),"./site-url":u("lib/site-url.ts"),"./customer-import":u("lib/customer-import.ts")});
const {renderCustomerWelcome,normalizeWelcomeCopy,defaultWelcomeCopy,validWelcomeEmail}=await import(welcome);
const fakeHistory=data("export const validHistoryUserId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;export const validHistoryRequestId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);export const adminHistoryActor=admin=>'Admin '+admin.id;export async function ensureUserHistoryTable(){return globalThis.__welcome.db}");
const fakeAuth=data("export async function getAdminFromRequest(req){return req.headers.get('x-fixture-admin')?{id:42,email:'admin@example.org'}:null}");
const fakeAI=data("export async function requestOpenAI(body){globalThis.__welcome.ai.push(body);if(globalThis.__welcome.aiFail)throw Error('unavailable');return JSON.stringify({subject:'Bem-vindo ao Jornal Balcão!',message:'Acesse os classificados e publique seus anúncios com confiança.'})}");
const fakeDelivery=data("export async function sendReviewedWelcomeEmail(input){globalThis.__welcome.sent.push(input);return {accepted:globalThis.__welcome.accepted,provider:'SMTP'}}");
const routeSource=read("app/api/admin/user-welcome-email/route.ts").replace('await import("cloudflare:workers")','({env:{DB:globalThis.__welcome.db}})');
const {POST}=await import(compile(routeSource,{"next/server":u("node_modules/next/server.js"),"../../../../db/admin-auth":fakeAuth,"../../../../db/openai":fakeAI,"../../../../db/verification-delivery":fakeDelivery,"../../../../db/user-history":fakeHistory,"../../../../lib/customer-welcome-email":welcome,"../../../../lib/site-url":u("lib/site-url.ts")}));
const base="https://jornalbalcao.com.br";
function makeRequest(body,admin=true,origin=base){
 return new Request(base+"/api/admin/user-welcome-email",{method:"POST",headers:{origin,"content-type":"application/json",...(admin?{"x-fixture-admin":"yes"}:{})},body:JSON.stringify(body)});
}
function fixture(){
 const sql=new DatabaseSync(":memory:");
 sql.exec(`CREATE TABLE portal_users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT,is_admin INTEGER,password_hash TEXT);
 INSERT INTO portal_users VALUES(1,'Cliente Teste','cliente@example.org','active',0,'DONT_EXPOSE_HASH'),(2,'Bloqueado','bloqueado@example.org','blocked',0,'SECRET_HASH'),(3,'Admin','admin@example.org','active',1,'SECRET_HASH'),(4,'Placeholder','cliente@jornalbalcao.invalid','active',0,'SECRET_HASH');
 CREATE TABLE portal_user_history(id TEXT PRIMARY KEY,user_id INTEGER,event_type TEXT,detail TEXT,actor TEXT,created_at TEXT);`);
 const db={prepare(query){let args=[];return {bind(...values){args=values;return this},async first(){return sql.prepare(query).get(...args)||null},async run(){const r=sql.prepare(query).run(...args);return {meta:{changes:Number(r.changes)}}}}}};
 globalThis.__welcome={db,ai:[],sent:[],accepted:true,aiFail:false};
 return sql;
}
test("welcome renders actual account email and trusted login/recovery URLs, escaping markup; no plaintext password",()=>{
 const result=renderCustomerWelcome({name:"Ana <Teste>",email:"ana@example.org"},defaultWelcomeCopy);
 assert.match(result.html,/Ana &lt;Teste&gt;/);assert.match(result.html,/ana@example.org/);assert.match(result.html,/https:\/\/jornalbalcao.com.br\/entrar/);assert.match(result.html,/https:\/\/jornalbalcao.com.br\/recuperar-senha/);assert.match(result.text,/não enviamos senhas/);
 assert.equal(validWelcomeEmail("fake@jornalbalcao.invalid"),false);assert.throws(()=>normalizeWelcomeCopy("Assunto","Senha: 123teste"),/credenciais/);
 assert.throws(()=>normalizeWelcomeCopy("Assunto","Visite https://another.org"),/externos/);assert.throws(()=>normalizeWelcomeCopy("Assunto\nBcc: x","Mensagem"),/assunto/);
});
test("admin generates generic AI copy with no account data exposed; confirm-only send, recipient binding, dedup and audit",async()=>{
 const sql=fixture();
 try{
  assert.equal((await POST(makeRequest({action:"draft",userId:1},false))).status,401);
  assert.equal((await POST(makeRequest({action:"draft",userId:1},true,"https://other.example.org"))).status,403);
  for(const id of [2,3,4])assert.ok((await POST(makeRequest({action:"draft",userId:id}))).status>=400);
  const r=await POST(makeRequest({action:"draft",userId:1})),draft=await r.json();
  assert.equal(r.status,200);assert.equal(draft.source,"ai");assert.equal(draft.to,"cliente@example.org");assert.equal(draft.accountName,"Cliente Teste");
  const prompt=JSON.stringify(globalThis.__welcome.ai);assert.doesNotMatch(prompt,/cliente@example\.org|Cliente Teste|DONT_EXPOSE_HASH/);
  assert.equal(globalThis.__welcome.sent.length,0);
  const requestId=crypto.randomUUID();const request={action:"send",userId:1,requestId,expectedTo:draft.to,expectedName:draft.accountName,subject:draft.subject,message:draft.message,confirmed:true};
  assert.equal((await POST(makeRequest({...request,confirmed:false}))).status,400);
  assert.equal((await POST(makeRequest({...request,expectedTo:"other@example.org"}))).status,409);
  assert.equal((await POST(makeRequest({...request,expectedName:"Outro nome"}))).status,409);
  assert.equal(globalThis.__welcome.sent.length,0);
  const send=await POST(makeRequest(request));assert.equal(send.status,200);assert.equal((await send.json()).sent,true);
  const duplicate=await POST(makeRequest(request));assert.equal((await duplicate.json()).duplicate,true);
  assert.equal(globalThis.__welcome.sent.length,1);
  assert.equal(globalThis.__welcome.sent[0].to,"cliente@example.org");assert.match(globalThis.__welcome.sent[0].text,/cliente@example.org/);assert.doesNotMatch(globalThis.__welcome.sent[0].html,/DONT_EXPOSE_HASH/);
  const records=sql.prepare("SELECT event_type,detail FROM portal_user_history").all();
  assert.equal(records.length,1);assert.equal(records[0].event_type,"welcome_email_sent");
  assert.doesNotMatch(records[0].detail,/cliente@example.org|DONT_EXPOSE_HASH/);
  globalThis.__welcome.aiFail=true;
  const fallback=await POST(makeRequest({action:"draft",userId:1}));assert.equal((await fallback.json()).source,"fallback");
 }finally{sql.close();delete globalThis.__welcome;}
});
test("failed provider does not retry same id; UI provides preview/edit explicit confirmation and history labels",async()=>{
 const sql=fixture();
 try{
  globalThis.__welcome.accepted=false;
  const req={action:"send",userId:1,requestId:crypto.randomUUID(),expectedTo:"cliente@example.org",expectedName:"Cliente Teste",subject:defaultWelcomeCopy.subject,message:defaultWelcomeCopy.message,confirmed:true};
  assert.equal((await POST(makeRequest(req))).status,502);
  assert.equal((await POST(makeRequest(req))).status,409);
  assert.equal(globalThis.__welcome.sent.length,1);
  assert.equal(sql.prepare("SELECT event_type FROM portal_user_history").get().event_type,"welcome_email_failed");
 }finally{sql.close();delete globalThis.__welcome;}
 const icons=data("export const Mail=()=>null,Sparkles=()=>null,Send=()=>null,ShieldCheck=()=>null");
 const uiSource=read("app/admin/customer-welcome-email.tsx").replace('import "./customer-welcome-email.css";',"");
 const {default:Welcome}=await import(compile(uiSource,{"react":import.meta.resolve("react"),"lucide-react":icons}));
 const html=renderToStaticMarkup(createElement(Welcome,{user:{id:"customer-1",name:"Ana",email:"ana@example.org",status:"Ativo"}}));
 assert.match(html,/Gerar e-mail de boas-vindas com IA/);assert.match(html,/ana@example.org/);
 assert.match(uiSource,/window.confirm/);assert.match(uiSource,/expectedTo:draft.to/);assert.match(uiSource,/confirmed:true/);assert.match(uiSource,/Dados de acesso \(incluídos automaticamente\)/);
 assert.match(read("app/admin/admin-advertiser-profile.tsx"),/<CustomerWelcomeEmail user=\{user\}/);
 assert.match(read("app/admin/user-history.tsx"),/welcome_email_sent:/);
});
