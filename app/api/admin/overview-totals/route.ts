import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {storeCurrentSql} from "../../../../db/stores";

export const dynamic="force-dynamic";

const ordinaryListing = "NOT (CASE WHEN json_valid(attributes_json) THEN COALESCE(json_extract(attributes_json,'$.videoUrl'),'')<>'' ELSE FALSE END)";
const advertiser = "COALESCE(is_admin,0)=0 AND lower(email) NOT IN ('importacao@balcao.com','importacao@balcao.com.br','importacao@palcao.com.br')";
const activeStore = "active=1 AND is_demo=0 AND (plan_started_at IS NULL OR plan_started_at<=?) AND (plan_ends_at IS NULL OR plan_ends_at>=?)";
// Free zero-value invoices are bookkeeping, not payments or commercial revenue.
// Legacy positive amounts are recognized unless explicitly marked undefined.
const commercialInvoice = "(COALESCE(contract_type,'') IN ('featured','super_featured','banner','video','store') OR (contract_type IS NULL AND amount_cents>0))";
const paidInvoice = `${commercialInvoice} AND status='paid' AND amount_cents>0 AND COALESCE(amount_defined,1)=1`;
const pendingInvoice = `${commercialInvoice} AND (status='pending' OR (status='paid' AND (amount_defined=0 OR amount_defined IS NULL AND amount_cents<=0)))`;
const paidPayment = "status='paid' AND amount_cents>0";

