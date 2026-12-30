export type UserHistoryEvent={id:string;type:string;detail:string;actor:string|null;createdAt:string;source:"recorded"|"derived"};

// Plain text only: remove control and direction-changing characters; React callers render text, never HTML.
export function cleanHistoryText(value:unknown,max=4000){return typeof value==="string"?value.normalize("NFC").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,max):"";}
export function validHistoryUserId(value:unknown):number|null{
 const text=typeof value==="number"?String(value):typeof value==="string"?value:"";
 if(!/^[1-9]\d{0,15}$/.test(text))return null;
 const n=Number(text);return Number.isSafeInteger(n)&&n>0?n:null;
}
export function adminHistoryActor(admin:{id:number;email:string}){return `Administrador #${admin.id} (${cleanHistoryText(admin.email,254)})`;}
export const validHistoryRequestId=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export async function ensureUserHistoryTable(){
 const {env}=await import("cloudflare:workers");
 await env.DB.batch([env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_user_history (id TEXT PRIMARY KEY NOT NULL,user_id INTEGER NOT NULL,event_type TEXT NOT NULL,detail TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL)`),env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_user_history_owner_created_idx ON portal_user_history(user_id,created_at,id)")]);
 return env.DB;
}
export async function recordUserHistoryEvent(input:{userId:number;type:string;detail:string;actor:string;requestId?:string}):Promise<UserHistoryEvent>{
 const userId=validHistoryUserId(input.userId),detail=cleanHistoryText(input.detail),actor=cleanHistoryText(input.actor,300);
 if(!userId||!detail||!actor||!/^[a-z][a-z0-9_]{0,63}$/.test(input.type)||input.requestId!==undefined&&(!validHistoryRequestId(input.requestId)||input.type!=="note"))throw new Error("INVALID_HISTORY_EVENT");
 const db=await ensureUserHistoryTable();
 const event:UserHistoryEvent={id:input.requestId?`note:${input.requestId.toLowerCase()}`:crypto.randomUUID(),type:input.type,detail,actor,createdAt:new Date().toISOString(),source:"recorded"};
 const result=await db.prepare(`INSERT OR IGNORE INTO portal_user_history(id,user_id,event_type,detail,actor,created_at) SELECT ?,id,?,?,?,? FROM portal_users WHERE id=?`).bind(event.id,event.type,event.detail,event.actor,event.createdAt,userId).run();
 if(!result.meta.changes){
  if(input.requestId){
   const previous=await db.prepare("SELECT id,event_type AS type,detail,actor,created_at AS createdAt,'recorded' AS source FROM portal_user_history WHERE id=? AND user_id=?").bind(event.id,userId).first<UserHistoryEvent>();
   if(previous&&previous.type===event.type&&previous.detail===event.detail&&previous.actor===event.actor)return previous;
   if(await db.prepare("SELECT id FROM portal_users WHERE id=?").bind(userId).first())throw new Error("HISTORY_REQUEST_CONFLICT");
  }
  throw new Error("USER_NOT_FOUND");
 }
 return event;
}

// Derived entries use the actual stored dates and current metadata only. They are not an invented audit trail.
export const USER_HISTORY_CTE=`WITH owner AS (SELECT id,created_at,updated_at FROM portal_users WHERE id=?), events AS (
 SELECT h.id,h.event_type AS type,h.detail,h.actor,h.created_at AS createdAt,'recorded' AS source FROM portal_user_history h JOIN owner u ON u.id=h.user_id
 UNION ALL SELECT 'account-created:'||u.id,'account_created','Cadastro da conta registrado.',NULL,u.created_at,'derived' FROM owner u
 UNION ALL SELECT 'account-update:'||u.id,'account_updated','Última atualização do registro da conta; campos alterados não registrados.',NULL,u.updated_at,'derived' FROM owner u WHERE u.updated_at<>u.created_at
 UNION ALL SELECT 'listing-created:'||l.id,'listing_created','Anúncio cadastrado; título atual: '||substr(l.title,1,240),NULL,l.created_at,'derived' FROM portal_listings l JOIN owner u ON u.id=l.user_id
 UNION ALL SELECT 'listing-update:'||l.id,'listing_updated','Última atualização do anúncio; título atual: '||substr(l.title,1,240),NULL,l.updated_at,'derived' FROM portal_listings l JOIN owner u ON u.id=l.user_id WHERE l.updated_at<>l.created_at
 UNION ALL SELECT 'store-created:'||s.id,'store_created','Loja cadastrada; nome atual: '||substr(s.name,1,240),NULL,s.created_at,'derived' FROM portal_virtual_stores s JOIN owner u ON u.id=s.user_id WHERE s.is_demo=0
 UNION ALL SELECT 'store-update:'||s.id,'store_updated','Última atualização da loja; nome atual: '||substr(s.name,1,240),NULL,s.updated_at,'derived' FROM portal_virtual_stores s JOIN owner u ON u.id=s.user_id WHERE s.is_demo=0 AND s.updated_at<>s.created_at
 UNION ALL SELECT 'store-listing-created:'||s.id||':'||l.id,'listing_created','Anúncio da loja cadastrado; título atual: '||substr(l.title,1,240),NULL,l.created_at,'derived' FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN owner u ON u.id=s.user_id WHERE s.is_demo=0
 UNION ALL SELECT 'store-listing-update:'||s.id||':'||l.id,'listing_updated','Última atualização de anúncio da loja; título atual: '||substr(l.title,1,240),NULL,l.updated_at,'derived' FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN owner u ON u.id=s.user_id WHERE s.is_demo=0 AND l.updated_at<>l.created_at
 UNION ALL SELECT 'invoice-issued:'||i.id,'invoice_issued','Fatura emitida: '||substr(i.invoice_number,1,80)||' — '||substr(i.listing_title,1,240),NULL,i.issued_at,'derived' FROM portal_invoices i JOIN owner u ON u.id=i.user_id
 UNION ALL SELECT 'invoice-update:'||i.id,'invoice_updated','Última atualização da fatura: '||substr(i.invoice_number,1,80)||'. Situação atual: '||i.status,NULL,i.updated_at,'derived' FROM portal_invoices i JOIN owner u ON u.id=i.user_id WHERE i.updated_at<>i.issued_at
 UNION ALL SELECT 'payment-created:'||p.id,'payment_created','Registro de pagamento criado — R$ '||printf('%.2f',p.amount_cents/100.0),NULL,p.created_at,'derived' FROM portal_payments p JOIN owner u ON u.id=p.user_id
 UNION ALL SELECT 'payment-paid:'||p.id,'payment_paid','Data de pagamento registrada — R$ '||printf('%.2f',p.amount_cents/100.0),NULL,p.paid_at,'derived' FROM portal_payments p JOIN owner u ON u.id=p.user_id WHERE p.paid_at IS NOT NULL
 UNION ALL SELECT 'payment-update:'||p.id,'payment_updated','Última atualização do pagamento; situação atual: '||p.status,NULL,p.updated_at,'derived' FROM portal_payments p JOIN owner u ON u.id=p.user_id WHERE p.updated_at<>p.created_at AND (p.paid_at IS NULL OR p.updated_at<>p.paid_at)
 UNION ALL SELECT 'renewal-created:'||r.id,'renewal_created','Solicitação de renovação registrada; plano atualmente solicitado: '||r.requested_plan_code,NULL,r.created_at,'derived' FROM portal_store_renewal_requests r JOIN owner u ON u.id=r.user_id
 UNION ALL SELECT 'renewal-paid:'||r.id,'renewal_paid','Data de pagamento da renovação registrada.',NULL,r.paid_at,'derived' FROM portal_store_renewal_requests r JOIN owner u ON u.id=r.user_id WHERE r.paid_at IS NOT NULL
 UNION ALL SELECT 'renewal-update:'||r.id,'renewal_updated','Última atualização da renovação; situação atual: '||r.status,NULL,r.updated_at,'derived' FROM portal_store_renewal_requests r JOIN owner u ON u.id=r.user_id WHERE r.updated_at<>r.created_at AND (r.paid_at IS NULL OR r.updated_at<>r.paid_at)
)`;

export async function listUserHistory(userId:number,page=1,limit=25){
 if(!validHistoryUserId(userId))throw new Error("INVALID_USER_ID");
 page=Math.max(1,Math.min(1000,Math.trunc(page)||1));limit=Math.max(1,Math.min(50,Math.trunc(limit)||25));
 const db=await ensureUserHistoryTable();
 if(!await db.prepare("SELECT id FROM portal_users WHERE id=?").bind(userId).first())throw new Error("USER_NOT_FOUND");
 const filter=" FROM events WHERE julianday(createdAt) IS NOT NULL";
 const [count,rows]=await db.batch([db.prepare(USER_HISTORY_CTE+" SELECT COUNT(*) AS total"+filter).bind(userId),db.prepare(USER_HISTORY_CTE+" SELECT id,type,detail,actor,createdAt,source"+filter+" ORDER BY julianday(createdAt) DESC,id DESC LIMIT ? OFFSET ?").bind(userId,limit,(page-1)*limit)]);
 const total=Number((count.results[0] as {total?:number}|undefined)?.total||0);
 const events=(rows.results as UserHistoryEvent[]).map(event=>({...event,detail:cleanHistoryText(event.detail),actor:event.actor?cleanHistoryText(event.actor,300):null}));
 return {events,page,limit,total,hasMore:page*limit<total&&page<1000};
}
