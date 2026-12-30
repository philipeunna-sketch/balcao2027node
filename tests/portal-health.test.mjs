import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {parsePageSpeed,healthRating,pageSpeedRequestUrl,runPageSpeed,emptyHealth} from "../lib/portal-health.ts";
const target="https://jornalbalcao.com.br/";
const now=new Date("2026-12-30T12:00:00Z");
function lighthouse(device="desktop",score=.93){
 return {lighthouseResult:{requestedUrl:target,finalDisplayedUrl:target,fetchTime:"2026-12-30T11:59:00Z",configSettings:{formFactor:device},categories:{performance:{score,auditRefs:[{id:"largest-contentful-paint"},{id:"first-contentful-paint"},{id:"speed-index"},{id:"total-blocking-time"},{id:"cumulative-layout-shift"},{id:"server-response-time"},{id:"bad-audit"},{id:"ignored"}]}},audits:{
  "largest-contentful-paint":{title:"Maior conteúdo",numericValue:1234,score:.95,scoreDisplayMode:"numeric"},
  "first-contentful-paint":{numericValue:450,score:1,scoreDisplayMode:"numeric"},
  "speed-index":{numericValue:890,score:1,scoreDisplayMode:"numeric"},
  "total-blocking-time":{numericValue:60,score:1,scoreDisplayMode:"numeric"},
  "cumulative-layout-shift":{numericValue:.02,score:1,scoreDisplayMode:"numeric"},
  "server-response-time":{title:"Resposta do servidor",numericValue:140,score:.8,scoreDisplayMode:"numeric"},
  "bad-audit":{title:"Falha no teste",score:null,scoreDisplayMode:"error",errorMessage:"erro"},
  "ignored":{title:"Não se aplica",score:0,scoreDisplayMode:"notApplicable"}
 }}};
}
test("PageSpeed parses original Lighthouse timings, individual device score, errors and improvements",()=>{
 const desktop=parsePageSpeed(lighthouse(),"desktop",target,now),mobile=parsePageSpeed(lighthouse("mobile",.42),"mobile",target,now);
 assert.equal(desktop.score,93);assert.equal(desktop.lcpMs,1234);assert.equal(desktop.fcpMs,450);assert.equal(desktop.ttfbMs,140);assert.equal(desktop.errorCount,1);assert.equal(desktop.improvementCount,2);assert.equal(desktop.issues[0].kind,"error");assert.equal(desktop.measuredAt,"2026-12-30T11:59:00.000Z");
 assert.equal(mobile.score,42);assert.equal(healthRating(desktop.score),"good");assert.equal(healthRating(mobile.score),"poor");assert.equal(healthRating(75),"needs-improvement");
 assert.equal(emptyHealth.desktop,null);assert.equal(emptyHealth.mobile,null);
 const missing=lighthouse();delete missing.lighthouseResult.audits["largest-contentful-paint"];assert.equal(parsePageSpeed(missing,"desktop",target,now).lcpMs,null);
});
test("invalid device, runtime error, wrong target and missing score never fabricate a result",()=>{
 for(const raw of [{},{lighthouseResult:{...lighthouse().lighthouseResult,requestedUrl:"https://other.example/"}},{lighthouseResult:{...lighthouse().lighthouseResult,finalDisplayedUrl:"https://other.example/"}},{lighthouseResult:{...lighthouse().lighthouseResult,runtimeError:{code:"NO_FCP"}}}])assert.throws(()=>parsePageSpeed(raw,"desktop",target,now));
 assert.throws(()=>parsePageSpeed(lighthouse("mobile"),"desktop",target,now),/dispositivo/);
 const bad=lighthouse();bad.lighthouseResult.categories.performance.score=null;assert.throws(()=>parsePageSpeed(bad,"desktop",target,now),/pontuação/);
});
test("official API gets both device strategy and optional protected key, quota/errors are explicit",async()=>{
 const u=new URL(pageSpeedRequestUrl(target,"mobile","fixture-key"));assert.equal(u.origin,"https://www.googleapis.com");assert.equal(u.searchParams.get("strategy"),"mobile");assert.equal(u.searchParams.get("url"),target);assert.equal(u.searchParams.get("key"),"fixture-key");
 assert.equal(new URL(pageSpeedRequestUrl(target,"desktop","")).searchParams.has("key"),false);
 const computed=await runPageSpeed(target,"desktop","fixture-key",async(url,options)=>{assert.equal(new URL(url).searchParams.get("key"),"fixture-key");assert.equal(options.redirect,"error");return Response.json(lighthouse())});
 assert.equal(computed.score,93);
 await assert.rejects(()=>runPageSpeed(target,"mobile","",async()=>new Response("",{status:429})),/Quota sem chave/);
 await assert.rejects(()=>runPageSpeed(target,"mobile","fixture-key",async()=>new Response("",{status:403})),/Chave recusada/);
 await assert.rejects(()=>runPageSpeed(target,"mobile","",async()=>{throw Error("secret-address")}),error=>!error.message.includes("secret-address")&&/conectar/.test(error.message));
});
test("dashboard health is before Financeiro and keys remain private",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const overview=read("app/admin/overview.tsx"),ui=read("app/admin/portal-health.tsx"),db=read("db/portal-health.ts"),api=read("app/api/admin/portal-health/route.ts");
 assert.ok(overview.indexOf("<PortalHealth />")<overview.indexOf("<h2>Financeiro"));
 assert.match(ui,/HealthCard device="desktop"/);assert.match(ui,/HealthCard device="mobile"/);assert.match(ui,/type="password"/);assert.match(ui,/resultado anterior/);
 assert.match(api,/getAdminFromRequest\(request\)/);assert.match(api,/private, no-store/);assert.match(api,/body.action==="test"/);assert.match(db,/encryptAiKey\(key,provider\)/);assert.match(db,/Promise.allSettled/);
 assert.doesNotMatch(db,/return \{target,.*stored[,}]/);
 assert.match(read("app/api/settings/route.ts"),/key.startsWith\("_private_"\)/);
});

