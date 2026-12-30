import {normalizePublicProfile,stableAvatarFingerprint,type PublicProfile} from "../lib/public-profile";
import {usableImportEmail} from "../lib/customer-import";

export type AdvertiserVerification={emailVerified:boolean;whatsappVerified:boolean;profileVerified:boolean};
export const emptyAdvertiserVerification=():AdvertiserVerification=>({emailVerified:false,whatsappVerified:false,profileVerified:false});
type DB=typeof import("cloudflare:workers").env.DB;
const tablesReady=new WeakMap<object,Promise<unknown>>();
const createTable=`CREATE TABLE IF NOT EXISTS portal_advertiser_verifications (
 user_id INTEGER PRIMARY KEY NOT NULL,
 email_verified INTEGER NOT NULL DEFAULT 0,
 whatsapp_verified INTEGER NOT NULL DEFAULT 0,
 profile_verified INTEGER NOT NULL DEFAULT 0,
 email_fingerprint TEXT,
 whatsapp_fingerprint TEXT,
 profile_fingerprint TEXT,
 updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL
)`;
async function database():Promise<DB>{
 const {env}=await import("cloudflare:workers");
 const db=env.DB;
 if(!tablesReady.has(db))tablesReady.set(db,db.prepare(createTable).run().catch(error=>{tablesReady.delete(db);throw error;}));
 await tablesReady.get(db);
 return db;
}
type VerifiedAccount={id:number;name:string;email:string;whatsapp:string;profileImageUrl:string|null;payload:string|null;institutionalPreset:number};
type VerificationRow=VerifiedAccount&{emailVerified:number|null;whatsappVerified:number|null;profileVerified:number|null;emailFingerprint:string|null;whatsappFingerprint:string|null;profileFingerprint:string|null;listingWhatsapp?:string|null};
const accountColumns="u.id,u.name,u.email,u.whatsapp,u.profile_image_url AS profileImageUrl,p.payload,CASE WHEN COALESCE(u.is_admin,0)=0 AND lower(trim(u.email)) IN ('importacao@balcao.com','importacao@balcao.com.br','importacao@palcao.com.br') AND (u.plan_code='import-unlimited' OR u.tax_id='IMPORTADOR-SISTEMA') THEN 1 ELSE 0 END AS institutionalPreset";
const verifyColumns="v.email_verified AS emailVerified,v.whatsapp_verified AS whatsappVerified,v.profile_verified AS profileVerified,v.email_fingerprint AS emailFingerprint,v.whatsapp_fingerprint AS whatsappFingerprint,v.profile_fingerprint AS profileFingerprint";
const sharedJoins="LEFT JOIN portal_public_profiles p ON p.user_id=u.id LEFT JOIN portal_advertiser_verifications v ON v.user_id=u.id";
const publicUsers="u.status='active' AND COALESCE(u.is_admin,0)=0 AND lower(u.email) NOT LIKE 'importacao@%'";
const publicStores="s.active=1 AND s.is_demo=0 AND (s.plan_started_at IS NULL OR s.plan_started_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')) AND (s.plan_ends_at IS NULL OR s.plan_ends_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

