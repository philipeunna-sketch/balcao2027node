import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const source=read("lib/admin-history.ts");
const compiled=ts.transpileModule(source.replace('"./admin-finance"',JSON.stringify(new URL("../lib/admin-finance.ts",import.meta.url).href)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {ADMIN_SECTIONS,ADMIN_HISTORY_KEY,adminHref,readAdminRoute,adminParentRoute,createAdminHistory}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));
const origin="https://jornalbalcao.com.br";
function mock(initial="/admin",state={__NA:true,tree:{segment:"admin"}}){
 const entries=[{href:origin+"/publico",state:{public:"keep"}},{href:origin+initial,state}],listeners=new Set(),historyCalls=[];
 let position=1,dirty=false,clearCount=0,confirmations=0,accept=false;
 const routes=[];
 const host={
  get location(){return new URL(entries[position].href);},
  history:{
   get state(){return entries[position].state;},
   pushState(data,unused,href){entries.splice(position+1);entries.push({href:new URL(href,origin).href,state:structuredClone(data)});position++;historyCalls.push("push");},
   replaceState(data,unused,href){entries[position]={href:new URL(href,origin).href,state:structuredClone(data)};historyCalls.push("replace");},
   go(delta){const next=position+delta;if(next<0||next>=entries.length)return;position=next;const event={state:entries[position].state,stopImmediatePropagation(){this.stopped=true;}};for(const listener of listeners){listener(event);if(event.stopped)break;}},
   back(){this.go(-1);},forward(){this.go(1);},
  },
  addEventListener(name,fn){if(name==="popstate")listeners.add(fn);},removeEventListener(name,fn){listeners.delete(fn);},
  confirm(){confirmations++;return accept;},scrollTo(){},
 };
 const attach=()=>createAdminHistory(host,r=>routes.push(structuredClone(r)),()=>dirty,()=>{dirty=false;clearCount++;},()=>"chain-test");
 return {host,entries,routes,historyCalls,attach,get position(){return position;},setDirty(v,allow=false){dirty=v;accept=allow;},get dirty(){return dirty;},get confirmations(){return confirmations;},get clearCount(){return clearCount;}};
}
test("all 29 admin sections are canonical and irrelevant or invalid parameters cannot alter destination",()=>{
 assert.equal(ADMIN_SECTIONS.length,29);
 for(const section of ADMIN_SECTIONS)assert.deepEqual(readAdminRoute(adminHref({section})),{section});
 assert.deepEqual(readAdminRoute("/admin?section=invalid&banner=other"),{section:"painel"});
 assert.deepEqual(readAdminRoute("/admin?section=pagamentos&finance=paid&customerId=99"),{section:"pagamentos",finance:"paid"});
 assert.deepEqual(readAdminRoute("/admin?section=usuarios&customerId=17"),{section:"usuarios",customerId:"17",customerTab:"dados"});
 assert.deepEqual(readAdminRoute(adminHref({section:"usuarios",customerId:"17",customerTab:"perfil",userEdit:"customer-17"})),{section:"usuarios",customerId:"17",customerTab:"perfil",userEdit:"customer-17"});
 assert.deepEqual(adminParentRoute({section:"usuarios",customerId:"17",customerTab:"perfil",userEdit:"customer-17"}),{section:"usuarios",customerId:"17",customerTab:"perfil"});
 assert.equal(adminHref({section:"achadinhos",deal:"novo",dealSource:"link"}),"/admin?section=achadinhos&deal=novo&dealSource=link");
});
test("menu navigation creates exactly one marked entry, native Back/Forward follows sections and base can exit normally",()=>{
 const f=mock(),nav=f.attach();assert.equal(f.entries.length,2);assert.deepEqual(f.entries[0].state,{public:"keep"});
 for(const section of ["analytics","achadinhos","avaliacoes","configuracoes"])assert.equal(nav.navigate({section}),true);
 assert.equal(f.entries.length,6);assert.equal(nav.navigate({section:"configuracoes"}),true);assert.equal(f.entries.length,6);
 assert.equal(f.host.history.state.__NA,true);assert.deepEqual(f.host.history.state.tree,{segment:"admin"});
 f.host.history.back();assert.equal(f.routes.at(-1).section,"avaliacoes");
 f.host.history.back();assert.equal(f.routes.at(-1).section,"achadinhos");
 f.host.history.forward();assert.equal(f.routes.at(-1).section,"avaliacoes");
 f.host.history.go(-3);assert.equal(f.routes.at(-1).section,"painel");
 f.host.history.back();assert.equal(f.host.location.pathname,"/publico");assert.equal(f.confirmations,0);
 nav.dispose();
});
test("initial deep editor links install a base and its list once, preserving framework state and external history on refresh",()=>{
 const f=mock("/admin?section=banners&banner=hero-1"),nav=f.attach();
 assert.deepEqual(f.entries.map(e=>new URL(e.href).pathname+new URL(e.href).search),["/publico","/admin","/admin?section=banners","/admin?section=banners&banner=hero-1"]);
 assert.deepEqual(f.entries[0].state,{public:"keep"});assert.equal(f.host.history.state[ADMIN_HISTORY_KEY].index,2);
 nav.dispose();const count=f.entries.length,next=f.attach();assert.equal(f.entries.length,count);
 f.host.history.back();assert.deepEqual(f.routes.at(-1),{section:"banners"});f.host.history.forward();assert.deepEqual(f.routes.at(-1),{section:"banners",banner:"hero-1"});
 assert.equal(next.close({section:"banners"},true),true);assert.equal(f.entries.length,count);assert.deepEqual(f.routes.at(-1),{section:"banners"});next.dispose();
});
test("dirty Achadinhos Back cancellation restores the exact entry without losing draft, adding duplicates, or applying destination",()=>{
 const f=mock(),nav=f.attach();nav.navigate({section:"achadinhos"});nav.navigate({section:"achadinhos",deal:"novo",dealSource:"link"});
 const before=f.entries.length,index=f.position,notifications=f.routes.length;
 f.setDirty(true,false);f.host.history.back();assert.equal(f.position,index);assert.equal(f.entries.length,before);assert.equal(f.routes.length,notifications);assert.equal(f.dirty,true);assert.equal(f.confirmations,1);
 assert.equal(nav.navigate({section:"noticias"}),false);assert.equal(f.position,index);assert.equal(f.entries.length,before);
 f.setDirty(true,true);f.host.history.back();assert.deepEqual(f.routes.at(-1),{section:"achadinhos"});assert.equal(f.dirty,false);
 f.host.history.forward();assert.deepEqual(f.routes.at(-1),{section:"achadinhos",deal:"novo",dealSource:"link"});
 assert.equal(nav.close({section:"achadinhos"},true),true);assert.equal(f.entries.length,before);assert.deepEqual(f.routes.at(-1),{section:"achadinhos"});nav.dispose();
});
test("finance preset and customer fields are restored with browser history; no draft values are stored",()=>{
 const f=mock(),nav=f.attach();nav.navigate({section:"pagamentos",finance:"banner"});nav.navigate({section:"usuarios",customerId:"42",customerTab:"perfil"});nav.navigate({section:"usuarios",customerId:"42",customerTab:"faturas"});nav.navigate({section:"usuarios",customerId:"42",customerTab:"faturas",userEdit:"customer-42"});
 f.host.history.back();assert.deepEqual(f.routes.at(-1),{section:"usuarios",customerId:"42",customerTab:"faturas"});f.host.history.back();assert.deepEqual(f.routes.at(-1),{section:"usuarios",customerId:"42",customerTab:"perfil"});f.host.history.back();assert.deepEqual(f.routes.at(-1),{section:"pagamentos",finance:"banner"});
 assert.doesNotMatch(source,/localStorage|sessionStorage/);assert.ok(f.entries.every(e=>!JSON.stringify(e.state).includes("password")));
 nav.dispose();
});
test("dashboard menus, banner/deal editors and dirty guard go through the shared navigation",()=>{
 const dashboard=read("app/admin/dashboard-client.tsx"),banner=read("app/admin/banners-manager.tsx"),deal=read("app/admin/deals-manager.tsx"),guard=read("app/admin/admin-navigation.ts");
 assert.match(dashboard,/installAdminNavigation/);assert.match(dashboard,/navigateAdmin\(\{section:next\}\)/);assert.match(dashboard,/finance:asFinancePreset/);assert.match(dashboard,/customerId:user\.id/);
 assert.doesNotMatch(dashboard,/window\.history\.(?:replaceState|pushState)/);assert.doesNotMatch(banner,/window\.history\.(?:replaceState|pushState)/);
 assert.match(banner,/navigateAdmin\(\{section:"banners",banner:/);assert.match(deal,/navigateAdmin\(\{section:"achadinhos",deal:/);assert.match(deal,/closeAdminRoute\(\{section:"achadinhos"\},true\)/);assert.match(deal,/markAdminEditorDirty/);
 assert.match(guard,/addEventListener\("input"/);assert.match(guard,/addEventListener\("beforeunload"/);assert.match(guard,/confirmAdminDiscard/);assert.doesNotMatch(guard,/localStorage|sessionStorage/);
});

test("store creation links and advertiser return route are safe and bookmarkable",()=>{
 assert.equal(adminHref({section:"lojas",store:"novo",storeOwner:"123"}),"/admin?section=lojas&store=novo&storeOwner=123");
 assert.deepEqual(readAdminRoute("/admin?section=usuarios&userEdit=novo&returnStore=1"),{section:"usuarios",userEdit:"novo",returnStore:true});
 assert.deepEqual(adminParentRoute(readAdminRoute("/admin?section=usuarios&userEdit=novo&returnStore=1")),{section:"lojas",store:"novo"});
 assert.deepEqual(adminParentRoute({section:"lojas",store:"store-id"}),{section:"lojas"});
});

test("store finance and listing scopes round-trip without leaking to new stores",()=>{
 for(const storeTab of ["finance","listings"]){const route={section:"lojas",store:"store-123",storeTab};assert.deepEqual(readAdminRoute(adminHref(route)),route);assert.deepEqual(adminParentRoute(route),{section:"lojas",store:"store-123"});}
 assert.deepEqual(readAdminRoute("/admin?section=lojas&store=novo&storeOwner=12&storeTab=finance"),{section:"lojas",store:"novo",storeOwner:"12"});
 assert.deepEqual(readAdminRoute("/admin?section=lojas&store=store-123&storeTab=invalid"),{section:"lojas",store:"store-123"});
});

test("private advertiser history is directly addressable and restored by Back/Forward",()=>{
 const route={section:"usuarios",customerId:"42",customerTab:"historico"};
 assert.deepEqual(readAdminRoute(adminHref(route)),route);
 const f=mock(),nav=f.attach();nav.navigate({section:"usuarios",customerId:"42",customerTab:"perfil"});nav.navigate(route);f.host.history.back();assert.equal(f.routes.at(-1).customerTab,"perfil");f.host.history.forward();assert.deepEqual(f.routes.at(-1),route);nav.dispose();
});