test("health test persists partial real results, encrypted key never appears in state, concurrent invocation is blocked",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const sql=new DatabaseSync(":memory:");sql.exec("CREATE TABLE portal_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT NOT NULL,updated_at TEXT NOT NULL)");
 const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
 const source=readFileSync(new URL("../db/portal-health.ts",import.meta.url),"utf8");
 const healthModule=data(`export const emptyHealth=${JSON.stringify(emptyHealth)};export async function runPageSpeed(target,device,key){return globalThis.__healthFixture.run(device,key)}`);
 const settings=data("export const readPrivateSetting=(key)=>globalThis.__healthFixture.read(key);export const writePortalSettings=(values)=>globalThis.__healthFixture.write(values);export const ensureSettingsTable=async()=>{};");
 const workers=data("export const env={DB:globalThis.__healthFixture.db};");
 const cryptoUrl=new URL("../lib/ai-key-crypto.ts",import.meta.url).href,siteUrl=data("export const SITE_URL='https://jornalbalcao.com.br';");
 const originalEnv=process.env.AI_INTEGRATOR_ENCRYPTION_KEY,originalKey=process.env.GOOGLE_PAGESPEED_API_KEY;
 process.env.AI_INTEGRATOR_ENCRYPTION_KEY="fixture-only-encryption-key-32-character-test";delete process.env.GOOGLE_PAGESPEED_API_KEY;
 let calls=[];
 globalThis.__healthFixture={
  db:{prepare(text){return {bind(...args){return {async run(){return {meta:{changes:Number(sql.prepare(text).run(...args).changes)}}}}}}}},
  read:key=>{const row=sql.prepare("SELECT setting_value FROM portal_settings WHERE setting_key=?").get(key);return row?JSON.parse(row.setting_value):"";},
  write:values=>{for(const [key,value] of Object.entries(values))sql.prepare("INSERT INTO portal_settings VALUES(?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at").run(key,JSON.stringify(value),new Date().toISOString())},
  run:async(device,key)=>{calls.push([device,key]);if(device==="mobile")throw Error("Quota do Google PageSpeed esgotada.");return parsePageSpeed(lighthouse(),"desktop",target,now);}
 };
 try{
  let input=source;
  for(const [name,url] of Object.entries({"../lib/portal-health":healthModule,"../lib/ai-key-crypto":cryptoUrl,"./settings":settings,"../lib/site-url":siteUrl,"cloudflare:workers":workers}))input=input.replaceAll(JSON.stringify(name),JSON.stringify(url));
  const api=await import(data(ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText));
  const fixtureKey="FixturePageSpeedAPIKey_123456789";
  await api.savePageSpeedKey(fixtureKey);
  const stored=globalThis.__healthFixture.read("_private_pagespeed_api_key");assert.ok(stored.startsWith("enc:ai:v1:"));assert.ok(!stored.includes(fixtureKey));
  const initial=await api.pageSpeedHealthState();assert.ok(initial.configured);assert.equal(initial.snapshot.desktop,null);assert.ok(!JSON.stringify(initial).includes(fixtureKey));
  const snapshot=await api.testPageSpeedHealth();
  assert.deepEqual(calls,[["desktop",fixtureKey],["mobile",fixtureKey]]);
  assert.equal(snapshot.snapshot.desktop.score,93);assert.equal(snapshot.snapshot.mobile,null);assert.match(snapshot.snapshot.errors.mobile,/Quota/);
  assert.ok(!JSON.stringify(snapshot).includes(fixtureKey));assert.equal((await api.pageSpeedHealthState()).snapshot.desktop.score,93);
  await assert.rejects(()=>api.testPageSpeedHealth(),err=>err instanceof api.HealthBusy);
  assert.equal(calls.length,2);
 }finally{
  sql.close();delete globalThis.__healthFixture;if(originalEnv===undefined)delete process.env.AI_INTEGRATOR_ENCRYPTION_KEY;else process.env.AI_INTEGRATOR_ENCRYPTION_KEY=originalEnv;
  if(originalKey===undefined)delete process.env.GOOGLE_PAGESPEED_API_KEY;else process.env.GOOGLE_PAGESPEED_API_KEY=originalKey;
 }
});
