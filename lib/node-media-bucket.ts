import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,open,readdir,rename,link,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
type Opt=Parameters<R2Bucket['put']>[2];
type Value=Parameters<R2Bucket['put']>[1];
type Metadata={key:string;etag:string;httpMetadata?:{contentType?:string;cacheControl?:string}};
const root=()=>resolve(process.env.MEDIA_STORAGE_DIR||'.data/media');
function valid(key:string){if(!key||key.length>1024||/[\x00-\x1f\\]/.test(key)||key.split('/').some(s=>s==='.'||s==='..'))throw Error('Chave de mídia inválida');return key;}
const target=(key:string)=>join(root(),createHash('sha256').update(valid(key)).digest('hex')+'.object');
function readable(value:Value):Readable{
 if(typeof value==='string')return Readable.from([Buffer.from(value)]);
 if(value instanceof Blob)return Readable.fromWeb(value.stream() as never);
 if(value instanceof ReadableStream)return Readable.fromWeb(value as never);
 if(ArrayBuffer.isView(value))return Readable.from([Buffer.from(value.buffer,value.byteOffset,value.byteLength)]);
 return Readable.from([Buffer.from(value)]);
}
async function info(file:string){
 const handle=await open(file,'r');
 try{const prefix=Buffer.alloc(4);if((await handle.read(prefix,0,4,0)).bytesRead!==4)throw Error('Mídia inválida');
 const count=prefix.readUInt32BE();if(count>65536)throw Error('Metadados inválidos');
 const bytes=Buffer.alloc(count);await handle.read(bytes,0,count,4);
 const meta=JSON.parse(bytes.toString()) as Metadata;const size=(await handle.stat()).size-4-count;
 return {meta,offset:4+count,size};}finally{await handle.close();}
}
const absent=(e:unknown)=>typeof e==='object'&&e!==null&&'code' in e&&e.code==='ENOENT';
export class NodeMediaBucket implements R2Bucket{
 async put(key:string,value:Value,options?:Opt){
  await mkdir(root(),{recursive:true,mode:0o700});const dest=target(key),temp=join(root(),'.tmp-'+randomUUID());
  const meta={key,etag:'"'+randomUUID()+'"',httpMetadata:options?.httpMetadata};
  const header=Buffer.from(JSON.stringify(meta)),prefix=Buffer.alloc(4);prefix.writeUInt32BE(header.length);
  try{const source=readable(value);
   await pipeline(Readable.from((async function*(){yield prefix;yield header;for await(const chunk of source)yield chunk;})()),createWriteStream(temp,{flags:'wx',mode:0o600}));
   if(options?.onlyIf?.etagMatches){const existing=await info(dest).catch(e=>{if(absent(e))return null;throw e;});if(existing?.meta.etag!==options.onlyIf.etagMatches)throw Error('Condição de gravação não atendida');}
   if(options?.onlyIf?.etagDoesNotMatch==='*'){try{await link(temp,dest);}catch(e){if(typeof e==='object'&&e!==null&&'code' in e&&e.code==='EEXIST')return null;throw e;}}
   else await rename(temp,dest);
   return {key,etag:meta.etag};
  }finally{await rm(temp,{force:true});}
 }
 async get(key:string,options?:{range?:{offset:number;length:number}}){
  const dest=target(key);try{const {meta,offset,size}=await info(dest);if(meta.key!==key)throw Error('Chave incorreta');
   const start=options?.range?.offset||0,end=Math.min(size,start+(options?.range?.length||size));
   const stream=end>start?Readable.toWeb(createReadStream(dest,{start:offset+start,end:offset+end-1})) as ReadableStream<Uint8Array>:new ReadableStream<Uint8Array>({start(c){c.close();}});
   return {body:stream,httpEtag:meta.etag,size,writeHttpMetadata(headers:Headers){if(meta.httpMetadata?.contentType)headers.set('content-type',meta.httpMetadata.contentType);if(meta.httpMetadata?.cacheControl)headers.set('cache-control',meta.httpMetadata.cacheControl);}};
  }catch(e){if(absent(e))return null;throw e;}
 }
 async list(options?:{prefix?:string;cursor?:string;limit?:number}){
  const files=(await readdir(root()).catch(e=>{if(absent(e))return [] as string[];throw e;})).filter(f=>/^[a-f0-9]{64}\.object$/.test(f)).sort();
  const limit=Math.max(1,Math.min(options?.limit||1000,1000)),objects:Array<{key:string;size:number;etag:string}>=[];let cursor=options?.cursor,truncated=false;
  for(const file of files){if(cursor&&file<=cursor)continue;const result=await info(join(root(),file)).catch(e=>{if(absent(e))return null;throw e;});if(!result||!result.meta.key.startsWith(options?.prefix||''))continue;if(objects.length>=limit){truncated=true;break;}objects.push({key:result.meta.key,size:result.size,etag:result.meta.etag});cursor=file;}
  return {objects,truncated,cursor:truncated?cursor:undefined};
 }
 async delete(keys:string|string[]){for(const key of Array.isArray(keys)?keys:[keys])await rm(target(key),{force:true});}
}
