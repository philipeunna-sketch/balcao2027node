import {ensureCustomerTables,hashImportedCustomerPassword} from "./customer-auth";
import {ensureAdvertiserSlug} from "./advertisers";
import {internalImportDocument} from "../lib/customer-import";
export const ACHADINHOS_NAME="Achadinhos Balcão";
export const ACHADINHOS_EMAIL="achadinhos@jornalbalcao.invalid";
type PublisherRow={id:number;name:string;status:string;isAdmin:number;slug:string|null};
async function findPublisher(){
 const {env}=await import("cloudflare:workers");
 return env.DB.prepare("SELECT u.id,u.name,u.status,u.is_admin AS isAdmin,s.slug FROM portal_users u LEFT JOIN portal_advertiser_slugs s ON s.user_id=u.id AND s.is_current=1 WHERE lower(u.email)=? LIMIT 1").bind(ACHADINHOS_EMAIL).first<PublisherRow>();
}
export async function readAchadinhosPublisher(){
 const row=await findPublisher();if(!row||row.name!==ACHADINHOS_NAME||row.status!=="active"||row.isAdmin||!row.slug)return null;
 return {id:row.id,name:row.name,slug:row.slug};
}
export async function ensureAchadinhosProfile(){
 await ensureCustomerTables();
 const {env}=await import("cloudflare:workers");
 let row=await findPublisher();
 if(!row){
  const now=new Date().toISOString(),{salt,passwordHash}=await hashImportedCustomerPassword();
  await env.DB.prepare(`INSERT OR IGNORE INTO portal_users(account_type,tax_id,email,name,whatsapp,profile_image_url,is_admin,password_salt,password_hash,status,plan_code,plan_name,ad_limit,active_ads,verified_at,created_at,updated_at)
   SELECT 'empresa',?,?,?,'','/assets/achadinhos-avatar.svg',0,?,?,'active','free-10','Plano Gratuito',10,0,'',?,?
   WHERE NOT EXISTS(SELECT 1 FROM portal_users WHERE lower(email)=?) AND NOT EXISTS(SELECT 1 FROM portal_admins WHERE lower(email)=?)`)
    .bind(internalImportDocument(),ACHADINHOS_EMAIL,ACHADINHOS_NAME,salt,passwordHash,now,now,ACHADINHOS_EMAIL,ACHADINHOS_EMAIL).run();
  row=await findPublisher();
 }
 if(!row||row.name!==ACHADINHOS_NAME||row.status!=="active"||row.isAdmin)throw new Error("O cadastro institucional Achadinhos precisa ser revisado pelo administrador.");
 await env.DB.prepare("UPDATE portal_users SET profile_image_url='/assets/achadinhos-avatar.svg' WHERE id=? AND (profile_image_url IS NULL OR trim(profile_image_url)='')").bind(row.id).run();
 const slug=await ensureAdvertiserSlug(row.id);
 if(!slug)throw new Error("Não foi possível gerar o endereço do perfil Achadinhos.");
 return {id:row.id,name:row.name,slug};
}
