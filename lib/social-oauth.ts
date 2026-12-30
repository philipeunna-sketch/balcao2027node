import type {SocialProvider,SocialProviderCredentials} from '../db/social-auth-config';
export const SOCIAL_ORIGIN='https://jornalbalcao.com.br';
const GRAPH='https://graph.facebook.com/v27.0';
const utf8=new TextEncoder();
export type SocialClaims={subject:string;email:string;name:string;authoritativeEmail:boolean};
export type OAuthExchange={provider:SocialProvider;clientId:string;verifier:string;nonce:string};
export function base64url(value:Uint8Array){return btoa(String.fromCharCode(...value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
export function randomSocialToken(){return base64url(crypto.getRandomValues(new Uint8Array(32)));}
export async function socialHash(value:string){return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(value))));}
export const providerOf=(value:string):SocialProvider|null=>value==='google'||value==='facebook'?value:null;
export const socialCallback=(provider:SocialProvider)=>`${SOCIAL_ORIGIN}/api/customer/social/${provider}/callback`;
export function socialReturnTo(value:unknown){
 if(typeof value!=='string'||value.length>1000||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u0020\u007f]|%2f|%5c|%00/i.test(value))return '/minha-conta';
 try{const url=new URL(value,SOCIAL_ORIGIN);if(url.origin!==SOCIAL_ORIGIN||/^\/(?:admin|comercial|api|entrar|cadastro-social)(?:\/|$)/i.test(decodeURIComponent(url.pathname)))return '/minha-conta';return url.pathname+url.search+url.hash;}catch{return '/minha-conta';}
}
export function providerConfigured(config:SocialProviderCredentials){return Boolean(config.enabled&&config.clientId&&config.clientSecret);}
export async function authorizationUrl(provider:SocialProvider,config:SocialProviderCredentials,state:string,verifier:string,nonce:string){
 const query=new URLSearchParams({client_id:config.clientId,redirect_uri:socialCallback(provider),response_type:'code',state});
 if(provider==='google'){query.set('scope','openid email profile');query.set('code_challenge',await socialHash(verifier));query.set('code_challenge_method','S256');query.set('nonce',nonce);query.set('prompt','select_account');return 'https://accounts.google.com/o/oauth2/v2/auth?'+query;}
 query.set('scope','public_profile,email');query.set('auth_type','rerequest');return 'https://www.facebook.com/v27.0/dialog/oauth?'+query;
}
function invalid():never{throw Error('SOCIAL_INVALID');}
function text(value:unknown,max=512){return typeof value==='string'&&value.length>0&&value.length<=max?value:invalid();}
function emailOf(value:unknown){const email=text(value,254).trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))invalid();return email;}
function subjectOf(value:unknown){const subject=text(value,255);if(!/^[A-Za-z0-9_.:-]+$/.test(subject))invalid();return subject;}
function nameOf(value:unknown){return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120):'';}
async function json(url:string,init:RequestInit={},request:typeof fetch=fetch){const r=await request(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)invalid();const body=await r.text();if(body.length>100_000)invalid();let result;try{result=JSON.parse(body);}catch{invalid();}if(!result||typeof result!=='object'||Array.isArray(result)||result.error)invalid();return result;}
function decoded(segment:string){if(!/^[A-Za-z0-9_-]+$/.test(segment))invalid();return Uint8Array.from(atob(segment.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}
function jwtJson(segment:string){try{return JSON.parse(new TextDecoder().decode(decoded(segment)));}catch{invalid();}}
export async function verifyGoogleIdToken(token:string,clientId:string,nonce:string,request:typeof fetch=fetch,now=Math.floor(Date.now()/1000)){
 if(token.length>16000)invalid();const parts=token.split('.');if(parts.length!==3)invalid();const [header,payload,signature]=parts,head=jwtJson(header),claims=jwtJson(payload);
 if(head?.alg!=='RS256'||typeof head.kid!=='string'||head.kid.length>160||!claims||!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||claims.azp!==undefined&&claims.azp!==clientId||claims.nonce!==nonce||typeof claims.exp!=='number'||claims.exp<=now||typeof claims.iat!=='number'||claims.iat>now+60||claims.iat<now-3600||claims.email_verified!==true)invalid();
 const jwks=await json('https://www.googleapis.com/oauth2/v3/certs',{},request),key=Array.isArray(jwks.keys)?jwks.keys.find((k:JsonWebKey&{kid?:string})=>k.kid===head.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig')):null;if(!key)invalid();
 const publicKey=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',publicKey,decoded(signature),utf8.encode(header+'.'+payload)))invalid();
 const email=emailOf(claims.email);
 return {subject:subjectOf(claims.sub),email,name:nameOf(claims.name),authoritativeEmail:email.endsWith('@gmail.com')||typeof claims.hd==='string'&&claims.hd.length>0};
}
export async function exchangeSocialCode(flow:OAuthExchange,config:SocialProviderCredentials,code:string,request:typeof fetch=fetch):Promise<SocialClaims>{
 if(!providerConfigured(config)||flow.clientId!==config.clientId||!code||code.length>4096)invalid();
 const body=new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:socialCallback(flow.provider),code,grant_type:'authorization_code'});
 if(flow.provider==='google'){
  body.set('code_verifier',flow.verifier);const result=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body},request);
  const claims=await verifyGoogleIdToken(text(result.id_token,16000),flow.clientId,flow.nonce,request);
  const user=await json('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+text(result.access_token,4096)}},request);
  if(subjectOf(user.sub)!==claims.subject||user.email_verified!==true||emailOf(user.email)!==claims.email)invalid();return {...claims,name:claims.name||nameOf(user.name)};
 }
 // Meta's documented authorization-code exchange is server-to-server HTTPS GET. Never log this URL or return it to a browser.
 body.delete('grant_type');const tokenResult=await json(GRAPH+'/oauth/access_token?'+body,{},request);
 const accessToken=text(tokenResult.access_token,4096);if(typeof tokenResult.token_type==='string'&&tokenResult.token_type.toLowerCase()!=='bearer')invalid();
 const debug=await json(GRAPH+'/debug_token?'+new URLSearchParams({input_token:accessToken}),{headers:{Authorization:'Bearer '+config.clientId+'|'+config.clientSecret}},request),info=debug.data,now=Math.floor(Date.now()/1000);
 if(!info||info.is_valid!==true||String(info.app_id)!==flow.clientId||info.type!=='USER'||typeof info.expires_at!=='number'||info.expires_at!==0&&info.expires_at<=now||typeof info.data_access_expires_at==='number'&&info.data_access_expires_at!==0&&info.data_access_expires_at<=now)invalid();
 const subject=subjectOf(info.user_id);const key=await crypto.subtle.importKey('raw',utf8.encode(config.clientSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const proof=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,utf8.encode(accessToken))),b=>b.toString(16).padStart(2,'0')).join('');
 const user=await json(GRAPH+'/me?'+new URLSearchParams({fields:'id,name,email',appsecret_proof:proof}),{headers:{Authorization:'Bearer '+accessToken}},request);if(subjectOf(user.id)!==subject)invalid();
 return {subject,email:emailOf(user.email),name:nameOf(user.name),authoritativeEmail:false};
}
