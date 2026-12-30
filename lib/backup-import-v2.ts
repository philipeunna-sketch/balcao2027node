import {exportManifest,exportRow,sensitiveColumn,EXPORT_FORMAT} from './database-json-export';
import {sha256,safeEntry,zipDirectory} from './backup-format';
import {createExport,runExport,ROOT,readObject,type BackupEnv} from './backup-v2';
const q=(s:string)=>'"'+s.replaceAll('"','""')+'"';
const protectedTable=(s:string)=>s==='backup_history'||/^portal_(admins?|admin_|customer_sessions|password_|registration_verifications|registration_delivery_limits|social_auth_flows|social_auth_grants|social_link_attempts|social_identities|import_)/.test(s);
export const IMPORT_MAX=20*1024*1024;
export type ImportMode='new'|'update'|'merge'|'replace';
type Statement={sql:string;values:RuntimeBoundValue[]};
export async function limitedBody(response:Response,max=IMPORT_MAX){const reader=response.body?.getReader();if(!reader)throw new Error('Arquivo vazio.');let size=0;const parts:Uint8Array[]=[];try{while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>max)throw new Error('Arquivo excede o limite seguro de 20 MB para importação atômica.');parts.push(p.value);}}finally{await reader.cancel();}return new Blob(parts as BlobPart[]);}
export function validateImportUrl(input:string,allowed:string[]){const u=new URL(input);if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||!allowed.includes(u.origin)||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)||/\.(localhost|local|internal|test|invalid)$/.test(u.hostname))throw new Error('Use HTTPS em uma origem autorizada nas configurações de migração.');return u;}
export async function fetchImport(input:string,allowed:string[],token=''){
 const u=validateImportUrl(input,allowed);const r=await fetch(u,{redirect:'error',headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error('A origem respondeu HTTP '+r.status);return limitedBody(r);
}
export async function planJson(env:BackupEnv,input:any,mode:ImportMode){
 if(!['new','update','merge','replace'].includes(mode)||input?.format!==EXPORT_FORMAT||!input.tables||input.summary?.complete!==true)throw new Error('Formato JSON incompatível ou exportação incompleta.');
 const local=await exportManifest(env.DB),statements:Statement[]=[],errors:string[]=[],warnings:string[]=[],tables:any[]=[];let duplicates=0,total=0;
 const pending=local.tables.filter(t=>input.tables[t.name]&&!protectedTable(t.name)),ordered:typeof pending=[];
 while(pending.length){const index=pending.findIndex(t=>(t.foreignKeys as any[]).every(f=>f.table===t.name||!pending.some(x=>x.name===f.table)));if(index<0){errors.push('Dependências circulares exigem restauração especializada.');break;}ordered.push(...pending.splice(index,1));}
 for(const name of Object.keys(input.tables)){if(protectedTable(name))warnings.push('Tabela protegida preservada: '+name);else if(!local.tables.some(t=>t.name===name))errors.push('Tabela ausente no destino: '+name);}
 if(mode==='replace')for(const table of [...ordered].reverse()){
  // Settings contain live integrations and must never be cleared by a restore.
  if(table.name==='portal_settings'){warnings.push('Configurações existentes são mescladas, sem apagar integrações.');continue;}
  statements.push({sql:`DELETE FROM ${q(table.name)}`,values:[]});
 }
 for(const t of ordered){
  const source=input.tables[t.name];if(!Array.isArray(source.rows)||source.rows.length!==source.count){errors.push('Contagem inválida: '+t.name);continue;}
  const pk=t.primaryKey;if(!pk.length||pk.some(k=>!t.columns.some(c=>c.name===k))){errors.push('Chave primária exportável necessária: '+t.name);continue;}
  const rawCols=(await env.DB.prepare(`PRAGMA table_info(${q(t.name)})`).all<any>()).results;
  const seen=new Set<string>();let accepted=0;
  for(const original of source.rows){
   if(!original||typeof original!=='object'||Array.isArray(original)){errors.push('Registro inválido: '+t.name);continue;}
   if(t.name==='portal_settings'&&sensitiveColumn(String(original.setting_key??original.key??'')))continue;
   const row=exportRow(t.name,original);if(pk.some(k=>row[k]===undefined||row[k]===null)){errors.push('ID ausente: '+t.name);continue;}
   const identity=JSON.stringify(pk.map(k=>row[k]));if(seen.has(identity)){errors.push('ID repetido na origem: '+t.name+' '+identity);continue;}seen.add(identity);
   const condition=pk.map(k=>q(k)+'=?').join(' AND '),keys=pk.map(k=>row[k]) as RuntimeBoundValue[];
   const exists=await env.DB.prepare(`SELECT 1 FROM ${q(t.name)} WHERE ${condition} LIMIT 1`).bind(...keys).first();if(exists)duplicates++;
   if(mode==='new'&&exists||mode==='update'&&!exists)continue;
   const insert=mode==='replace'&&t.name!=='portal_settings'||!exists;
   if(insert)for(const c of rawCols.filter(c=>sensitiveColumn(c.name,t.name)&&c.notnull&&c.dflt_value===null)){
    if(/password_(hash|salt)|senha_(hash|salt)/i.test(c.name)){row[c.name]=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));warnings.push('Conta importada exige redefinição de senha: '+t.name+' '+identity);}
    else errors.push('Credencial obrigatória não importável: '+t.name+'.'+c.name);
   }
   const fields=Object.keys(row).filter(k=>rawCols.some(c=>c.name===k));
   for(const key of Object.keys(row))if(!rawCols.some(c=>c.name===key))errors.push('Campo desconhecido: '+t.name+'.'+key);
   if(insert)for(const c of rawCols)if(c.notnull&&c.dflt_value===null&&row[c.name]===undefined)errors.push('Campo obrigatório ausente: '+t.name+'.'+c.name);
   if(fields.some(k=>typeof row[k]==='object'&&row[k]!==null)){errors.push('Valor não escalar: '+t.name+' '+identity);continue;}
   if(insert){statements.push({sql:`INSERT INTO ${q(t.name)} (${fields.map(q).join(',')}) VALUES (${fields.map(()=>'?').join(',')})`,values:fields.map(k=>row[k]) as RuntimeBoundValue[]});}
   else{const update=fields.filter(k=>!pk.includes(k)&&!sensitiveColumn(k,t.name));if(update.length)statements.push({sql:`UPDATE ${q(t.name)} SET ${update.map(k=>q(k)+'=?').join(',')} WHERE ${condition}`,values:[...update.map(k=>row[k]),...keys] as RuntimeBoundValue[]});}
   accepted++;
  }
  total+=source.rows.length;tables.push({name:t.name,rows:source.rows.length,accepted,primaryKey:pk,foreignKeys:t.foreignKeys});
 }
 if(statements.length>200)errors.push('A restauração atômica suporta até 200 alterações por operação neste ambiente. Use o JSON completo com um importador PostgreSQL/D1 para volumes maiores.');
 return {format:input.format,project:input.metadata?.project||'Jornal Balcão',mode,tables,total,duplicates,changes:statements.length,errors:[...new Set(errors)],warnings:[...new Set(warnings)],statements};
}
export async function previewJson(env:BackupEnv,owner:string,input:any,mode:ImportMode){const plan=await planJson(env,input,mode);const id=crypto.randomUUID(),key=ROOT+id+'/import.json';await env.BUCKET.put(key,JSON.stringify({input,mode}));await env.DB.prepare('INSERT INTO backup_history(id,type,owner,status,created_at,filename,storage_path,record_count,metadata) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,'import',owner,'awaiting',new Date().toISOString(),'importacao.json',key,plan.total,JSON.stringify({report:{...plan,statements:undefined},inputHash:await sha256(new TextEncoder().encode(JSON.stringify(input)))})).run();return {id,...plan,statements:undefined};}
export async function applyJson(env:BackupEnv,id:string,owner:string,confirmation:string){
 if(confirmation!=='IMPORTAR')throw new Error('Confirmação explícita obrigatória.');
 const lease=crypto.randomUUID(),locked=await env.DB.prepare("UPDATE backup_history SET lock_until=?,lock_token=? WHERE id=? AND owner=? AND type='import' AND status='awaiting' AND lock_until<? AND NOT EXISTS(SELECT 1 FROM backup_history WHERE type='import' AND lock_until>?)").bind(Date.now()+120000,lease,id,owner,Date.now(),Date.now()).run();
 if(!locked.meta.changes){const done=await env.DB.prepare("SELECT status FROM backup_history WHERE id=? AND owner=?").bind(id,owner).first<{status:string}>();if(done?.status==='complete')return {status:'complete',id,alreadyApplied:true};throw new Error('Importação indisponível ou outra operação em andamento.');}
 try{
  const {input,mode}=await new Response((await readObject(env,ROOT+id+'/import.json')).body).json() as any;
  const plan=await planJson(env,input,mode);if(plan.errors.length)throw new Error(plan.errors.join('\n'));
  // All updates, including merge, receive a durable safety export before any write.
  const safety=await createExport(env,owner,'database');await runExport(env,safety.id,20000);
  const safetyRow=await env.DB.prepare('SELECT status FROM backup_history WHERE id=?').bind(safety.id).first<{status:string}>();
  if(!['complete','partial'].includes(safetyRow?.status||''))throw new Error('Backup de segurança ainda não concluído. Aguarde a conclusão antes de tentar novamente.');
  const commands=plan.statements.map(s=>env.DB.prepare(s.sql).bind(...s.values));
  // D1 batch is a transaction: the final checkpoint commits with every row, or none do.
  commands.push(env.DB.prepare("UPDATE backup_history SET status='complete',progress=100,completed_at=?,metadata=json_patch(metadata,?),lock_until=0,lock_token=NULL WHERE id=? AND lock_token=?").bind(new Date().toISOString(),JSON.stringify({safetyBackup:safety.id,report:{...plan,statements:undefined}}),id,lease));
  await env.DB.batch(commands);return {id,status:'complete',changes:plan.changes,safetyBackup:safety.id,warnings:plan.warnings};
 }finally{await env.DB.prepare('UPDATE backup_history SET lock_until=0,lock_token=NULL WHERE id=? AND lock_token=?').bind(id,lease).run();}
}
export async function inspectMediaZip(file:File){
 const entries=await zipDirectory(file),manifest=entries.find(e=>e.name==='media-manifest.json');if(!manifest)throw new Error('media-manifest.json ausente.');
 const data=JSON.parse(await file.slice(manifest.start,manifest.start+manifest.size).text());if(data.format!=='media/1'||!Array.isArray(data.files))throw new Error('Manifesto de mídia incompatível.');
 const files=[];
 for(const e of entries.filter(e=>e.name!=='media-manifest.json')){const mapping=data.files.find((f:any)=>f.name===e.name);if(!mapping||mapping.size!==e.size)throw new Error('Mídia sem mapeamento válido.');const target=safeEntry(mapping.target);if(target.startsWith('_private_'))throw new Error('Destino privado proibido.');if(mapping.offset!==0||mapping.originalSize!==e.size)throw new Error('Mídia dividida exige remontagem dos volumes pelo importador de destino.');const bytes=new Uint8Array(await file.slice(e.start,e.start+e.size).arrayBuffer());if(await sha256(bytes)!==mapping.sha256)throw new Error('SHA-256 inválido: '+e.name);files.push({target,sha256:mapping.sha256,mime:mapping.mime,size:e.size,start:e.start});}
 return {format:data.format,files};
}
