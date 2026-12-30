export type InvoiceContractType = "free" | "featured" | "super_featured" | "video" | "banner" | "store";
export type InvoiceRecord = {
  id: string;
  userId: number;
  listingId: string;
  invoiceNumber: string;
  listingTitle: string;
  description: string;
  amountCents: number;
  amountDefined: boolean;
  contractType: InvoiceContractType;
  startsAt: string | null;
  endsAt: string | null;
  status: "pending" | "paid" | "failed" | "cancelled";
  paymentMethod: string | null;
  issuedAt: string;
  updatedAt: string;
};

export async function ensureInvoiceTables() {
  const { env } = await import("cloudflare:workers");
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_invoices (
      id TEXT PRIMARY KEY NOT NULL,
      user_id INTEGER NOT NULL,
      listing_id TEXT NOT NULL UNIQUE,
      invoice_number TEXT NOT NULL UNIQUE,
      listing_title TEXT NOT NULL,
      description TEXT NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      payment_method TEXT,
      issued_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      contract_type TEXT, starts_at TEXT, ends_at TEXT, amount_defined INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_invoices_user_id_idx ON portal_invoices (user_id, issued_at)"),
  ]);
  const columns = new Set((await env.DB.prepare("PRAGMA table_info(portal_invoices)").all<{name:string}>()).results.map(c=>c.name));
  for(const [name,type] of [["contract_type","TEXT"],["starts_at","TEXT"],["ends_at","TEXT"],["amount_defined","INTEGER"]] as const){
    if(columns.has(name))continue;
    try{await env.DB.prepare(`ALTER TABLE portal_invoices ADD COLUMN ${name} ${type}`).run();}
    catch(error){if(!/duplicate column name/i.test(String(error)))throw error;}
  }
}

const selectColumns = `id, user_id AS userId, listing_id AS listingId, invoice_number AS invoiceNumber,
    listing_title AS listingTitle, description, amount_cents AS amountCents, status,
    payment_method AS paymentMethod, issued_at AS issuedAt, updated_at AS updatedAt,
    COALESCE(contract_type,'free') contractType, starts_at AS startsAt, ends_at AS endsAt,
    COALESCE(amount_defined,0) amountDefined`;
type RawInvoice=Omit<InvoiceRecord,"amountDefined">&{amountDefined:number};
function invoiceRecord(row:RawInvoice):InvoiceRecord {
 return {...row,amountDefined:Boolean(row.amountDefined),status:!row.amountDefined&&row.status==="paid"?"pending":row.status};
}

function invoiceDescription(publicationType: string, planLabel?: string | null) {
  if (publicationType === "free") return "Anúncio grátis - validade de 30 dias";
  if (publicationType === "video") return "Vídeo anúncio";
  if (publicationType === "store") return planLabel || "Mensalidade da loja virtual";
  if (publicationType === "banner") return planLabel || "Banner publicitário";
  return planLabel || (publicationType === "super_featured" ? "Super destaque" : "Anúncio destacado");
}
function contractType(type:string):InvoiceContractType{
 return ["featured","super_featured","video","banner","store"].includes(type)?type as InvoiceContractType:"free";
}
function validDate(value?:string|null){return value&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;}

