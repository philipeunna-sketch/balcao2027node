import {searchPublicListingMatches,type PublicListing} from "./public-listings";
import {searchPublishedDealMatches} from "./deals";
import {dealDestination,type Deal} from "../lib/deals";
import {listingSearchTerms} from "../lib/public-listing-search";
import {fromApi} from "../app/listing-presentation";
import {dealImages,hasDisplayedDealPrice} from "../app/achadinhos/deal-display";
import {formatDealPrice} from "../lib/deals";
import type {SearchPreview} from "../lib/public-search-client";
import {searchDemoStoreMatches,type DemoStoreSearchMatch} from "./demo-store-search";

export type GlobalSearchMatch={kind:"listing";item:PublicListing}|{kind:"deal";item:Deal}|{kind:"demo";item:DemoStoreSearchMatch};
function time(value:string|null|undefined){const n=Date.parse(value||"");return Number.isFinite(n)?n:0;}
function dateOf(match:GlobalSearchMatch){return match.kind==="deal"?match.item.publishedAt||match.item.createdAt:match.item.createdAt;}
export function mergeGlobalSearchMatches(listings:PublicListing[],deals:Deal[],options:{limit?:number;offset?:number}={},demos:DemoStoreSearchMatch[]=[]){
 // Existing order is most recent public publication first, now including all
 // actual approved, visible offers regardless of editorial placement.
 const validDeals=deals.filter(deal=>deal.status==="approved"&&!deal.isDemo&&dealDestination(deal).href!=="/achadinhos");
 const matches:GlobalSearchMatch[]=[...listings.map(item=>({kind:"listing" as const,item})),...validDeals.map(item=>({kind:"deal" as const,item})),...demos.map(item=>({kind:"demo" as const,item}))];
 matches.sort((a,b)=>time(dateOf(b))-time(dateOf(a))||a.item.id.localeCompare(b.item.id)||a.kind.localeCompare(b.kind));
 const limit=Math.max(1,Math.min(100,Math.trunc(options.limit||48)));
 const offset=Math.max(0,Math.trunc(options.offset||0));
 return {data:matches.slice(offset,offset+limit),total:matches.length,listingTotal:listings.length,dealTotal:validDeals.length,demoTotal:demos.length};
}
export async function searchPublicGlobal(query:string,options:{limit?:number;offset?:number}={}){
 if(!listingSearchTerms(query).length)return mergeGlobalSearchMatches([],[],options);
 const [listings,deals,demos]=await Promise.all([searchPublicListingMatches(query),searchPublishedDealMatches(query),searchDemoStoreMatches(query).catch(()=>[])]);
 return mergeGlobalSearchMatches(listings,deals,options,demos);
}
export function globalSearchPreview(result:GlobalSearchMatch):SearchPreview {
 if(result.kind==="listing"){
  const {id,slug,url,title,price,priceLabel,image,images,createdAt,storeListing}=fromApi(result.item);
  return {id,slug,url,title,price,priceLabel,image,images,createdAt,kind:"listing",storeListing};
 }
 if(result.kind==="demo"){
  const {id,url,title,image,merchant,createdAt}=result.item;
  return {id,url,title,image,images:[image],merchant,createdAt,kind:"demo",price:0,priceLabel:"Demonstração — sem oferta real"};
 }
 const deal=result.item,destination=dealDestination(deal),images=dealImages(deal),showPrice=hasDisplayedDealPrice(deal);
 return {id:"deal:"+deal.id,dealId:deal.id,kind:"deal",slug:deal.slug,url:destination.href,title:deal.title,
  price:showPrice?deal.priceCents!/100:0,priceLabel:showPrice?formatDealPrice(deal.priceCents!):"Consulte o preço na loja",
  image:images[0],images,createdAt:deal.publishedAt||deal.createdAt,merchant:deal.merchant,external:destination.external,affiliate:destination.affiliate};
}
