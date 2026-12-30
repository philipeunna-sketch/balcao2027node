import { legacyListingIdFromSegment } from "../lib/listing-url";
import { storeCurrentSql } from "./stores";

export const listingClickEventId=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function normalizeListingClickEvent(value:unknown){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const {listingId,eventId,consent}=value as Record<string,unknown>;
 if(consent!==true||typeof listingId!=="string"||!(/^[a-z0-9_:-]{1,300}$/i.test(listingId))||!listingClickEventId(eventId))return null;
 return {listingId,eventId:eventId.toLowerCase()};
}
export async function ensureListingClickTables(){
 const {env}=await import("cloudflare:workers");await env.DB.batch([
  env.DB.prepare("CREATE TABLE IF NOT EXISTS portal_listing_click_events (event_id TEXT PRIMARY KEY NOT NULL,listing_id TEXT NOT NULL,occurred_at TEXT NOT NULL)"),
  env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_listing_click_listing_idx ON portal_listing_click_events(listing_id,occurred_at)")
 ]);return env.DB;
}

// Card opens are independent of detail views, contact button clicks and video player interactions.
// Match the public ordinary catalog's active status. Imported active ads can
// legitimately retain old dates; a click into a video ad is not a play event.
const regularPublic=`l.status='active' AND u.status='active'`;
const storePublic=`l.status='active' AND ${storeCurrentSql("s.")} AND u.status='active'`;
type Lookup={id:string;eligible:number};
export async function resolvePublicClickListing(db:D1Database,input:string):Promise<string|null>{
 const verify=async(key:string):Promise<string|null>=>{
  if(key.startsWith("store:")){
   const match=key.match(/^store:([^:]+):(.+)$/);if(!match)return null;
   const row=await db.prepare(`SELECT l.id FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id WHERE s.id=? AND l.id=? AND ${storePublic} LIMIT 1`).bind(match[1],match[2]).first<{id:string}>();
   return row?`store:${match[1]}:${row.id}`:null;
  }
  if(key.startsWith("listing:"))key=key.slice(8);
  const row=await db.prepare(`SELECT l.id,CASE WHEN ${regularPublic} THEN 1 ELSE 0 END AS eligible FROM portal_listings l JOIN portal_users u ON u.id=l.user_id WHERE l.id=? LIMIT 1`).bind(key).first<Lookup>();
  return row?.eligible?row.id:null;
 };
 if(input.startsWith("store:")||input.startsWith("listing:"))return verify(input);
 // Exact storage ID wins over slugs; do not remap an inactive ID to someone else's ad.
 const exact=await db.prepare(`SELECT l.id,CASE WHEN ${regularPublic} THEN 1 ELSE 0 END AS eligible FROM portal_listings l JOIN portal_users u ON u.id=l.user_id WHERE l.id=? LIMIT 1`).bind(input).first<Lookup>();
 if(exact)return exact.eligible?exact.id:null;
 const slug=await db.prepare(`SELECT source_key AS key FROM portal_listing_slugs WHERE slug=? UNION ALL SELECT source_key AS key FROM portal_listing_slug_history WHERE slug=? LIMIT 1`).bind(input,input).first<{key:string}>();
 if(slug)return slug.key.startsWith("listing:")||slug.key.startsWith("store:")?verify(slug.key):null;
 const current=await db.prepare("SELECT id FROM portal_listings WHERE slug=? LIMIT 1").bind(input).first<{id:string}>();
 if(current)return verify(`listing:${current.id}`);
 const legacy=legacyListingIdFromSegment(input);return legacy!==input?verify(`listing:${legacy}`):null;
}
export async function recordListingCardClick(input:{listingId:string;eventId:string}){
 const {env}=await import("cloudflare:workers");const db=env.DB;
 const canonical=await resolvePublicClickListing(db,input.listingId);if(!canonical)return false;
 const now=new Date().toISOString();
 // Guard again in the insert so a concurrently unpublished/demoted listing cannot get a fresh count.
 const insert=async()=>{if(canonical.startsWith("store:")){
  const [,storeId,...parts]=canonical.split(":"),id=parts.join(":");
  await db.prepare(`INSERT OR IGNORE INTO portal_listing_click_events(event_id,listing_id,occurred_at) SELECT ?,'store:'||s.id||':'||l.id,? FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id WHERE s.id=? AND l.id=? AND ${storePublic}`).bind(input.eventId,now,storeId,id).run();
 }else{
  await db.prepare(`INSERT OR IGNORE INTO portal_listing_click_events(event_id,listing_id,occurred_at) SELECT ?,l.id,? FROM portal_listings l JOIN portal_users u ON u.id=l.user_id WHERE l.id=? AND ${regularPublic}`).bind(input.eventId,now,canonical).run();
 }};
 try{await insert();}catch(error){if(!/no such table[^\n]*portal_listing_click_events/i.test(String(error)))throw error;await ensureListingClickTables();await insert();}
 return true;
}

