import {readPrivateSetting,writePortalSettings} from '../db/settings';
export const MEDIA_BUCKET='jornalbalcao-media';
export const CONTENT_BUCKET='jornalbalcao-conteudos';
export const R2_ACCOUNT='30f4946e6324ee4e508f2e45b531cf5f';
export const R2_CONFIG='_private_r2_offload_credentials';
export const UPLOAD_PREFIX='sites-uploads/';
export const DIRECT_PREFIX='sites-direct/';
export const ARCHIVE_PREFIX='sites-archives/';
export type R2Config={accountId:string;accessKeyId:string;secretAccessKey:string;enabled:boolean};
const enc=new TextEncoder();
const hex=(v:ArrayBuffer)=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const hash=async(v:BufferSource)=>hex(await crypto.subtle.digest('SHA-256',v));
async function hmac(key:BufferSource,data:string){const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);return crypto.subtle.sign('HMAC',k,enc.encode(data));}
const secret=()=>process.env.BALCAO_R2_ENCRYPTION_KEY||process.env.BALCAO_MIGRATION_ENCRYPTION_KEY||process.env.SEO_ENCRYPTION_KEY||'';
export const r2EncryptionReady=()=>secret().length>=32;
async function cryptoKey(){if(!r2EncryptionReady())throw new Error('Configure a chave de criptografia do servidor.');return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('balcao-r2-v1:'+secret())),'AES-GCM',false,['encrypt','decrypt']);}
export async function seal(c:R2Config){const iv=crypto.getRandomValues(new Uint8Array(12));const data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await cryptoKey(),enc.encode(JSON.stringify(c))));return 'v1:'+b64(new Uint8Array([...iv,...data]));}
export async function openR2(raw:string):Promise<R2Config>{if(!raw.startsWith('v1:'))throw new Error('Configuração R2 inválida.');const b=unb64(raw.slice(3));return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},await cryptoKey(),b.slice(12))));}
export async function r2Config(){const value=await readPrivateSetting(R2_CONFIG);return value?openR2(value):null;}
export function validateR2(raw:Partial<R2Config>,existing?:R2Config|null):R2Config{
 const accountId=String(raw.accountId||'').trim().toLowerCase();if(accountId!==R2_ACCOUNT)throw new Error('Use a conta Cloudflare vinculada aos dois buckets do Jornal Balcão.');
 const accessKeyId=String(raw.accessKeyId||existing?.accessKeyId||'').trim();const secretAccessKey=String(raw.secretAccessKey||existing?.secretAccessKey||'').trim();
 if(!/^[a-f0-9]{32}$/i.test(accessKeyId)||!/^[a-f0-9]{64}$/i.test(secretAccessKey))throw new Error('Informe o Access Key ID e a Secret Access Key da API S3 do R2.');
 if(existing&&accessKeyId!==existing.accessKeyId&&!raw.secretAccessKey)throw new Error('Ao trocar o Access Key ID, informe também a Secret Access Key correspondente.');
 return {accountId,accessKeyId,secretAccessKey,enabled:raw.enabled===true};
}
export async function saveR2(c:R2Config){await writePortalSettings({[R2_CONFIG]:await seal(c)});}
export function publicR2(c:R2Config|null){return {configured:!!c,accountId:R2_ACCOUNT,accessKeyHint:c?.accessKeyId?'••••'+c.accessKeyId.slice(-4):'',enabled:c?.enabled===true,mediaBucket:MEDIA_BUCKET,contentBucket:CONTENT_BUCKET,mediaUrl:'https://media.jornalbalcao.com.br',encryptionReady:r2EncryptionReady()};}
const esc=(s:string)=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
function safeKey(key:string){if(!key||key.length>1024||/[\u0000-\u001f\\]/.test(key)||key.split('/').some(s=>s==='.'||s==='..'||!s))throw new Error('Caminho de armazenamento inválido.');return key;}
function bytes(v:ArrayBuffer|ArrayBufferView|Blob|string):Promise<Uint8Array<ArrayBuffer>>{if(typeof v==='string')return Promise.resolve(enc.encode(v));if(v instanceof Blob)return v.arrayBuffer().then(x=>new Uint8Array(x));if(v instanceof ArrayBuffer)return Promise.resolve(new Uint8Array(v));return Promise.resolve(new Uint8Array(new Uint8Array(v.buffer,v.byteOffset,v.byteLength)));}
const xmlUnescape=(s:string)=>s.replace(/&(amp|lt|gt|quot|apos);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[x as 'amp']||''));
const xmlEscape=(s:string)=>s.replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[x as '&']||''));
export async function r2Request(c:R2Config,bucket:string,method:string,key='',query:Record<string,string>={},payload?:Uint8Array<ArrayBuffer>,extra?:HeadersInit,clock=new Date()){
 if(c.accountId!==R2_ACCOUNT||![MEDIA_BUCKET,CONTENT_BUCKET].includes(bucket))throw new Error('Bucket não autorizado.');
 if(key)safeKey(key);
 const host=c.accountId+'.r2.cloudflarestorage.com',path='/'+bucket+(key?'/'+key.split('/').map(esc).join('/'):'');
 const params=Object.entries(query).map(([k,v])=>[esc(k),esc(v)]).sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1])).map(([k,v])=>k+'='+v).join('&');
 const timestamp=clock.toISOString().replace(/[:-]|\.\d{3}/g,''),day=timestamp.slice(0,8),payloadHash=await hash(payload||new Uint8Array());
 const headers=new Headers(extra);headers.set('x-amz-date',timestamp);headers.set('x-amz-content-sha256',payloadHash);const signed=new Map<string,string>([['host',host]]);headers.forEach((value,key)=>signed.set(key.toLowerCase(),value.trim().replace(/\s+/g,' ')));
 const keys=[...signed.keys()].sort(),signedHeaders=keys.join(';'),canonicalHeaders=keys.map(k=>k+':'+signed.get(k)+'\n').join('');
 const scope=day+'/auto/s3/aws4_request',canonical=[method,path,params,canonicalHeaders,signedHeaders,payloadHash].join('\n');
 const keyDate=await hmac(enc.encode('AWS4'+c.secretAccessKey),day);const keyRegion=await hmac(keyDate,'auto');const keyService=await hmac(keyRegion,'s3');const signingKey=await hmac(keyService,'aws4_request');const signature=hex(await hmac(signingKey,['AWS4-HMAC-SHA256',timestamp,scope,await hash(enc.encode(canonical))].join('\n')));
 headers.set('Authorization',`AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`);
 return fetch('https://'+host+path+(params?'?'+params:''),{method,headers,body:payload,redirect:'error',signal:AbortSignal.timeout(30000)});
}
function ensure(r:Response,operation:string){if(!r.ok)throw new Error(`R2 ${operation}: HTTP ${r.status}.`);return r;}
export async function r2Head(c:R2Config,key:string,bucket=CONTENT_BUCKET){const r=await r2Request(c,bucket,'HEAD',key);if(r.status===404)return null;return ensure(r,'consulta');}
export async function checkR2(c:R2Config,write=false){
 const [a,b]=await Promise.all([r2Request(c,MEDIA_BUCKET,'GET','',{'list-type':'2','max-keys':'1'}),r2Request(c,CONTENT_BUCKET,'GET','',{'list-type':'2','max-keys':'1'})]);const mediaRead=a.ok,contentRead=b.ok;await a.body?.cancel();await b.body?.cancel();if(!write)return {mediaRead,contentRead,contentWrite:null};if(!contentRead)throw new Error('Sem permissão de leitura no bucket privado.');
 const key='sites-health/'+crypto.randomUUID()+'.txt';const data=enc.encode('balcao-r2-check');let created=false;
 try{const put=await r2Request(c,CONTENT_BUCKET,'PUT',key,{},data,{'if-none-match':'*','content-type':'text/plain'});ensure(put,'teste de gravação');created=true;await put.body?.cancel();const head=await r2Head(c,key);if(!head||Number(head.headers.get('content-length'))!==data.length)throw new Error('A gravação de teste não foi confirmada.');return {mediaRead,contentRead,contentWrite:true};}finally{if(created){const d=await r2Request(c,CONTENT_BUCKET,'DELETE',key);ensure(d,'limpeza do teste');await d.body?.cancel();}}
}
function metadataHeaders(options?:Parameters<R2Bucket['put']>[2]){const h=new Headers();if(options?.httpMetadata?.contentType)h.set('content-type',options.httpMetadata.contentType);if(options?.httpMetadata?.cacheControl)h.set('cache-control',options.httpMetadata.cacheControl);h.set('if-none-match','*');for(const [k,v] of Object.entries(options?.customMetadata||{})){if(/^[a-zA-Z0-9_-]{1,64}$/.test(k))h.set('x-amz-meta-'+k,encodeURIComponent(v).slice(0,1024));}return h;}
export function signedBucket(c:R2Config,prefix=DIRECT_PREFIX):R2Bucket{return {
 async get(key,options){const h=new Headers();if(options?.range)h.set('range',`bytes=${options.range.offset}-${options.range.offset+options.range.length-1}`);const r=await r2Request(c,CONTENT_BUCKET,'GET',prefix+safeKey(key),{},undefined,h);if(r.status===404)return null;ensure(r,'leitura');const len=Number(r.headers.get('content-range')?.split('/').at(-1)||r.headers.get('content-length')||'0');return {body:r.body,httpEtag:r.headers.get('etag')||'',size:len,writeHttpMetadata(headers){for(const name of ['content-type','cache-control','content-disposition','content-encoding','content-language']){const v=r.headers.get(name);if(v)headers.set(name,v);}}};},
 async put(key,value,options){if(value instanceof ReadableStream)throw new Error('Use envio multipart para arquivos em fluxo.');const data=await bytes(value);const r=await r2Request(c,CONTENT_BUCKET,'PUT',prefix+safeKey(key),{},data,metadataHeaders(options));ensure(r,'gravação');await r.body?.cancel();return {ok:true};},
 async createMultipartUpload(key,options){const path=prefix+safeKey(key);const h=metadataHeaders(options);h.delete('if-none-match');const start=ensure(await r2Request(c,CONTENT_BUCKET,'POST',path,{uploads:''},undefined,h),'início multipart');const id=xmlUnescape((await start.text()).match(/<UploadId>([^<]+)<\/UploadId>/)?.[1]||'');if(!id)throw new Error('R2 não retornou identificador multipart.');return {
 async uploadPart(partNumber,value){const data=await bytes(value);const r=ensure(await r2Request(c,CONTENT_BUCKET,'PUT',path,{partNumber:String(partNumber),uploadId:id},data),'envio de parte');const etag=r.headers.get('etag');await r.body?.cancel();if(!etag)throw new Error('R2 não confirmou a parte.');return {partNumber,etag};},
 async complete(parts){const xml='<CompleteMultipartUpload>'+parts.map(p=>`<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${xmlEscape(p.etag)}</ETag></Part>`).join('')+'</CompleteMultipartUpload>';const r=ensure(await r2Request(c,CONTENT_BUCKET,'POST',path,{uploadId:id},enc.encode(xml),{'content-type':'application/xml','if-none-match':'*'}),'finalização multipart');if(/<Error[ >]/.test(await r.text()))throw new Error('R2 não confirmou a finalização.');return {ok:true};},
 async abort(){const r=await r2Request(c,CONTENT_BUCKET,'DELETE',path,{uploadId:id});await r.body?.cancel();}
 };}
};}
// Legacy data always remains available. New files use the private external bucket
// only after the administrator has tested and enabled offload. The preexisting
// Cloudflare sync worker publishes eligible public media; no private object is
// uploaded into the public bucket by this adapter.
export async function mediaBucket(local:R2Bucket):Promise<R2Bucket>{
 let promise:Promise<R2Config|null>|undefined;const config=()=>promise??=(r2Config());
 const writer=async()=>{const cfg=await config();return cfg?.enabled?signedBucket(cfg):local;};
 return {get:async(key,opts)=>{const old=await local.get(key,opts);if(old)return old;const cfg=await config();if(!cfg)return null;return await signedBucket(cfg).get(key,opts)||signedBucket(cfg,UPLOAD_PREFIX).get(key,opts);},put:async(key,value,opts)=>(await writer()).put(key,value,opts),createMultipartUpload:async(key,opts)=>{const w=await writer();if(!w.createMultipartUpload)throw new Error('Upload multipart indisponível.');return w.createMultipartUpload(key,opts);}};
}