type InvoiceInput = {
  userId: number;
  listingId: string;
  listingTitle: string;
  publicationType: string;
  planLabel?: string | null;
  amountCents: number | null;
  paymentMethod?: string | null;
  status: InvoiceRecord["status"];
  issuedAt?: string;
  startsAt?: string | null;
  endsAt?: string | null;
};
export async function createListingInvoice(input: InvoiceInput) {
  const { env } = await import("cloudflare:workers");
  await ensureInvoiceTables();
  const type=contractType(input.publicationType);
  const now = validDate(input.issuedAt)||new Date().toISOString();
  const starts=validDate(input.startsAt)||(type==="free"?now:null);
  const ends=validDate(input.endsAt)||(type==="free"&&starts?new Date(Date.parse(starts)+30*86400000).toISOString():null);
  const amountDefined=type==="free"||input.amountCents!==null;
  if(amountDefined&&(!Number.isSafeInteger(input.amountCents??0)||Number(input.amountCents)<0))throw new Error("Valor da fatura inválido.");
  if(starts&&ends&&Date.parse(ends)<=Date.parse(starts))throw new Error("Período da fatura inválido.");
  const amount=type==="free"?0:input.amountCents??0;
  const invoiceStatus=type==="free"?"paid":amountDefined?input.status:"pending";
  const id = `inv-${input.listingId}`;
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input.listingId))),b=>b.toString(16).padStart(2,"0")).join("");
  const invoiceNumber = `BL-${hash.slice(0,16).toUpperCase()}`;
  await env.DB.prepare(`INSERT INTO portal_invoices (
    id, user_id, listing_id, invoice_number, listing_title, description, amount_cents,
    status, payment_method, issued_at, updated_at, contract_type, starts_at, ends_at, amount_defined
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(listing_id) DO UPDATE SET listing_title=excluded.listing_title,
    description=excluded.description,
    user_id=excluded.user_id,
    amount_cents=CASE WHEN excluded.amount_defined=1 OR portal_invoices.status<>'paid' OR portal_invoices.amount_defined IS NULL OR portal_invoices.amount_defined=0 THEN excluded.amount_cents ELSE portal_invoices.amount_cents END,
    amount_defined=CASE WHEN excluded.amount_defined=1 OR portal_invoices.status<>'paid' THEN excluded.amount_defined ELSE COALESCE(portal_invoices.amount_defined,0) END,
    status=CASE WHEN excluded.amount_defined=0 AND portal_invoices.status='paid' AND portal_invoices.amount_defined=1 THEN portal_invoices.status ELSE excluded.status END,
    payment_method=COALESCE(excluded.payment_method,portal_invoices.payment_method),
    updated_at=excluded.updated_at,contract_type=excluded.contract_type,
    starts_at=COALESCE(excluded.starts_at,portal_invoices.starts_at),ends_at=CASE WHEN excluded.contract_type IN ('banner','video','store') THEN excluded.ends_at ELSE COALESCE(excluded.ends_at,portal_invoices.ends_at) END`)
    .bind(id, input.userId, input.listingId, invoiceNumber, input.listingTitle,
      invoiceDescription(type, input.planLabel), amount, invoiceStatus, input.paymentMethod || null, now, now,
      type, starts,ends,amountDefined?1:0).run();
  return id;
}

