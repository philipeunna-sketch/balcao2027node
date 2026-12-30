import {ensureStoreTables,ensureStoreForCustomer,getVirtualStoreByUser,requestStoreRenewal,storePaidPlanIsCurrent,virtualStorePlans,type StorePlanCode,type VirtualStoreRecord} from "./stores";
import {getMercadoPagoConfiguration,createMercadoPagoPix,createMercadoPagoCard,verifyMercadoPagoPayment,mercadoPagoLocalStatus} from "./mercadopago";
import {ensurePaymentTables} from "./payments";
import {ensureInvoiceTables,createListingInvoice} from "./invoices";
import {SITE_URL} from "../lib/site-url";
type Customer={id:number;name:string;email:string;taxId:string};
type Renewal={id:string;storeId:string;userId:number;planCode:StorePlanCode;status:string;amountCents:number|null;method:"PIX"|"CREDIT_CARD"|null;reference:string|null;providerStatus:string|null;expiresAt:string|null;paidAt:string|null;periodStart:string|null;periodEnd:string|null;createdAt:string};
const fields="id,store_id AS storeId,user_id AS userId,requested_plan_code AS planCode,status,amount_cents AS amountCents,payment_method AS method,provider_reference AS reference,provider_status AS providerStatus,expires_at AS expiresAt,paid_at AS paidAt,period_start AS periodStart,period_end AS periodEnd,created_at AS createdAt";
const external=(id:string)=>"store-renewal-"+id;
const key=(id:string)=>"store-renewal:"+id;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export async function storePaymentConfiguration(){
 const c=await getMercadoPagoConfiguration();
 return {configured:c.configured,enabled:c.enabled&&c.mode==="production"&&!c.accessToken.startsWith("TEST-"),pixEnabled:c.pixEnabled,cardEnabled:c.cardEnabled};
}
export async function getStoreRenewal(id:string,userId?:number):Promise<Renewal|null>{
 if(!uuid.test(id))return null;const {env}=await import("cloudflare:workers");await ensureStoreTables();
 return userId===undefined?env.DB.prepare("SELECT "+fields+" FROM portal_store_renewal_requests WHERE id=?").bind(id).first<Renewal>():env.DB.prepare("SELECT "+fields+" FROM portal_store_renewal_requests WHERE id=? AND user_id=?").bind(id,userId).first<Renewal>();
}
export async function getPendingStoreRenewal(storeId:string,userId:number){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const row=await env.DB.prepare("SELECT "+fields+" FROM portal_store_renewal_requests WHERE store_id=? AND user_id=? AND status IN ('pending','creating') ORDER BY created_at DESC LIMIT 1").bind(storeId,userId).first<Renewal>();
 return row?publicRenewal(row):null;
}
export async function listStoreRenewals(storeId:string,userId:number){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const rows=(await env.DB.prepare("SELECT "+fields+" FROM portal_store_renewal_requests WHERE store_id=? AND user_id=? ORDER BY created_at DESC LIMIT 50").bind(storeId,userId).all<Renewal>()).results;
 return rows.map(publicRenewal);
}
function publicRenewal(row:Renewal){
 return {requestId:row.id,planCode:row.planCode,status:row.status==="creating"?"pending":row.status,method:row.method,amountCents:row.amountCents??virtualStorePlans[row.planCode].priceCents,expiresAt:row.expiresAt,createdAt:row.createdAt,periodStart:row.periodStart,periodEnd:row.periodEnd};
}
async function response(row:Renewal,store?:VirtualStoreRecord|null,payment?:Record<string,unknown>){
 const actual=store===undefined?await getVirtualStoreByUser(row.userId):store;
 return {ok:true,...publicRenewal(row),message:row.status==="creating"?"Cobrança em confirmação. Não repita o pagamento; aguarde ou solicite suporte da administração.":undefined,store:actual,planCurrent:actual?.planCurrent??false,payment:payment??(row.method?{method:row.method,amountCents:row.amountCents,paid:row.status==="paid",paymentStatus:row.status==="creating"?"pending":row.status,expiresAt:row.expiresAt}:undefined)};
}
export function nextStoreMonth(iso:string){
 const d=new Date(iso),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString();
}
export async function beginStoreSubscription(customer:Customer,planCode:StorePlanCode,body:Record<string,unknown>){
 const store=await ensureStoreForCustomer(customer.id,customer.email,planCode);
 if(planCode==="store-free")return {ok:true,status:"paid",store,planCurrent:store.planCurrent,message:"Plano gratuito habilitado."};
 if(storePaidPlanIsCurrent(store)&&store.planCode!==planCode)throw new Error("STORE_PAID_CURRENT");
 if(store.listingCount>virtualStorePlans[planCode].adLimit)throw new Error("STORE_LIMIT_REACHED");
 const requestId=await requestStoreRenewal(store,planCode),row=await getStoreRenewal(requestId,customer.id);if(!row)throw new Error("STORE_REQUEST_FAILED");
 if(!body.method)return response(row,store);
 const method=body.method==="PIX"||body.method==="pix"?"PIX":body.method==="CREDIT_CARD"||body.method==="card"?"CREDIT_CARD":null;
 if(!method)throw new Error("INVALID_PAYMENT_METHOD");
 const config=await getMercadoPagoConfiguration();
 if(!config.enabled||config.mode!=="production"||config.accessToken.startsWith("TEST-"))throw new Error("STORE_PAYMENTS_UNAVAILABLE");
 if(method==="PIX"&&!config.pixEnabled||method==="CREDIT_CARD"&&!config.cardEnabled)throw new Error("STORE_PAYMENTS_UNAVAILABLE");
 const cardToken=typeof body.encryptedCard==="string"?body.encryptedCard.trim():"",mpMethod=typeof body.mpPaymentMethodId==="string"?body.mpPaymentMethodId.trim():"",issuer=typeof body.mpIssuerId==="string"?body.mpIssuerId.trim():"";
 if(method==="CREDIT_CARD"&&(cardToken.length<20||cardToken.length>500||!/^[a-z0-9_-]{1,60}$/i.test(mpMethod)||Number(body.cardInstallments||1)!==1))throw new Error("INVALID_CARD");
 if(customer.taxId.startsWith("IMPORTADO:")||![11,14].includes(customer.taxId.replace(/\D/g,"").length))throw new Error("STORE_DOCUMENT_REQUIRED");
 if(row.reference||row.status==="creating"||row.method)return response(row,store);
 const {env}=await import("cloudflare:workers");await ensurePaymentTables();await ensureInvoiceTables();
 const plan=virtualStorePlans[planCode],now=new Date().toISOString();
 // Create the pending invoice before any provider action. Never store payment tokens.
 await createListingInvoice({userId:customer.id,listingId:key(row.id),listingTitle:store.name,publicationType:"store",planLabel:plan.name+" — mensalidade",amountCents:plan.priceCents,paymentMethod:method,status:"pending"});
 const claimed=await env.DB.prepare("UPDATE portal_store_renewal_requests SET status='creating',payment_method=?,amount_cents=?,updated_at=? WHERE id=? AND user_id=? AND requested_plan_code=? AND status='pending' AND provider_reference IS NULL AND payment_method IS NULL").bind(method,plan.priceCents,now,row.id,customer.id,planCode).run();
 if(!claimed.meta.changes)return response((await getStoreRenewal(row.id,customer.id))!,store);
 const paymentInput={listingId:key(row.id),planLabel:plan.name,description:plan.name+" — mensalidade Portal Balcão",amountCents:plan.priceCents,origin:SITE_URL,customer,externalReference:external(row.id),idempotencyKey:row.id};
 try{
  if(method==="PIX"){
   const pix=await createMercadoPagoPix(paymentInput);
   await attachProvider(row.id,customer.id,pix.orderId,method,pix.expiresAt,"WAITING",null,null);
   return response((await getStoreRenewal(row.id,customer.id))!,store,{method,amountCents:plan.priceCents,qrCodeText:pix.qrCodeText,qrCodeImage:pix.qrCodeImage,expiresAt:pix.expiresAt,paid:false,paymentStatus:"pending"});
  }
  const card=await createMercadoPagoCard({...paymentInput,cardToken,paymentMethodId:mpMethod,issuerId:issuer||undefined,installments:1});
  await attachProvider(row.id,customer.id,card.orderId,method,null,card.status,card.cardBrand,card.cardLast4);
  // Even a synchronous approval is independently retrieved from Mercado Pago.
  const checked=await verifyMercadoPagoPayment(card.orderId);await reconcileStorePayment(card.orderId,checked);
  return response((await getStoreRenewal(row.id,customer.id))!);
 }catch{
  // Uncertain provider errors are never retried as a fresh debit. Reconciliation/webhook can recover this idempotent request.
  throw new Error("STORE_PAYMENT_UNCERTAIN");
 }
}
async function attachProvider(id:string,userId:number,reference:string,method:"PIX"|"CREDIT_CARD",expiresAt:string|null,providerStatus:string,brand:string|null,last4:string|null){
 const {env}=await import("cloudflare:workers");const row=await getStoreRenewal(id,userId);if(!row)throw new Error("STORE_REQUEST_FAILED");
 const now=new Date().toISOString(),plan=virtualStorePlans[row.planCode];
 await env.DB.batch([
  env.DB.prepare("UPDATE portal_store_renewal_requests SET provider_reference=?,provider_status=?,expires_at=?,status=CASE WHEN status='creating' THEN 'pending' ELSE status END,updated_at=? WHERE id=? AND user_id=? AND (provider_reference IS NULL OR provider_reference=?)").bind(reference,providerStatus,expiresAt,now,id,userId,reference),
  env.DB.prepare(`INSERT OR IGNORE INTO portal_payments(id,user_id,listing_id,provider,provider_reference,method,amount_cents,status,provider_status,plan_code,plan_label,description,card_brand,card_last4,expires_at,created_at,updated_at) SELECT ?,?,?,'mercadopago',?,?,?,'pending',?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_store_renewal_requests WHERE id=? AND user_id=? AND provider_reference=?)`).bind("store-payment-"+id,userId,key(id),reference,method,plan.priceCents,providerStatus,row.planCode,plan.name,"Mensalidade "+plan.name,brand,last4,expiresAt,now,now,id,userId,reference)
 ]);
}
type Verified=Awaited<ReturnType<typeof verifyMercadoPagoPayment>>;
export async function reconcileStorePayment(reference:string,verified:Verified){
 // All provider values are retrieved from the configured API, never webhook/browser payload.
 const m=/^store-renewal-([0-9a-f-]{36})$/i.exec(verified.reference);if(!m||!uuid.test(m[1]))return false;
 const row=await getStoreRenewal(m[1]);if(!row||row.planCode==="store-free")return false;
 const plan=virtualStorePlans[row.planCode],configuration=await getMercadoPagoConfiguration();
 if(configuration.mode!=="production"||configuration.accessToken.startsWith("TEST-")||!verified.liveMode||verified.providerId!==reference||verified.currency!=="BRL"||verified.amountCents!==plan.priceCents||(row.reference&&row.reference!==reference)||!row.method||((row.method==="PIX")!==(verified.paymentMethodId==="pix")))return false;
 if(!row.reference){
  if(row.status!=="creating")return false;
  await ensurePaymentTables();await ensureInvoiceTables();await attachProvider(row.id,row.userId,reference,row.method,row.expiresAt,verified.status,null,null);
 }
 const {env}=await import("cloudflare:workers"),now=new Date().toISOString(),status=mercadoPagoLocalStatus(verified.status);
 await ensurePaymentTables();await ensureInvoiceTables();
 if(status==="paid"){
  if(row.status==="paid")return true;
  const store=await getVirtualStoreByUser(row.userId);if(!store||store.id!==row.storeId||store.isDemo)return false;
  if(storePaidPlanIsCurrent(store)&&store.planCode!==row.planCode)return false;
  const approved=verified.paidAt&&Number.isFinite(Date.parse(verified.paidAt))?new Date(verified.paidAt).toISOString():now;
  const start=storePaidPlanIsCurrent(store)&&store.planCode===row.planCode&&store.planEndsAt&&Date.parse(store.planEndsAt)>Date.parse(approved)?store.planEndsAt:approved;
  const end=nextStoreMonth(start);
  const periodStart=storePaidPlanIsCurrent(store)&&store.planCode===row.planCode?store.planStartedAt||start:start;
  // Renewal status transition is the idempotency barrier; the store/payment/invoice updates share one D1 transaction.
  const result=await env.DB.batch([
   env.DB.prepare("UPDATE portal_store_renewal_requests SET status='paid',provider_status=?,paid_at=?,period_start=?,period_end=?,updated_at=? WHERE id=? AND provider_reference=? AND status IN ('pending','creating')").bind(verified.status,approved,start,end,now,row.id,reference),
   env.DB.prepare(`UPDATE portal_virtual_stores SET plan_code=?,ad_limit=?,payment_verified=1,active=access_enabled,plan_started_at=?,plan_ends_at=?,updated_at=? WHERE id=? AND user_id=? AND is_demo=0 AND EXISTS(SELECT 1 FROM portal_store_renewal_requests r WHERE r.id=? AND r.status='paid' AND r.period_end=? AND r.updated_at=?)`).bind(row.planCode,plan.adLimit,periodStart,end,now,row.storeId,row.userId,row.id,end,now),
   env.DB.prepare("UPDATE portal_payments SET status='paid',provider_status=?,paid_at=?,updated_at=? WHERE provider_reference=? AND user_id=? AND listing_id=? AND EXISTS(SELECT 1 FROM portal_store_renewal_requests WHERE id=? AND status='paid')").bind(verified.status,approved,now,reference,row.userId,key(row.id),row.id),
   env.DB.prepare("UPDATE portal_invoices SET status='paid',payment_method=?,starts_at=?,ends_at=?,updated_at=? WHERE listing_id=? AND user_id=? AND EXISTS(SELECT 1 FROM portal_store_renewal_requests WHERE id=? AND status='paid' AND period_start=? AND period_end=?)").bind(row.method,start,end,now,key(row.id),row.userId,row.id,start,end)
  ]);
  return Boolean(result[0].meta.changes)||(await getStoreRenewal(row.id))?.status==="paid";
 }
 // Never regress a settled renewal due to stale pending provider status. Refund/chargeback explicitly withdraws only the affected paid period.
 const revoked=["REFUNDED","CHARGED_BACK","CANCELLED","CANCELED"].includes(verified.status)&&row.status==="paid";
 if(row.status==="paid"&&!revoked)return true;
 await env.DB.batch([
  env.DB.prepare("UPDATE portal_store_renewal_requests SET status=?,provider_status=?,updated_at=? WHERE id=? AND provider_reference=? AND (status<>'paid' OR ?=1)").bind(status,verified.status,now,row.id,reference,revoked?1:0),
  env.DB.prepare("UPDATE portal_payments SET status=?,provider_status=?,updated_at=? WHERE provider_reference=? AND user_id=? AND listing_id=?").bind(status,verified.status,now,reference,row.userId,key(row.id)),
  env.DB.prepare("UPDATE portal_invoices SET status=?,updated_at=? WHERE listing_id=? AND user_id=?").bind(status==="pending"?"pending":"failed",now,key(row.id),row.userId),
  ...(revoked?[env.DB.prepare("UPDATE portal_virtual_stores SET active=CASE WHEN julianday(plan_started_at)<julianday(?) AND julianday(?)>julianday('now') THEN access_enabled ELSE 0 END,payment_verified=CASE WHEN julianday(plan_started_at)<julianday(?) THEN 1 ELSE 0 END,plan_ends_at=CASE WHEN julianday(plan_started_at)<julianday(?) THEN ? ELSE plan_ends_at END,updated_at=? WHERE id=? AND user_id=? AND plan_ends_at=? AND is_demo=0").bind(row.periodStart,row.periodStart,row.periodStart,row.periodStart,row.periodStart,now,row.storeId,row.userId,row.periodEnd)]:[])
 ]);
 return true;
}
export async function checkStoreSubscription(id:string,userId:number){
 const row=await getStoreRenewal(id,userId);if(!row)return null;
 let qr:Record<string,unknown>|undefined;
 if(row.reference&&row.status!=="paid"){try{
  const checked=await verifyMercadoPagoPayment(row.reference);const valid=await reconcileStorePayment(row.reference,checked);
  if(valid&&mercadoPagoLocalStatus(checked.status)==="pending"&&checked.qrCodeText&&row.method==="PIX")qr={method:"PIX",amountCents:row.amountCents,qrCodeText:checked.qrCodeText,qrCodeImage:checked.qrCodeImage,expiresAt:row.expiresAt,paid:false,paymentStatus:"pending"};
 }catch{/* pending until provider confirms */}}
 return response((await getStoreRenewal(id,userId))||row,undefined,qr);
}

