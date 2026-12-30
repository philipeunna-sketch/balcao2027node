import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=s=>data(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const gaUrl=compile(read("lib/ga4-tag.ts")),adsUrl=compile(read("lib/ads-text.ts"));
const ga=await import(gaUrl),ads=await import(adsUrl);
const main="G-MAIN123",mobile="G-MOBILE123",desktop="G-DESKTOP123";
const official=`<script async src="https://www.googletagmanager.com/gtag/js?id=${main}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${main}');</script>`;
test("accepts one GA4 measurement ID or official tag; never accepts ambiguity or arbitrary code as an ID",()=>{
 assert.equal(ga.extractGa4Measurement(main.toLowerCase()),main);
 assert.equal(ga.extractGa4Measurement(official),main);
 assert.equal(ga.extractGa4Measurement(official.replace(`gtag('config','${main}')`,`gtag('config','${mobile}')`)),"");
 assert.equal(ga.extractGa4Measurement("alert('G-MAIN123')"),"");
 assert.equal(ga.extractGa4Measurement("UA-123-1"),"");
 assert.equal(ga.extractGa4Measurement("GTM-ABCD1234"),"");
 assert.equal(ga.extractGa4Measurement("G-MAIN123 G-MOBILE123"),"");
});
test("GA4 overrides are exclusive, fall back to principal, and device hints include landscape mobile and touch tablets",()=>{
 const config={principal:main,mobile,desktop};
 assert.equal(ga.selectGa4Measurement(config,true),mobile);
 assert.equal(ga.selectGa4Measurement(config,false),desktop);
 assert.equal(ga.selectGa4Measurement({...config,mobile:""},true),main);
 assert.equal(ga.selectGa4Measurement({...config,desktop:""},false),main);
 assert.equal(ga.selectGa4Measurement({principal:"",mobile,desktop:""},false),"");
 assert.equal(ga.isMobileGa4Device({mobileHint:true,narrowViewport:false}),true);
 assert.equal(ga.isMobileGa4Device({userAgent:"Android",narrowViewport:false}),true);
 assert.equal(ga.isMobileGa4Device({platform:"MacIntel",maxTouchPoints:5}),true);
 assert.equal(ga.isMobileGa4Device({narrowViewport:true}),true);
 assert.equal(ga.isMobileGa4Device({mobileHint:false,narrowViewport:false,platform:"Win32"}),false);
});
test("ads.txt validates IAB seller records, directives, duplicate warnings and explicit clearing",()=>{
 const valid="# Parceiros\r\nOWNERDOMAIN=site.com\r\nMANAGERDOMAIN=manager.com, BR\r\ngoogle.com, pub-123, DIRECT, f08c47fec0942fa0\r\nCONTACT=veiculos@example.com\r\n";
 const checked=ads.validateAdsTxt(valid);assert.equal(checked.warnings.length,0);assert.equal(checked.content,valid.replace(/\r\n/g,"\n"));
 assert.equal(ads.validateAdsTxt("").content,"");
 assert.equal(ads.validateAdsTxt("google.com, pub-123, direct\ngoogle.com,pub-123,DIRECT").warnings.length,1);
 for(const value of ["<script>x</script>","google.com, pub-123, INVALID","https://google.com, pub-123, DIRECT","google.com,,DIRECT","google.com, pub-123, DIRECT, pref, extra","OWNERDOMAIN=https://test.com","MANAGERDOMAIN=site.com, BRASIL","\u0000","#".repeat(128001)])assert.throws(()=>ads.validateAdsTxt(value),value.slice(0,70));
 assert.ok(ads.validateAdsTxt("x\nx",false).warnings.length>=2);
});
test("partial settings updates retain SEO and ads.txt, validate atomically, record history, and allow deliberate removal",async()=>{
 const existing={seo_site_title:"Existing",seo_description:"Descrição",seo_keywords:"reais",google_site_verification:"token",seo_schema_enabled:false,seo_ads_txt:"google.com, pub-123, DIRECT",google_analytics_id:main,adsense_enabled:true,arbitrary_private_value:"not exposed"};
 globalThis.__seoGaState={...existing};globalThis.__seoGaWrites=0;
 const settingsUrl=data('export async function readPortalSettings(){return structuredClone(globalThis.__seoGaState)};export async function writePortalSettings(values){globalThis.__seoGaWrites++;Object.assign(globalThis.__seoGaState,values)}');
 const authUrl=data('export async function getAdminFromRequest(req){return req.headers.get("x-admin")==="yes"?{id:5,email:"admin@example.test"}:null;}');
 const unitUrl=compile(read("lib/adsense-unit.ts"));
 const parserUrl=compile(read("lib/adsense-global.ts").replace('"parse5"',JSON.stringify(new URL("../node_modules/parse5/dist/index.js",import.meta.url).href)).replaceAll('"./adsense-unit"',JSON.stringify(unitUrl)));
 const route=await import(compile(read("app/api/admin/seo-settings/route.ts")
   .replace('"next/server"',JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href))
   .replace('"../../../../lib/seo-admin"',JSON.stringify(data('export const verificationToken=value=>value;')))
   .replace('"../../../../db/admin-auth"',JSON.stringify(authUrl))
   .replace('"../../../../db/settings"',JSON.stringify(settingsUrl))
   .replace('"../../../../lib/site-url"',JSON.stringify(data('export const SITE_URL="https://site.test";')))
   .replace('"../../../../lib/adsense-global"',JSON.stringify(parserUrl))
   .replace('"../../../../lib/ga4-tag"',JSON.stringify(gaUrl))
   .replace('"../../../../lib/ads-text"',JSON.stringify(adsUrl))));
 const req=(method,body,admin=true,origin="https://site.test")=>new Request("https://site.test/api/admin/seo-settings",{method,headers:{origin,"content-type":"application/json",...(admin?{"x-admin":"yes"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 try{
   const denied=await route.POST(req("POST",{analyticsMobileCode:mobile},true,"https://evil.test"));assert.equal(denied.status,403);
   assert.equal((await route.GET(req("GET",null,false))).status,401);
   assert.equal((await route.POST(req("POST",{analyticsMobileCode:mobile,adsTxt:"<script>"}))).status,400);
   assert.equal(globalThis.__seoGaWrites,0);
   const saved=await route.POST(req("POST",{analyticsMobileCode:mobile,analyticsDesktopCode:desktop}));assert.equal(saved.status,200);
   for(const [key,value] of Object.entries(existing))assert.deepEqual(globalThis.__seoGaState[key],value,key+" preserved");
   const reply=await saved.json();assert.equal(reply.analyticsMobileConfigured,true);assert.equal(reply.analyticsDesktopConfigured,true);assert.equal(reply.adsTxt,existing.seo_ads_txt);
   assert.doesNotMatch(JSON.stringify(reply),/not exposed|G-MOBILE123|G-DESKTOP123/);
   const replaced=await route.POST(req("POST",{adsTxt:"google.com, pub-345, RESELLER",analyticsMobileClear:true,analyticsDesktopCode:""}));assert.equal(replaced.status,200);
   assert.equal(globalThis.__seoGaState.google_analytics_mobile_id,"");
   assert.equal(globalThis.__seoGaState.google_analytics_desktop_id,desktop);
   assert.equal(globalThis.__seoGaState._private_seo_history[0].before,existing.seo_ads_txt);
   assert.equal(globalThis.__seoGaState.seo_ads_txt,"google.com, pub-345, RESELLER");
   await route.DELETE(req("DELETE"));assert.equal(globalThis.__seoGaState.google_analytics_id,"");assert.equal(globalThis.__seoGaState.google_analytics_desktop_id,"");assert.equal(globalThis.__seoGaState.seo_ads_txt,"google.com, pub-345, RESELLER");
 }finally{delete globalThis.__seoGaState;delete globalThis.__seoGaWrites;}
});
test("tracker loads and configures one property; consent revocation disables the configured property",async()=>{
 const scriptSource=read("app/analytics-tracker.tsx").replace("function startGoogleAnalytics(","export function startGoogleAnalytics(").replace("function disableGoogleAnalytics(","export function disableGoogleAnalytics(")
   .replace('"react"',JSON.stringify(data('export const useEffect=()=>{};export const useRef=v=>({current:v});')))
   .replace('"next/navigation"',JSON.stringify(data('export const usePathname=()=>"/";export const useSearchParams=()=>new URLSearchParams();')))
   .replace('"../lib/cookie-choice"',JSON.stringify(data('export const cookieCategoryEnabled=()=>globalThis.__gaConsent===true;')))
   .replace('"../lib/ga4-tag"',JSON.stringify(gaUrl));
 const tracker=await import(compile(scriptSource));
 const scripts=[];const oldWindow=globalThis.window,oldDoc=globalThis.document,oldLocation=globalThis.location;
 globalThis.__gaConsent=false;globalThis.window={};globalThis.location={pathname:"/"};
 globalThis.document={querySelector:()=>scripts[0],createElement:()=>({dataset:{}}),head:{appendChild(script){scripts.push(script)}}};
 try{
   tracker.startGoogleAnalytics(main);assert.equal(scripts.length,0);
   globalThis.__gaConsent=true;
   tracker.startGoogleAnalytics(mobile);tracker.startGoogleAnalytics(mobile);tracker.startGoogleAnalytics(desktop);
   assert.equal(scripts.length,1);assert.equal(scripts[0].dataset.balcaoGtag,mobile);
   assert.equal(globalThis.window.dataLayer.filter(args=>args[0]==="config").length,1);
   assert.equal(globalThis.window.dataLayer.find(args=>args[0]==="config")[1],mobile);
   tracker.startGoogleAnalytics(mobile);assert.equal(globalThis.window["ga-disable-"+mobile],false);
   globalThis.__gaConsent=false;tracker.startGoogleAnalytics(mobile);
   assert.equal(globalThis.window["ga-disable-"+mobile],true);
   globalThis.__gaConsent=true;globalThis.location.pathname="/admin";tracker.startGoogleAnalytics(mobile);assert.equal(globalThis.window["ga-disable-"+mobile],true);
   assert.equal(scripts.length,1);
 }finally{
   delete globalThis.__gaConsent;
   if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;
   if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;
   if(oldLocation===undefined)delete globalThis.location;else globalThis.location=oldLocation;
 }
});
