import {mediaBackupBucket} from './r2-external';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {exportManifest,exportPage, type ExportManifest} from './database-json-export';
import {zipStream,safeEntry,sha256,type ZipEntry} from './backup-format';
import {SITE_URL} from './site-url';
export type BackupEnv={DB:D1Database;BUCKET:R2Bucket;ASSETS?:Fetcher};
type Entry={name:string;key:string;size:number;sha256:string;mime?:string;target?:string;offset?:number;originalSize?:number;jsonRows?:boolean};
export type Artifact={filename:string;key:string;size:number;sha256:string;files:number};
export type Job={id:string;owner:string;type:'database'|'project'|'media';status:string;createdAt:string;completedAt?:string;phase:string;progress:number;tableIndex:number;offset:number;manifest?:ExportManifest;entries:Entry[];counts:Record<string,number>;references:Array<{url:string;table:string;id:unknown}>;warnings:string[];artifacts:Artifact[];cursor?:string;mediaOffset?:number;mediaEtag?:string;volumeIndex:number;error?:string};
export const ROOT='_private_exports/';
const enc=new TextEncoder();
const json=(value:unknown)=>enc.encode(JSON.stringify(value));
const stateKey=(id:string)=>ROOT+id+'/state.json';
const validId=(id:string)=>{if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Identificador de backup inválido.');return id;};
export async function readObject(env:BackupEnv,key:string){const o=await env.BUCKET.get(key);if(!o?.body)throw new Error('Arquivo indisponível.');return o;}
export async function getState(env:BackupEnv,id:string):Promise<Job>{return new Response((await readObject(env,stateKey(validId(id)))).body).json();}
export async function history(env:BackupEnv,owner:string){return (await env.DB.prepare('SELECT id,type,owner,status,created_at,completed_at,filename,storage_path,size_bytes,record_count,file_count,progress,integrity_hash,error,metadata,expires_at FROM backup_history WHERE owner=? ORDER BY created_at DESC LIMIT 200').bind(owner).all<any>()).results.map(r=>{const meta=JSON.parse(r.metadata);return {...r,metadata:{artifacts:meta.artifacts||[],warnings:meta.warnings||[],tableCount:meta.tableCount||0,mediaCounts:meta.mediaCounts,phase:meta.phase,tokenActive:!!meta.tokenHash,tokenExpiresAt:meta.tokenExpiresAt},url:'/db/exportacao/'+r.id};});}
export async function createExport(env:BackupEnv,owner:string,type:Job['type']){
 if(!['database','project','media'].includes(type))throw new Error('Tipo de backup inválido.');
 if(!env.BUCKET.list||!env.BUCKET.createMultipartUpload)throw new Error('Armazenamento privado multipart indisponível neste ambiente.');
 const j:Job={id:crypto.randomUUID(),owner,type,status:'queued',createdAt:new Date().toISOString(),phase:type==='project'?'source':'schema',progress:0,tableIndex:0,offset:0,entries:[],counts:{},references:[],warnings:[],artifacts:[],volumeIndex:0};
 await env.BUCKET.put(stateKey(j.id),json(j));
 await env.DB.prepare('INSERT INTO backup_history(id,type,owner,status,created_at,filename,metadata) VALUES(?,?,?,?,?,?,?)').bind(j.id,type,owner,j.status,j.createdAt,`jornal-balcao-${type}-${j.id}.${type==='database'?'json':'zip'}`,JSON.stringify({phase:j.phase})).run();
 return j;
}
async function save(env:BackupEnv,j:Job,lease:string){
 // Only the holder of the database lease can publish progress or artifacts.
 const held=await env.DB.prepare('SELECT id FROM backup_history WHERE id=? AND lock_token=? AND lock_until>?').bind(j.id,lease,Date.now()).first();
 if(!held)throw new Error('Processamento pausado; a tarefa será retomada.');
 await env.BUCKET.put(stateKey(j.id),json(j));
 const mediaFiles=[...new Map(j.entries.filter(e=>e.target).map(e=>[e.target,e])).values()];
 const mediaCounts={images:mediaFiles.filter(e=>e.mime?.startsWith('image/')).length,videos:mediaFiles.filter(e=>e.mime?.startsWith('video/')).length,files:mediaFiles.length,originalBytes:mediaFiles.reduce((n,e)=>n+(e.originalSize||0),0)};
 const metadata={mediaCounts,artifacts:j.artifacts,warnings:j.warnings,tableCount:j.manifest?.tables.length||0,phase:j.phase};
 await env.DB.prepare(`UPDATE backup_history SET status=?,completed_at=?,storage_path=?,size_bytes=?,record_count=?,file_count=?,progress=?,integrity_hash=?,error=?,metadata=json_patch(metadata,?) WHERE id=? AND lock_token=?`).bind(j.status,j.completedAt||null,j.artifacts[0]?.key||null,j.artifacts.reduce((n,a)=>n+a.size,0),Object.values(j.counts).reduce((a,b)=>a+b,0),j.entries.length,j.progress,j.artifacts[0]?.sha256||null,j.error||null,JSON.stringify(metadata),j.id,lease).run();
}
async function add(env:BackupEnv,j:Job,name:string,data:Uint8Array,extra:Partial<Entry>={}){
 safeEntry(name);const key=ROOT+j.id+'/parts/'+String(j.entries.length).padStart(8,'0');await env.BUCKET.put(key,data);
 const e={name,key,size:data.length,sha256:await sha256(data),...extra};j.entries.push(e);return e;
}
function references(j:Job,table:string,rows:Record<string,unknown>[]){
 for(const row of rows){const text=JSON.stringify(row);for(const match of text.matchAll(/(?:https:\/\/[^"\\\s]+)?\/api\/media\/[^"\\\s?]+|https:\/\/[^"\\\s]+\.(?:png|jpe?g|webp|gif|mp4|webm|pdf)(?:\?[^"\\\s]*)?/gi)){
  if(j.references.length>=25000){if(!j.warnings.includes('Referências limitadas a 25 mil; os arquivos locais continuam incluídos.'))j.warnings.push('Referências limitadas a 25 mil; os arquivos locais continuam incluídos.');return;}
  j.references.push({url:match[0],table,id:row.id??row.user_id??null});
 }}
}
async function openEntry(env:BackupEnv,e:Entry){const o=await readObject(env,e.key);return o.body!;}
async function persistStream(env:BackupEnv,key:string,stream:ReadableStream<Uint8Array>,mime:string){
 if(!env.BUCKET.createMultipartUpload)throw new Error('Multipart indisponível.');
 const upload=await env.BUCKET.createMultipartUpload(key,{httpMetadata:{contentType:mime,cacheControl:'private, no-store'}}),parts:R2UploadedPart[]=[];
 const hash=createHash('sha256');const reader=stream.getReader();let size=0,used=0;let buffer=new Uint8Array(8*1024*1024);
 try{while(true){const {done,value}=await reader.read();if(done)break;hash.update(value);size+=value.length;let offset=0;while(offset<value.length){const n=Math.min(buffer.length-used,value.length-offset);buffer.set(value.subarray(offset,offset+n),used);used+=n;offset+=n;if(used===buffer.length){parts.push(await upload.uploadPart(parts.length+1,buffer));buffer=new Uint8Array(buffer.length);used=0;}}}if(used||!parts.length)parts.push(await upload.uploadPart(parts.length+1,buffer.subarray(0,used)));await upload.complete(parts);
 const stored=await readObject(env,key);if(stored.size!==size)throw new Error('Tamanho armazenado divergente.');return {key,size,sha256:hash.digest('hex')};
 }catch(e){await upload.abort().catch(()=>{});throw e;}finally{reader.releaseLock();}
}
function streamParts(parts:Array<string|Entry>,env:BackupEnv){let index=0,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;return new ReadableStream<Uint8Array>({async pull(c){try{while(true){if(reader){const n=await reader.read();if(!n.done){c.enqueue(n.value);return;}reader.releaseLock();reader=undefined;}if(index===parts.length){c.close();return;}const part=parts[index++];if(typeof part==='string'){c.enqueue(enc.encode(part));return;}if(part.jsonRows){const text=await new Response((await readObject(env,part.key)).body).text();c.enqueue(enc.encode(text.slice(1,-1)));return;}reader=(await openEntry(env,part)).getReader();}}catch(e){c.error(e);}},async cancel(){await reader?.cancel();}});}
async function sourceBundle(){const {sourceArchive}=await import('./backup-source.generated');return JSON.parse(gunzipSync(Buffer.from(sourceArchive,'base64')).toString('utf8')) as {files:Array<{name:string;base64:string}>;assets:Array<{name:string;size:number;sha256:string}>;exclusions:string[]};}
export async function advance(env:BackupEnv,j:Job){
 if(j.phase==='schema'){j.manifest=await exportManifest(env.DB);j.phase='tables';return;}
 if(j.phase==='tables'){
  const table=j.manifest!.tables[j.tableIndex];
  if(!table){j.offset=0;j.phase=j.type==='database'?'assemble-json':'media';return;}
  const page=await exportPage(env.DB,table.name,j.offset,table.count);references(j,table.name,page.rows);
  if(j.type==='database')await add(env,j,`database/${table.name}/${j.offset}.json`,json(page.rows));
  j.counts[table.name]=(j.counts[table.name]||0)+page.rows.length;
  if(page.nextOffset===null){j.tableIndex++;j.offset=0;}else j.offset=page.nextOffset;
  j.progress=Math.floor(j.tableIndex/j.manifest!.tables.length*(j.type==='database'?80:20));return;
 }
 if(j.phase==='assemble-json'){
  const manifest=j.manifest!;const check=await exportManifest(env.DB);
  if(JSON.stringify(check.tables.map(t=>[t.name,t.count,t.columns]))!==JSON.stringify(manifest.tables.map(t=>[t.name,t.count,t.columns])))throw new Error('Estrutura ou contagem mudou durante a exportação; gere novamente.');
  const total=Object.values(j.counts).reduce((a,b)=>a+b,0);const parts:Array<string|Entry>=[JSON.stringify({format:manifest.format,metadata:{project:'Jornal Balcão',format_version:'1.0',source_url:SITE_URL,generated_at:j.createdAt,database_engine:'sqlite-d1',total_tables:manifest.tables.length,total_records:total},startedAt:j.createdAt,notes:manifest.notes,schema:manifest.tables,relationships:manifest.tables.map(t=>({table:t.name,foreignKeys:t.foreignKeys})),media:j.references}).slice(0,-1)+',"tables":{'];
  for(const [i,t] of manifest.tables.entries()){
   if(i)parts.push(',');parts.push(JSON.stringify(t.name)+':'+JSON.stringify(t).slice(0,-1)+',"rows":[');
   const chunks=j.entries.filter(e=>e.name.startsWith(`database/${t.name}/`));
   for(const [n,e] of chunks.filter(e=>e.size>2).entries()){if(n)parts.push(',');parts.push({...e,jsonRows:true});}
   parts.push(']}');
  }
  parts.push('},"summary":'+JSON.stringify({completedAt:new Date().toISOString(),tableCount:manifest.tables.length,totalRows:total,counts:j.counts,complete:true})+'}');
  const filename=`jornal-balcao-dados-${j.id}.json`;const stored=await persistStream(env,ROOT+j.id+'/'+filename,streamParts(parts,env),'application/json; charset=utf-8');j.artifacts=[{...stored,filename,files:1}];j.phase='done';return;
 }
 if(j.phase==='source'){
  const bundle=await sourceBundle();
  for(const f of bundle.files.slice(j.offset,j.offset+15))await add(env,j,f.name,new Uint8Array(Buffer.from(f.base64,'base64')));
  j.offset+=15;j.progress=Math.min(60,Math.floor(j.offset/bundle.files.length*60));
  if(j.offset>=bundle.files.length){j.offset=0;j.phase='static';}return;
 }
 if(j.phase==='static'){
  const bundle=await sourceBundle(),asset=bundle.assets[j.offset];
  if(asset){if(!env.ASSETS)throw new Error('Arquivos estáticos indisponíveis.');const r=await env.ASSETS.fetch(new Request(new URL(asset.name.replace(/^public/,''),SITE_URL)));if(!r.ok)throw new Error('Arquivo fonte estático indisponível: '+asset.name);const data=new Uint8Array(await r.arrayBuffer());if(data.length!==asset.size||await sha256(data)!==asset.sha256)throw new Error('Arquivo estático mudou: '+asset.name);await add(env,j,asset.name,data);j.offset++;return;}
  await add(env,j,'BACKUP-SOURCE-MANIFEST.json',json({project:'Jornal Balcão',format:'source/1',files:j.entries.map(({key,...e})=>e),exclusions:bundle.exclusions}));j.phase='zip';return;
 }
 if(j.phase==='media'){
  const storage=await mediaBackupBucket(env.BUCKET);
  const page=await storage.list!({limit:1,...(j.cursor?{cursor:j.cursor}:{})});const o=page.objects[0];
  if(o&&!o.key.startsWith('_private_')){
   safeEntry(o.key);const offset=j.mediaOffset||0;const length=Math.min(8*1024*1024,o.size-offset);
   if(j.mediaEtag&&o.etag!==j.mediaEtag)throw new Error('Mídia alterada durante a leitura: '+o.key);
   const body=await storage.get(o.key);if(!body?.body)throw new Error('Mídia indisponível: '+o.key);if(body.httpEtag.replaceAll('"','')!==o.etag&&o.etag)throw new Error('Mídia mudou durante a exportação.');
   await body.body?.cancel();
   const slice=await storage.get(o.key,{range:{offset,length}});if(!slice)throw new Error('Mídia removida: '+o.key);
   const h=new Headers();slice.writeHttpMetadata(h);const data=new Uint8Array(await new Response(slice.body).arrayBuffer());if(data.length!==length)throw new Error('Parte de mídia incompleta.');
   const name=o.size>8*1024*1024?`parts/${encodeURIComponent(o.key)}/${String(offset).padStart(14,'0')}.part`:'media/'+o.key;
   await add(env,j,name,data,{mime:h.get('content-type')||'application/octet-stream',target:o.key,offset,originalSize:o.size});
   if(offset+length<o.size){j.mediaOffset=offset+length;j.mediaEtag=o.etag;return;}
  }
  j.mediaOffset=undefined;j.mediaEtag=undefined;
  if(page.truncated){j.cursor=page.cursor;}else{j.offset=0;j.phase='media-manifest';}return;
 }
 if(j.phase==='media-manifest'){
  const files=j.entries.map(({key,...e})=>({...e,originalUrl:SITE_URL+'/api/media/'+encodeURIComponent(e.target!),associations:j.references.filter(r=>{try{return decodeURIComponent(new URL(r.url,SITE_URL).pathname.split('/api/media/')[1]||'')===e.target;}catch{return false;}})}));
  const external=j.references.filter(r=>new URL(r.url,SITE_URL).origin!==new URL(SITE_URL).origin);const missing=j.references.filter(r=>r.url.includes('/api/media/')&&!files.some(f=>f.associations.includes(r)));
  if(external.length)j.warnings.push(`${external.length} referências externas não copiadas; autorização externa não configurada.`);if(missing.length)j.warnings.push(`${missing.length} referências de mídia indisponíveis.`);
  await add(env,j,'media-manifest.json',json({project:'Jornal Balcão',format:'media/1',generatedAt:j.createdAt,files,external,missing,assembly:'Agrupe por target e concatene as partes em ordem de offset; cada parte tem SHA-256.'}));j.phase='zip';return;
 }
 if(j.phase==='zip'){
  const manifest=j.entries.find(e=>e.name==='media-manifest.json');const content=j.entries.filter(e=>e!==manifest);const groups:Entry[][]=[[]];let size=0;
  for(const e of content){if(size+e.size>16*1024*1024&&groups.at(-1)!.length){groups.push([]);size=0;}groups.at(-1)!.push(e);size+=e.size;}
  const group=groups[j.volumeIndex];if(!group){j.phase='done';return;}
  const entries=manifest?[...group,manifest]:group;
  const filename=`jornal-balcao-${j.type}-${j.id}${groups.length>1?'-parte-'+(j.volumeIndex+1):''}.zip`;
  const stored=await persistStream(env,ROOT+j.id+'/'+filename,zipStream(entries.map(e=>({name:e.name,size:e.size,open:()=>openEntry(env,e)}))),'application/zip');
  j.artifacts.push({...stored,filename,files:entries.length});j.volumeIndex++;j.progress=80+Math.floor(j.volumeIndex/groups.length*19);return;
 }
 if(j.phase==='done'){j.status=j.warnings.length?'partial':'complete';j.progress=100;j.completedAt=new Date().toISOString();}
}
export async function runExport(env:BackupEnv,id:string,budgetMs=20000){
 const lease=crypto.randomUUID();const claimed=await env.DB.prepare(`UPDATE backup_history SET lock_until=?,lock_token=?,status='processing' WHERE id=? AND status IN ('queued','processing') AND lock_until<?`).bind(Date.now()+120000,lease,validId(id),Date.now()).run();if(!claimed.meta.changes)return;
 const j=await getState(env,id);j.status='processing';const until=Date.now()+budgetMs;
 try{do{await advance(env,j);await save(env,j,lease);}while(j.status==='processing'&&Date.now()<until);}
 catch(e){j.status='error';j.error=e instanceof Error?e.message:'Falha no processamento.';await save(env,j,lease);}
 finally{await env.DB.prepare('UPDATE backup_history SET lock_until=0,lock_token=NULL WHERE id=? AND lock_token=?').bind(id,lease).run();}
}
export async function resumePending(env:BackupEnv){const pending=await env.DB.prepare("SELECT id FROM backup_history WHERE status IN ('queued','processing') AND lock_until<? ORDER BY created_at LIMIT 1").bind(Date.now()).first<{id:string}>();if(pending)await runExport(env,pending.id);}
export async function removeExport(env:BackupEnv,id:string,owner:string){const row=await env.DB.prepare('SELECT id FROM backup_history WHERE id=? AND owner=? AND lock_until<?').bind(validId(id),owner,Date.now()).first();if(!row)throw new Error('Backup em processamento ou indisponível.');await env.DB.prepare("UPDATE backup_history SET status='cancelled',metadata=json_remove(metadata,'$.tokenHash') WHERE id=?").bind(id).run();let cursor:string|undefined;do{const list=await env.BUCKET.list!({prefix:ROOT+id+'/',limit:1000,...(cursor?{cursor}:{})});if(list.objects.length)await env.BUCKET.delete!(list.objects.map(o=>o.key));cursor=list.truncated?list.cursor:undefined;}while(cursor);}
