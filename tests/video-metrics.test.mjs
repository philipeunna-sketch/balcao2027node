import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import ts from "typescript";
const moduleUrl=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
function compile(file,replacements={}){let s=readFileSync(new URL(file,import.meta.url),"utf8").replaceAll('await import("cloudflare:workers")','({env:globalThis.__metricsEnv})');for(const [a,b] of Object.entries(replacements))s=s.replaceAll(JSON.stringify(a),JSON.stringify(b));return moduleUrl(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);}
const contacts=new URL("../lib/video-contacts.ts",import.meta.url).href;
const modUrl=compile("../db/video-metrics.ts",{"../lib/video-contacts":contacts});
const service=await import(modUrl);
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec(`CREATE TABLE portal_listings(id TEXT PRIMARY KEY,slug TEXT,status TEXT,attributes_json TEXT);
 CREATE TABLE portal_listing_slugs(source_key TEXT PRIMARY KEY,slug TEXT UNIQUE);
 CREATE TABLE portal_listing_slug_history(slug TEXT PRIMARY KEY,source_key TEXT);
 CREATE TABLE portal_analytics_pageviews(id TEXT PRIMARY KEY,session_id TEXT,path TEXT,listing_id TEXT,occurred_at TEXT);
 CREATE INDEX pageviews_listing ON portal_analytics_pageviews(listing_id);
 CREATE TABLE portal_listing_contact_events(id TEXT PRIMARY KEY,listing_id TEXT,event_type TEXT);
 INSERT INTO portal_listings VALUES('111','video-atual','active','{"videoUrl":"https://example.org/movie.mp4","videoContactWebsite":"https://example.org"}'),('222','outro-video','active','{"videoUrl":"https://example.org/movie2.mp4"}'),('333','comum','active','{}'),('444','blocked','blocked','{"videoUrl":"https://example.org/movie3.mp4"}');
 INSERT INTO portal_listing_slugs VALUES('listing:111','video-atual'),('listing:222','outro-video'),('listing:333','ordinary-111');
 INSERT INTO portal_listing_slug_history VALUES('video-antigo','listing:111');
 INSERT INTO portal_analytics_pageviews VALUES
 ('p1','session-a','/anuncio/video-atual?ref=a','111','2026'),
 ('p2','session-a','/anuncio/video-antigo?private=x',NULL,'2026'),
 ('p3','session-b','/anuncio/legacy--id-111/',NULL,'2026'),
 ('p4','session-b','/anuncio/legacy/111?old=1',NULL,'2026'),
 ('p5','session-c','/anuncio/legacy-111#foo',NULL,'2026'),
 ('p6','session-c','/anuncio/video-antigo','video-antigo','2026'),
 ('p7','session-x','/anuncio/ordinary-111','333','2026'),
 ('p8','session-y','/anuncio/ordinary-111',NULL,'2026'),
 ('p9','session-d','/anuncio/outro-video','111','2026'),
 ('p10','session-e','/anuncio/outro-video','222','2026'),
 ('p11','session-e','/anuncio/outro-video',NULL,'2026');
 INSERT INTO portal_listing_contact_events VALUES ('contact1','111','phone_reveal'),('contact2','111','whatsapp_click'),('contact3','111','detail_view'),('contact4','111','chat_start'),('contact5','111','proposal_submit');`);
 db.exec(readFileSync(new URL("../drizzle/0047_video_click_metrics.sql",import.meta.url),"utf8"));
 const adapter={prepare(sql){let args=[];const q={bind(...a){args=a;return q;},async all(){return {results:db.prepare(sql).all(...args)}},async first(){return db.prepare(sql).get(...args)||null},async run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}};return q;},async batch(stmts){db.exec("BEGIN");try{const result=[];for(const stmt of stmts)result.push(await stmt.run());db.exec("COMMIT");return result;}catch(error){db.exec("ROLLBACK");throw error;}}};
 globalThis.__metricsEnv={DB:adapter};return db;
}
test("real pageviews and distinct sessions preserve slug history and avoid cross-listing double count",async()=>{
 const db=fixture();const result=await service.collectVideoMetrics(["111","222","444"]);
 assert.deepEqual(result.get("111"),{sessions:4,pageviews:7,clicks:4,contactClicks:4,videoClicks:0});
 assert.deepEqual(result.get("222"),{sessions:1,pageviews:2,clicks:0,contactClicks:0,videoClicks:0});
 assert.deepEqual(result.get("444"),{sessions:0,pageviews:0,clicks:0,contactClicks:0,videoClicks:0});
 db.close();
});
test("consent, event deduplication, configured custom links and active video validation",async()=>{
 const db=fixture();const eventId=crypto.randomUUID(),payload={id:"111",eventId,event:"play",consent:true};
 assert.equal(service.normalizeVideoClickEvent({...payload,consent:false}),null);
 assert.equal(service.normalizeVideoClickEvent({...payload,event:"unknown"}),null);
 assert.equal(service.normalizeVideoClickEvent({...payload,eventId:"garbage"}),null);
 const event=service.normalizeVideoClickEvent(payload);
 assert.equal(await service.recordVideoClick(event),true);await service.recordVideoClick(event);
 await service.recordVideoClick(service.normalizeVideoClickEvent({...payload,eventId:crypto.randomUUID(),event:"open-video"}));
 assert.equal(await service.recordVideoClick(service.normalizeVideoClickEvent({...payload,event:"custom-contact",field:"website",eventId:crypto.randomUUID()})),true);
 assert.equal(await service.recordVideoClick(service.normalizeVideoClickEvent({...payload,event:"custom-contact",field:"phone",eventId:crypto.randomUUID()})),false);
 assert.equal(await service.recordVideoClick({...event,id:"333",eventId:crypto.randomUUID()}),false);
 assert.equal(await service.recordVideoClick({...event,id:"444",eventId:crypto.randomUUID()}),false);
 assert.equal((await service.collectVideoMetrics(["111"])).get("111").videoClicks,3);
 assert.equal((await service.collectVideoMetrics(["111"])).get("111").clicks,7);
 db.exec("DROP TABLE portal_analytics_pageviews");const partial=(await service.collectVideoMetrics(["111"])).get("111");assert.equal(partial.sessions,null);assert.equal(partial.pageviews,null);assert.equal(partial.clicks,7);
 db.close();
});
test("public click endpoint rejects cross-origin, unconsented and oversized requests",async()=>{
 const db=fixture();const route=await import(compile("../app/api/videos/click/route.ts",{"../../../../db/video-metrics":modUrl,"../../../../lib/site-url":new URL("../lib/site-url.ts",import.meta.url).href}));
 const req=(data,origin="https://jornalbalcao.com.br")=>new Request("https://jornalbalcao.com.br/api/videos/click",{method:"POST",headers:{"content-type":"application/json",origin},body:JSON.stringify(data)});
 const data={id:"111",eventId:crypto.randomUUID(),event:"play",consent:true};
 assert.equal((await route.POST(req(data,"https://evil.example"))).status,403);
 assert.equal((await route.POST(req({...data,consent:false}))).status,204);
 assert.equal((await route.POST(req({...data,id:"x".repeat(5000)}))).status,413);
 assert.equal((await route.POST(req(data))).status,204);assert.equal((await route.POST(req(data))).status,204);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM portal_video_click_events").get().n,1);db.close();
});
