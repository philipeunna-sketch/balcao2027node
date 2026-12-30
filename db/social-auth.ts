import {ensureAdminTables} from './admin-auth';
import {ensureCustomerTables,authenticateCustomer,createCustomerSession,createPendingRegistration,deletePendingRegistration,verifyPendingRegistration,markPendingWhatsappSent,findCustomerDuplicate,isValidCpf,isValidCnpj,onlyDigits} from './customer-auth';
import {sendSocialRegistrationCode} from './verification-delivery';
import {sendMandatoryRegistrationWhatsapp,sendPendingRegistrationWelcome} from './registration-welcome';
import {recordRegistrationContactVerification} from './advertiser-verifications';
import {readSocialAuthConfig,type SocialProvider} from './social-auth-config';
import {authorizationUrl,exchangeSocialCode,randomSocialToken,socialHash,socialReturnTo,providerConfigured,type SocialClaims} from '../lib/social-oauth';
import {DEFAULT_AVATAR} from '../lib/avatar-defaults';
export const SOCIAL_STATE_COOKIE='__Host-balcao-social-state';
export const SOCIAL_GRANT_COOKIE='__Host-balcao-social-grant';
export const SOCIAL_STATE_AGE=600,SOCIAL_GRANT_AGE=1200;
type Flow={provider:SocialProvider;clientId:string;verifier:string;nonce:string;returnTo:string};
type Grant=SocialClaims&{tokenHash:string;provider:SocialProvider;clientId:string;returnTo:string;mode:'link'|'register';pendingId:string|null;emailCodeHash:string|null;attempts:number;busy:number;expiresAt:string};
type Customer={id:number;status:string;isAdmin:number;email:string};
export class SocialAuthError extends Error{constructor(public code:string,public status=400,message='Não foi possível continuar com o acesso social. Tente novamente.'){super(message);}}
function fail(code='invalid',status=400,message?:string):never{throw new SocialAuthError(code,status,message);}
const now=()=>new Date().toISOString();const expires=(seconds:number)=>new Date(Date.now()+seconds*1000).toISOString();
const tokenValid=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const schema=[
`CREATE TABLE IF NOT EXISTS portal_social_auth_flows (state_hash TEXT PRIMARY KEY NOT NULL,browser_hash TEXT NOT NULL,provider TEXT NOT NULL,client_id TEXT NOT NULL,verifier TEXT NOT NULL,nonce TEXT NOT NULL,return_to TEXT NOT NULL,expires_at TEXT NOT NULL)`,
`CREATE TABLE IF NOT EXISTS portal_social_identities (provider TEXT NOT NULL,client_id TEXT NOT NULL,subject TEXT NOT NULL,user_id INTEGER NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(provider,client_id,subject))`,
`CREATE TABLE IF NOT EXISTS portal_social_auth_grants (token_hash TEXT PRIMARY KEY NOT NULL,provider TEXT NOT NULL,client_id TEXT NOT NULL,subject TEXT NOT NULL,email TEXT NOT NULL,name TEXT NOT NULL,authoritative_email INTEGER NOT NULL,return_to TEXT NOT NULL,mode TEXT NOT NULL,pending_id TEXT,email_code_hash TEXT,attempts INTEGER NOT NULL DEFAULT 0,busy INTEGER NOT NULL DEFAULT 0,expires_at TEXT NOT NULL)`,
`CREATE TABLE IF NOT EXISTS portal_social_link_attempts (attempt_key TEXT PRIMARY KEY NOT NULL,attempts INTEGER NOT NULL,expires_at TEXT NOT NULL)`,
`CREATE UNIQUE INDEX IF NOT EXISTS portal_social_identity_user_idx ON portal_social_identities(provider,client_id,user_id)`,
`CREATE UNIQUE INDEX IF NOT EXISTS portal_social_grants_identity_idx ON portal_social_auth_grants(provider,client_id,subject)`,
`CREATE INDEX IF NOT EXISTS portal_social_flows_expiry_idx ON portal_social_auth_flows(expires_at)`,
`CREATE INDEX IF NOT EXISTS portal_social_grants_expiry_idx ON portal_social_auth_grants(expires_at)`,
];
let schemaDB:object|undefined,schemaReady:Promise<unknown>|undefined;
export async function socialDatabase(){const {env}=await import('cloudflare:workers');if(schemaDB!==env.DB||!schemaReady){schemaDB=env.DB;schemaReady=env.DB.batch(schema.map(sql=>env.DB.prepare(sql))).then(async()=>{const col=(await env.DB.prepare('PRAGMA table_info(portal_social_auth_grants)').all<{name:string}>()).results;if(!col.some(x=>x.name==='email_code_hash'))try{await env.DB.prepare('ALTER TABLE portal_social_auth_grants ADD COLUMN email_code_hash TEXT').run();}catch(e){if(!/duplicate column/i.test(String(e)))throw e;}}).catch(err=>{schemaReady=undefined;throw err;});}await schemaReady;return env.DB;}
const grantFields='token_hash AS tokenHash,provider,client_id AS clientId,subject,email,name,authoritative_email AS authoritativeEmail,return_to AS returnTo,mode,pending_id AS pendingId,email_code_hash AS emailCodeHash,attempts,busy,expires_at AS expiresAt';
async function configFor(provider:SocialProvider){const config=(await readSocialAuthConfig())[provider];if(!providerConfigured(config))fail('unavailable',503,'Este acesso social não está disponível.');return config;}
async function staffEmail(db:Awaited<ReturnType<typeof socialDatabase>>,email:string){return Boolean(await db.prepare('SELECT id FROM portal_admins WHERE lower(email)=? LIMIT 1').bind(email.toLowerCase()).first());}
async function eligibleCustomer(db:Awaited<ReturnType<typeof socialDatabase>>,userId:number){return db.prepare(`SELECT u.id,u.status,u.is_admin AS isAdmin,u.email FROM portal_users u WHERE u.id=? AND u.status='active' AND COALESCE(u.is_admin,0)=0 AND NOT EXISTS(SELECT 1 FROM portal_admins a WHERE lower(a.email)=lower(u.email))`).bind(userId).first<Customer>();}
async function byEmail(db:Awaited<ReturnType<typeof socialDatabase>>,email:string){if(await staffEmail(db,email))fail('blocked',403,'Conta indisponível para acesso social.');const rows=(await db.prepare('SELECT id,status,is_admin AS isAdmin,email FROM portal_users WHERE lower(email)=? LIMIT 2').bind(email).all<Customer>()).results;if(rows.length>1||rows.some(r=>r.status!=='active'||r.isAdmin))fail('blocked',403,'Conta indisponível para acesso social.');return rows[0]||null;}
async function linkedCustomer(db:Awaited<ReturnType<typeof socialDatabase>>,provider:SocialProvider,clientId:string,subject:string){const identity=await db.prepare('SELECT user_id AS userId FROM portal_social_identities WHERE provider=? AND client_id=? AND subject=?').bind(provider,clientId,subject).first<{userId:number}>();if(!identity)return null;const customer=await eligibleCustomer(db,identity.userId);if(!customer)fail('blocked',403,'Conta indisponível para acesso social.');return customer;}
export async function beginSocialAuth(provider:SocialProvider,returnTo:unknown){
 const config=await configFor(provider),db=await socialDatabase();const state=randomSocialToken(),browser=randomSocialToken(),verifier=randomSocialToken(),nonce=randomSocialToken();
 await db.batch([db.prepare('DELETE FROM portal_social_auth_flows WHERE expires_at<=?').bind(now()),db.prepare('INSERT INTO portal_social_auth_flows(state_hash,browser_hash,provider,client_id,verifier,nonce,return_to,expires_at) VALUES(?,?,?,?,?,?,?,?)').bind(await socialHash(state),await socialHash(browser),provider,config.clientId,verifier,nonce,socialReturnTo(returnTo),expires(SOCIAL_STATE_AGE))]);
 return {url:await authorizationUrl(provider,config,state,verifier,nonce),browser};
}
export async function consumeSocialCallback(provider:SocialProvider,state:unknown,browser:unknown,code:unknown){
 if(!tokenValid(state)||!tokenValid(browser)||typeof code!=='string'||!code||code.length>4096)fail();const db=await socialDatabase();
 const flow=await db.prepare(`DELETE FROM portal_social_auth_flows WHERE state_hash=? AND browser_hash=? AND provider=? AND expires_at>? RETURNING provider,client_id AS clientId,verifier,nonce,return_to AS returnTo`).bind(await socialHash(state),await socialHash(browser),provider,now()).first<Flow>();if(!flow)fail('expired');
 const config=await configFor(provider);if(flow.clientId!==config.clientId)fail('expired');const claims=await exchangeSocialCode(flow,config,code);if((await configFor(provider)).clientId!==flow.clientId)fail('expired');
 await ensureCustomerTables();await ensureAdminTables();
 if(await staffEmail(db,claims.email))fail('blocked',403);
 const linked=await linkedCustomer(db,provider,config.clientId,claims.subject);
 if(linked)return {session:await createCustomerSession(linked.id,true),returnTo:flow.returnTo};
 const account=await byEmail(db,claims.email),token=randomSocialToken(),hash=await socialHash(token);
 // Only one active completion for a provider identity. A repeated OAuth attempt
 // may replace an idle completion, but never one currently creating/linking.
 await db.batch([db.prepare('DELETE FROM portal_social_auth_grants WHERE expires_at<=? OR (provider=? AND client_id=? AND subject=? AND busy=0)').bind(now(),provider,config.clientId,claims.subject),db.prepare('INSERT OR IGNORE INTO portal_social_auth_grants(token_hash,provider,client_id,subject,email,name,authoritative_email,return_to,mode,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(hash,provider,config.clientId,claims.subject,claims.email,claims.name,claims.authoritativeEmail?1:0,flow.returnTo,account?'link':'register',expires(SOCIAL_GRANT_AGE))]);
 if(!await db.prepare('SELECT token_hash FROM portal_social_auth_grants WHERE token_hash=?').bind(hash).first())fail('failed',409);
 return {grant:token};
}
async function getGrant(token:unknown,claim=false){if(!tokenValid(token))fail('expired',401);const db=await socialDatabase(),hash=await socialHash(token);const row=claim?await db.prepare(`UPDATE portal_social_auth_grants SET busy=1 WHERE token_hash=? AND busy=0 AND attempts<5 AND expires_at>? RETURNING ${grantFields}`).bind(hash,now()).first<Grant>():await db.prepare(`SELECT ${grantFields} FROM portal_social_auth_grants WHERE token_hash=? AND attempts<5 AND expires_at>?`).bind(hash,now()).first<Grant>();if(!row)fail('expired',401,'Esta solicitação expirou. Inicie o acesso social novamente.');try{const config=await configFor(row.provider);if(config.clientId!==row.clientId)fail('expired',401);}catch(e){if(claim)await db.prepare('DELETE FROM portal_social_auth_grants WHERE token_hash=?').bind(hash).run();throw e;}return {db,grant:row};}
export async function inspectSocialGrant(token:unknown){const {grant}=await getGrant(token);return {provider:grant.provider,email:grant.email,name:grant.name,mode:grant.mode,verificationRequired:Boolean(grant.pendingId),requiresEmail:!grant.authoritativeEmail};}
async function bindIdentity(db:Awaited<ReturnType<typeof socialDatabase>>,grant:Grant,userId:number){
 if(!await eligibleCustomer(db,userId)||await staffEmail(db,grant.email))fail('blocked',403);
 const result=await db.prepare(`INSERT OR IGNORE INTO portal_social_identities(provider,client_id,subject,user_id,created_at) SELECT ?,?,?,u.id,? FROM portal_users u WHERE u.id=? AND u.status='active' AND COALESCE(u.is_admin,0)=0 AND lower(u.email)=? AND NOT EXISTS(SELECT 1 FROM portal_admins a WHERE lower(a.email)=lower(u.email))`).bind(grant.provider,grant.clientId,grant.subject,now(),userId,grant.email).run();
 const row=await linkedCustomer(db,grant.provider,grant.clientId,grant.subject);if(!row||row.id!==userId)fail('invalid',409,'Não foi possível vincular esta identidade. Entre com sua conta e tente novamente.');return result;
}
const str=(v:unknown)=>typeof v==='string'?v:'';
function registrationInput(grant:Grant,body:Record<string,unknown>){
 const accountType:'particular'|'empresa'|null=body.accountType==='particular'||body.accountType==='empresa'?body.accountType:null,taxId=onlyDigits(str(body.taxId)),whatsapp=onlyDigits(str(body.whatsapp)),name=str(body.name).trim().replace(/\s+/g,' '),password=str(body.password);const profileImageUrl=DEFAULT_AVATAR;
 if(!accountType||!(accountType==='empresa'?isValidCnpj(taxId):isValidCpf(taxId)))return fail('invalid',400,'Informe CPF ou CNPJ válido.');
 if(name.length<3||name.length>120||whatsapp.length<10||whatsapp.length>13||password.length<8||password.length>256||!/[A-Za-z]/.test(password)||!/\d/.test(password))return fail('invalid',400,'Preencha nome, WhatsApp e uma senha válida com letras e números.');
 return {accountType,taxId,whatsapp,name,password,email:grant.email,profileImageUrl};
}
export async function completeSocialGrant(token:unknown,body:Record<string,unknown>){
 const {db,grant}=await getGrant(token,true);let complete=false;
 try{
  // Recheck both provider identity and account state immediately before writes.
  if(await linkedCustomer(db,grant.provider,grant.clientId,grant.subject))fail('expired',409,'Identidade já vinculada. Inicie o acesso novamente.');
  const current=await byEmail(db,grant.email);let userId:number;
  if(grant.mode==='link'){
   if(body.action!=='link'||!current||grant.pendingId||typeof body.password!=='string'||body.password.length>256)fail('invalid');
   const attemptKey=await socialHash('social-link-email:'+grant.email),at=now();
   await db.prepare('DELETE FROM portal_social_link_attempts WHERE expires_at<=?').bind(at).run();
   const attempt=await db.prepare(`INSERT INTO portal_social_link_attempts(attempt_key,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(attempt_key) DO UPDATE SET attempts=portal_social_link_attempts.attempts+1 WHERE portal_social_link_attempts.attempts<5 RETURNING attempts`).bind(attemptKey,expires(900)).first<{attempts:number}>();
   if(!attempt)fail('blocked',429,'Limite de tentativas atingido. Aguarde 15 minutos e tente novamente.');
   await db.prepare('UPDATE portal_social_auth_grants SET attempts=attempts+1 WHERE token_hash=?').bind(grant.tokenHash).run();
   const customer=await authenticateCustomer(grant.email,body.password);if(!customer||customer.id!==current.id)fail('invalid',401,'Senha incorreta. Confira seus dados.');userId=customer.id;
  }else if(grant.pendingId){
   if(body.action!=='verify'||typeof body.code!=='string'||!/^\d{4}$/.test(body.code))fail('invalid',400,'Informe o código de quatro dígitos.');
   if(current)fail('invalid',409,'Já existe uma conta. Inicie o acesso social novamente para vinculá-la com sua senha.');
   if(!grant.authoritativeEmail){
    if(typeof body.emailCode!=='string'||!/^\d{4}$/.test(body.emailCode)||!grant.emailCodeHash)fail('invalid',400,'Informe também o código recebido por e-mail.');
    await db.prepare('UPDATE portal_social_auth_grants SET attempts=attempts+1 WHERE token_hash=?').bind(grant.tokenHash).run();
    if(await socialHash(grant.tokenHash+':email:'+body.emailCode)!==grant.emailCodeHash)fail('invalid',400,'Código de confirmação de e-mail incorreto.');
   }
   const result=await verifyPendingRegistration(grant.pendingId,body.code,'social-code');if('error' in result)fail('invalid',400,result.error);userId=result.userId;
   // Only after both independent proofs, activate the linked identity and flag contacts.
   await bindIdentity(db,grant,userId);complete=true;
   await recordRegistrationContactVerification(userId,{whatsapp:result.whatsapp,email:result.email}).catch(()=>undefined);
   return {session:await createCustomerSession(userId,true),returnTo:grant.returnTo};
  }else{
   if(body.action!=='register'||current)fail('invalid',409,'Já existe uma conta. Inicie o acesso social novamente para vinculá-la com sua senha.');
   const input=registrationInput(grant,body),duplicate=await findCustomerDuplicate(input.email,input.taxId);if(duplicate)fail('invalid',409,'CPF/CNPJ ou e-mail já cadastrado. Entre com sua conta existente.');
   const requireEmail=!grant.authoritativeEmail;
   const pending=await createPendingRegistration(input,{channel:'social-whatsapp'});
   let emailCodeHash:string|null=null;
   try{
    // An independent email challenge is compulsory for Facebook and Google
    // identities whose email ownership isn't authoritative. Never reuse WA code.
    if(requireEmail){let emailCode:string;do{emailCode=String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0');}while(emailCode===pending.code);
     const delivery=await sendSocialRegistrationCode({email:input.email,name:input.name,whatsapp:input.whatsapp,code:emailCode,registrationId:pending.id},true);
     if(!delivery.includes('email'))fail('unavailable',503,'Não foi possível enviar o código de confirmação por e-mail. Tente novamente.');emailCodeHash=await socialHash(grant.tokenHash+':email:'+emailCode);
    }
    await sendMandatoryRegistrationWhatsapp({whatsapp:input.whatsapp,code:pending.code});
    await markPendingWhatsappSent(pending.id);
    await db.prepare('UPDATE portal_social_auth_grants SET pending_id=?,email_code_hash=?,expires_at=? WHERE token_hash=?').bind(pending.id,emailCodeHash,pending.expiresAt,grant.tokenHash).run();
   }catch(e){await deletePendingRegistration(pending.id);if(e instanceof SocialAuthError)throw e;fail('unavailable',503,'Não foi possível enviar o código obrigatório por WhatsApp. Tente novamente.');}
   await sendPendingRegistrationWelcome({email:input.email,name:input.name}).catch(()=>false);
   return {verificationRequired:true,deliveryChannels:requireEmail?['whatsapp','email']:['whatsapp']};
  }
  await bindIdentity(db,grant,userId);complete=true;return {session:await createCustomerSession(userId,true),returnTo:grant.returnTo};
 }finally{await db.prepare(complete?'DELETE FROM portal_social_auth_grants WHERE token_hash=?':'UPDATE portal_social_auth_grants SET busy=0 WHERE token_hash=?').bind(grant.tokenHash).run();}
}
