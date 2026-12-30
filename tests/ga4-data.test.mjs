import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const mod=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const compile=source=>mod(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const gaUrl=compile(read("../lib/ga4-data.ts").replace('from "./site-url"','from '+JSON.stringify(mod('export const SITE_URL="https://jornalbalcao.com.br";'))));
const settingsUrl=mod("export const readPrivateSetting=async key=>globalThis.__ga4Settings.get(key)||'';export const writePortalSettings=async values=>{for(const [key,value] of Object.entries(values))globalThis.__ga4Settings.set(key,value);}");
const configUrl=compile(read("../db/ga4-config.ts").replace('from "./settings"','from '+JSON.stringify(settingsUrl)).replace('from "../lib/ga4-data"','from '+JSON.stringify(gaUrl)));
const auth=mod("export const getAdminFromRequest=async request=>request.headers.get('x-admin')==='1'?{id:1}:null;");
const routeUrl=compile(read("../app/api/admin/analytics/ga4/route.ts").replace('from "../../../../../db/admin-auth"','from '+JSON.stringify(auth)).replace('from "../../../../../db/ga4-config"','from '+JSON.stringify(configUrl)).replace('from "../../../../../lib/ga4-data"','from '+JSON.stringify(gaUrl)));
const {GET,POST}=await import(routeUrl);
const {parseGa4Credentials,parseGa4Query,readBoundedJson}=await import(gaUrl);
const request=(action,body={},admin=true,origin="https://jornalbalcao.com.br")=>new Request("https://jornalbalcao.com.br/api/admin/analytics/ga4",{
 method:action?"POST":"GET",headers:{...(admin?{"x-admin":"1"}:{}),...(action?{origin,"content-type":"application/json"}:{})},...(action?{body:JSON.stringify({action,...body})}:{})
});
const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const pem="-----BEGIN PRIVATE KEY-----\n"+Buffer.from(await crypto.subtle.exportKey("pkcs8",pair.privateKey)).toString("base64")+"\n-----END PRIVATE KEY-----\n";
const credentials=JSON.stringify({type:"service_account",client_email:"reader@example-project.iam.gserviceaccount.com",private_key:pem,token_uri:"https://attacker.invalid/token"});
const row=(values,dimension)=>({metricValues:values.map(value=>({value:String(value)})),...(dimension===undefined?{}:{dimensionValues:[{value:dimension}]})});
const report=(names,rows,metadata)=>({metricHeaders:names.map(name=>({name})),rows,...(metadata?{metadata}:{})});
const names=["screenPageViews","sessions","totalUsers"];
const period={startDate:"2026-01-01",endDate:"2026-01-02",path:"/noticias/",matchType:"prefix",realtime:true};
const originalFetch=globalThis.fetch;

test("GA4 admin integration encrypts credentials, restricts OAuth and reads real Google metrics without external writes",async()=>{
 globalThis.__ga4Settings=new Map();
 const previousSecret=process.env.GA4_ENCRYPTION_KEY;
 process.env.GA4_ENCRYPTION_KEY="synthetic-test-key-not-a-production-secret-2026";
 const calls=[];
 let realtimeFailure=false;
 globalThis.fetch=async (input,init)=>{
  const url=String(input);
  calls.push(url);
  assert.equal(init.redirect,"error");
  assert.equal(init.cache,"no-store");
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(init.method,"POST");
  if(url==="https://oauth2.googleapis.com/token"){
   const values=new URLSearchParams(init.body);
   assert.equal(values.get("grant_type"),"urn:ietf:params:oauth:grant-type:jwt-bearer");
   const [header,claims,signature]=values.get("assertion").split(".");
   assert.equal(JSON.parse(Buffer.from(header,"base64url")).alg,"RS256");
   const payload=JSON.parse(Buffer.from(claims,"base64url"));
   assert.equal(payload.aud,url);assert.equal(payload.scope,"https://www.googleapis.com/auth/analytics.readonly");assert.equal(payload.iss,"reader@example-project.iam.gserviceaccount.com");assert.equal(payload.exp-payload.iat,600);
   const verified=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",pair.publicKey,Buffer.from(signature,"base64url"),new TextEncoder().encode(header+"."+claims));
   assert.equal(verified,true);
   return Response.json({access_token:"mock-google-read-only-token"});
  }
  assert.match(url,/^https:\/\/analyticsdata\.googleapis\.com\/v1beta\/properties\/12345678:/);
  assert.equal(init.headers.authorization,"Bearer mock-google-read-only-token");
  const body=JSON.parse(init.body);
  if(url.endsWith(":runReport"))return Response.json(report(["screenPageViews"],[row([7])]));
  if(url.endsWith(":runRealtimeReport")){
   if(realtimeFailure)return Response.json({error:{message:"secret should not leak"}},{status:429});
   return Response.json(report(["activeUsers"],[row([3])]));
  }
  assert.ok(url.endsWith(":batchRunReports"));assert.equal(body.requests.length,3);
  assert.equal(body.requests[0].dimensions,undefined);
  const filters=body.requests[0].dimensionFilter.andGroup.expressions;
  assert.equal(filters[0].filter.fieldName,"hostName");
  assert.ok(filters[0].filter.inListFilter.values.includes("www.jornalbalcao.com.br"));
  assert.deepEqual(filters[1].filter,{fieldName:"pagePath",stringFilter:{matchType:"BEGINS_WITH",value:"/noticias/",caseSensitive:true}});
  assert.equal(body.requests[1].limit,"366");assert.equal(body.requests[2].limit,"20");
  return Response.json({reports:[
   report(names,[row([20,8,5])]),
   report(names,[row([9,5,4],"20260101"),row([11,5,4],"20260102")],{subjectToThresholding:true}),
   report(names,[row([15,6,4],"/noticias/primeira"),row([5,3,2],"/noticias/segunda")])
  ]});
 };
 try{
  assert.equal((await GET(request(null,{},false))).status,401);
  assert.equal((await POST(request("save",{propertyId:"12345678",credentials},true,"https://wrong.invalid"))).status,403);
  const empty=await (await GET(request(null))).json();assert.equal(empty.config.configured,false);
  assert.equal((await POST(request("save",{propertyId:"G-TEST",credentials}))).status,400);
  assert.equal(calls.length,0);
  const testDraft=await POST(request("test",{propertyId:"12345678",credentials}));assert.equal(testDraft.status,200);assert.equal(globalThis.__ga4Settings.size,0);
  const saved=await POST(request("save",{propertyId:"12345678",credentials,enabled:true}));
  assert.equal(saved.status,200); const json=await saved.json();assert.equal(json.config.configured,true); assert.equal(json.config.propertyId,"12345678");
  const stored=[...globalThis.__ga4Settings.values()].join(" ");
  assert.match(stored,/enc:ga4:v1:/);assert.doesNotMatch(stored,/PRIVATE KEY|reader@example-project|mock-google-read-only-token|attacker.invalid/);
  assert.doesNotMatch(JSON.stringify(json),/PRIVATE KEY|reader@example-project|enc:ga4|mock-google-read-only-token/);
  const before=[...globalThis.__ga4Settings.values()].join(" ");
  const tested=await (await POST(request("test"))).json();assert.ok(tested.config.lastTestAt);
  assert.notEqual([...globalThis.__ga4Settings.values()].join(" "),before);
  const synced=await POST(request("sync",period));assert.equal(synced.status,200);
  const result=await synced.json();assert.deepEqual(result.report.totals,{pageviews:20,sessions:8,users:5});
  assert.equal(result.report.daily[0].date,"2026-01-01");assert.equal(result.report.topPages[0].path,"/noticias/primeira");
  assert.equal(result.report.activeUsers,3);assert.equal(result.report.realtimeScope,"property");assert.equal(result.report.thresholded,true);
  assert.ok(result.config.lastSyncAt);assert.ok(result.report.warnings.length);
  assert.equal((await (await GET(request(null))).json()).config.lastSyncAt,result.config.lastSyncAt);
  realtimeFailure=true;
  const historical=await (await POST(request("report",period))).json();
  assert.equal(historical.report.activeUsers,null);assert.equal(historical.report.totals.users,5);
  assert.doesNotMatch(JSON.stringify(historical),/mock-google-read-only-token|secret should not leak|enc:ga4/);
  assert.equal((await POST(request("remove"))).status,400);
  const removed=await (await POST(request("remove",{confirmation:"REMOVER"}))).json();assert.equal(removed.config.configured,false);
  assert.equal((await POST(request("report",period))).status,400);
  assert.ok(calls.every(url=>url.startsWith("https://oauth2.googleapis.com/")||url.startsWith("https://analyticsdata.googleapis.com/")));
 }finally{
  globalThis.fetch=originalFetch;delete globalThis.__ga4Settings;
  if(previousSecret===undefined)delete process.env.GA4_ENCRYPTION_KEY;else process.env.GA4_ENCRYPTION_KEY=previousSecret;
 }
});

test("GA4 strict input validation rejects invalid ranges, paths, keys and oversized responses",async()=>{
 await assert.rejects(()=>parseGa4Credentials(JSON.stringify({client_email:"someone@example.com",private_key:pem})));
 await assert.rejects(()=>parseGa4Credentials(JSON.stringify({client_email:"reader@example.iam.gserviceaccount.com",private_key:"-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----"})));
 for (const bad of [{startDate:"2026-02-30"},{endDate:"2028-01-01"},{path:"https://example.com"},{path:"/noticias?query=abc"},{matchType:"regex"}])
  assert.throws(()=>parseGa4Query({...period,...bad}));
 assert.equal(parseGa4Query({...period,path:"palio",matchType:"search"}).matchType,"search");
 await assert.rejects(()=>readBoundedJson(Response.json({value:"12345678901234567890"}),8),/tamanho permitido/);
});
