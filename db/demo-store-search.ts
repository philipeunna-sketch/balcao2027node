import {demoStoreItemImage,demoStoreItemPath} from "../lib/demo-store-item";
import {listingSearchTerms,normalizeListingSearch} from "../lib/public-listing-search";

export type DemoStoreSearchMatch={id:string;title:string;url:string;image:string;merchant:string;createdAt:string};
type Row={id:string;storeId:string;slug?:string|null;title:string;source:string;status:string;coverImage:string;imagesJson:string;createdAt:string;shopId:string;shopSlug:string;shopName:string;isDemo:number;active:number;accessEnabled:number};
export function matchDemoStoreRows(rows:Row[],query:string):DemoStoreSearchMatch[]{
 const terms=listingSearchTerms(query);
 if(!terms.length)return [];
 return rows.flatMap(row=>{
  const url=demoStoreItemPath({id:row.shopId,slug:row.shopSlug,isDemo:Boolean(row.isDemo),active:Boolean(row.active),accessEnabled:Boolean(row.accessEnabled)},row);
  if(!url||!terms.every(term=>normalizeListingSearch(row.title+" "+row.shopName).includes(term)))return [];
  return [{id:"demo-store:"+row.shopId+":"+row.id,title:row.title,url,image:demoStoreItemImage(row),merchant:row.shopName,createdAt:row.createdAt}];
 });
}
export async function searchDemoStoreMatches(query:string){
 const {env}=await import("cloudflare:workers");
 const rows=await env.DB.prepare(`SELECT l.id,l.store_id AS storeId,l.slug,l.title,l.source,l.status,l.cover_image AS coverImage,l.images_json AS imagesJson,l.created_at AS createdAt,
  s.id AS shopId,s.slug AS shopSlug,s.name AS shopName,s.is_demo AS isDemo,s.active AS active,s.access_enabled AS accessEnabled
  FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id
  WHERE l.status='active' AND s.is_demo=1 AND s.active=1 AND s.access_enabled=1 ORDER BY l.created_at DESC LIMIT 3000`).all<Row>();
 return matchDemoStoreRows(rows.results,query);
}
