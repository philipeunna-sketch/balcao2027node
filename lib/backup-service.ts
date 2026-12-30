import { portableRow, migrateDomain, safeEntry, sha256, BACKUP_FORMAT, zipStream } from './backup-format';
import { readPortalSettings, writePortalSettings } from '../db/settings';
import { defaultRobots } from './seo-admin';
import { SITE_URL } from './site-url';
import { publicAssetPaths } from './public-asset-manifest';
const ROOT='_private_backups/';
const excluded=/^portal_(admins|admin_profiles|admin_sessions|customer_sessions|password_resets|registration_verifications|registration_delivery_limits|admin_login_attempts|social_auth_flows|social_auth_grants|social_link_attempts|social_identities)$/;
const ident=(s:string)=>{if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s))throw new Error('Identificador inválido.');return '"'+s+'"';};
type Entry={name:string;key:string;size:number;sha256:string;target?:string;mime?:string};
type Job={id:string;owner:number|string;createdAt:string;expiresAt:number;mode:string;status:string;tableIndex:number;offset:number;tables:any[];entries:Entry[];counts:Record<string,number>;mediaCursor?:string;warnings:string[];phase:string;step:number;sourceDomain:string;targetDomain?:string;references?:string[];externalMedia?:string[];mediaEtag?:string;type?:string;importIndex?:number};
async function runtime(){
 const env=(await import('cloudflare:workers')).env;
 if(!env.BUCKET.list||!env.BUCKET.delete||process.env.APP_RUNTIME!=='cloudflare'&&process.env.APP_RUNTIME==='node'||process.env.APP_RUNTIME==='vercel')throw new Error('Este ambiente precisa de adaptador de backup com armazenamento privado e banco compatível.');
 return env as typeof env & {BUCKET:R2Bucket & Required<Pick<R2Bucket,'list'|'delete'>>};
}
async function bytes(key:string){const{BUCKET}=await runtime();const o=await BUCKET.get(key);if(!o)throw new Error('Arquivo temporário ausente ou expirado.');return new Uint8Array(await new Response(o.body).arrayBuffer());}
async function putJob(j:Job){const {BUCKET}=await runtime();await BUCKET.put(ROOT+j.id+'/job.json',JSON.stringify(j));}
export async function getJob(id:string,owner:number|string){if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Backup inválido.');const j=JSON.parse(new TextDecoder().decode(await bytes(ROOT+id+'/job.json'))) as Job;if(j.owner!==owner||j.expiresAt<Date.now())throw new Error('Backup expirado ou sem permissão.');return j;}
async function add(j:Job,name:string,data:Uint8Array,target?:string,mime?:string){safeEntry(name);const key=ROOT+j.id+'/files/'+name;const {BUCKET}=await runtime();await BUCKET.put(key,data);j.entries.push({name,key,size:data.length,sha256:await sha256(data),target,mime});}
async function addJson(j:Job,name:string,value:any){await add(j,name,new TextEncoder().encode(JSON.stringify(value)));}
async function schema(){const{DB}=await runtime();const tables=(await DB.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name LIKE 'portal_%' ORDER BY name").all<any>()).results.filter(t=>!excluded.test(t.name));for(const t of tables){t.columns=(await DB.prepare(`PRAGMA table_info(${ident(t.name)})`).all()).results;t.foreignKeys=(await DB.prepare(`PRAGMA foreign_key_list(${ident(t.name)})`).all()).results;}const sorted:any[]=[],pending=[...tables];while(pending.length){const i=pending.findIndex(t=>t.foreignKeys.every((f:any)=>f.table===t.name||!tables.some(x=>x.name===f.table)||sorted.some(x=>x.name===f.table)));if(i<0)throw new Error('Relacionamentos circulares exigem adaptador de restauração.');sorted.push(...pending.splice(i,1));}return sorted;}
export async function cleanupBackups(){const {BUCKET}=await runtime();const s=await readPortalSettings();const history=(s._private_backup_history||[]) as any[];let changed=false;for(const h of history.filter(h=>h.expiresAt<Date.now()&&!h.cleaned).slice(0,2)){const page=await BUCKET.list({prefix:ROOT+h.id+'/',limit:1000});if(page.objects.length)await BUCKET.delete(page.objects.map(x=>x.key));if(!page.truncated){h.cleaned=true;changed=true;}}if(changed)await writePortalSettings({_private_backup_history:history});}
export async function createJob(owner:number|string,mode:string,type='export'){
 if(!['full','database','settings'].includes(mode))throw new Error('Modalidade inválida.');await cleanupBackups();const settings=await readPortalSettings(),hours=Math.min(168,Math.max(1,Number(settings._private_backup_retention_hours)||24));
 const j:Job={id:crypto.randomUUID(),owner,createdAt:new Date().toISOString(),expiresAt:Date.now()+hours*3600000,mode,type,status:'running',phase:'database',tableIndex:0,offset:0,step:0,tables:type==='import'?[]:(await schema()).filter(t=>mode!=='settings'||t.name==='portal_settings'),entries:[],counts:{},warnings:[],sourceDomain:SITE_URL};
 await putJob(j);await writePortalSettings({_private_backup_history:[{id:j.id,owner,mode,type,createdAt:j.createdAt,expiresAt:j.expiresAt},...((settings._private_backup_history||[])as any[])].slice(0,100)});return j;
}
export async function advanceExport(j:Job,expectedStep:number){if(j.type==='import'||j.status==='ready')return j;if(j.step!==expectedStep)return j;const {DB,BUCKET}=await runtime();
 if(j.phase==='database'){
  const t=j.tables[j.tableIndex];if(t){const rows=(await DB.prepare(`SELECT * FROM ${ident(t.name)} ORDER BY rowid LIMIT 100 OFFSET ?`).bind(j.offset).all<Record<string,any>>()).results;const refs=new Set(j.references||[]),external=new Set(j.externalMedia||[]);for(const row of rows){const text=JSON.stringify(row);for(const m of text.matchAll(/\/api\/media\/([^"\\\s?]+)/g)){try{refs.add(decodeURIComponent(m[1]));}catch{}}for(const m of text.matchAll(/https:\/\/[^"\\\s]+\.(?:png|jpe?g|gif|webp|mp4|pdf)(?:\?[^"\\\s]*)?/gi)){if(!m[0].startsWith(SITE_URL))external.add(m[0]);}}j.references=[...refs];j.externalMedia=[...external];const safe=rows.map(r=>portableRow(t.name,r)).filter(Boolean);if(safe.length)await addJson(j,`database/${t.name}/${String(j.offset).padStart(12,'0')}.json`,safe);j.counts[t.name]=(j.counts[t.name]||0)+safe.length;j.offset+=rows.length;if(rows.length<100){j.offset=0;j.tableIndex++;}}
  else j.phase=j.mode==='full'?'media':'finish';
 }else if(j.phase==='media'){
  // Snapshot each R2 object in 4 MiB parts: bounded memory including large videos.
  const page=await BUCKET.list({limit:1,...(j.mediaCursor?{cursor:j.mediaCursor}:{})});
  if(page.objects.length){const o=page.objects[0];if(!o.key.startsWith('_private_')){
   if(j.mediaEtag&&o.etag&&j.mediaEtag!==o.etag)throw new Error('Mídia alterada durante a exportação. Reinicie o backup.');j.mediaEtag=o.etag;
   const parts=Math.max(1,Math.ceil(o.size/4194304));const existing=j.entries.filter(e=>e.target===o.key).length;
   if(existing<parts){const offset=existing*4194304,len=Math.min(4194304,o.size-offset);const body=await BUCKET.get(o.key,{range:{offset,length:len}});if(!body)throw new Error('Mídia removida durante exportação: '+o.key);const h=new Headers();body.writeHttpMetadata(h);await add(j,`arquivos/${encodeURIComponent(o.key)}/${existing}.part`,new Uint8Array(await new Response(body.body).arrayBuffer()),o.key,h.get('content-type')||'application/octet-stream');if(existing+1<parts){j.step++;await putJob(j);return j;}}
  }}
  j.mediaEtag=undefined;
  if(page.truncated)j.mediaCursor=page.cursor;else j.phase='static';
 }else if(j.phase==='static'){
  const i=j.counts._static||0;if(i<publicAssetPaths.length){const path=publicAssetPaths[i];const env=await runtime() as any;const r=await env.ASSETS.fetch(new Request(SITE_URL+path));if(!r.ok)j.warnings.push('Arquivo público ausente: '+path);else await add(j,'public/assets'+path,new Uint8Array(await r.arrayBuffer()),undefined,r.headers.get('content-type')||undefined);j.counts._static=i+1;}else j.phase='verify-media';
 }else if(j.phase==='verify-media'){
  const references=j.references||[],index=j.counts._verified||0;for(const key of references.slice(index,index+20)){if(!j.entries.some(e=>e.target===key))j.warnings.push('Mídia referenciada não encontrada no armazenamento: '+key);}j.counts._verified=index+20;if(j.counts._verified>=references.length)j.phase='finish';
 }else if(j.phase==='finish'){
  const settings=await readPortalSettings();await addJson(j,'database/estrutura.json',j.tables);await addJson(j,'database/relacionamentos.json',j.tables.map(t=>({table:t.name,foreignKeys:t.foreignKeys})));
  await add(j,'public/ads.txt',new TextEncoder().encode(String(settings.seo_ads_txt||'')));await add(j,'public/robots.txt',new TextEncoder().encode(String(settings.seo_robots_txt??defaultRobots)));
  const v=settings.google_verification_file as any;if(v?.name)await add(j,'public/verificacao-google/'+safeEntry(v.name),new TextEncoder().encode(v.content));
  await addJson(j,'migracao/versao.json',{format:BACKUP_FORMAT,database:'sqlite-d1',runtime:'Cloudflare Workers / Vinext',requires:['Código da mesma versão','D1 SQLite compatível','R2 compatível','Reconfigurar OAuth, SMTP e pagamentos','Redefinir senhas no destino'],sourceDomain:SITE_URL});
  await addJson(j,'migracao/dependencias-externas.json',j.externalMedia||[]);
  await addJson(j,'migracao/mapeamento.json',j.entries.filter(e=>e.target).map(({name,target,mime})=>({name,target,mime})));
  await addJson(j,'migracao/checksums.json',Object.fromEntries(j.entries.map(e=>[e.name,e.sha256])));
  await addJson(j,'manifest.json',{format:BACKUP_FORMAT,systemVersion:'202-seo-backup',mode:j.mode,createdAt:j.createdAt,completedAt:new Date().toISOString(),sourceDomain:SITE_URL,database:'sqlite-d1',counts:j.counts,files:j.entries.map(({key,...e})=>e),excluded:['Sessões de autenticação','Credenciais e tokens','Contas administrativas do destino são preservadas','Hashes de senha: substituídos; redefinição obrigatória'],warnings:[...j.warnings,'Links para serviços e mídias externas permanecem dependências externas.','Exportação em lotes; eventos recebidos durante a exportação podem variar. Não é snapshot transacional global.'],dependencies:['Implantar o código da mesma versão','D1 e R2 ou adaptadores compatíveis','Reconfigurar integrações no destino']});
  const total=j.entries.reduce((a,e)=>a+e.size+e.name.length*2+120,0);if(total>=0xffff0000||j.entries.length>=60000)throw new Error('Arquivo acima do limite de 4 GB ou 60 mil entradas. Use exportação de banco e transferência de mídias pelo provedor.');j.status='ready';
 }
 j.step++;await putJob(j);return j;
}
export function jobSummary(j:Job){return {id:j.id,status:j.status,phase:j.phase,step:j.step,table:j.tables[j.tableIndex]?.name,counts:j.counts,files:j.entries.length,expiresAt:j.expiresAt,warnings:j.warnings,importIndex:j.importIndex};}
export async function download(j:Job){if(j.status!=='ready'||j.type==='import')throw new Error('Exportação ainda não concluída.');return zipStream(j.entries.map(e=>({name:e.name,size:e.size,open:async()=>{const {BUCKET}=await runtime();const o=await BUCKET.get(e.key);if(!o?.body)throw new Error('Arquivo ausente.');return o.body;}})));}
export async function stageImport(j:Job,name:string,data:Uint8Array){if(j.type!=='import'||j.status!=='running')throw new Error('Importação inválida.');safeEntry(name);if(data.length>6*1024*1024)throw new Error('Entrada acima de 6 MB. Use o pacote original.');if(!/^(manifest\.json|database\/|arquivos\/|public\/|migracao\/)/.test(name))throw new Error('Entrada não permitida.');j.entries=j.entries.filter(e=>e.name!==name);await add(j,name,data);await putJob(j);return j;}
async function readJson(j:Job,name:string){const e=j.entries.find(e=>e.name===name);if(!e)throw new Error('Entrada obrigatória ausente: '+name);return JSON.parse(new TextDecoder().decode(await bytes(e.key)));}
export async function inspectImport(j:Job){
 const manifest=await readJson(j,'manifest.json');if(manifest.format!==BACKUP_FORMAT||manifest.database!=='sqlite-d1')throw new Error('Formato/banco incompatível. É necessário um adaptador validado.');
 for(const e of manifest.files){const found=j.entries.find(x=>x.name===e.name);if(!found||found.sha256!==e.sha256||found.size!==e.size)throw new Error('Checksum inválido ou arquivo ausente: '+e.name);}
 const allowed=new Set(['manifest.json',...manifest.files.map((e:any)=>e.name)]);if(j.entries.some(e=>!allowed.has(e.name)))throw new Error('Arquivo não declarado no manifesto.');
 const tables=await schema(),incoming=await readJson(j,'database/estrutura.json');for(const t of incoming){const local=tables.find(l=>l.name===t.name);if(!local||JSON.stringify(local.columns.map((c:any)=>[c.name,c.type,c.pk,c.notnull]))!==JSON.stringify(t.columns.map((c:any)=>[c.name,c.type,c.pk,c.notnull])))throw new Error('Estrutura incompatível: '+t.name);}
 const{DB}=await runtime();const conflicts=[];for(const t of incoming){const count=await DB.prepare(`SELECT COUNT(*) AS n FROM ${ident(t.name)}${t.name==='portal_settings'?" WHERE setting_key NOT LIKE '_private_%'":''}`).first<{n:number}>();if(count?.n)conflicts.push({table:t.name,records:count.n});}
 j.tables=tables.filter(t=>incoming.some((x:any)=>x.name===t.name));j.sourceDomain=manifest.sourceDomain;j.status='validated';j.importIndex=0;await putJob(j);return {manifest,conflicts,compatible:true,domainChange:manifest.sourceDomain!==SITE_URL,destinationDomain:SITE_URL,mode:'empty',note:'Restauração disponível em instalação vazia. Mescla e substituição de registros não são executadas automaticamente.'};
}
export async function restoreStep(j:Job,confirm:boolean,confirmDomain=false){
 if(!confirm||!['validated','restoring'].includes(j.status))throw new Error('Valide e confirme a restauração.');const {DB,BUCKET}=await runtime();
 if(j.status==='validated'){
  if(j.sourceDomain!==SITE_URL&&!confirmDomain)throw new Error('Confirme a atualização das referências de domínio para '+SITE_URL);j.targetDomain=SITE_URL;
  for(const t of j.tables){const count=await DB.prepare(`SELECT COUNT(*) AS n FROM ${ident(t.name)}${t.name==='portal_settings'?" WHERE setting_key NOT LIKE '_private_%'":''}`).first<{n:number}>();if(count?.n)throw new Error('Destino não está vazio: '+t.name+'. Nenhum registro foi sobrescrito.');}
  j.status='restoring';await putJob(j);
 }
 const files=j.entries.filter(e=>/^database\/portal_\w+\/\d+\.json$/.test(e.name)).sort((a,b)=>j.tables.findIndex(t=>t.name===a.name.split('/')[1])-j.tables.findIndex(t=>t.name===b.name.split('/')[1])||a.name.localeCompare(b.name));const entry=files[j.importIndex||0];
 if(entry){const table=entry.name.split('/')[1],t=j.tables.find(x=>x.name===table);if(!t)throw new Error('Tabela não autorizada.');const rows=await readJson(j,entry.name);const statements=[];for(const raw of rows){const row=portableRow(table,migrateDomain(raw,j.sourceDomain,j.targetDomain||j.sourceDomain));if(!row)continue;const keys=Object.keys(row);if(keys.some(k=>!t.columns.some((c:any)=>c.name===k)))throw new Error('Coluna inválida.');statements.push(DB.prepare(`INSERT INTO ${ident(table)} (${keys.map(ident).join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).bind(...keys.map(k=>row[k])));}if(statements.length)await DB.batch(statements);j.importIndex=(j.importIndex||0)+1;
 }else{
  // Media chunks are assembled on demand by the existing media endpoint, avoiding a large in-memory upload.
  const mapping=await readJson(j,'migracao/mapeamento.json') as any[];const targets=[...new Set(mapping.map(x=>x.target))];const index=(j.importIndex||0)-files.length;const target=targets[index];
  if(target){if(typeof target!=='string'||target.startsWith('_private_'))throw new Error('Destino de mídia inválido.');const existing=await BUCKET.get(target);if(existing){await existing.body?.cancel();throw new Error('Mídia já existe no destino: '+target);}
   const parts=mapping.filter(x=>x.target===target).sort((a,b)=>Number(a.name.split('/').pop().split('.')[0])-Number(b.name.split('/').pop().split('.')[0]));
   const streams=async function*(){for(const p of parts){const e=j.entries.find(x=>x.name===p.name);if(!e)throw new Error('Parte ausente.');yield await bytes(e.key);}};   // R2 requires a known length for stream uploads: use multipart for large files.
   if(parts.length===1){const e=j.entries.find(x=>x.name===parts[0].name)!;await BUCKET.put(target,await bytes(e.key),{httpMetadata:{contentType:parts[0].mime||'application/octet-stream'}});}
   else {if(!BUCKET.createMultipartUpload)throw new Error('Armazenamento não suporta multipart.');const upload=await BUCKET.createMultipartUpload(target,{httpMetadata:{contentType:parts[0].mime||'application/octet-stream'}});const uploaded=[];try{let buffer=new Uint8Array(0),n=1;for await(const part of streams()){const next=new Uint8Array(buffer.length+part.length);next.set(buffer);next.set(part,buffer.length);buffer=next;if(buffer.length>=8*1024*1024){uploaded.push(await upload.uploadPart(n++,buffer));buffer=new Uint8Array(0);}}if(buffer.length)uploaded.push(await upload.uploadPart(n,buffer));await upload.complete(uploaded);}catch(e){await upload.abort();throw e;}}
   j.importIndex=(j.importIndex||0)+1;
  }else {const errors=(await DB.prepare('PRAGMA foreign_key_check').all()).results;if(errors.length)throw new Error('Falha de integridade referencial após restauração. Consulte o suporte antes de ativar o destino.');j.status='restored';j.warnings.push('Contas requerem redefinição de senha. Reconfigure integrações e domínio. Arquivos públicos estáticos estão no pacote e devem ser implantados com o código.');}
 }
 await putJob(j);return j;
}
// Atomic lease prevents two tabs from advancing the same job concurrently.
export async function withBackupLock<T>(id:string,run:()=>Promise<T>){
 const {DB}=await runtime();if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Backup inválido.');
 const key='_private_backup_lock_'+id,token=crypto.randomUUID(),now=Date.now();
 const result=await DB.prepare(`INSERT INTO portal_settings(setting_key,setting_value,updated_at) VALUES(?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at WHERE CAST(portal_settings.updated_at AS INTEGER) < ?`).bind(key,JSON.stringify(token),String(now+180000),now).run();
 if(!result.meta.changes)throw new Error('Este backup está em processamento em outra solicitação. Aguarde e retome pelo histórico.');
 try{return await run();}finally{await DB.prepare('DELETE FROM portal_settings WHERE setting_key=? AND setting_value=?').bind(key,JSON.stringify(token)).run();}
}
