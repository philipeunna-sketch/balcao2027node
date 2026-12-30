import {getAdminFromRequestReadOnly} from '../../../../db/admin-auth';
import {writePortalSettings} from '../../../../db/settings';
import {r2Config,validateR2,saveR2,publicR2,checkR2,signedBucket,ARCHIVE_PREFIX} from '../../../../lib/r2-external';
import {COPY_JOB,inventory,inventoryInfo,readInventory,saveInventory,readValue,copyOne,type CopyJob} from '../../../../lib/r2-copy';
export const dynamic='force-dynamic';
const out=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function GET(req:Request){if(!await getAdminFromRequestReadOnly(req))return out({error:'Acesso não autorizado.'},401);try{const {env}=await import('cloudflare:workers');return out({config:publicR2(await r2Config()),inventory:inventoryInfo(await readInventory(env.BUCKET)),job:await readValue<CopyJob>(COPY_JOB)});}catch{return out({error:'Configuração indisponível.'},400);}}
export async function POST(req:Request){const admin=await getAdminFromRequestReadOnly(req);if(!admin)return out({error:'Acesso não autorizado.'},401);if(req.headers.get('origin')!==new URL(req.url).origin)return out({error:'Origem inválida.'},403);
 try{const current=await r2Config();const {env}=await import('cloudflare:workers');
  if(req.headers.get('content-type')?.startsWith('multipart/form-data')){
   if(!current)throw new Error('Salve a conexão primeiro.');const form=await req.formData();const f=form.get('file');if(!(f instanceof File)||!f.size||f.size>20*1024*1024)throw new Error('Arquivo privado: limite de 20 MB.');const key='manual/'+crypto.randomUUID()+'/'+f.name.replace(/[^A-Za-z0-9._-]/g,'_').slice(-160);await signedBucket(current,ARCHIVE_PREFIX).put(key,await f.arrayBuffer(),{httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'}});return out({ok:true,key:ARCHIVE_PREFIX+key,size:f.size});
  }
  const body=await req.json() as any;
  if(body.action==='test'||body.action==='save'){
   const next=validateR2(body.config||{},current);const active=await readValue<CopyJob>(COPY_JOB);if(body.action==='save'&&active?.status==='copying')throw new Error('Conclua a cópia ou descarte apenas o controle antes de alterar conexão.');
   const permissions=await checkR2(next,body.action==='test'?body.write===true:next.enabled);if(body.action==='test')return out({permissions});
   if(!permissions.contentRead||!permissions.mediaRead||next.enabled&&permissions.contentWrite!==true)throw new Error('Não foi possível validar as permissões necessárias nos buckets.');await saveR2(next);return out({config:publicR2(next)});
  }
  if(body.action==='inventory'){const active=await readValue<CopyJob>(COPY_JOB);if(active?.status==='copying')throw new Error('Conclua a cópia atual primeiro.');const inv=await inventory(env,String(admin.id),body.includeBackups===true);await saveInventory(env.BUCKET,inv);return out({inventory:inventoryInfo(inv)});}
  if(!current)throw new Error('Salve e teste a conexão primeiro.');
  const inv=await readInventory(env.BUCKET);let job=await readValue<CopyJob>(COPY_JOB);
  if(body.action==='start'){if(!inv||body.inventoryId!==inv.id||body.confirmation!=='COPIAR')throw new Error('Confirme o inventário e a cópia.');if(job?.status==='copying')throw new Error('Já existe uma operação em andamento.');const perms=await checkR2(current,true);if(!perms.contentWrite)throw new Error('Gravação no bucket privado não confirmada.');job={id:crypto.randomUUID(),inventoryId:inv.id,index:0,total:inv.items.length,copied:0,skipped:0,doneBytes:0,totalBytes:inv.totalBytes,status:'copying'};await writePortalSettings({[COPY_JOB]:job});return out({job});}
  if(!inv||!job||job.id!==body.id||job.inventoryId!==inv.id)throw new Error('Tarefa inválida.');
  if(body.action==='discard'){if(body.confirmation!=='DESCARTAR')throw new Error('Confirme o descarte do controle local.');await writePortalSettings({[COPY_JOB]:null});return out({job:null});}
  if(body.action==='step'){if(job.status==='complete')return out({job});const item=inv.items[job.index];if(item){const status=await copyOne(current,env.BUCKET,item);if(status==='copied')job.copied++;else job.skipped++;job.index++;job.doneBytes+=item.size;job.last=item.key;}if(job.index>=job.total)job.status='complete';await writePortalSettings({[COPY_JOB]:job});return out({job});}
  throw new Error('Operação inválida.');
 }catch(e){return out({error:e instanceof Error?e.message:'Falha na operação.'},400);}}
