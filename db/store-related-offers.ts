import {listPublicStorefrontListings,type StoreListingRecord,type VirtualStoreRecord} from "./stores";
import {listStorePromoCatalog,type StorePromoItem} from "./store-promo-catalog";
import {demoStoreItemImage,demoStoreItemPath} from "../lib/demo-store-item";
import {storeListingPath,storeItemSlug} from "../lib/listing-url";
import {getHomeListings,type PublicListing} from "./public-listings";
import {listingPath} from "../lib/listing-url";
import {listingCoverImage,normalizeListingImages,LISTING_IMAGE_PLACEHOLDER} from "../lib/listing-images";
export type RelatedOffer={id:string;listingKey:string;href:string;title:string;storeName:string;category:string;priceCents:number|null;cover:string;images:string[];demo:boolean;priceLabel?:string};
function photos(value:string){try{const parsed=JSON.parse(value||"[]");return normalizeListingImages(Array.isArray(parsed)?parsed:[]);}catch{return [];}}
export function relatedStoreItems(store:VirtualStoreRecord,current:StoreListingRecord,listings:StoreListingRecord[],fallback:StorePromoItem[]):RelatedOffer[]{
 const same=listings.filter(item=>item.id!==current.id&&item.storeId===store.id&&item.status==="active").sort((a,b)=>{
  const match=(item:StoreListingRecord)=>Number(item.category===current.category)*2+Number(item.subcategory===current.subcategory);
  return match(b)-match(a)||Number(b.featured)-Number(a.featured)||b.createdAt.localeCompare(a.createdAt);
 });
 const list:RelatedOffer[]=[],seen=new Set<string>();
 const add=(item:RelatedOffer)=>{if(item.href&&!seen.has(item.href)&&list.length<6){seen.add(item.href);list.push(item);}};
 for(const item of same){
  const images=photos(item.imagesJson),href=store.isDemo?demoStoreItemPath(store,item):storeListingPath(store.slug,storeItemSlug(item));
  add({id:item.id,listingKey:`store:${store.id}:${item.id}`,href,title:item.title,storeName:store.name,category:item.subcategory||item.category,priceCents:item.priceCents,cover:store.isDemo?demoStoreItemImage(item):listingCoverImage(item.coverImage,images)||LISTING_IMAGE_PLACEHOLDER,images:store.isDemo?[]:images,demo:store.isDemo});
 }
 if(!store.isDemo&&list.length<6)for(const item of fallback){
  if(item.id===current.id&&item.storeSlug===store.slug)continue;
  if(item.storeSlug===store.slug&&same.some(row=>row.id===item.id))continue;
  const images=photos(item.imagesJson);
  add({id:item.id,listingKey:`store:${item.storeId}:${item.id}`,href:storeListingPath(item.storeSlug,storeItemSlug(item)),title:item.title,storeName:item.storeName,category:item.subcategory||item.category,priceCents:item.priceCents,cover:listingCoverImage(item.coverImage,images)||LISTING_IMAGE_PLACEHOLDER,images,demo:false});
 }
 return list;
}
/** Only real, active, unexpired regular ads in the same category may complete the rail. */
export function addRegularRelated(items:RelatedOffer[],current:StoreListingRecord,regular:PublicListing[]){
 const result=[...items],seen=new Set(result.map(item=>item.href)),normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 const category=normalize(current.category);
 const eligible=regular.filter(row=>!row.storeListing&&row.status==="active"&&row.id!==current.id&&row.slug&&normalize(row.category)===category&&(!row.expiresAt||Date.parse(row.expiresAt)>Date.now()));
 eligible.sort((a,b)=>Number(b.subcategory===current.subcategory)-Number(a.subcategory===current.subcategory)||Number(b.featured)-Number(a.featured)||String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
 for(const row of eligible){
  if(result.length>=6)break;
  const href=listingPath(row.slug);if(seen.has(href))continue;
  seen.add(href);const images=normalizeListingImages(row.images||[]);
  result.push({id:row.id,listingKey:row.id,href,title:row.title,storeName:"Anúncio do Balcão",category:row.subcategory||row.category,priceCents:typeof row.price==="number"&&Number.isFinite(row.price)&&row.price>=0?Math.round(row.price*100):null,priceLabel:row.formattedPrice||undefined,cover:listingCoverImage(row.coverImage,images)||LISTING_IMAGE_PLACEHOLDER,images,demo:false});
 }
 return result;
}
export async function listRelatedStoreOffers(store:VirtualStoreRecord,listing:StoreListingRecord){
 const same=await listPublicStorefrontListings(store.id).catch(()=>[]);
 let items=relatedStoreItems(store,listing,same,[]);
 if(!store.isDemo&&items.length<6&&listing.category){
  const others=await listStorePromoCatalog({category:listing.category,sort:"recent",limit:24}).then(result=>result.items).catch(()=>[]);
  items=relatedStoreItems(store,listing,same,others);
 }
 if(!store.isDemo&&items.length<6&&listing.category){
  const regular=await getHomeListings({regularLimit:80,storeLimit:1}).catch(()=>[]);
  items=addRegularRelated(items,listing,regular);
 }
 return items;
}