async function backfillUserInvoices(userId: number) {
  const { env } = await import("cloudflare:workers");
  const now = new Date().toISOString();
  // Preserve existing invoice numbers, but issue an idempotent invoice for an
  // older listing that had never been recorded. Non-free unknown prices are
  // not represented as settled zero-value invoices.
  await env.DB.prepare(`INSERT OR IGNORE INTO portal_invoices (
    id, user_id, listing_id, invoice_number, listing_title, description, amount_cents,
    status, payment_method, issued_at, updated_at, contract_type, starts_at, ends_at, amount_defined
  ) SELECT 'inv-' || id, user_id, id, 'BL-' || UPPER(id), title,
    CASE WHEN publication_type='free' THEN 'Anúncio grátis - validade de 30 dias'
      WHEN publication_type='video' THEN 'Vídeo anúncio'
      WHEN publication_type='super_featured' THEN 'Super destaque' ELSE 'Anúncio destacado' END,
    CASE WHEN publication_type='free' THEN 0 ELSE COALESCE(payment_amount_cents, 0) END,
    CASE WHEN publication_type='free' OR (payment_status='paid' AND payment_amount_cents>0) THEN 'paid'
      WHEN payment_status IN ('failed','declined','expired') THEN 'failed' ELSE 'pending' END,
    payment_method, created_at, ?, CASE WHEN publication_type IN ('free','featured','super_featured','video') THEN publication_type ELSE 'free' END,
    created_at, COALESCE(expires_at,CASE WHEN publication_type='free' THEN strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'+30 days') END),
    CASE WHEN publication_type='free' OR payment_amount_cents>0 THEN 1 ELSE 0 END FROM portal_listings l WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM portal_invoices i WHERE i.user_id=l.user_id AND i.listing_id='video:'||l.id||':'||l.user_id)`)
    .bind(now, userId).run();
  await env.DB.prepare(`UPDATE portal_invoices SET
    contract_type=CASE WHEN EXISTS(SELECT 1 FROM portal_listings l WHERE l.id=portal_invoices.listing_id AND l.publication_type IN ('video','featured','super_featured')) THEN (SELECT l.publication_type FROM portal_listings l WHERE l.id=portal_invoices.listing_id) WHEN description LIKE 'Anúncio grátis%' THEN 'free' WHEN description LIKE 'Vídeo%' THEN 'video' ELSE 'featured' END,
    starts_at=COALESCE(starts_at,issued_at),
    ends_at=COALESCE(ends_at,(SELECT expires_at FROM portal_listings l WHERE l.id=portal_invoices.listing_id),CASE WHEN description LIKE 'Anúncio grátis%' THEN strftime('%Y-%m-%dT%H:%M:%fZ',issued_at,'+30 days') END),
    amount_defined=CASE WHEN description LIKE 'Anúncio grátis%' OR amount_cents>0 THEN 1 ELSE 0 END,
    description=CASE WHEN EXISTS(SELECT 1 FROM portal_listings l WHERE l.id=portal_invoices.listing_id AND l.publication_type='video') THEN 'Vídeo anúncio' ELSE description END
    WHERE user_id=? AND contract_type IS NULL`).bind(userId).run();
  // Paid featured placements may have their actual end date set by the payment
  // provider later. The recorded payment is never changed by this reconciliation.
  await env.DB.prepare(`UPDATE portal_invoices SET ends_at=(SELECT l.expires_at FROM portal_listings l WHERE l.id=portal_invoices.listing_id)
    WHERE user_id=? AND contract_type IN ('featured','super_featured') AND status='paid' AND EXISTS(SELECT 1 FROM portal_listings l WHERE l.id=portal_invoices.listing_id AND l.expires_at IS NOT NULL AND l.payment_provider IS NOT NULL)`).bind(userId).run();
}

