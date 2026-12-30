import {getPublicOrDemoStoreBySlug,getPublicStorefrontListingBySegment,listPublicStorefrontListings} from "./stores";
import {demoStoreItemPath} from "../lib/demo-store-item";
import {storeItemSlug,storeListingPath} from "../lib/listing-url";

export async function resolvePublicStoreDetail(storeSlug:string,segment:string,legacy=false){
 if(!/^[a-z0-9][a-z0-9_-]{0,159}$/i.test(storeSlug)||!/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(segment))return null;
 const store=await getPublicOrDemoStoreBySlug(storeSlug);
 if(!store||!store.active||!store.accessEnabled||store.slug!==storeSlug)return null;
 let listing=await getPublicStorefrontListingBySegment(store.id,segment,legacy);
 // The oldest demonstration imports may not have a registered slug yet.
 // Resolve a title fallback only when unique within that accessible store.
 if(!listing){
  const matches=(await listPublicStorefrontListings(store.id)).filter(item=>(legacy&&item.id===segment)||storeItemSlug(item)===segment);
  if(matches.length!==1)return null;
  listing=matches[0];
 }
 if(listing.storeId!==store.id||listing.status!=="active")return null;
 const path=store.isDemo?demoStoreItemPath(store,listing):storeListingPath(store.slug,storeItemSlug(listing));
 return path?{store,listing,path}:null;
}
