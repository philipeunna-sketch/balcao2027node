import { advertiserDates,emptyAdvertiserCard,type AdvertiserCardData } from "../lib/advertiser-card";
import { usableImportEmail,isInternalDocument } from "../lib/customer-import";
import { isValidCpf,isValidCnpj } from "./customer-auth";
const users="u.status='active' AND COALESCE(u.is_admin,0)=0 AND lower(u.email) NOT LIKE 'importacao@%' AND lower(u.email) NOT LIKE 'importacao@palcao.%'";
const stores="s.active=1 AND s.is_demo=0 AND s.access_enabled=1 AND ((s.plan_code='store-free' AND (s.plan_started_at IS NULL OR julianday(s.plan_started_at)<=julianday('now')) AND (s.plan_ends_at IS NULL OR julianday(s.plan_ends_at)>julianday('now'))) OR (s.plan_code IN ('store-pro','store-unlimited') AND s.payment_verified IN (1,2) AND julianday(s.plan_started_at)<=julianday('now') AND julianday(s.plan_ends_at)>julianday('now')))";
type Row={id:number;email:string;whatsapp:string;taxId:string;createdAt:string;lastAccessAt:string|null};
function fields(row:Row){const email=row.email.trim().toLowerCase();const digits=row.whatsapp.replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,"");return {email:usableImportEmail(email)&&!/\.(?:invalid|test|local|localhost|example)$/i.test(email),phone:/^[1-9]\d{9,10}$/.test(digits)&&!/^\d{2}0+$/.test(digits)&&!/^([0-9])\1+$/.test(digits),identity:!isInternalDocument(row.taxId)&&(isValidCpf(row.taxId)||isValidCnpj(row.taxId))};}
export async function advertiserCardForListing(id:string):Promise<AdvertiserCardData|null>{
 const {env}=await import("cloudflare:workers"),db=env.DB;
 // Only an actual active listing owner; no raw contact or document is sent.
 const columns="u.id,u.email,u.whatsapp,u.tax_id AS taxId,u.created_at AS createdAt,u.last_access_at AS lastAccessAt";
 const storeBase=`SELECT ${columns} FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id WHERE l.status='active' AND ${users} AND ${stores} AND `;
 let owner:Row|null;
 if(id.startsWith("store:")){
  const parts=id.split(":");owner=parts.length===3?await db.prepare(storeBase+"l.store_id=? AND l.id=? LIMIT 1").bind(parts[1],parts[2]).first<Row>():await db.prepare(storeBase+"l.id=? LIMIT 1").bind(id.slice(6)).first<Row>();
 }else{
  owner=await db.prepare(`SELECT ${columns} FROM portal_listings l JOIN portal_users u ON u.id=l.user_id WHERE (l.id=? OR l.slug=?) AND l.status='active' AND ${users} LIMIT 1`).bind(id,id).first<Row>();
  if(!owner)owner=await db.prepare(storeBase+"l.slug=? LIMIT 1").bind(id).first<Row>();
 }
 if(!owner)return null;
 return {...emptyAdvertiserCard(),...advertiserDates(owner.createdAt,owner.lastAccessAt),registeredFields:fields(owner)};
}
