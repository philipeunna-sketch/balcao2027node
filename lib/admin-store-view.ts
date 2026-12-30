export type AdminStorePlanCode="store-free"|"store-pro"|"store-unlimited";
export type AdminStoreStatus="free"|"active"|"pending"|"expired"|"disabled";
export type AdminStorePlan={code:AdminStorePlanCode;name:string;priceCents:number;adLimit:number;featuredLimit?:number};
export type AdminStore={
 id:string;userId:number;purchaseMode?:"classified"|"affiliate";createdAt?:string;entitlementCurrent?:boolean;canReactivate?:boolean;sessions?:number|null;pageviews?:number|null;slug:string;name:string;customerName:string;customerEmail:string;email:string;planCode:AdminStorePlanCode;adLimit:number;active:boolean;accessEnabled?:boolean;planCurrent?:boolean;subscriptionStatus?:AdminStoreStatus;requestedPlanCode?:AdminStorePlanCode|null;featuredLimit?:number;featuredCount?:number;listingCount?:number;isDemo?:boolean;
 planStartedAt:string|null;planEndsAt:string|null;type?:string;description?:string;logoUrl?:string|null;bannerUrl?:string|null;offerBannerUrl?:string|null;primaryColor?:string;secondaryColor?:string;phone?:string;whatsapp?:string;websiteUrl?:string|null;address?:string;city?:string;state?:string;socialLinks?:Record<string,string>;integrationType?:string;feedUrl?:string|null;partnerName?:string|null;
};
export const storePlanLabels:Record<AdminStorePlanCode,string>={"store-free":"Loja Essencial (gratuita)","store-pro":"Loja Profissional","store-unlimited":"Loja Ilimitada"};
export const canonicalStoreLimit=(code:AdminStorePlanCode)=>code==="store-free"?50:code==="store-pro"?200:999999;
export const storeLimitLabel=(code:AdminStorePlanCode)=>code==="store-unlimited"?"Ilimitado":String(canonicalStoreLimit(code));
export function adminStoreStatus(store:AdminStore){
 if(store.isDemo)return {key:"demo",label:store.active&&(store.accessEnabled??true)?"Loja modelo habilitada":"Loja modelo desativada",publicActive:false};
 if(store.subscriptionStatus==="pending")return {key:"pending",label:"Aguardando pagamento",publicActive:false};
 if(store.accessEnabled===false||store.subscriptionStatus==="disabled")return {key:"disabled",label:"Desativada",publicActive:false};
 if(store.active&&store.subscriptionStatus==="free"&&store.planCurrent===true)return {key:"free",label:"Gratuita ativa",publicActive:true};
 if(store.active&&store.subscriptionStatus==="active"&&store.planCurrent===true)return {key:"active",label:"Mensalidade vigente",publicActive:true};
 if(store.subscriptionStatus==="expired")return {key:"expired",label:"Vigência expirada",publicActive:false};
 if(!store.active)return {key:"disabled",label:"Desativada",publicActive:false};
 return {key:"unknown",label:"Situação não confirmada",publicActive:false};
}
export function adminStoreDate(value:string|null|undefined){return value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—";}
export function adminStoreHref(slug:string){return /^[a-z0-9-]{1,160}$/i.test(slug)?"/shop/"+encodeURIComponent(slug):null;}
export function adminStoreSlug(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9-]+/g,"-").replace(/-+/g,"-").replace(/^-+|-+$/g,"").slice(0,70).replace(/-+$/g,"");}

export const storeMetricLabel=(value:number|null|undefined)=>typeof value==="number"&&Number.isFinite(value)&&value>=0?value.toLocaleString("pt-BR"):"Não disponível";
export function storeAccessAction(store:AdminStore){
 if(store.isDemo)return null;
 if(store.accessEnabled!==false&&store.active)return {active:false,label:"Desativar acesso"};
 if(store.accessEnabled===false&&(store.canReactivate===true||store.canReactivate===undefined&&store.entitlementCurrent===true))return {active:true,label:"Reativar acesso"};
 return null;
}
export function realStoreOwners(stores:AdminStore[]){return new Set(stores.filter(s=>!s.isDemo).map(s=>String(s.userId)));}