// Media backup sees the original binding and new direct uploads. Historical copies
// use a separate prefix so the archive cannot include the same file twice.
export async function mediaBackupBucket(local:R2Bucket):Promise<R2Bucket>{
 const base=await mediaBucket(local);return {...base,async list(options={}){
  if(!local.list)throw new Error('Inventário local indisponível.');const limit=Math.max(1,Math.min(500,options.limit||100));const cursor=options.cursor||'';
  if(!cursor.startsWith('external:')){const p=await local.list({...options,limit,cursor:cursor.startsWith('local:')?cursor.slice(6):cursor||undefined});if(p.truncated)return {...p,cursor:'local:'+p.cursor};const cfg=await r2Config();return cfg?{...p,truncated:true,cursor:'external:'}:p;}
  const cfg=await r2Config();if(!cfg)throw new Error('Configuração R2 indisponível durante o backup.');const query:Record<string,string>={'list-type':'2','max-keys':String(limit),prefix:DIRECT_PREFIX+(options.prefix||'')};if(cursor.slice(9))query['continuation-token']=cursor.slice(9);
  const response=ensure(await r2Request(cfg,CONTENT_BUCKET,'GET','',query),'inventário de uploads externos');const xml=await response.text();const objects=[...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(m=>{const key=xmlUnescape(m[1].match(/<Key>([\s\S]*?)<\/Key>/)?.[1]||'');const size=Number(m[1].match(/<Size>(\d+)<\/Size>/)?.[1]||'0');const etag=xmlUnescape(m[1].match(/<ETag>([^<]+)<\/ETag>/)?.[1]||'').replaceAll('"','');if(!key.startsWith(DIRECT_PREFIX)||!Number.isSafeInteger(size))throw new Error('Inventário R2 inválido.');return {key:key.slice(DIRECT_PREFIX.length),size,etag};});const truncated=/<IsTruncated>true<\/IsTruncated>/.test(xml),next=xmlUnescape(xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/)?.[1]||'');if(truncated&&!next)throw new Error('Paginação R2 incompleta.');return {objects,truncated,cursor:truncated?'external:'+next:undefined};
 }};
}