export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return NextResponse.json({error:"Não autorizado."},{status:401});
 const {env}=await import("cloudflare:workers");
 const now=new Date().toISOString();
 const day=86_400_000;
 const boundary=(days:number)=>new Date(Date.parse(now)-days*day).toISOString();
 const count=async(sql:string,...args:string[])=>Number((await env.DB.prepare(sql).bind(...args).first<{total:number}>())?.total||0);
 const optional=async<T>(read:()=>Promise<T>):Promise<T|null>=>{try{return await read();}catch{return null;}};

 try {
  // Both category totals and the headline are derived from this one grouped
  // snapshot so listings without a category (or with an unconfigured name)
  // cannot quietly disappear from the chart.
  const [categoryRows,activeStores,videos,banners,stores,pending,periods,promotions,invoiceStats,paymentStats,pendingStoreRenewals,listingPaymentsPending]=await Promise.all([
   env.DB.prepare(`WITH all_ads AS (
    SELECT category FROM portal_listings WHERE ${ordinaryListing}
    UNION ALL SELECT l.category FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.is_demo=0
   )
   SELECT CASE WHEN lower(trim(category))='autos' THEN 'Veículos' ELSE COALESCE(NULLIF(trim(category),''),'Sem categoria') END AS name, COUNT(*) AS count
   FROM all_ads GROUP BY CASE WHEN lower(trim(category))='autos' THEN 'Veículos' ELSE COALESCE(NULLIF(trim(category),''),'Sem categoria') END
   ORDER BY count DESC,name`).all<{name:string;count:number}>(),
   count(`SELECT COUNT(DISTINCT id) AS total FROM portal_virtual_stores WHERE (${storeCurrentSql()}) OR (is_demo=1 AND active=1 AND access_enabled=1)`),
   count("SELECT COUNT(*) AS total FROM portal_listings WHERE CASE WHEN json_valid(attributes_json) THEN COALESCE(json_extract(attributes_json,'$.videoUrl'),'')<>'' ELSE FALSE END"),
   count("SELECT COUNT(*) AS total FROM portal_banners_pro WHERE deleted_at IS NULL"),
   count("SELECT COUNT(*) AS total FROM portal_virtual_stores WHERE is_demo=0"),
   count("SELECT COUNT(*) AS total FROM portal_listings WHERE status='pending_review'"),
   env.DB.prepare(`WITH all_ads AS (
    SELECT created_at FROM portal_listings WHERE ${ordinaryListing}
    UNION ALL SELECT l.created_at FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.is_demo=0
   ), dated AS (SELECT datetime(created_at) AS created FROM all_ads)
   SELECT COUNT(CASE WHEN created>datetime(?) AND created<=datetime(?) THEN 1 END) AS current7,
    COUNT(CASE WHEN created>datetime(?) AND created<=datetime(?) THEN 1 END) AS previous7,
    COUNT(CASE WHEN created>datetime(?) AND created<=datetime(?) THEN 1 END) AS current30,
    COUNT(CASE WHEN created>datetime(?) AND created<=datetime(?) THEN 1 END) AS previous30,
    COUNT(CASE WHEN created>datetime(?) AND created<=datetime(?) THEN 1 END) AS current90,
    COUNT(CASE WHEN created>datetime(?) AND created<=datetime(?) THEN 1 END) AS previous90
    FROM dated`).bind(boundary(7),now,boundary(14),boundary(7),boundary(30),now,boundary(60),boundary(30),boundary(90),now,boundary(180),boundary(90)).first<{current7:number;previous7:number;current30:number;previous30:number;current90:number;previous90:number}>(),
   optional(()=>count("SELECT COUNT(*) AS total FROM portal_deals")),
   optional(()=>env.DB.prepare(`SELECT
     COUNT(CASE WHEN ${pendingInvoice} THEN 1 END) AS pending,
     COUNT(CASE WHEN ${paidInvoice} THEN 1 END) AS paid,
     COUNT(CASE WHEN ${paidInvoice} AND contract_type='banner' THEN 1 END) AS banners,
     COUNT(CASE WHEN ${paidInvoice} AND contract_type='video' THEN 1 END) AS videos,
     COUNT(CASE WHEN ${pendingInvoice} AND amount_cents>0 AND COALESCE(amount_defined,1)=1 AND contract_type='banner' THEN 1 END) AS pendingBanners,
     COUNT(CASE WHEN ${pendingInvoice} AND amount_cents>0 AND COALESCE(amount_defined,1)=1 AND contract_type='video' THEN 1 END) AS pendingVideos
     FROM portal_invoices`).first<{pending:number;paid:number;banners:number;videos:number;pendingBanners:number;pendingVideos:number}>()),
   optional(()=>env.DB.prepare(`SELECT
     COUNT(CASE WHEN status='pending' AND amount_cents>0 AND (expires_at IS NULL OR (datetime(expires_at)>datetime(?))) THEN 1 END) AS pending,
     COUNT(CASE WHEN ${paidPayment} THEN 1 END) AS paid,
     COALESCE(SUM(CASE WHEN ${paidPayment} AND datetime(paid_at)>datetime(?) AND datetime(paid_at)<=datetime(?) THEN amount_cents ELSE 0 END),0) AS revenue7,
     COALESCE(SUM(CASE WHEN ${paidPayment} AND datetime(paid_at)>datetime(?) AND datetime(paid_at)<=datetime(?) THEN amount_cents ELSE 0 END),0) AS revenue30,
     COALESCE(SUM(CASE WHEN ${paidPayment} AND datetime(paid_at)>datetime(?) AND datetime(paid_at)<=datetime(?) THEN amount_cents ELSE 0 END),0) AS revenue90
     FROM portal_payments`).bind(now,boundary(7),now,boundary(30),now,boundary(90),now).first<{pending:number;paid:number;revenue7:number;revenue30:number;revenue90:number}>()),
   optional(()=>count("SELECT COUNT(*) AS total FROM portal_store_renewal_requests WHERE status='pending'")),
   optional(()=>count(`SELECT COUNT(*) AS total FROM portal_listings WHERE ${ordinaryListing}
     AND status IN ('awaiting_payment','pending_review','active')
     AND COALESCE(payment_status,'') NOT IN ('paid','failed','declined','expired','cancelled')
     AND (status='awaiting_payment' OR (payment_status='pending' AND publication_type IN ('featured','super_featured') AND payment_amount_cents>0))`)),
  ]);
  const categories=categoryRows.results.map(row=>({name:row.name,count:Number(row.count)}));
  const listings=categories.reduce((total,row)=>total+row.count,0);
  // Count distinct user accounts, with active current store taking precedence
  // over a recorded positive payment or paid contract. A shop plan on an
  // expired/inactive store is not evidence of a current paid advertiser.
  const segmentRow=await optional(()=>env.DB.prepare(`WITH eligible AS (
   SELECT id FROM portal_users WHERE ${advertiser}
   ), paid_customers AS (
    SELECT user_id FROM portal_payments WHERE ${paidPayment}
    UNION SELECT user_id FROM portal_invoices WHERE ${paidInvoice}
   ), segments AS (
    SELECT CASE
     WHEN EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.user_id=u.id AND ${activeStore} AND COALESCE(s.is_demo,0)=0) THEN 'virtualStore'
     WHEN EXISTS(SELECT 1 FROM paid_customers p WHERE p.user_id=u.id) THEN 'paid'
     ELSE 'free' END AS segment FROM eligible u
   )
   SELECT COUNT(*) AS advertisers,COUNT(CASE WHEN segment='free' THEN 1 END) AS free,
    COUNT(CASE WHEN segment='paid' THEN 1 END) AS paid,
    COUNT(CASE WHEN segment='virtualStore' THEN 1 END) AS virtualStore FROM segments`)
   .bind(now,now).first<{advertisers:number;free:number;paid:number;virtualStore:number}>());
  const advertisers=segmentRow?.advertisers??await count(`SELECT COUNT(*) AS total FROM portal_users WHERE ${advertiser}`);
  const advertiserSegments=segmentRow?{free:Number(segmentRow.free),paid:Number(segmentRow.paid),virtualStore:Number(segmentRow.virtualStore)}:null;
  // Invoices do not persist an immutable paid_at. Use the timestamped
  // payment ledger for period revenue, and separately expose paid invoices
  // without a matching dated receipt. updated_at is not a payment date.
  const undated=await optional(()=>env.DB.prepare(`SELECT COUNT(*) AS total,COALESCE(SUM(i.amount_cents),0) AS cents FROM portal_invoices i
   WHERE ${paidInvoice} AND NOT EXISTS(
    SELECT 1 FROM portal_payments p WHERE p.user_id=i.user_id AND p.listing_id=i.listing_id AND p.status='paid' AND p.amount_cents>0 AND datetime(p.paid_at)<=datetime(?)
   )`).bind(now).first<{total:number;cents:number}>());

  return NextResponse.json({
   advertisers,listings,activeStores,videos,banners,stores,pending,promotions,categories,advertiserSegments,
   newListings:{"7d":{current:periods?.current7??0,previous:periods?.previous7??0},"30d":{current:periods?.current30??0,previous:periods?.previous30??0},"90d":{current:periods?.current90??0,previous:periods?.previous90??0}},
   finance:{
    pendingInvoices:invoiceStats?.pending??null,pendingPayments:paymentStats?.pending??null,
    paidInvoices:invoiceStats?.paid??null,paidPayments:paymentStats?.paid??null,
    paidBannerContracts:invoiceStats?.banners??null,paidVideoContracts:invoiceStats?.videos??null,
    pendingBannerContracts:invoiceStats?.pendingBanners??null,pendingVideoContracts:invoiceStats?.pendingVideos??null,pendingStoreContracts:null,listingPaymentsPending,
    pendingNewStores:null,pendingStoreRenewals,
    revenueCents:{"7d":paymentStats?.revenue7??null,"30d":paymentStats?.revenue30??null,"90d":paymentStats?.revenue90??null},
    undatedPaidInvoiceCents:undated?.cents??null,undatedPaidInvoices:undated?.total??null,
   }
  },{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Não foi possível carregar os totais."},{status:503});}
}
