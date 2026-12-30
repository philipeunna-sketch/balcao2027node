import { ensureAnalyticsTables } from "./analytics";
import { ensureContactChatTables } from "./contact-chat";
import { ensureStoreTables } from "./stores";

export async function ensureStoreMetricTables(){
  const {env}=await import("cloudflare:workers");
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS portal_store_outbound_events (id TEXT PRIMARY KEY, listing_key TEXT NOT NULL, event_type TEXT NOT NULL, occurred_at TEXT NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS store_outbound_listing_idx ON portal_store_outbound_events(listing_key,occurred_at)"),
  ]);
}
export async function listRetailerMetrics(storeId:string,userId:number){
  const {env}=await import("cloudflare:workers");
  await Promise.all([ensureAnalyticsTables(),ensureContactChatTables(),ensureStoreTables(),ensureStoreMetricTables()]);
  return (await env.DB.prepare(`SELECT l.id,l.title,l.slug,
    (SELECT count(*) FROM portal_analytics_pageviews p WHERE p.listing_id='store:'||l.store_id||':'||l.id) AS pageviews,
    (SELECT count(DISTINCT p.session_id) FROM portal_analytics_pageviews p WHERE p.listing_id='store:'||l.store_id||':'||l.id) AS sessions,
    (SELECT count(*) FROM portal_listing_proposals p WHERE p.listing_id='store:'||l.store_id||':'||l.id AND p.owner_user_id=s.user_id) AS proposals,
    (SELECT count(*) FROM portal_store_outbound_events e WHERE e.listing_key='store:'||l.store_id||':'||l.id AND e.event_type='purchase_click') AS clicks,
    (SELECT count(*) FROM portal_store_outbound_events e WHERE e.listing_key='store:'||l.store_id||':'||l.id AND e.event_type='whatsapp_click') AS whatsapp
    FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.id=? AND s.user_id=? ORDER BY l.created_at DESC`)
    .bind(storeId,userId).all<{id:string;title:string;slug:string|null;pageviews:number;sessions:number;proposals:number;clicks:number;whatsapp:number}>()).results;
}
