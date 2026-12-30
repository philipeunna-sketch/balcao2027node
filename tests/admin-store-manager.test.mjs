import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const source=readFileSync(new URL("../app/admin/store-manager.tsx",import.meta.url),"utf8");
const react=new URL("../node_modules/react/index.js",import.meta.url).href,jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const purchase=new URL("../lib/store-purchase-ui.ts",import.meta.url).href;
const lib=new URL("../lib/admin-store-view.ts",import.meta.url).href;
const icons=url("export const ExternalLink=()=>null,Plus=()=>null,RefreshCw=()=>null,Search=()=>null,Store=()=>null,UploadCloud=()=>null,Image=()=>null;");
const catalog=url("export default function CatalogEditorPage(){return null};export function CatalogEditorCard(){return null}");
const listings=url("export default function StoreListingsPanel(){return null}");
const nav=url("export const clearAdminDirty=()=>{},closeAdminRoute=()=>true,markAdminEditorDirty=()=>{},navigateAdmin=()=>true;");
const compiled=ts.transpileModule(source.replace('import "./store-manager.css";','').replace('from "react"','from '+JSON.stringify(react)).replace('from "lucide-react"','from '+JSON.stringify(icons)).replace('from "./catalog-editor-page"','from '+JSON.stringify(catalog)).replace('from "../../lib/admin-store-view"','from '+JSON.stringify(lib)).replace('from "./admin-navigation"','from '+JSON.stringify(nav)).replace('from "./store-listings-panel"','from '+JSON.stringify(listings)).replace('from "../../lib/store-purchase-ui"','from '+JSON.stringify(purchase)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {default:Manager,AdminStoreSummary,buildStorePayload,storeDraftOf}=await import(url(compiled));
const {adminStoreStatus,storeLimitLabel,canonicalStoreLimit,storeAccessAction,storeMetricLabel,realStoreOwners}=await import(lib);
const free={id:"free-1",userId:1,slug:"loja-gratis",name:"Loja gratuita",customerName:"Ana",customerEmail:"ana@example.test",email:"loja@example.test",planCode:"store-free",active:true,planCurrent:true,subscriptionStatus:"free",adLimit:50,featuredLimit:0,featuredCount:0,listingCount:12,planStartedAt:null,planEndsAt:null};
const pro={...free,id:"pro-2",userId:2,name:"Loja paga",slug:"loja-paga",planCode:"store-pro",adLimit:200,featuredLimit:12,featuredCount:2,subscriptionStatus:"active",planStartedAt:"2026-12-01T12:00:00Z",planEndsAt:"2027-01-01T12:00:00Z"};
const pending={...pro,id:"pending-3",userId:3,slug:"pendente",name:"Loja pendente",active:false,accessEnabled:true,planCurrent:false,subscriptionStatus:"pending"};
const demo={...pro,id:"demo-4",userId:4,slug:"modelo",name:"Loja modelo",isDemo:true,planCurrent:false};
test("real store status requires authoritative current entitlement; pending, expired, and demo never count as public active",()=>{
 assert.equal(adminStoreStatus(free).publicActive,true);assert.equal(adminStoreStatus(pro).publicActive,true);
 assert.deepEqual(adminStoreStatus(pending),{key:"pending",label:"Aguardando pagamento",publicActive:false});
 assert.equal(adminStoreStatus({...pro,planCurrent:false,subscriptionStatus:"expired"}).publicActive,false);
 assert.equal(adminStoreStatus({...pro,active:false}).publicActive,false);assert.equal(adminStoreStatus(demo).publicActive,false);
 assert.equal(adminStoreStatus({...pro,subscriptionStatus:undefined,planCurrent:undefined}).publicActive,false);
 assert.deepEqual(["store-free","store-pro","store-unlimited"].map(canonicalStoreLimit),[50,200,999999]);assert.equal(storeLimitLabel("store-unlimited"),"Ilimitado");
});
test("store payload never sets paid dates, correct fixed limits and per-store featured quota",()=>{
 const draft=storeDraftOf(pro);const payload=buildStorePayload(draft,pro.id);
 assert.equal(payload.adLimit,200);assert.equal(payload.featuredLimit,12);assert.equal(payload.storeId,pro.id);
 assert.equal(Object.hasOwn(payload,"planStartedAt"),false);assert.equal(Object.hasOwn(payload,"planEndsAt"),false);
 assert.equal(buildStorePayload({...draft,planCode:"store-free",featuredLimit:"55"}).featuredLimit,0);
 assert.equal(buildStorePayload({...draft,planCode:"store-free"}).adLimit,50);
 assert.equal(buildStorePayload({...draft,planCode:"store-unlimited",featuredLimit:"500"}).adLimit,999999);
 assert.throws(()=>buildStorePayload({...draft,featuredLimit:"-1"}));assert.throws(()=>buildStorePayload({...draft,featuredLimit:"201"}));
 assert.equal(buildStorePayload({...draft,isDemo:true}).isDemo,true);assert.equal(storeDraftOf(pending).active,true);assert.equal(buildStorePayload(storeDraftOf(pending)).active,true);
 assert.equal(storeDraftOf({...pro,requestedPlanCode:"store-unlimited"}).planCode,"store-unlimited");
});
test("admin list shows real plans, truthful statuses, real quotas and canonical /shop links only for active stores",()=>{
 const html=renderToStaticMarkup(createElement(Manager,{route:{section:"lojas"},stores:[free,pro,pending,demo],plans:[],owners:[],loaded:true,error:"",onRefresh:async()=>{},onCreateAdvertiser(){},onOpenAdvertiser(){}}));
 assert.match(html,/Gratuita ativa/);assert.match(html,/Mensalidade vigente/);assert.match(html,/Aguardando pagamento/);assert.match(html,/Loja modelo habilitada/);
 assert.match(html,/href="\/shop\/loja-gratis"/);assert.match(html,/href="\/shop\/loja-paga"/);assert.doesNotMatch(html,/href="\/shop\/pendente"/);assert.match(html,/href="\/shop\/modelo"/);assert.match(html,/Ver modelo/);
 assert.match(html,/12 \/ 50/);assert.match(html,/2 \/ 12/);
 const summary=renderToStaticMarkup(createElement(AdminStoreSummary,{store:pending,onManage(){}}));assert.match(summary,/Aguardando pagamento/);assert.match(summary,/Gerenciar loja/);assert.doesNotMatch(summary,/href="\/shop\/pendente"/);
});
test("owner creation return and admin metadata workflow are wired; paid plan never grants on save",()=>{
 const dashboard=readFileSync(new URL("../app/admin/dashboard-client.tsx",import.meta.url),"utf8");
 assert.match(dashboard,/userEdit:"novo",returnStore:true/);assert.match(dashboard,/storeOwner:String\(result.id\)/);
 assert.match(dashboard,/storePlan: !customerId&&!adminRoute.returnStore/);
 assert.match(source,/Cadastrar novo anunciante/);assert.match(source,/Este anunciante já tem uma loja real/);
 assert.match(source,/Plano pago: ativação após pagamento confirmado/);assert.doesNotMatch(source,/Salvar e liberar painel/);
 for(const label of ["Identidade da loja","Contatos e localização","Cota de anúncios em destaque","Integração de anúncios","Loja modelo"])assert.ok(source.includes(label),label);
 const profile=readFileSync(new URL("../app/admin/admin-advertiser-profile.tsx",import.meta.url),"utf8");assert.match(profile,/AdminStoreSummary store=\{store\}/);
});

test("store and offers banners are independently retained, replaced and removed",()=>{
 const first="/api/media/loja.webp", second="/api/media/ofertas.webp";
 const draft=storeDraftOf({...pro,bannerUrl:first,offerBannerUrl:second});
 assert.equal(draft.bannerUrl,first);assert.equal(draft.offerBannerUrl,second);
 const payload=buildStorePayload(draft,pro.id);assert.equal(payload.bannerUrl,first);assert.equal(payload.offerBannerUrl,second);
 const removed=buildStorePayload({...draft,offerBannerUrl:""},pro.id);assert.equal(removed.bannerUrl,first);assert.equal(removed.offerBannerUrl,"");
 const removedStore=buildStorePayload({...draft,bannerUrl:""},pro.id);assert.equal(removedStore.bannerUrl,"");assert.equal(removedStore.offerBannerUrl,second);
 assert.equal(storeDraftOf(pro).offerBannerUrl,"");
 assert.match(source,/label="Banner da loja" url=\{d.bannerUrl\}/);assert.match(source,/label="Banner de ofertas" url=\{d.offerBannerUrl\}/);
 assert.match(source,/upload\(file,"offerBannerUrl"\)/);assert.match(source,/upload\(file,"bannerUrl"\)/);assert.match(source,/Remover imagem/);
});

test("real stores, missing metrics and access toggles never fabricate active entitlement",()=>{
 assert.deepEqual([...realStoreOwners([free,pro,pending,demo])],["1","2","3"]);
 assert.equal(storeMetricLabel(0),"0");assert.equal(storeMetricLabel(null),"Não disponível");
 assert.deepEqual(storeAccessAction(pro),{active:false,label:"Desativar acesso"});
 assert.deepEqual(storeAccessAction({...pro,active:false,accessEnabled:false,planCurrent:false,entitlementCurrent:true,canReactivate:true}),{active:true,label:"Reativar acesso"});
 assert.equal(storeAccessAction({...pro,active:false,accessEnabled:false,entitlementCurrent:true,canReactivate:false}),null);assert.equal(storeAccessAction(pending),null);assert.equal(storeAccessAction(demo),null);assert.equal(storeAccessAction({...pending,accessEnabled:false}),null);
 assert.match(source,/storeTab:"finance"/);assert.match(source,/storeTab:"listings"/);assert.match(source,/action:"set-access"/);assert.match(source,/Usuários sem loja real/);assert.match(source,/Histórico de faturas do anunciante/);
});

test("admin store unrelated settings retain saved mode and new store defaults safely",()=>{
 assert.equal(storeDraftOf(pro).purchaseMode,"classified");
 const d=storeDraftOf({...pro,purchaseMode:"affiliate"});
 assert.equal(buildStorePayload({...d,name:"Outra loja"},pro.id).purchaseMode,"affiliate");
 assert.equal(buildStorePayload({...d,purchaseMode:"classified"},pro.id).purchaseMode,"classified");
 assert.match(source,/Modo de divulgação e compra/);assert.match(source,/storePurchaseModeLabels/);
});
