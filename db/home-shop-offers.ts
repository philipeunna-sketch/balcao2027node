import {storeCurrentSql} from "./stores";
import {listingCoverImage,LISTING_IMAGE_PLACEHOLDER} from "../lib/listing-images";
type Row={id:string;storeId:string;title:string;coverImage:string;storeSlug:string;storeName:string;isDemo:number};
export type HomeShopOffer={id:string;title:string;merchant:string;imageUrl:string;href:string;external:false;affiliate:false;isDemo:boolean;partnerKey:null;highlightUntil:null;countdownEnabled:false;publishMode:"store"};
export async function listHomeShopOffers():Promise<HomeShopOffer[]>{
 const {env}=await import("cloudflare:workers");
 const rows=await env.DB.prepare(`SELECT l.id,l.store_id AS storeId,l.title,l.cover_image AS coverImage,s.slug AS storeSlug,s.name AS storeName,s.is_demo AS isDemo FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE l.status='active' AND ${storeCurrentSql('s.')} ORDER BY RANDOM() LIMIT 24`).all<Row>();
 // Only when no real shop products exist, display explicitly labeled preview items from the two model shops. They are never presented as purchasable offers.
 const candidates=rows.results.length?rows.results:(await env.DB.prepare(`SELECT l.id,l.store_id AS storeId,l.title,l.cover_image AS coverImage,s.slug AS storeSlug,s.name AS storeName,s.is_demo AS isDemo FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE l.status='active' AND l.source='demo' AND s.is_demo=1 AND s.active=1 AND s.access_enabled=1 AND s.id IN ('demo-balcao-technology','demo-balcao-vehicles') ORDER BY RANDOM() LIMIT 16`).all<Row>()).results;
 return candidates.map(row=>({id:`store:${row.storeId}:${row.id}`,title:row.title,merchant:row.storeName,imageUrl:listingCoverImage(row.coverImage,[])||LISTING_IMAGE_PLACEHOLDER,href:`/shop/${encodeURIComponent(row.storeSlug)}#estoque`,external:false,affiliate:false,isDemo:Boolean(row.isDemo),partnerKey:null,highlightUntil:null,countdownEnabled:false,publishMode:'store'}));
}
