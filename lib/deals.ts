export type DealCategory = { id:string; name:string; slug:string };
export type DealCatalogFields = { slug?:string; description?:string; productDescription?:string; images?:string[]; categoryId?:string; portalCategories?:string[]; showHome?:boolean; showDetail?:boolean; showCategory?:boolean; countdownEnabled?:boolean; publishMode?:"product"|"direct"; accessCount?:number; sessions?:number; pageviews?:number; clicks?:number };
export type DealStatus = "pending" | "approved" | "rejected";
export type DealInput = DealCatalogFields & {
  title: string; merchant: string; sourceUrl: string; affiliateUrl: string; imageUrl: string;
  priceCents: number | null; priceNote: string; source: string; foundAt: string; highlightUntil?:string|null;
};
export type Deal = DealInput & { id: string; status: DealStatus; createdAt: string; updatedAt: string; publishedAt: string | null; userId?:number|null; isDemo?:number|boolean };

export const partnerStores=[
 {key:"amazon",name:"Amazon",domain:"amazon.com.br"},
 {key:"mercado-livre",name:"Mercado Livre",domain:"mercadolivre.com.br"},
 {key:"aliexpress",name:"AliExpress",domain:"aliexpress.com"},
 {key:"shopee",name:"Shopee",domain:"shopee.com.br"},
 {key:"magalu",name:"Magalu",domain:"magazineluiza.com.br"},
] as const;
export function dealPartnerKey(deal:Pick<DealInput,"merchant"|"sourceUrl">):string|null{
 const name=deal.merchant.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 const aliases:Record<string,string>={amazon:"amazon",mercadolivre:"mercado-livre",aliexpress:"aliexpress",shopee:"shopee",magalu:"magalu",magazineluiza:"magalu"};
 if(aliases[name])return aliases[name];
 try{const host=new URL(deal.sourceUrl).hostname.toLowerCase();return partnerStores.find(p=>host===p.domain||host.endsWith("."+p.domain))?.key||null;}catch{return null;}
}
const portalHosts=new Set(["jornalbalcao.com.br","www.jornalbalcao.com.br","portal-balcao.philipeunna.chatgpt.site"]);
export function internalListingPath(value:unknown):string|null{
 if(typeof value!=="string"||!value.trim())return null;
 try{const url=new URL(value.trim(),"https://jornalbalcao.com.br");
  if(url.protocol!=="https:"||!portalHosts.has(url.hostname)||url.username||url.password||url.port||!/^\/anuncio\/[a-z0-9-]{1,180}\/?$/i.test(url.pathname))return null;
  return url.pathname.replace(/\/$/,"");
 }catch{return null;}
}
/** The counter represents the editorial daily showcase, not a partner's product expiry. */
export function homeShowcaseDeadline(now=Date.now()):string{
 const day=24*60*60*1000,brasilia=3*60*60*1000;
 return new Date((Math.floor((now-brasilia)/day)+1)*day+brasilia).toISOString();
}
// A booked home highlight has a genuinely enforced end, not a per-visitor urgency clock.
// A batch receives distinct deadlines within the next 24 hours.
export function highlightDeadlines(count:number,now=Date.now()):string[]{
 const n=Math.max(0,Math.floor(count));
 return Array.from({length:n},(_,i)=>new Date(now+24*3600000-Math.round(i*18*3600000/Math.max(1,n))).toISOString());
}
function normalizeHighlightUntil(value:unknown):string|null{
 if(value===null||value===undefined||value==="")return null;
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T/.test(value)||!/(Z|[+-]\d{2}:\d{2})$/i.test(value)||!Number.isFinite(Date.parse(value)))throw new Error("Informe uma data e hora válidas para o término do destaque.");
 return new Date(value).toISOString();
}

