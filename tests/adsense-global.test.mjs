import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const dataUrl=value=>"data:text/javascript;base64,"+Buffer.from(value).toString("base64");
const compile=value=>dataUrl(ts.transpileModule(value,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const unitUrl=compile(read("lib/adsense-unit.ts"));
const parserUrl=compile(read("lib/adsense-global.ts").replace('"parse5"',JSON.stringify(new URL("../node_modules/parse5/dist/index.js",import.meta.url).href)).replaceAll('"./adsense-unit"',JSON.stringify(unitUrl)));
const unitModule=await import(unitUrl),parser=await import(parserUrl);
const unit={client:"ca-pub-1234567890123456",slot:"1234567890",format:"auto",responsive:true};
const official=parser.globalAdSenseCode(unit);
test("official single display snippet is normalized without execution",()=>{
 assert.deepEqual(parser.parseGlobalAdSenseCode(official),unit);
 assert.deepEqual(parser.parseGlobalAdSenseCode('<!-- Test display ad -->\n'+official),unit);
 assert.deepEqual(parser.parseGlobalAdSenseCode(official.replace('data-ad-format="auto"','data-ad-format="rectangle"')),{...unit,format:"rectangle"});
 for(const bad of [
  official+official,
  official.replace("pagead2.googlesyndication.com","evil.example"),
  official.replace("client="+unit.client,"client=ca-pub-9999999999999999"),
  official.replace('class="adsbygoogle"','class="adsbygoogle" onclick="alert(1)"'),
  official+'<img src=x onerror=alert(1)>',
  official+'<script>fetch("https://evil.example")</script>',
  official.replace("push({});","push({}); alert(1);"),
  official.replace('data-ad-slot="1234567890"','data-ad-slot="1234567890" data-ad-slot="2222222222"'),
  '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+unit.client+'"></script>',
  official.replace('style="display:block"','style="display:none"'),
 ])assert.throws(()=>parser.parseGlobalAdSenseCode(bad),/código oficial/);
});
test("legacy configuration retained, only one global or legacy final unit",()=>{
 const settings={adsense_client_id:unit.client,adsense_slot_id:unit.slot,adsense_enabled:true};
 assert.deepEqual(parser.globalAdSenseSettings(settings),unit);
 assert.equal(parser.globalAdSenseSettings({...settings,adsense_enabled:false}),null);
 assert.deepEqual(parser.configuredAdSenseSettings({...settings,adsense_enabled:false}),unit);
 const legacy=[{type:"image"},{type:"adsense",adsenseClient:"ca-pub-1111111111111111",adsenseSlot:"2345678901"},{type:"adsense",adsenseClient:unit.client,adsenseSlot:unit.slot}];
 assert.deepEqual(unitModule.finalAdSenseUnit(unit,legacy),unit);
 assert.deepEqual(unitModule.finalAdSenseUnit(null,legacy),{...unit,client:legacy[1].adsenseClient,slot:legacy[1].adsenseSlot});
 assert.equal(unitModule.finalAdSenseUnit(null,[{type:"image"}]),null);
});
test("image/script pass ends after each distinct creative before pinned ad",()=>{
 const items=[{id:"image",updatedAt:"1"},{id:"script",updatedAt:"2"}];
 const played=[];
 for(const item of items){assert.equal(unitModule.nextUnplayedBanner(items,played),item);played.push(unitModule.bannerPresentationId(item));}
 assert.equal(unitModule.nextUnplayedBanner(items,played),undefined);
 const renderer=read("app/banner-slot.tsx");
 assert.match(renderer,/if\(finalUnit\)return;[\s\S]*setInterval/);
 assert.match(renderer,/node\.dataset\.bpInitialized="true"/);
 assert.match(renderer,/if\(!started\|\|!visible\|\|!ad\.current\)return/);
 assert.match(renderer,/nextUnplayedBanner\(custom,played\)/);
 assert.match(renderer,/setFinalUnit\(fallback\)/);
 assert.match(renderer,/deviceOverride\?:Device/);
 assert.doesNotMatch(renderer,/adsensePromise=null;reject/);
 assert.match(renderer,/className="bp-external bp-adsense adsense-unit"/);
});
test("authenticated same-origin settings validates code and never stores raw script",async()=>{
 const settings={adsense_client_id:unit.client,adsense_slot_id:unit.slot,adsense_enabled:true};
 globalThis.__adsenseState={...settings};globalThis.__adsenseWrites=0;
 const settingsUrl=dataUrl("export async function readPortalSettings(){return structuredClone(globalThis.__adsenseState)};export async function writePortalSettings(v){globalThis.__adsenseWrites++;Object.assign(globalThis.__adsenseState,v)}");
 const route=await import(compile(read("app/api/admin/seo-settings/route.ts")
   .replace('"../../../../lib/seo-admin"',JSON.stringify(dataUrl("export const verificationToken=v=>v;")))
   .replace('"next/server"',JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href))
   .replace('"../../../../db/admin-auth"',JSON.stringify(dataUrl("export const getAdminFromRequest=async r=>r.headers.get('x-admin')==='1'?{id:1}:null;")))
   .replace('"../../../../db/settings"',JSON.stringify(settingsUrl))
   .replace('"../../../../lib/site-url"',JSON.stringify(dataUrl("export const SITE_URL='https://site.test';")))
   .replace('"../../../../lib/adsense-global"',JSON.stringify(parserUrl))
   .replace('"../../../../lib/ga4-tag"',JSON.stringify(compile(read("lib/ga4-tag.ts"))))
   .replace('"../../../../lib/ads-text"',JSON.stringify(compile(read("lib/ads-text.ts"))))));
 const req=(method,body,admin=true,origin="https://site.test")=>new Request("https://site.test/api/admin/seo-settings",{method,headers:{origin,...(admin?{"x-admin":"1"}:{}),"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
 try{
  assert.equal((await route.GET(req("GET",null,false))).status,401);
  assert.equal((await route.POST(req("POST",{adsenseCode:official},true,"https://evil.test"))).status,403);
  assert.equal((await route.POST(req("POST",{adsenseCode:official+"<script>alert(1)</script>"}))).status,400);
  assert.equal(globalThis.__adsenseWrites,0);
  const get=await route.GET(req("GET"));assert.equal(get.headers.get("cache-control"),"no-store");assert.equal((await get.json()).adsenseCode,official);
  const save=await route.POST(req("POST",{adsenseCode:official,adsenseEnabled:true}));
  assert.equal(save.status,200);assert.deepEqual(globalThis.__adsenseState.adsense_global_unit,unit);assert.doesNotMatch(JSON.stringify(globalThis.__adsenseState),/<script/);
  await route.POST(req("POST",{adsenseCode:official,adsenseEnabled:false}));assert.equal(parser.globalAdSenseSettings(globalThis.__adsenseState),null);
  assert.equal((await route.PUT(req("PUT",null,true,"https://evil.test"))).status,403);
 }finally{delete globalThis.__adsenseState;delete globalThis.__adsenseWrites;}
});