export class AdminStoreFinanceError extends Error {constructor(message:string,public readonly status=400){super(message);}}
const financeError=(code:string)=>{
 const errors:Record<string,[string,number]>={STORE_DISABLED:["O acesso da loja está suspenso. Regularize-o antes de contratar.",409],STORE_PAID_CURRENT:["O período pago atual deve ser preservado; renove o mesmo plano ou aguarde o vencimento.",409],STORE_LIMIT_REACHED:["Reduza os anúncios para a cota do plano solicitado antes de emitir a cobrança.",409],STORE_PAYMENT_PENDING:["Já existe uma cobrança pendente para outro plano.",409],STORE_CHANGED:["A loja foi alterada. Atualize os dados e tente novamente.",409]};
 const [message,status]=errors[code]||["Não foi possível gerar a contratação.",409];return new AdminStoreFinanceError(message,status);
};
/** Resolve an explicitly selected real store and advertiser without accepting mismatched identities. */
export async function resolveAdminStoreFinanceIdentity(selector:{storeId?:string;userId?:number}){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 let userId=selector.userId;
 if(selector.storeId){
  const owner=await env.DB.prepare("SELECT user_id AS userId FROM portal_virtual_stores WHERE id=? AND is_demo=0").bind(selector.storeId).first<{userId:number}>();
  if(!owner||userId!==undefined&&Number(owner.userId)!==userId)throw new AdminStoreFinanceError("Loja não encontrada para este anunciante.",404);
  userId=Number(owner.userId);
 }
 if(userId===undefined)return {owner:null,store:null};
 if(!Number.isSafeInteger(userId)||userId<=0)throw new AdminStoreFinanceError("Anunciante inválido.");
 const owner=await env.DB.prepare("SELECT id,name,email,status,is_admin AS isAdmin FROM portal_users WHERE id=? AND COALESCE(is_admin,0)=0").bind(userId).first<{id:number;name:string;email:string;status:string;isAdmin:number}>();
 if(!owner)throw new AdminStoreFinanceError("Anunciante não encontrado.",404);
 const store=await getVirtualStoreByUser(userId);
 if(selector.storeId&&store?.id!==selector.storeId)throw new AdminStoreFinanceError("Loja não encontrada para este anunciante.",404);
 return {owner,store};
}
/** Administrative invoice emission is not a provider checkout. It only creates a pending
 * order/invoice; paid status, amount collected and entitlement are set by reconciliation. */