export function dealSlug(value:string) {
 return value.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,110).replace(/-+$/g,"") || "oferta";
}
function cleanDescription(value:unknown,max:number){
 // Plain text only. No executable markup or embedded script; render as text, with preserved line breaks.
 return clean(value,max).replace(/<\/?[^>]*>/g,"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"");
}
function clean(v: unknown, max: number) { return typeof v === "string" ? v.trim().slice(0, max) : ""; }
export function externalDealUrl(value: unknown, required = false): string {
  const raw = clean(value, 2200);
  if (!raw && !required) return "";
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Informe um endereço HTTPS válido."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !url.hostname.includes(".") || /^(?:\d+\.){3}\d+$|^\[|(?:^|\.)(localhost|local|internal|lan|test|invalid)$/i.test(url.hostname)) {
    throw new Error("Use somente links HTTPS públicos, sem credenciais.");
  }
  return url.toString();
}
export function dealSourceKey(value: string) {
  const u = new URL(value);
  return u.hostname.toLowerCase().replace(/^www\./, "") + u.pathname.replace(/\/+$/, "");
}
export function normalizeDealInput(raw: Record<string, unknown>, source = "Manual"): DealInput {
  const internal=internalListingPath(raw.sourceUrl);
  if(raw.destinationType==="listing"&&!internal)throw new Error("Informe um link válido de anúncio do Jornal Balcão.");
  const title = clean(raw.title, 180), merchant = internal?"Jornal Balcão":clean(raw.merchant, 80);
  if (!title || !merchant) throw new Error("Título e loja são obrigatórios.");
  const priceCents = raw.priceCents === null || raw.priceCents === undefined || raw.priceCents === "" ? null : Number(raw.priceCents);
  if (priceCents !== null && (!Number.isSafeInteger(priceCents) || priceCents < 0 || priceCents > 100000000)) throw new Error("Preço inválido.");
  const found = clean(raw.foundAt, 30);
  const foundAt = found && Number.isFinite(Date.parse(found)) ? new Date(found).toISOString() : new Date().toISOString();
  const image=clean(raw.imageUrl,2200);
  const normalizeImage=(value:unknown)=>{const image=clean(value,2200);return externalDealUrl(image.startsWith("/")&&!image.startsWith("//")?new URL(image,"https://jornalbalcao.com.br").href:image);};
  const images=[...new Set([image,...(Array.isArray(raw.images)?raw.images.slice(0,6):[])].map(normalizeImage).filter(Boolean))].slice(0,6);
  const flag=(name:string)=>raw[name]===undefined?undefined:raw[name]===true||raw[name]===1;
  const optional:DealCatalogFields={};
  if(raw.slug!==undefined&&clean(raw.slug,150))optional.slug=dealSlug(clean(raw.slug,150));
  if(raw.description!==undefined)optional.description=cleanDescription(raw.description,1000);
  if(raw.productDescription!==undefined)optional.productDescription=cleanDescription(raw.productDescription,30000);
  if(raw.images!==undefined)optional.images=images;
  if(raw.categoryId!==undefined)optional.categoryId=clean(raw.categoryId,100);
  if(raw.portalCategories!==undefined)optional.portalCategories=Array.isArray(raw.portalCategories)?[...new Set(raw.portalCategories.map(v=>clean(v,100)).filter(Boolean))].slice(0,40):[];
  for(const key of ["showHome","showDetail","showCategory","countdownEnabled"] as const)if(raw[key]!==undefined)optional[key]=flag(key);
  if(raw.publishMode!==undefined){if(raw.publishMode!=="product"&&raw.publishMode!=="direct")throw new Error("Modo de publicação inválido.");optional.publishMode=raw.publishMode;}

  return { title, merchant, sourceUrl: internal?new URL(internal,"https://jornalbalcao.com.br").href:externalDealUrl(raw.sourceUrl, true),
    affiliateUrl: internal?"":externalDealUrl(raw.affiliateUrl), imageUrl: images[0]||"", priceCents,
    priceNote: clean(raw.priceNote, 100), source, foundAt, ...optional, ...(raw.highlightUntil!==undefined?{highlightUntil:normalizeHighlightUntil(raw.highlightUntil)}:{}) };
}
export function dealExternalDestination(deal:Pick<DealInput,"sourceUrl"|"affiliateUrl">){
 const local=internalListingPath(deal.sourceUrl);
 if(local)return {href:local,external:false,affiliate:false};
 try{if(deal.affiliateUrl)return {href:externalDealUrl(deal.affiliateUrl,true),external:true,affiliate:true};}catch{/* valid source is the fallback */}
 try{return {href:externalDealUrl(deal.sourceUrl,true),external:true,affiliate:false};}catch{return {href:"/achadinhos",external:false,affiliate:false};}
}
export function dealDestination(deal:Pick<DealInput,"sourceUrl"|"affiliateUrl"|"publishMode"|"slug">){
 if(deal.publishMode==="product"&&deal.slug&&/^[a-z0-9-]{1,160}$/.test(deal.slug))return {href:"/promocoes/"+encodeURIComponent(deal.slug),external:false,affiliate:dealExternalDestination(deal).affiliate};
 return dealExternalDestination(deal);
}
export function formatDealPrice(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}
export function canPublishDeal(deal: Pick<DealInput, "imageUrl" | "sourceUrl" | "title" | "merchant">) {
  return Boolean(deal.imageUrl && deal.sourceUrl && deal.title && deal.merchant);
}
export const DEAL_PLACEHOLDER = "/assets/achadinhos-placeholder.svg";

export const dealStores = [
  ["Amazon", "amazon.com.br"], ["Mercado Livre", "mercadolivre.com.br"], ["Shopee", "shopee.com.br"],
  ["AliExpress","aliexpress.com"],
  ["Magalu", "magazineluiza.com.br"], ["KaBuM!", "kabum.com.br"], ["Casas Bahia", "casasbahia.com.br"],
  ["Ponto", "pontofrio.com.br"], ["Pichau", "pichau.com.br"], ["Decathlon", "decathlon.com.br"],
] as const;
