import {readPrivateSetting,writePortalSettings} from '../db/settings';
import {ARCHIVE_PREFIX,UPLOAD_PREFIX,signedBucket,r2Head,type R2Config} from './r2-external';
import {storeVideoStream} from './store-video-stream';
import {history} from './backup-v2';
export const COPY_INVENTORY='_private_r2_control/inventory.json';
export const COPY_JOB='_private_r2_copy_job';
export type Item={key:string;size:number;etag?:string;kind:'media'|'backup';};
export type Inventory={id:string;createdAt:string;items:Item[];totalBytes:number;excluded:number;includeBackups:boolean;};
export type CopyJob={id:string;inventoryId:string;index:number;total:number;copied:number;skipped:number;doneBytes:number;totalBytes:number;status:'copying'|'complete';last?:string;};
export async function readInventory(bucket:R2Bucket){const object=await bucket.get(COPY_INVENTORY);return object?.body?await new Response(object.body).json() as Inventory:null;}
export async function saveInventory(bucket:R2Bucket,inv:Inventory){await bucket.put(COPY_INVENTORY,JSON.stringify(inv),{httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});}
export async function readValue<T>(key:string){const x:unknown=await readPrivateSetting(key);return x&&typeof x==='object'?x as T:null;}
export async function inventory(env:{DB:D1Database;BUCKET:R2Bucket},owner:string,includeBackups:boolean):Promise<Inventory>{
 if(!env.BUCKET.list)throw new Error('Inventário não disponível.');let cursor:string|undefined,excluded=0;const items:Item[]=[];
 const approved=new Map<string,{size:number}>();if(includeBackups){for(const record of await history(env,owner)){if(!['complete','partial'].includes(record.status))continue;for(const a of record.metadata.artifacts){if(typeof a.key==='string'&&a.key.startsWith('_private_exports/'+record.id+'/')&&/\.(zip|json)$/i.test(a.key))approved.set(a.key,{size:Number(a.size)});}}}
 do{const page=await env.BUCKET.list({limit:500,...(cursor?{cursor}:{})});for(const o of page.objects){const privateKey=o.key.startsWith('_private_');const artifact=approved.get(o.key);if((privateKey&&!artifact)||o.key.startsWith('ai-call-campaigns/')){excluded++;continue;}if(artifact&&artifact.size!==o.size){excluded++;continue;}if(!privateKey&&!/\.(?:png|jpe?g|webp|avif|gif|svg|mp4|webm|mov|pdf|mp3|wav|ogg|m4a|ico)$/i.test(o.key)){excluded++;continue;}items.push({...o,kind:privateKey?'backup':'media'});if(items.length>12000)throw new Error('Inventário excede o limite de 12 mil objetos nesta operação.');}if(page.truncated&&!page.cursor)throw new Error('Paginação da origem incompleta.');cursor=page.truncated?page.cursor:undefined;}while(cursor);
 return {id:crypto.randomUUID(),createdAt:new Date().toISOString(),items,totalBytes:items.reduce((n,t)=>n+t.size,0),excluded,includeBackups};
}
export function inventoryInfo(inv:Inventory|null){return inv?{id:inv.id,createdAt:inv.createdAt,count:inv.items.length,mediaCount:inv.items.filter(x=>x.kind==='media').length,backupCount:inv.items.filter(x=>x.kind==='backup').length,totalBytes:inv.totalBytes,excluded:inv.excluded,includeBackups:inv.includeBackups}:null;}
const cleanEtag=(s:string)=>s.replaceAll('"','');
export async function copyOne(c:R2Config,source:R2Bucket,item:Item){
 const prefix=item.kind==='backup'?ARCHIVE_PREFIX:UPLOAD_PREFIX;const target=prefix+item.key;const already=await r2Head(c,target);
 if(already){const sourceTag=already.headers.get('x-amz-meta-sourceetag');if(Number(already.headers.get('content-length'))===item.size&&item.etag&&sourceTag===encodeURIComponent(cleanEtag(item.etag)))return 'skipped' as const;throw new Error('Objeto já existe sem correspondência de integridade: '+item.key+'. Não foi sobrescrito.');}
 const o=await source.get(item.key);if(!o?.body||o.size!==item.size||item.etag&&cleanEtag(o.httpEtag)!==cleanEtag(item.etag)){await o?.body?.cancel();throw new Error('Arquivo original alterado ou indisponível: '+item.key);}
 const headers=new Headers();o.writeHttpMetadata(headers);const type=headers.get('content-type')||'application/octet-stream';const hash=item.etag?cleanEtag(item.etag):cleanEtag(o.httpEtag);const meta={sourceetag:hash};
 if(item.size<=5*1024*1024){const data=await new Response(o.body).arrayBuffer();if(data.byteLength!==item.size)throw new Error('Arquivo incompleto.');await signedBucket(c,prefix).put(item.key,data,{httpMetadata:{contentType:type,cacheControl:'private, no-store'},customMetadata:meta});}
 else{
  // Use fixed-size multipart chunks and carry the source version into metadata.
  const bucket=signedBucket(c,prefix),create=bucket.createMultipartUpload!;const wrapped:R2Bucket={...bucket,createMultipartUpload:(key,opts)=>create(key,{...opts,httpMetadata:{...opts?.httpMetadata,cacheControl:'private, no-store'},customMetadata:meta})};await storeVideoStream(wrapped,item.key,o.body,item.size,type);
 }
 const h=await r2Head(c,target);if(!h||Number(h.headers.get('content-length'))!==item.size)throw new Error('Tamanho no destino não confere: '+item.key);return 'copied' as const;
}
