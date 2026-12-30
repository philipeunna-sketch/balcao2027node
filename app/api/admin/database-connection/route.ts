import {getAdminFromRequestReadOnly} from '../../../../db/admin-auth';
import {readPrivateSetting,writePortalSettings} from '../../../../db/settings';
import {exportPage,sensitiveColumn} from '../../../../lib/database-json-export';
import {bridge,CONFIG,JOB,copyInventory,destination,decryptConfig,encryptConfig,publicConnection,validatedConfig,type CopyConfig,type CopyJob} from '../../../../lib/supabase-copy';
export const dynamic='force-dynamic';
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function config(){const raw=await readPrivateSetting(CONFIG);return raw?decryptConfig(raw):null;}
async function getJob(){const raw:unknown=await readPrivateSetting(JOB);return raw&&typeof raw==='object'?raw as CopyJob:null;}
const saveJob=(job:CopyJob)=>writePortalSettings({[JOB]:job});
function safeConfig(c:CopyConfig|null){return publicConnection(c);}
export async function GET(request:Request){if(!await getAdminFromRequestReadOnly(request))return out({error:'Acesso não autorizado.'},401);try{return out({connection:safeConfig(await config()),job:await getJob()});}catch{return out({error:'Configuração indisponível. Confira a chave de criptografia no servidor.'},400);}}
export async function POST(request:Request){
 if(!await getAdminFromRequestReadOnly(request))return out({error:'Acesso não autorizado.'},401);
 if(request.headers.get('origin')!==new URL(request.url).origin)return out({error:'Origem inválida.'},403);
 try{
 const body=await request.json() as Record<string,any>;const current=await config();const {env}=await import('cloudflare:workers');
 if(body.action==='inventory')return out({inventory:await copyInventory(env.DB)});
 if(body.action==='test'||body.action==='save'){
  const next=validatedConfig(body.connection||{},current||undefined);
  if(body.action==='test'){const result=await bridge(next,'test');return out({ok:true,permissions:{read:result.read===true,write:result.write===true,create:result.create===true,setupRequired:result.setupRequired===true}});}
  const job=await getJob();if(job&&job.status!=='complete')throw new Error('Conclua ou descarte a tarefa atual antes de alterar a conexão.');
  await writePortalSettings({[CONFIG]:await encryptConfig(next)});return out({connection:safeConfig(next)});
 }
 if(!current||current.permission!=='read_write')throw new Error('Salve a conexão com permissão de leitura e escrita.');
 if(body.action==='start'){
  if(body.confirmation!=='COPIAR')throw new Error('Confirme a cópia para uma nova área isolada.');
  const previous=await getJob();if(previous&&previous.status!=='complete')throw new Error('Já existe uma cópia em andamento. Retome-a.');
  // Reserve the fixed internal settings key before obtaining table counts.
  const permissions=await bridge(current,'test');if(permissions.read!==true||permissions.write!==true||permissions.create!==true)throw new Error('O destino não confirmou permissão de leitura, escrita e criação de esquema.');
  if(!previous)await writePortalSettings({[JOB]:null});
  const inventory=await copyInventory(env.DB),job:CopyJob={id:crypto.randomUUID(),status:'preparing',inventory,tableIndex:0,offset:0,processed:0,copied:0,connectionOrigin:destination(current)};await saveJob(job);return out({job});
 }
 const job=await getJob();if(!job||job.id!==body.id||job.connectionOrigin!==destination(current))throw new Error('Tarefa inválida para esta conexão.');
 if(body.action==='discard'){if(body.confirmation!=='DESCARTAR')throw new Error('Confirme o descarte local. A cópia parcial no destino será preservada.');await writePortalSettings({[JOB]:null});return out({job:null});}
 if(body.action!=='step')throw new Error('Operação inválida.');
 if(job.status==='complete')return out({job});
 if(job.status==='preparing'){const result=await bridge(current,'prepare',{id:job.id,inventory:job.inventory});job.status='copying';job.schema=result.schema;await saveJob(job);return out({job});}
 const t=job.inventory.tables[job.tableIndex];
 if(!t){const result=await bridge(current,'finish',{id:job.id});job.status='complete';job.warnings=Array.isArray(result.warnings)?result.warnings.filter((x:unknown)=>typeof x==='string').slice(0,200):[];await saveJob(job);return out({job});}
 const page=await exportPage(env.DB,t.name,job.offset,t.count);
 const rows=page.rows.filter(row=>t.name!=='portal_settings'||!sensitiveColumn(String(row.setting_key??row.key??'')));
 const result=await bridge(current,'batch',{id:job.id,table:t.name,offset:job.offset,processed:page.rows.length,rows});
 if(result.copied!==rows.length)throw new Error('A contagem gravada não corresponde ao lote.');
 job.processed+=page.rows.length;job.copied+=rows.length;
 if(page.nextOffset===null){job.tableIndex++;job.offset=0;}else job.offset=page.nextOffset;await saveJob(job);return out({job});
 }catch(e){return out({error:e instanceof Error?e.message:'Falha na operação.'},400);}
}
