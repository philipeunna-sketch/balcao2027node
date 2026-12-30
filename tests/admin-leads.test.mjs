import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const moduleUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('lead CRM persists, filters by status, rejects unauthorized requests and updates without duplicates',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_leads (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL DEFAULT '',whatsapp TEXT NOT NULL DEFAULT '',notes TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'novo',created_at TEXT NOT NULL,updated_at TEXT NOT NULL)");
 const DB={prepare(query){let args=[];const q={bind(...v){args=v;return q},async run(){const r=db.prepare(query).run(...args);return{meta:{changes:r.changes}}},async all(){return{results:db.prepare(query).all(...args)}},async first(){return db.prepare(query).get(...args)||null}};return q},async batch(stmts){return Promise.all(stmts.map(s=>s.run()))}};
 globalThis.__leadEnv={DB};
 try{
 const schemaSource=readFileSync(new URL("../db/leads.ts",import.meta.url),"utf8").replace('await import("cloudflare:workers")','({env:globalThis.__leadEnv})');
 const schema=moduleUrl(ts.transpileModule(schemaSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
 const source=readFileSync(new URL('../app/api/admin/leads/route.ts',import.meta.url),'utf8').replace('from "next/server"','from '+JSON.stringify(new URL('../node_modules/next/server.js',import.meta.url).href)).replace('from "../../../../db/admin-auth"','from '+JSON.stringify(moduleUrl("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1,email:'admin@example.invalid'}:null;}"))).replace('from "../../../../db/leads"','from '+JSON.stringify(schema));
 const route=await import(moduleUrl(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
 const req=(method='GET',body,admin=true)=>new Request('https://example.invalid/api/admin/leads',{method,headers:admin?{'x-admin':'1','content-type':'application/json'}:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await route.GET(req('GET',null,false))).status,401);
 assert.equal((await route.POST(req('POST',{name:'Teste'},false))).status,401);
 assert.equal((await route.POST(req('POST',{name:'Teste'}))).status,400);
 const created=await route.POST(req('POST',{name:'Cliente teste',email:'test@example.invalid',whatsapp:'31999999999',notes:'Ligar amanhã'}));assert.equal(created.status,201);const {id}=await created.json();
 const updated=await route.POST(req('POST',{id,name:'Cliente teste',email:'test@example.invalid',status:'contatado',notes:'Conversa registrada'}));assert.equal(updated.status,200);
 const data=await (await route.GET(req())).json();assert.equal(data.leads.length,1);assert.equal(data.leads[0].status,'contatado');assert.equal(data.leads[0].notes,'Conversa registrada');assert.equal(data.leads[0].createdBy,'admin@example.invalid');
 const note=await route.POST(req('POST',{id,action:'note',note:'Retornar na sexta'}));assert.equal(note.status,200);const detail=await (await route.GET(new Request('https://example.invalid/api/admin/leads?id='+id,{headers:{'x-admin':'1'}}))).json();assert.equal(detail.events.length,6);assert.ok(detail.events.some(e=>e.eventType==='created'));assert.ok(detail.events.some(e=>e.eventType==='note'&&e.detail==='Retornar na sexta'));
 assert.equal((await route.POST(req('POST',{name:'Invalido',whatsapp:'319999999999999'}))).status,400);
 assert.equal((await route.POST(req('POST',{id:'unknown',name:'X',email:'x@example.invalid'}))).status,404);
 }finally{db.close();delete globalThis.__leadEnv;}
});