async function hash(value:string){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
function profileOf(payload:string|null):PublicProfile|null{
 if(!payload)return null;
 try{return normalizePublicProfile(JSON.parse(payload));}catch{return null;}
}
function whatsappDigits(raw:string){
 let digits=String(raw||"").replace(/\D/g,"");if(digits.startsWith("55")&&(digits.length===12||digits.length===13))digits=digits.slice(2);
 return /^\d{10,11}$/.test(digits)?digits:"";
}
async function fingerprints(account:VerifiedAccount){
 const email=account.email.trim().toLowerCase(),profile=profileOf(account.payload);
 // The public WhatsApp, when selected for display, is the number this badge attests to.
 // Otherwise the registered contact number is reviewed. Neither value leaves the server.
 const publicNumber=profile?.visible.whatsapp&&profile.whatsapp?profile.whatsapp:"";
 const whatsapp=whatsappDigits(publicNumber||account.whatsapp);
 const validEmail=usableImportEmail(email)&&!/\.(?:invalid|test|localhost|local)$/i.test(email);
 const name=profile?.name||account.name;
 const accountAvatar=stableAvatarFingerprint(account.profileImageUrl||"");
 const profileFields=profile?(["name","avatar","description"] as const).map(field=>[field,field==="avatar"?stableAvatarFingerprint(profile[field]):profile[field],profile.visible[field]]):null;
 const verifiedProfile=(avatar:string)=>JSON.stringify([account.name,avatar,profileFields]);
 const institutionalDefault=account.institutionalPreset===1&&account.profileImageUrl==="/assets/avatars/female-polo-v2.webp";
 // Identity/profile verification is independent from individual contact verification.
 return {
  email:validEmail?await hash(email):null,
  whatsapp:whatsapp?await hash(whatsapp):null,
  profile:name.trim()?await hash(verifiedProfile(accountAvatar)):null,
  // A missing cadastral photo now receives the neutral preset; this is not a new identity.
  legacyBlankProfile:name.trim()&&(accountAvatar==="/assets/avatars/neutral.svg"||institutionalDefault)?await hash(verifiedProfile("")):null,
  // Only exact system importer rows changed its stock avatar into the institutional portrait.
  legacyInstitutionalNeutral:name.trim()&&institutionalDefault?await hash(verifiedProfile("/assets/avatars/neutral.svg")):null
 };
}
async function effective(row:VerificationRow|null):Promise<AdvertiserVerification>{
 if(!row||!row.emailVerified&&!row.whatsappVerified&&!row.profileVerified)return emptyAdvertiserVerification();
 const fp=await fingerprints(row);
 return {
  emailVerified:row.emailVerified===1&&!!fp.email&&fp.email===row.emailFingerprint,
  whatsappVerified:row.whatsappVerified===1&&!!fp.whatsapp&&fp.whatsapp===row.whatsappFingerprint,
  profileVerified:row.profileVerified===1&&!!fp.profile&&(fp.profile===row.profileFingerprint||!!fp.legacyBlankProfile&&fp.legacyBlankProfile===row.profileFingerprint||!!fp.legacyInstitutionalNeutral&&fp.legacyInstitutionalNeutral===row.profileFingerprint)
 };
}
export async function readAdvertiserVerification(userId:number):Promise<AdvertiserVerification>{
 const db=await database();
 const row=await db.prepare(`SELECT ${accountColumns},${verifyColumns} FROM portal_users u ${sharedJoins} WHERE u.id=?`).bind(userId).first<VerificationRow>();
 if(!row)throw new Error("Usuário não encontrado.");
 return effective(row);
}
export async function setAdvertiserVerification(userId:number,flags:Partial<AdvertiserVerification>,adminId:number):Promise<AdvertiserVerification>{
 const db=await database();
 if(!Number.isSafeInteger(adminId)||adminId<=0)throw new Error("Acesso não autorizado.");
 const account=await db.prepare(`SELECT ${accountColumns} FROM portal_users u LEFT JOIN portal_public_profiles p ON p.user_id=u.id WHERE u.id=?`).bind(userId).first<VerifiedAccount>();
 if(!account)throw new Error("Usuário não encontrado.");
 const fp=await fingerprints(account);
 if(flags.emailVerified&&!fp.email)throw new Error("Informe um e-mail válido antes de verificar.");
 if(flags.whatsappVerified&&!fp.whatsapp)throw new Error("Informe um WhatsApp válido antes de verificar.");
 if(flags.profileVerified&&!fp.profile)throw new Error("Defina um nome para o anunciante antes de verificar o perfil.");
 await db.prepare(`INSERT INTO portal_advertiser_verifications(user_id,email_verified,whatsapp_verified,profile_verified,email_fingerprint,whatsapp_fingerprint,profile_fingerprint,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?)
 ON CONFLICT(user_id) DO UPDATE SET
 email_verified=CASE WHEN ? THEN excluded.email_verified ELSE portal_advertiser_verifications.email_verified END,
 whatsapp_verified=CASE WHEN ? THEN excluded.whatsapp_verified ELSE portal_advertiser_verifications.whatsapp_verified END,
 profile_verified=CASE WHEN ? THEN excluded.profile_verified ELSE portal_advertiser_verifications.profile_verified END,
 email_fingerprint=CASE WHEN ? THEN excluded.email_fingerprint ELSE portal_advertiser_verifications.email_fingerprint END,
 whatsapp_fingerprint=CASE WHEN ? THEN excluded.whatsapp_fingerprint ELSE portal_advertiser_verifications.whatsapp_fingerprint END,
 profile_fingerprint=CASE WHEN ? THEN excluded.profile_fingerprint ELSE portal_advertiser_verifications.profile_fingerprint END,
 updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(userId,flags.emailVerified?1:0,flags.whatsappVerified?1:0,flags.profileVerified?1:0,flags.emailVerified?fp.email:null,flags.whatsappVerified?fp.whatsapp:null,flags.profileVerified?fp.profile:null,new Date().toISOString(),"admin:"+adminId,
 flags.emailVerified===undefined?0:1,flags.whatsappVerified===undefined?0:1,flags.profileVerified===undefined?0:1,
 flags.emailVerified===undefined?0:1,flags.whatsappVerified===undefined?0:1,flags.profileVerified===undefined?0:1).run();
 // Re-read with current account data; a concurrent contact change cannot retain an old badge.
 return readAdvertiserVerification(userId);
}
/** Called only after successful registration challenges, never merely on message delivery. */
export async function recordRegistrationContactVerification(userId:number,proof:{whatsapp?:string;email?:string}){
 const db=await database();
 if(!Number.isSafeInteger(userId)||userId<=0)return;
 const account=await db.prepare("SELECT id,email,whatsapp FROM portal_users WHERE id=? AND status='active' AND COALESCE(is_admin,0)=0").bind(userId).first<{id:number;email:string;whatsapp:string}>();
 if(!account)return;
 const phone=whatsappDigits(account.whatsapp),email=account.email.trim().toLowerCase();
 const phoneProof=typeof proof.whatsapp==="string"&&phone!==""&&whatsappDigits(proof.whatsapp)===phone;
 const emailProof=typeof proof.email==="string"&&usableImportEmail(email)&&!/\.(?:invalid|test|localhost|local)$/i.test(email)&&proof.email.trim().toLowerCase()===email;
 if(!phoneProof&&!emailProof)return;
 // The original contact values must still match at write time. Preserve manually
 // reviewed profile and other contact flags, including their existing fingerprints.
 const whatsappFingerprint=phoneProof?await hash(phone):null,emailFingerprint=emailProof?await hash(email):null;
 await db.prepare(`INSERT INTO portal_advertiser_verifications(user_id,email_verified,whatsapp_verified,profile_verified,email_fingerprint,whatsapp_fingerprint,profile_fingerprint,updated_at,updated_by)
 SELECT id,?,?,0,?,?,NULL,?,'registration:confirmed' FROM portal_users
 WHERE id=? AND status='active' AND COALESCE(is_admin,0)=0 AND email=? AND whatsapp=?
 ON CONFLICT(user_id) DO UPDATE SET
 email_verified=CASE WHEN excluded.email_verified=1 THEN 1 ELSE portal_advertiser_verifications.email_verified END,
 whatsapp_verified=CASE WHEN excluded.whatsapp_verified=1 THEN 1 ELSE portal_advertiser_verifications.whatsapp_verified END,
 email_fingerprint=CASE WHEN excluded.email_verified=1 THEN excluded.email_fingerprint ELSE portal_advertiser_verifications.email_fingerprint END,
 whatsapp_fingerprint=CASE WHEN excluded.whatsapp_verified=1 THEN excluded.whatsapp_fingerprint ELSE portal_advertiser_verifications.whatsapp_fingerprint END,
 updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(emailProof?1:0,phoneProof?1:0,emailFingerprint,whatsappFingerprint,new Date().toISOString(),userId,account.email,account.whatsapp).run();
}

export async function verificationForListing(id:string):Promise<AdvertiserVerification>{
 const db=await database();
 let row:VerificationRow|null=null;
 const storeQuery=`SELECT ${accountColumns},${verifyColumns},s.whatsapp AS listingWhatsapp FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id ${sharedJoins} WHERE l.status='active' AND ${publicStores} AND ${publicUsers} AND `;
 if(id.startsWith("store:")){
  const parts=id.split(":");
  if(parts.length===3)row=await db.prepare(storeQuery+"l.store_id=? AND l.id=? LIMIT 1").bind(parts[1],parts[2]).first<VerificationRow>();
  else row=await db.prepare(storeQuery+"l.id=? LIMIT 1").bind(id.slice(6)).first<VerificationRow>();
 }else{
  row=await db.prepare(`SELECT ${accountColumns},${verifyColumns},l.whatsapp AS listingWhatsapp FROM portal_listings l JOIN portal_users u ON u.id=l.user_id ${sharedJoins} WHERE (l.id=? OR l.slug=?) AND l.status='active' AND ${publicUsers} LIMIT 1`).bind(id,id).first<VerificationRow>();
  if(!row)row=await db.prepare(storeQuery+"l.slug=? LIMIT 1").bind(id).first<VerificationRow>();
 }
 const flags=await effective(row);
 if(row&&flags.whatsappVerified){
  const profile=profileOf(row.payload);
  // The contact route uses the public profile when one exists, including an explicit
  // hidden/empty WhatsApp; legacy listings otherwise use their own advertised number.
  const actual=whatsappDigits(profile?(profile.visible.whatsapp?profile.whatsapp:""):row.listingWhatsapp||"");
  if(!actual||await hash(actual)!==row.whatsappFingerprint)flags.whatsappVerified=false;
 }
 return flags;
}