type BannerInvoiceRow={id:string;payload:string;start_at:string;end_at:string|null;created_at:string};
type BannerContract={id:string;name:string;pi:string;start:string;end:string|null;created:string;amount:number|null};
function parseBanner(row:BannerInvoiceRow):BannerContract{
 const payload=JSON.parse(row.payload);
 return {id:row.id,name:String(payload.campaignName||payload.name||"Banner"),pi:String(payload.pi||"").trim(),start:row.start_at,end:row.end_at,created:row.created_at,amount:typeof payload.contractValue==="number"&&Number.isFinite(payload.contractValue)&&payload.contractValue>=0?Math.round(payload.contractValue*100):null};
}
export async function syncBannerInvoices(userId:number){
 const {env}=await import("cloudflare:workers");
 if(!await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='portal_banners_pro'").first())return;
 const rows=(await env.DB.prepare("SELECT id,payload,start_at,end_at,created_at FROM portal_banners_pro WHERE deleted_at IS NULL AND json_valid(payload) AND (CASE WHEN json_type(payload,'$.billingUserId') IS NOT NULL THEN CAST(json_extract(payload,'$.billingUserId') AS INTEGER) ELSE CAST(json_extract(payload,'$.userId') AS INTEGER) END)=? ORDER BY created_at").bind(userId).all<BannerInvoiceRow>()).results;
 const groups=new Map<string,BannerContract[]>();
 for(const row of rows){const c=parseBanner(row);const key=c.pi?`banner-pi:${userId}:${c.pi}`:`banner:${c.id}`;groups.set(key,[...(groups.get(key)||[]),c]);}
 for(const [key,items] of groups){
  const first=items[0],values=[...new Set(items.map(c=>c.amount).filter(v=>v!==null))];
  const amount=values.length===1?values[0]:null;
  // One PI is a single contract rather than a separate charge per creative.
  const starts=items.map(c=>c.start).sort()[0],ends=items.some(c=>!c.end)?null:items.map(c=>c.end!).sort().at(-1)||null;
  const existing=await getContractInvoice(key);
  if(existing?.status==='paid')continue;
  if(existing&&existing.amountCents===(amount??0)&&existing.amountDefined===(amount!==null)&&existing.startsAt===validDate(starts)&&existing.endsAt===validDate(ends)&&existing.listingTitle===first.name)continue;
  await createListingInvoice({userId,listingId:key,listingTitle:first.name,publicationType:"banner",planLabel:first.pi?`Banner publicitário · PI ${first.pi}`:"Banner publicitário",amountCents:amount,status:"pending",startsAt:starts,endsAt:ends,issuedAt:first.created});
 }
}

export async function listUserInvoices(userId: number) {
  const { env } = await import("cloudflare:workers");
  await ensureInvoiceTables();
  await backfillUserInvoices(userId);
  await syncBannerInvoices(userId);
  return (await env.DB.prepare(`SELECT ${selectColumns} FROM portal_invoices WHERE user_id=? ORDER BY issued_at DESC`)
    .bind(userId).all<RawInvoice>()).results.map(invoiceRecord);
}

export async function getUserInvoice(id: string, userId: number) {
  const { env } = await import("cloudflare:workers");
  await ensureInvoiceTables();
  await backfillUserInvoices(userId);
  await syncBannerInvoices(userId);
  const row=await env.DB.prepare(`SELECT ${selectColumns} FROM portal_invoices WHERE user_id=? AND (id=? OR listing_id=?) LIMIT 1`)
    .bind(userId, id, id).first<RawInvoice>();
  return row?invoiceRecord(row):null;
}
export async function getContractInvoice(listingId:string){
 const {env}=await import("cloudflare:workers");await ensureInvoiceTables();
 const row=await env.DB.prepare(`SELECT ${selectColumns} FROM portal_invoices WHERE listing_id=? LIMIT 1`).bind(listingId).first<RawInvoice>();
 return row?invoiceRecord(row):null;
}
export async function updateInvoiceStatusByListing(listingId: string, status: InvoiceRecord["status"], paymentMethod?: string | null) {
  const { env } = await import("cloudflare:workers");
  await ensureInvoiceTables();
  await env.DB.prepare(`UPDATE portal_invoices SET status=?, payment_method=COALESCE(?,payment_method), updated_at=? WHERE listing_id=?`)
    .bind(status, paymentMethod || null, new Date().toISOString(), listingId).run();
}

export async function listVideoContractInvoices(){
 const {env}=await import("cloudflare:workers");await ensureInvoiceTables();
 return (await env.DB.prepare(`SELECT ${selectColumns} FROM portal_invoices WHERE contract_type='video'`).all<RawInvoice>()).results.map(invoiceRecord);
}
export async function saveVideoContractInvoice(video:{id:string;userId:number;title:string;createdAt:string},input:{contractAmountCents?:number|null;contractStartsAt?:string|null;contractEndsAt?:string|null;contractPaid?:boolean}){
 let key=video.id;let current=await getContractInvoice(key);
 if(current&&current.userId!==video.userId){key=`video:${video.id}:${video.userId}`;current=await getContractInvoice(key);}
 const amount=input.contractAmountCents!==undefined?input.contractAmountCents:current?.amountDefined?current.amountCents:null;
 const paid=input.contractPaid!==undefined?input.contractPaid:current?.status==="paid";
 await createListingInvoice({userId:video.userId,listingId:key,listingTitle:video.title,publicationType:"video",amountCents:amount,status:paid&&amount!==null?"paid":"pending",paymentMethod:paid&&amount!==null?"COMMERCIAL":null,startsAt:input.contractStartsAt||current?.startsAt||video.createdAt,endsAt:input.contractEndsAt===undefined?current?.endsAt:input.contractEndsAt,issuedAt:current?.issuedAt||video.createdAt});
}
