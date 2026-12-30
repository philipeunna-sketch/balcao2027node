import {asFinancePreset,type FinancePreset} from "./admin-finance";

export const ADMIN_SECTIONS=["painel","anuncios","pendentes","chat-ia","assinantes","pagamentos","analytics","leads","usuarios","lojas","categorias","veiculos","noticias","achadinhos","avaliacoes","publicidade-legal","videos","descubra","banners","landing-pages","ligacoes","paginas","google-seo","r2-connection","database-connection","backup-migration","seo","ai-integrator","configuracoes"] as const;
export type Section=typeof ADMIN_SECTIONS[number];
export const CUSTOMER_TABS={perfil:"Perfil público",dados:"Dados do usuário",anuncios:"Anúncios",videos:"Vídeos",banners:"Banners",faturas:"Faturas",historico:"Histórico"} as const;
export type CustomerTab=keyof typeof CUSTOMER_TABS;
export type AdminRoute={section:Section;finance?:FinancePreset;customerId?:string;customerTab?:CustomerTab;userEdit?:string;banner?:string;deal?:string;dealSource?:"link";dealCategories?:boolean;store?:string;storeTab?:"listings"|"finance";storeOwner?:string;returnStore?:boolean};
export const baseAdminRoute:AdminRoute={section:"painel"};
export function isAdminSection(value:unknown):value is Section{return typeof value==="string"&&(ADMIN_SECTIONS as readonly string[]).includes(value);}
function routeId(value:unknown){return typeof value==="string"&&/^[A-Za-z0-9_:-]{1,150}$/.test(value)?value:undefined;}
function customerId(value:unknown){return typeof value==="string"&&/^[1-9]\d{0,15}$/.test(value)?value:undefined;}
function tabId(value:unknown):CustomerTab|undefined{return typeof value==="string"&&Object.hasOwn(CUSTOMER_TABS,value)?value as CustomerTab:undefined;}
export function readAdminRoute(input:string|URL):AdminRoute{
 const url=new URL(input,"https://jornalbalcao.com.br"),q=url.searchParams;
 const raw=q.get("section"),section:Section=isAdminSection(raw)?raw:"painel";
 const route:AdminRoute={section};
 if(section==="pagamentos"){const finance=asFinancePreset(q.get("finance"));if(finance!=="all")route.finance=finance;}
 if(section==="usuarios"){
  const id=customerId(q.get("customerId")),edit=routeId(q.get("userEdit"));
  if(id){route.customerId=id;route.customerTab=tabId(q.get("customerTab"))||"dados";}
  if(edit){route.userEdit=edit;if(edit==="novo"&&q.get("returnStore")==="1")route.returnStore=true;}
 }
 if(section==="lojas"){const store=routeId(q.get("store")),owner=customerId(q.get("storeOwner"));if(store){route.store=store;if(store==="novo"&&owner)route.storeOwner=owner;const tab=q.get("storeTab");if(store!=="novo"&&(tab==="listings"||tab==="finance"))route.storeTab=tab;}}
 if(section==="banners"){const banner=routeId(q.get("banner"));if(banner)route.banner=banner;}
 if(section==="achadinhos"){
  const deal=routeId(q.get("deal"));if(deal){route.deal=deal;if(deal==="novo"&&q.get("dealSource")==="link")route.dealSource="link";}
  else if(q.get("dealView")==="categories")route.dealCategories=true;
 }
 return route;
}
export function adminHref(route:AdminRoute){
 const q=new URLSearchParams();
 if(route.section!=="painel")q.set("section",route.section);
 if(route.section==="pagamentos"&&route.finance&&asFinancePreset(route.finance)!=="all")q.set("finance",route.finance);
 if(route.section==="usuarios"){
  const id=customerId(route.customerId);if(id){q.set("customerId",id);if(route.customerTab&&route.customerTab!=="dados"&&tabId(route.customerTab))q.set("customerTab",route.customerTab);}
  const edit=routeId(route.userEdit);if(edit){q.set("userEdit",edit);if(edit==="novo"&&route.returnStore)q.set("returnStore","1");}
 }
 if(route.section==="lojas"){const store=routeId(route.store),owner=customerId(route.storeOwner);if(store){q.set("store",store);if(store==="novo"&&owner)q.set("storeOwner",owner);if(store!=="novo"&&(route.storeTab==="listings"||route.storeTab==="finance"))q.set("storeTab",route.storeTab);}}
 if(route.section==="banners"){const banner=routeId(route.banner);if(banner)q.set("banner",banner);}
 if(route.section==="achadinhos"){const deal=routeId(route.deal);if(deal){q.set("deal",deal);if(deal==="novo"&&route.dealSource==="link")q.set("dealSource","link");}else if(route.dealCategories)q.set("dealView","categories");}
 return "/admin"+(q.size?"?"+q.toString():"");
}
export function adminParentRoute(route:AdminRoute):AdminRoute|null{
 if(route.section==="usuarios"&&route.userEdit){if(route.returnStore)return {section:"lojas",store:"novo"};const {userEdit,returnStore,...parent}=route;return parent;}
 if(route.section==="usuarios"&&route.customerId)return {section:"usuarios"};
 if(route.section==="lojas"&&route.store)return route.storeTab?{section:"lojas",store:route.store}:{section:"lojas"};
 if(route.section==="banners"&&route.banner)return {section:"banners"};
 if(route.section==="achadinhos"&&(route.deal||route.dealCategories))return {section:"achadinhos"};
 return null;
}
export const ADMIN_HISTORY_KEY="__balcaoAdminHistoryV1";
type Marker={chain:string;index:number;parent:string|null};
function marker(state:unknown):Marker|null{
 const value=state&&typeof state==="object"?(state as Record<string,unknown>)[ADMIN_HISTORY_KEY]:null;
 if(!value||typeof value!=="object")return null;
 const m=value as Partial<Marker>;
 return typeof m.chain==="string"&&Number.isSafeInteger(m.index)&&Number(m.index)>=0&&(m.parent===null||typeof m.parent==="string")?m as Marker:null;
}
const withMarker=(state:unknown,m:Marker)=>({...((state&&typeof state==="object")?state:{}),[ADMIN_HISTORY_KEY]:m});
type HistoryHost=Pick<Window,"history"|"location"|"addEventListener"|"removeEventListener"|"confirm"|"scrollTo">;
export type AdminHistoryController={navigate:(route:AdminRoute)=>boolean;close:(route:AdminRoute,alreadySaved?:boolean)=>boolean;dispose:()=>void};
const discardMessage="Existem alterações não salvas. Deseja descartá-las e sair desta tela?";
export function createAdminHistory(host:HistoryHost,onRoute:(route:AdminRoute)=>void,dirty:()=>boolean,clear:()=>void,id=()=>crypto.randomUUID()):AdminHistoryController{
 const browser=host.history;
 let current=readAdminRoute(host.location.href),currentMarker=marker(browser.state),restore:Marker|null=null;
 const stamp=(mode:"push"|"replace",route:AdminRoute,nextMarker:Marker,href=adminHref(route))=>{
  const nextState=withMarker(browser.state,nextMarker);
  if(mode==="push")browser.pushState(nextState,"",href);else browser.replaceState(nextState,"",href);
  current=readAdminRoute(href);currentMarker=nextMarker;
 };
 if(!currentMarker){
  const initial=current,initialHref=host.location.pathname+host.location.search+host.location.hash;
  const chain=id();
  if(initial.section==="painel"){stamp("replace",initial,{chain,index:0,parent:null},initialHref);}
  else{
   // Turn only the current administrative entry into a base route. Earlier
   // public/external history remains untouched, and refresh sees the marker.
   stamp("replace",baseAdminRoute,{chain,index:0,parent:null});
   const parents:AdminRoute[]=[];
   for(let parent=adminParentRoute(initial);parent;parent=adminParentRoute(parent))parents.unshift(parent);
   for(const parent of parents)stamp("push",parent,{chain,index:currentMarker!.index+1,parent:adminHref(current)});
   stamp("push",initial,{chain,index:currentMarker!.index+1,parent:adminHref(current)},initialHref);
  }
 }
 onRoute(current);
 const discard=()=>{if(!dirty())return true;if(!host.confirm(discardMessage))return false;clear();return true;};
 const pop=(event:PopStateEvent)=>{
  const nextMarker=marker(event.state),next=readAdminRoute(host.location.href);
  if(restore&&nextMarker?.chain===restore.chain&&nextMarker.index===restore.index){restore=null;event.stopImmediatePropagation();return;}
  if(host.location.pathname.replace(/\/$/,"")!=="/admin")return; // Native cross-page Back remains native.
  if(currentMarker&&nextMarker?.chain===currentMarker.chain&&nextMarker.index===currentMarker.index){current=next;return;}
  if(adminHref(next)!==adminHref(current)&&!discard()){
   // All managed entries have a stable index, so cancellation restores the
   // original entry without adding history or unmounting the current draft.
   if(currentMarker){
    const delta=nextMarker?.chain===currentMarker.chain?currentMarker.index-nextMarker.index:1;
    if(delta){restore=currentMarker;event.stopImmediatePropagation();browser.go(delta);return;}
   }
  }
  clear();current=next;
  if(nextMarker)currentMarker=nextMarker;
  else{currentMarker={chain:id(),index:0,parent:null};browser.replaceState(withMarker(browser.state,currentMarker),"",host.location.href);}
  onRoute(current);
 };
 host.addEventListener("popstate",pop as EventListener,true);
 function navigate(route:AdminRoute){
  if(!isAdminSection(route.section))return false;
  const next=readAdminRoute(adminHref(route));if(adminHref(next)===adminHref(current)){onRoute(current);return true;}
  if(!discard())return false;
  const old=currentMarker!;stamp("push",next,{chain:old.chain,index:old.index+1,parent:adminHref(current)});
  onRoute(current);host.scrollTo({top:0,behavior:"auto"});return true;
 }
 function close(route:AdminRoute,alreadySaved=false){
  const next=readAdminRoute(adminHref(route));if(adminHref(next)===adminHref(current))return true;
  if(!alreadySaved&&!discard())return false;
  clear();const old=currentMarker!;
  if(old.index>0&&old.parent===adminHref(next)){browser.back();return true;}
  stamp("replace",next,old);onRoute(current);host.scrollTo({top:0,behavior:"auto"});return true;
 }
 return {navigate,close,dispose:()=>host.removeEventListener("popstate",pop as EventListener,true)};
}
