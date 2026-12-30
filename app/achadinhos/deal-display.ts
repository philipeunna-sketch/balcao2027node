import {DEAL_PLACEHOLDER,externalDealUrl,type Deal} from "../../lib/deals";

/** A displayed price is an observed price, never a guaranteed live quote. */
export function hasFreshDealPrice(deal:Pick<Deal,"isDemo"|"priceCents"|"foundAt">,now=Date.now()){
  const found=Date.parse(deal.foundAt);
  return !deal.isDemo&&deal.priceCents!==null&&Number.isSafeInteger(deal.priceCents)&&Number(deal.priceCents)>=0&&Number.isFinite(found)&&found<=now&&now-found<=24*60*60*1000;
}
/** Product mode is a deliberate editorial/admin publication. The entered
 * price remains a displayed reference even if the last external observation
 * is older; ordinary direct links retain the 24-hour freshness rule. */
export function hasRegisteredDealPrice(deal:Pick<Deal,"id"|"slug"|"isDemo"|"priceCents"|"publishMode"|"status">){
 const newCatalogSlug=Boolean(deal.slug&&deal.slug!==`oferta-${deal.id.replace(/-/g,"")}`);
 return !deal.isDemo&&deal.status==="approved"&&deal.priceCents!==null&&Number.isSafeInteger(deal.priceCents)&&Number(deal.priceCents)>=0&&
  (deal.publishMode==="product"||(deal.publishMode==="direct"&&newCatalogSlug));
}
export function hasDisplayedDealPrice(deal:Pick<Deal,"id"|"slug"|"isDemo"|"priceCents"|"foundAt"|"publishMode"|"status">,now=Date.now()){
 return hasRegisteredDealPrice(deal)||hasFreshDealPrice(deal,now);
}
export function dealImages(deal:Pick<Deal,"imageUrl"|"images">):string[]{
 const images=[deal.imageUrl,...(Array.isArray(deal.images)?deal.images:[])].flatMap(raw=>{
  if(typeof raw!=="string"||!raw.trim())return [];
  const value=raw.trim();
  // Allow only public image references supplied by the approved record.
  if(/^\/(?:api\/media\/|assets\/)[a-z0-9._/-]+$/i.test(value)&&!value.includes(".."))return [value];
  try{return [externalDealUrl(value,true)];}catch{return [];}
 });
 const unique=[...new Set(images)].slice(0,6);
 return unique.length?unique:[DEAL_PLACEHOLDER];
}
export function dealEditorialDeadline(deal:Pick<Deal,"countdownEnabled"|"highlightUntil">,now=Date.now()){
  const expiry=Date.parse(deal.highlightUntil||"");
  return deal.countdownEnabled!==false&&Number.isFinite(expiry)&&expiry>now?new Date(expiry):null;
}
