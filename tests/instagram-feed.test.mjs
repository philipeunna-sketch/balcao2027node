import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const mod=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=s=>mod(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const lib=compile(read("lib/instagram-feed.ts"));
const settings=mod("export async function ensureSettingsTable(){} export async function writePortalSettings(values){return globalThis.__igSettingsWrite(values);}");
const db=compile(read("db/instagram-feed.ts").replace('"./settings"',JSON.stringify(settings)).replace('"../lib/instagram-feed"',JSON.stringify(lib)).replaceAll('await import("cloudflare:workers")','({env:globalThis.__igEnv})'));
const auth=mod("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='yes'?{id:1}:null;}");
const admin=await import(compile(read("app/api/admin/instagram-feed/route.ts").replace('"../../../../db/admin-auth"',JSON.stringify(auth)).replace('"../../../../db/instagram-feed"',JSON.stringify(db)).replace('"../../../../lib/instagram-feed"',JSON.stringify(lib)).replace('"../../../../lib/site-url"',JSON.stringify(mod("export const SITE_URL='https://jornalbalcao.com.br';")))));
const pub=await import(compile(read("app/api/instagram-feed/route.ts").replace('"../../../db/instagram-feed"',JSON.stringify(db))));
const {normalizeInstagramPosts,validateInstagramToken}=await import(lib);
const token="SyntheticInstagramToken-for-local-mock-112233";
const other="SyntheticUnrelatedToken-mock-00445566";
const account="17841401234567890";
const req=(action,payload={},authenticated=true,origin="https://jornalbalcao.com.br")=>new Request("https://jornalbalcao.com.br/api/admin/instagram-feed",{method:action?"POST":"GET",
 headers:{...(authenticated?{"x-admin":"yes"}:{}),...(action?{"content-type":"application/json",origin}:{})},...(action?{body:JSON.stringify({action,...payload})}:{})});
const post=(i,fields={})=>({id:String(17840000000000000n+BigInt(i)),caption:"Oferta "+i+"\n#balcao",media_type:"IMAGE",
 media_url:"https://scontent.cdninstagram.com/a/"+i+".jpg?oh=signature",permalink:"https://www.instagram.com/p/post_"+i+"/?utm=abc",
 timestamp:"2026-01-"+String(i).padStart(2,"0")+"T12:00:00+0000",...fields});
const fixtures=[post(1),post(4),post(7,{media_type:"VIDEO",media_url:"https://scontent.cdninstagram.com/secret.mp4",thumbnail_url:"https://scontent.cdninstagram.com/a/thumb.jpg"}),
 post(3),post(9,{media_url:"https://scontent.cdninstagram.com.evil.example/fake.jpg"}),post(10,{permalink:"https://instagram.com.evil.example/p/fake/"}),post(5),post(6),post(8,{media_type:"VIDEO",media_url:"https://scontent.cdninstagram.com/m.mp4"})];

test("official post normalization keeps five latest safe public posts, video thumbnails only",()=>{
 const posts=normalizeInstagramPosts(fixtures,token);
 assert.equal(posts.length,5);assert.deepEqual(posts.map(p=>p.title),["Oferta 7","Oferta 6","Oferta 5","Oferta 4","Oferta 3"]);
 assert.equal(posts[0].imageUrl,"https://scontent.cdninstagram.com/a/thumb.jpg");
 assert.equal(posts[0].permalink,"https://www.instagram.com/p/post_7/");
 assert.doesNotMatch(JSON.stringify(posts),/\.mp4|evil\.example|utm=/);
 assert.equal(normalizeInstagramPosts([post(1,{media_url:"https://scontent.cdninstagram.com/a.jpg?access_token="+token})],token).length,0);
 assert.equal(normalizeInstagramPosts([],token).length,0);
 assert.throws(()=>validateInstagramToken("Bearer "+token));assert.throws(()=>validateInstagramToken(token+"\nX:test"));
});
test("admin configuration secure, persistent lock deduplicates refresh, stale data survives transient failure, disable/remove works",async()=>{
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec("CREATE TABLE portal_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT NOT NULL,updated_at TEXT NOT NULL);");
 globalThis.__igSettingsWrite=async values=>{
  sqlite.exec("BEGIN");try{for(const [k,v] of Object.entries(values))sqlite.prepare("INSERT INTO portal_settings VALUES(?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at").run(k,JSON.stringify(v),new Date().toISOString());sqlite.exec("COMMIT");}catch(e){sqlite.exec("ROLLBACK");throw e;}
 };
 globalThis.__igEnv={DB:{prepare(sql){let values=[];const q={bind(...v){values=v;return q},async all(){return {results:sqlite.prepare(sql).all(...values)}},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...values).changes)}}}};return q;}}};
 const previous=process.env.INSTAGRAM_FEED_ENCRYPTION_KEY;
 process.env.INSTAGRAM_FEED_ENCRYPTION_KEY="synthetic-test-key-not-production-1234567";
 const previousFetch=globalThis.fetch;
 const calls=[];let fail=false,empty=false,pendingResolve=null,blockFeed=false;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(input),header=new Headers(init.headers).get("authorization");
  calls.push({url:url.href,header});
  assert.equal(url.origin,"https://graph.instagram.com");assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.ok(init.signal instanceof AbortSignal);assert.doesNotMatch(url.href,/Synthetic|access_token/);
  assert.ok(url.pathname.startsWith("/v27.0/"));
  if(fail)return Response.json({error:{code:190,message:"invalid secret "+token}},{status:400});
  if(url.pathname.endsWith("/me"))return Response.json({user_id:account,username:header==="Bearer "+other?"other.handle":"balcao.ofertas"});
  assert.equal(url.pathname,"/v27.0/"+account+"/media");assert.equal(url.searchParams.get("limit"),"10");
  if(blockFeed){await new Promise(resolve=>{pendingResolve=resolve});}
  return Response.json({data:empty?[]:fixtures,paging:{next:"https://untrusted.example/?access_token="+token}});
 };
 function rawSettings(){return sqlite.prepare("SELECT setting_key,setting_value FROM portal_settings").all();}
 function makeDue(){const row=rawSettings().find(r=>r.setting_key.endsWith("_state"));const v=JSON.parse(row.setting_value);v.nextRefreshAt=0;v.lastAttemptAt=0;sqlite.prepare("UPDATE portal_settings SET setting_value=? WHERE setting_key=?").run(JSON.stringify(v),row.setting_key);}
 try{
  assert.equal((await admin.GET(req(null,{},false))).status,401);
  assert.equal((await admin.POST(req("save",{accessToken:token},true,"https://evil.example"))).status,403);
  assert.deepEqual(await (await pub.GET()).json(),{posts:[],source:"fallback",updatedAt:"",stale:false});
  assert.equal(calls.length,0);
  assert.equal((await admin.POST(req("test",{accessToken:other}))).status,422);
  assert.equal(rawSettings().length,0);
  const trial=await (await admin.POST(req("test",{accessToken:token}))).json();assert.equal(trial.testedUsername,"balcao.ofertas");assert.equal(trial.config.configured,false);
  assert.equal(rawSettings().length,0);
  const saved=await (await admin.POST(req("save",{accessToken:token,enabled:true}))).json();assert.equal(saved.config.configured,true);assert.equal(saved.config.postCount,5);assert.ok(saved.config.lastSyncAt);
  const raw=JSON.stringify(rawSettings());assert.match(raw,/enc:instagram:v1:/);assert.doesNotMatch(raw,new RegExp(token));
  assert.doesNotMatch(JSON.stringify(saved),/enc:instagram|Synthetic/);
  const before=calls.length;
  const current=await (await pub.GET()).json();assert.equal(current.source,"official");assert.equal(current.posts.length,5);assert.equal(current.stale,false);assert.equal(calls.length,before);
  makeDue();blockFeed=true;
  const first=pub.GET();
  for(let i=0;i<100&&!pendingResolve;i++)await new Promise(resolve=>setTimeout(resolve,1));
  assert.ok(pendingResolve);
  const second=await (await pub.GET()).json();assert.equal(second.posts.length,5);
  assert.equal(calls.length,before+2);pendingResolve();pendingResolve=null;blockFeed=false;
  assert.equal((await (await first).json()).posts.length,5);
  makeDue();fail=true;const count=calls.length;
  const stale=await (await pub.GET()).json();assert.equal(stale.stale,true);assert.deepEqual(stale.posts,current.posts);
  assert.doesNotMatch(JSON.stringify(await (await admin.GET(req(null))).json()),/Synthetic|enc:instagram/);
  assert.equal((await (await pub.GET()).json()).stale,true);assert.equal(calls.length,count+1);
  const pauseCount=calls.length;const paused=await (await admin.POST(req("save",{accessToken:"",enabled:false}))).json();assert.equal(paused.config.configured,true);assert.equal(paused.config.enabled,false);assert.equal(calls.length,pauseCount);
  assert.equal((await (await pub.GET()).json()).source,"fallback");
  fail=false;empty=true;
  const enabled=await (await admin.POST(req("save",{accessToken:"",enabled:true}))).json();assert.equal(enabled.config.postCount,0);
  const noPosts=await (await pub.GET()).json();assert.equal(noPosts.source,"official");assert.deepEqual(noPosts.posts,[]);assert.equal(noPosts.stale,false);
  assert.equal((await admin.POST(req("remove"))).status,400);
  assert.equal((await admin.POST(req("remove",{confirmation:"REMOVER"}))).status,200);
  assert.equal((await (await pub.GET()).json()).source,"fallback");
  // All requests are authenticated headers to only the fixed official host.
  assert.ok(calls.every(c=>c.header?.startsWith("Bearer ")&&!c.url.includes(token)&&c.url.startsWith("https://graph.instagram.com/")));
 }finally{globalThis.fetch=previousFetch;delete globalThis.__igEnv;delete globalThis.__igSettingsWrite;sqlite.close();if(previous===undefined)delete process.env.INSTAGRAM_FEED_ENCRYPTION_KEY;else process.env.INSTAGRAM_FEED_ENCRYPTION_KEY=previous;}
});