export type ListingPageviewTotals={listingId:string;pageViews:number;sessions:number};
export type ListingCardClickTotals={listingId:string;cardClicks:number};

/** Aggregate only IDs on the current page, including genuine old slug URLs.
 * UNION, not UNION ALL, deduplicates a view found by stable ID and URL alias.
 * Distinct sessions are counted once across old/current URLs for the same ad. */
export function listingPageviewTotalsSql(size:number){
 if(!Number.isSafeInteger(size)||size<1||size>50)throw new Error("INVALID_LISTING_PAGE_SIZE");
 const ids=Array(size).fill("?").join(",");
 return `WITH requested AS (SELECT id,slug FROM portal_listings WHERE id IN (${ids})), routes AS (
  SELECT id AS listingId,'/anuncio/'||slug AS path FROM requested WHERE COALESCE(slug,'')<>''
  UNION SELECT r.id,'/anuncio/'||s.slug FROM requested r JOIN portal_listing_slugs s ON s.source_key='listing:'||r.id
  UNION SELECT r.id,'/anuncio/'||h.slug FROM requested r JOIN portal_listing_slug_history h ON h.source_key='listing:'||r.id
  UNION SELECT id,'/anuncio/'||id FROM requested
 ), matched AS (
  SELECT r.id AS listingId,p.id AS eventId,p.session_id AS sessionId FROM requested r JOIN portal_analytics_pageviews p ON p.listing_id=r.id
  UNION SELECT r.id,p.id,p.session_id FROM requested r JOIN portal_analytics_pageviews p ON p.listing_id='listing:'||r.id
  UNION SELECT route.listingId,p.id,p.session_id FROM routes route JOIN portal_analytics_pageviews p ON p.path=route.path
    WHERE p.listing_id IS NULL OR p.listing_id='' OR (p.listing_id NOT LIKE 'store:%' AND p.listing_id NOT LIKE 'video:%' AND NOT EXISTS(SELECT 1 FROM portal_listings existing WHERE existing.id=p.listing_id OR 'listing:'||existing.id=p.listing_id))
 ) SELECT listingId,COUNT(*) AS pageViews,COUNT(DISTINCT sessionId) AS sessions FROM matched GROUP BY listingId`;
}
export async function getListingMetricTotals(ids:string[]){
 const {env}=await import("cloudflare:workers");const db=env.DB;
 if(!ids.length)return {pageviews:new Map<string,ListingPageviewTotals>(),cardClicks:new Map<string,ListingCardClickTotals>()};
 const placeholders=ids.map(()=>"?").join(",");
 const [pageviews,cardClicks]=await Promise.all([
  db.prepare(listingPageviewTotalsSql(ids.length)).bind(...ids).all<ListingPageviewTotals>().then(r=>new Map(r.results.map(x=>[x.listingId,x]))).catch(()=>null),
  // A missing/unavailable table is unmeasured, not a fabricated zero.
  db.prepare(`SELECT listing_id AS listingId,COUNT(*) AS cardClicks FROM portal_listing_click_events WHERE listing_id IN (${placeholders}) GROUP BY listing_id`).bind(...ids).all<ListingCardClickTotals>().then(r=>new Map(r.results.map(x=>[x.listingId,x]))).catch(()=>null),
 ]);
 return {pageviews,cardClicks};
}
