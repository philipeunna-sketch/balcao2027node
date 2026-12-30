import {ensureStoreTables,listVirtualStoresForAdmin,storeCurrentSql,virtualStorePlans} from "./stores";
import {ensureInvoiceTables,type InvoiceRecord} from "./invoices";
import {listStoreRenewals,resolveAdminStoreFinanceIdentity,storeEntitlementSql} from "./store-subscriptions";

export type AdminStoreMetrics={sessions:number|null;pageviews:number|null};
export type AdminStoreCounts={registered:number;active:number;pending:number;paymentPending:number};
const missing=():AdminStoreMetrics=>({sessions:null,pageviews:null});
export async function collectAdminStoreMetrics(storeIds?:string[]){
 const {env}=await import("cloudflare:workers");
 // A navigation ID is matched at most once to a store. Sessions are counted
 // across the storefront and all its products, never summed from individual cards.
 const map=new Map<string,AdminStoreMetrics>();
 if(storeIds&&storeIds.length===0)return map;
 const chunkSize=60;
 const targets=storeIds?[...new Set(storeIds)]:null;
 const chunks=targets?Array.from({length:Math.ceil(targets.length/chunkSize)},(_,i)=>targets.slice(i*chunkSize,(i+1)*chunkSize)):[null];
 for(const ids of chunks){
  try{
   const result=await env.DB.prepare(`WITH targets AS(
    SELECT id,slug FROM portal_virtual_stores WHERE is_demo=0${ids?" AND id IN ("+ids.map(()=>"?").join(",")+")":""}
   ), stable AS(
    SELECT p.id AS eventId,t.id AS storeId,p.session_id AS sessionId
    FROM portal_analytics_pageviews p JOIN targets t
    ON p.listing_id LIKE 'store:%' AND substr(p.listing_id,7,instr(substr(p.listing_id,7),':')-1)=t.id
   ), paths AS(
    SELECT p.id AS eventId,p.session_id AS sessionId,p.listing_id AS listingId,
    rtrim(substr(substr(p.path,1,instr(p.path||'?','?')-1),1,instr(substr(p.path,1,instr(p.path||'?','?')-1)||'#','#')-1),'/') AS path
    FROM portal_analytics_pageviews p
    WHERE (p.path>='/shop/' AND p.path<'/shop0') OR (p.path>='/loja/' AND p.path<'/loja0') OR (p.path>='/anuncio/' AND p.path<'/anuncio0')
   ), aliases AS(
    SELECT l.store_id AS storeId,l.slug FROM portal_store_listings l JOIN targets t ON t.id=l.store_id WHERE l.slug IS NOT NULL AND l.slug<>''
    UNION SELECT l.store_id,s.slug FROM portal_store_listings l JOIN targets t ON t.id=l.store_id JOIN portal_listing_slugs s ON s.source_key='store:'||l.store_id||':'||l.id
    UNION SELECT l.store_id,h.slug FROM portal_store_listings l JOIN targets t ON t.id=l.store_id JOIN portal_listing_slug_history h ON h.source_key='store:'||l.store_id||':'||l.id
   ), eligiblePath AS(
    SELECT p.* FROM paths p WHERE COALESCE(p.listingId,'') NOT LIKE 'store:%:%'
      AND NOT EXISTS(SELECT 1 FROM portal_listings l WHERE l.id=p.listingId)
   ), storefront AS(
    SELECT p.eventId,t.id AS storeId,p.sessionId FROM eligiblePath p JOIN targets t ON p.path IN ('/shop/'||t.slug,'/loja/'||t.slug)
    UNION SELECT p.eventId,t.id AS storeId,p.sessionId FROM eligiblePath p JOIN targets t JOIN portal_store_listings l ON l.store_id=t.id
      AND p.path IN ('/shop/'||t.slug||'/anuncio/'||l.id,'/loja/'||t.slug||'/anuncio/'||l.id)
    UNION SELECT p.eventId,a.storeId,p.sessionId FROM eligiblePath p JOIN aliases a ON p.path='/anuncio/'||a.slug
    UNION SELECT p.eventId,a.storeId,p.sessionId FROM eligiblePath p JOIN aliases a JOIN targets t ON t.id=a.storeId AND p.path='/shop/'||t.slug||'/'||a.slug
   ), events AS(SELECT * FROM stable UNION SELECT * FROM storefront)
   SELECT t.id,COUNT(DISTINCT e.eventId) AS pageviews,COUNT(DISTINCT e.sessionId) AS sessions FROM targets t LEFT JOIN events e ON e.storeId=t.id GROUP BY t.id`).bind(...(ids||[])).all<{id:string;sessions:number;pageviews:number}>();
   for(const row of result.results)map.set(row.id,{sessions:Number(row.sessions||0),pageviews:Number(row.pageviews||0)});
  }catch{if(ids)for(const id of ids)map.set(id,missing());}
 }
 return map;
}
export async function getAdminStoreCounts():Promise<AdminStoreCounts>{
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const current=storeCurrentSql("s.");
 const row=await env.DB.prepare(`SELECT COUNT(*) AS registered,
  COALESCE(SUM(CASE WHEN ${current} THEN 1 ELSE 0 END),0) AS active,
  COALESCE(SUM(CASE WHEN NOT(${current}) AND EXISTS(SELECT 1 FROM portal_store_renewal_requests r WHERE r.store_id=s.id AND r.user_id=s.user_id AND r.status IN ('pending','creating') AND r.requested_plan_code IN ('store-pro','store-unlimited')) THEN 1 ELSE 0 END),0) AS pending,
  COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM portal_store_renewal_requests r WHERE r.store_id=s.id AND r.user_id=s.user_id AND r.status IN ('pending','creating') AND r.requested_plan_code IN ('store-pro','store-unlimited')) THEN 1 ELSE 0 END),0) AS paymentPending
 FROM portal_virtual_stores s WHERE s.is_demo=0`).first<AdminStoreCounts>();
 return {registered:Number(row?.registered||0),active:Number(row?.active||0),pending:Number(row?.pending||0),paymentPending:Number(row?.paymentPending||0)};
}
async function entitledStoreIds(){
 const {env}=await import("cloudflare:workers");
 const rows=(await env.DB.prepare("SELECT s.id FROM portal_virtual_stores s JOIN portal_users u ON u.id=s.user_id WHERE s.is_demo=0 AND u.status='active' AND COALESCE(u.is_admin,0)=0 AND "+storeEntitlementSql("s.")).all<{id:string}>()).results;
 return new Set(rows.map(row=>row.id));
}
export async function listAdminStoresWithMetrics(){
 const stores=await listVirtualStoresForAdmin();
 const counts=await getAdminStoreCounts();const [metrics,entitled]=await Promise.all([collectAdminStoreMetrics(stores.filter(s=>!s.isDemo).map(s=>s.id)),entitledStoreIds()]);
 return {stores:stores.map(s=>({...s,...(metrics.get(s.id)||missing()),entitlementCurrent:entitled.has(s.id),canReactivate:entitled.has(s.id)&&!s.planCurrent})),counts,plans:Object.values(virtualStorePlans)};
}
async function listActualStoreInvoices(storeId:string,userId:number):Promise<InvoiceRecord[]>{
 const {env}=await import("cloudflare:workers");await ensureInvoiceTables();
 const rows=(await env.DB.prepare(`SELECT i.id,i.user_id AS userId,i.listing_id AS listingId,i.invoice_number AS invoiceNumber,i.listing_title AS listingTitle,i.description,i.amount_cents AS amountCents,i.amount_defined AS amountDefined,i.contract_type AS contractType,i.starts_at AS startsAt,i.ends_at AS endsAt,i.status,i.payment_method AS paymentMethod,i.issued_at AS issuedAt,i.updated_at AS updatedAt
 FROM portal_invoices i JOIN portal_store_renewal_requests r ON i.listing_id='store-renewal:'||r.id AND i.user_id=r.user_id
 WHERE r.store_id=? AND r.user_id=? AND i.contract_type='store' ORDER BY i.issued_at DESC,i.id DESC`).bind(storeId,userId).all<InvoiceRecord>()).results;
 return rows.map(row=>({...row,amountDefined:Boolean(row.amountDefined)}));
}
export async function getAdminStoreFinance(selector:{storeId?:string;userId?:number}){
 const identity=await resolveAdminStoreFinanceIdentity(selector),store=identity.store;
 const counts=await getAdminStoreCounts();
 if(!store)return {store:null,plan:null,renewals:[],invoices:[],metrics:missing(),counts};
 const renewals=await listStoreRenewals(store.id,store.userId);const invoices=await listActualStoreInvoices(store.id,store.userId);const [metrics,entitled]=await Promise.all([collectAdminStoreMetrics([store.id]),entitledStoreIds()]);
 return {store:{...store,entitlementCurrent:entitled.has(store.id),canReactivate:entitled.has(store.id)&&!store.planCurrent},plan:virtualStorePlans[store.planCode],renewals,invoices,metrics:metrics.get(store.id)||missing(),counts};
}
