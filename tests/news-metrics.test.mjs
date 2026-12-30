import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import ts from "typescript";

const moduleUrl=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const file=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const source=file("../app/api/admin/news-metrics/route.ts")
 .replace('from "next/server"','from '+JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href))
 .replace('from "../../../../db/admin-auth"','from '+JSON.stringify(moduleUrl("export async function getAdminFromRequest(request){return request.headers.get('x-admin')==='1'?{id:1}:null;}")))
 .replace('await import("cloudflare:workers")','({env:globalThis.__newsMetricsEnv})');
const {GET}=await import(moduleUrl(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
const request=admin=>new Request("https://jornalbalcao.com.br/api/admin/news-metrics",{headers:admin?{"x-admin":"1"}:{}});

test("article analytics counts real pageviews and unique sessions across UTM, trailing slash and percent aliases",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec(`CREATE TABLE portal_analytics_pageviews(id TEXT PRIMARY KEY,session_id TEXT NOT NULL,path TEXT NOT NULL,listing_id TEXT,occurred_at TEXT NOT NULL);
 CREATE INDEX portal_analytics_pageviews_path_idx ON portal_analytics_pageviews(path,occurred_at);`);
 const rows=[
  ["a","visitor1","/noticias/primeira-materia"],
  ["b","visitor1","/noticias/primeira-materia/?utm_source=site"],
  ["c","visitor2","/noticias/primeira-materia?utm_source=redes"],
  ["d","visitor1","/noticias/caf%C3%A9"],
  ["e","visitor1","/noticias/caf%c3%a9?campaign=3"],
  ["f","visitor3","/noticias/caf%C3%A9/"],
  ["g","visitor4","/noticias"],
  ["h","visitor4","/noticias/?q=cafe"],
  ["i","visitor4","/noticias/caf%C3%A9/extra"],
  ["j","visitor4","/noticias/caf%2Foutra"],
  ["k","visitor4","/noticias/%zz"],
  ["l","visitor4","/anuncio/primeira-materia"],
  ["m","visitor4","/noticias2/primeira-materia"],
  ["n","visitor5","/noticias/__proto__"],
 ];
 for(const row of rows)db.prepare("INSERT INTO portal_analytics_pageviews VALUES(?,?,?,NULL,'2026-12-01')").run(...row);
 // A retransmission of an existing navigation ID does not produce a new row.
 db.prepare("INSERT OR IGNORE INTO portal_analytics_pageviews VALUES('a','visitor1','/noticias/primeira-materia',NULL,'2026-12-01')").run();
 globalThis.__newsMetricsEnv={DB:{prepare(sql){let values=[];const q={bind(...v){values=v;return q;},async all(){return {results:db.prepare(sql).all(...values)};}};return q;}}};
 try{
  assert.equal((await GET(request(false))).status,401);
  const response=await GET(request(true));
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  const {metrics}=await response.json();
  assert.equal(Object.keys(metrics).length,3);
  assert.deepEqual(metrics["primeira-materia"],{sessions:2,pageviews:3});
  assert.deepEqual(metrics["café"],{sessions:2,pageviews:3});
  assert.deepEqual(metrics["__proto__"],{sessions:1,pageviews:1});
  assert.equal(metrics["sem-visitas"],undefined);
  db.exec("DROP TABLE portal_analytics_pageviews");
  assert.equal((await GET(request(true))).status,503);
 }finally{db.close();delete globalThis.__newsMetricsEnv;}
});

test("article navigations are covered by the existing tracker and not by a duplicate tracking component",()=>{
 const tracker=file("../app/analytics-tracker.tsx");
 const experience=file("../app/deferred-global-experience.tsx");
 const collect=file("../app/api/analytics/collect/route.ts");
 assert.match(experience,/publicPage && <Suspense fallback=\{null\}><AnalyticsTracker/);
 assert.match(tracker,/cookieCategoryEnabled\("analytics"\)/);
 assert.match(tracker,/report\("pageview", path, window.crypto.randomUUID\?\.\(\)\)/);
 assert.match(tracker,/location.pathname \+ location.search/);
 assert.match(collect,/balcao_analytics_session/);
 assert.doesNotMatch(file("../app/noticias/[slug]/page.tsx"),/AnalyticsTracker|api\/analytics\/collect/);
});