export async function requestAdminStoreContract(input:{action:"contract"|"renew";userId:number;storeId?:string;planCode:StorePlanCode}){
 if(!Object.hasOwn(virtualStorePlans,input.planCode))throw new AdminStoreFinanceError("Plano inválido.");
 const {owner,store:existing}=await resolveAdminStoreFinanceIdentity(input);
 if(!owner||owner.status!=="active")throw new AdminStoreFinanceError("O anunciante precisa estar ativo.",409);
 if(input.action==="renew"&&!existing)throw new AdminStoreFinanceError("Loja não encontrada.",404);
 try{
  if(existing&&existing.planCode!==input.planCode&&storePaidPlanIsCurrent(existing))throw new Error("STORE_PAID_CURRENT");
  if(existing){const {env}=await import("cloudflare:workers");const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM portal_store_listings WHERE store_id=? AND status IN ('active','draft')").bind(existing.id).first<{total:number}>();if(Number(count?.total||0)>virtualStorePlans[input.planCode].adLimit)throw new Error("STORE_LIMIT_REACHED");}
  const store=await ensureStoreForCustomer(owner.id,owner.email,input.planCode);
  if(input.planCode==="store-free"){
   const {env}=await import("cloudflare:workers");await ensureInvoiceTables();
   // Cancel only abandoned uncharged orders. Provider-issued/paid invoices are never altered here.
   const cancelled=await env.DB.prepare(`UPDATE portal_invoices SET status='cancelled',updated_at=? WHERE contract_type='store' AND user_id=? AND status='pending' AND EXISTS(SELECT 1 FROM portal_store_renewal_requests r WHERE 'store-renewal:'||r.id=portal_invoices.listing_id AND r.store_id=? AND r.user_id=? AND r.status='cancelled' AND r.provider_reference IS NULL AND r.payment_method IS NULL)`).bind(new Date().toISOString(),owner.id,store.id,owner.id).run();
   return {ok:true as const,storeId:store.id,requestId:undefined,changed:!existing||!existing.planCurrent||existing.planCode!=="store-free"||!!cancelled.meta.changes,message:"Plano gratuito habilitado, sem cobrança."};
  }
  const requestId=await requestStoreRenewal(store,input.planCode),row=await getStoreRenewal(requestId,owner.id);
  if(!row||row.storeId!==store.id||row.planCode!==input.planCode)throw new Error("STORE_CHANGED");
  const {env}=await import("cloudflare:workers");await ensureInvoiceTables();
  const plan=virtualStorePlans[row.planCode],listingId=key(row.id),id="inv-"+listingId,now=new Date().toISOString();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(listingId))),b=>b.toString(16).padStart(2,"0")).join("");
  // Insert only when the live renewal is still this pending request. Do not overwrite a paid
  // invoice or a provider-issued charge; a repeated admin click is idempotent.
  const issued=await env.DB.prepare(`INSERT INTO portal_invoices(id,user_id,listing_id,invoice_number,listing_title,description,amount_cents,status,payment_method,issued_at,updated_at,contract_type,starts_at,ends_at,amount_defined)
   SELECT ?,?,?,?,?,?,?,'pending',r.payment_method,?,?,'store',NULL,NULL,1 FROM portal_store_renewal_requests r
   WHERE r.id=? AND r.store_id=? AND r.user_id=? AND r.requested_plan_code=? AND r.status IN ('pending','creating')
   ON CONFLICT(listing_id) DO UPDATE SET listing_title=excluded.listing_title,description=excluded.description,amount_cents=excluded.amount_cents,updated_at=excluded.updated_at,amount_defined=1
   WHERE portal_invoices.user_id=excluded.user_id AND portal_invoices.contract_type='store' AND portal_invoices.status='pending' AND portal_invoices.amount_cents<>excluded.amount_cents
   AND EXISTS(SELECT 1 FROM portal_store_renewal_requests r WHERE 'store-renewal:'||r.id=portal_invoices.listing_id AND r.status='pending' AND r.provider_reference IS NULL AND r.payment_method IS NULL)`)
   .bind(id,owner.id,listingId,"BL-"+hash.slice(0,16).toUpperCase(),store.name,plan.name+" — mensalidade",plan.priceCents,now,now,row.id,store.id,owner.id,row.planCode).run();
  return {ok:true as const,storeId:store.id,requestId,changed:!!issued.meta.changes,message:"Fatura pendente gerada. Nenhum pagamento foi iniciado; o plano pago depende de confirmação."};
 }catch(error){if(error instanceof AdminStoreFinanceError)throw error;throw financeError(error instanceof Error?error.message:"");}
}
export function storeEntitlementSql(prefix=""){
 const p=prefix;
 return `((${p}plan_code='store-free' AND (${p}plan_started_at IS NULL OR julianday(${p}plan_started_at)<=julianday('now')) AND (${p}plan_ends_at IS NULL OR julianday(${p}plan_ends_at)>julianday('now'))) OR (${p}plan_code IN ('store-pro','store-unlimited') AND ${p}payment_verified IN (1,2) AND julianday(${p}plan_started_at)<=julianday('now') AND julianday(${p}plan_ends_at)>julianday('now')))`;
}
export async function setAdminStoreAccess(input:{storeId:string;userId:number;active:boolean}){
 const {owner,store}=await resolveAdminStoreFinanceIdentity(input);
 if(!owner||!store)throw new AdminStoreFinanceError("Loja não encontrada.",404);
 const {env}=await import("cloudflare:workers"),now=new Date().toISOString();
 let didChange=false;
 if(input.active){
  if(owner.status!=="active")throw new AdminStoreFinanceError("O anunciante precisa estar ativo.",409);
  // Unlike storePlanIsCurrent, this tests entitlement independently of the suspension flags.
  // Both entitlement and owner status are rechecked by the same UPDATE statement.
  const entitled=storeEntitlementSql();
  const live=await env.DB.prepare("SELECT id FROM portal_virtual_stores WHERE id=? AND user_id=? AND is_demo=0 AND "+entitled+" AND EXISTS(SELECT 1 FROM portal_users u WHERE u.id=portal_virtual_stores.user_id AND u.status='active' AND COALESCE(u.is_admin,0)=0)").bind(store.id,owner.id).first();
  if(!live)throw new AdminStoreFinanceError("Não há plano vigente comprovado. Aguardando pagamento ou renovação.",409);
  const changed=await env.DB.prepare("UPDATE portal_virtual_stores SET active=1,access_enabled=1,updated_at=? WHERE id=? AND user_id=? AND is_demo=0 AND "+entitled+" AND (active<>1 OR access_enabled<>1) AND EXISTS(SELECT 1 FROM portal_users u WHERE u.id=portal_virtual_stores.user_id AND u.status='active' AND COALESCE(u.is_admin,0)=0)").bind(now,store.id,owner.id).run();
  didChange=Boolean(changed.meta.changes);
  if(!didChange){const fresh=await getVirtualStoreByUser(owner.id);if(!fresh?.planCurrent)throw new AdminStoreFinanceError("O plano ou acesso mudou. Atualize a lista.",409);}
 }else {const changed=await env.DB.prepare("UPDATE portal_virtual_stores SET active=0,access_enabled=0,updated_at=? WHERE id=? AND user_id=? AND is_demo=0 AND (active<>0 OR access_enabled<>0)").bind(now,store.id,owner.id).run();didChange=Boolean(changed.meta.changes);}
 return {ok:true as const,storeId:store.id,changed:didChange,message:input.active?"Acesso reativado no período vigente.":"Acesso suspenso. Contratos e histórico preservados."};
}
