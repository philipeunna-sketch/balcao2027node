import {getAdminFromRequestReadOnly} from '../db/admin-auth';
import {createExport,history,getState,runExport,readObject,removeExport,ROOT,type BackupEnv} from './backup-v2';
import {sha256} from './backup-format';
import {previewJson,applyJson,fetchImport,limitedBody,inspectMediaZip} from './backup-import-v2';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const response=(body:unknown,status=200)=>Response.json(body,{status,headers});
const hash=(s:string)=>sha256(new TextEncoder().encode(s));
const configKey=ROOT+'configuration.json';
async function config(env:BackupEnv,origin:string){const data=await env.BUCKET.get(configKey);return data?new Response(data.body).json() as Promise<{origins:string[]}>:{origins:[origin]};}
async function ownerRow(env:BackupEnv,id:string,owner:string){const r=await env.DB.prepare('SELECT * FROM backup_history WHERE id=? AND owner=?').bind(id,owner).first<any>();if(!r)throw new Error('Backup não encontrado.');return r;}

async function stageMedia(env:BackupEnv,owner:string,blob:Blob){
 const file=new File([blob],'midias.zip'),inspection=await inspectMediaZip(file);const id=crypto.randomUUID();await env.BUCKET.put(ROOT+id+'/import.zip',blob);
 await env.DB.prepare('INSERT INTO backup_history(id,type,owner,status,created_at,filename,storage_path,file_count,metadata) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,'media-import',owner,'awaiting',new Date().toISOString(),'midias.zip',ROOT+id+'/import.zip',inspection.files.length,JSON.stringify({report:inspection})).run();
 return {id,...inspection,errors:[],warnings:['Arquivos existentes só serão aceitos quando tiverem o mesmo hash.'],changes:inspection.files.length};
}
export async function handleBackup(request:Request,env:BackupEnv,waitUntil:(p:Promise<unknown>)=>void=()=>{}){
 const url=new URL(request.url),isAdmin=url.pathname.startsWith('/api/admin/migration');
 try{
  const cfg=await config(env,url.origin),origin=request.headers.get('origin');
  if(origin&&origin!==url.origin&&!cfg.origins.includes(origin))return response({error:'Origem não autorizada.'},403);
  if(request.method==='OPTIONS'){
   if(isAdmin||!origin||!cfg.origins.includes(origin))return response({error:'Origem não autorizada.'},403);
   return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Authorization','Vary':'Origin'}});
  }
  const admin=await getAdminFromRequestReadOnly(request);let owner=admin?String(admin.id):null;let tokenScope:string|undefined;
  if(!owner&&!isAdmin){
   const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||url.searchParams.get('token');
   if(token&&token.length<256){const row=await env.DB.prepare("SELECT owner,id,metadata FROM backup_history WHERE json_extract(metadata,'$.tokenHash')=? AND status IN ('complete','partial')").bind(await hash(token)).first<any>();if(row){const meta=JSON.parse(row.metadata);if(meta.tokenExpiresAt>Date.now()){owner=row.owner;tokenScope=meta.scope==='migration'?'migration':row.id;}}}
  }
  if(!owner)return response({error:'Autenticação administrativa ou token de exportação válido necessário.'},401);
  if(isAdmin){
   if(!admin)return response({error:'Acesso administrativo necessário.'},403);
   if(request.method==='GET'){
    const rows=await history(env,owner);const pending=rows.find(r=>['queued','processing'].includes(r.status)&&r.type!=='import');if(pending)waitUntil(runExport(env,pending.id));
    return response({history:rows,origins:cfg.origins});
   }
   if(request.method!=='POST')return response({error:'Método não permitido.'},405);
   if(origin!==url.origin)return response({error:'Origem da solicitação inválida.'},403);
   if(url.searchParams.get('upload')){
    const kind=url.searchParams.get('upload'),blob=await limitedBody(new Response(request.body));
    if(kind==='json'){const input=JSON.parse(await blob.text());return response(await previewJson(env,owner,input,(url.searchParams.get('mode')||'new') as any));}
    if(kind==='media'){
     return response(await stageMedia(env,owner,blob));
    }return response({error:'Tipo de upload inválido.'},400);
   }
   const b=await limitedBody(new Response(request.body),64*1024),body=JSON.parse(await b.text());
   if(body.action==='create'){const j=await createExport(env,owner,body.type);waitUntil(runExport(env,j.id));return response({id:j.id,status:j.status},202);}
   if(body.action==='origins'){
    const origins=String(body.origins||'').split(/[\n,]/).map(x=>x.trim()).filter(Boolean).map(x=>{const u=new URL(x);if(u.protocol!=='https:'||u.username||u.password||u.origin!==x||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)||/\.(internal|local|localhost|test|invalid)$/.test(u.hostname))throw new Error('Informe origens HTTPS completas, uma por linha, sem caminhos.');return u.origin;});
    await env.BUCKET.put(configKey,JSON.stringify({origins:[...new Set([url.origin,...origins])],updatedBy:owner,updatedAt:new Date().toISOString()}));return response({ok:true});
   }
   if(body.action==='preview-url'){
    const blob=await fetchImport(body.url,cfg.origins,body.token);if(body.kind==='media')return response(await stageMedia(env,owner,blob));let input=JSON.parse(await blob.text());
    if(input.exports){const database=input.exports.database;if(!database?.url)throw new Error('Manifesto sem exportação do banco concluída.');const target=new URL(database.url);if(target.origin!==new URL(body.url).origin)throw new Error('O JSON deve pertencer à mesma origem do manifesto.');input=JSON.parse(await (await fetchImport(target.href,cfg.origins,body.token)).text());}
    return response(await previewJson(env,owner,input,body.mode||'new'));
   }
   const row=await ownerRow(env,String(body.id||''),owner),meta=JSON.parse(row.metadata);
   if(body.action==='details')return response(row.type==='import'||row.type==='media-import'?meta.report:await getState(env,row.id));
   if(body.action==='token'){
    if(!['database','project','media'].includes(row.type)||!['complete','partial'].includes(row.status))throw new Error('Aguarde a conclusão da exportação.');
    const token=crypto.randomUUID()+crypto.randomUUID(),expires=Date.now()+Math.min(168,Math.max(1,Number(body.hours)||24))*3600000;
    await env.DB.prepare('UPDATE backup_history SET metadata=json_patch(metadata,?) WHERE id=?').bind(JSON.stringify({tokenHash:await hash(token),tokenExpiresAt:expires,scope:body.scope==='migration'?'migration':'artifact'}),row.id).run();
    return response({url:url.origin+'/db/exportacao/'+row.id+'?token='+encodeURIComponent(token),manifestUrl:url.origin+'/db/exportacao/manifest?token='+encodeURIComponent(token),token,expiresAt:expires});
   }
   if(body.action==='revoke'){await env.DB.prepare("UPDATE backup_history SET metadata=json_remove(metadata,'$.tokenHash','$.tokenExpiresAt') WHERE id=?").bind(row.id).run();return response({ok:true});}
   if(body.action==='delete'){await removeExport(env,row.id,owner);return response({ok:true});}
   if(body.action==='retry'){
    if(!['error','queued','processing'].includes(row.status)||!['database','media','project'].includes(row.type))throw new Error('Tarefa não pode ser retomada.');
    await env.DB.prepare("UPDATE backup_history SET status='queued',error=NULL WHERE id=? AND lock_until<?").bind(row.id,Date.now()).run();waitUntil(runExport(env,row.id));return response({ok:true});
   }
   if(body.action==='import')return response(await applyJson(env,row.id,owner,body.confirmation));
   if(body.action==='import-media'){
    if(body.confirmation!=='IMPORTAR'||row.type!=='media-import')throw new Error('Confirmação obrigatória.');
    if(row.status==='complete')return response({id:row.id,status:'complete',alreadyApplied:true});
    const blob=await limitedBody(new Response((await readObject(env,row.storage_path)).body)),file=new File([blob],'midias.zip'),plan=await inspectMediaZip(file);let done=0;
    for(const f of plan.files){const existing=await env.BUCKET.get(f.target);if(existing){if(existing.size!==f.size||await sha256(new Uint8Array(await new Response(existing.body).arrayBuffer()))!==f.sha256)throw new Error('Conflito de mídia; arquivo existente preservado: '+f.target);}else{
     const written=await env.BUCKET.put(f.target,new Uint8Array(await file.slice(f.start,f.start+f.size).arrayBuffer()),{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:f.mime||'application/octet-stream'}});if(written===null)throw new Error('Arquivo criado por outra operação; tente novamente.');
    }done++;await env.DB.prepare('UPDATE backup_history SET progress=? WHERE id=?').bind(Math.floor(done/plan.files.length*100),row.id).run();}
    await env.DB.prepare("UPDATE backup_history SET status='complete',progress=100,completed_at=? WHERE id=?").bind(new Date().toISOString(),row.id).run();return response({id:row.id,status:'complete',files:done});
   }
   return response({error:'Ação inválida.'},400);
  }
  if(request.method!=='GET'&&request.method!=='HEAD')return response({error:'Método não permitido.'},405);
  const cors:Record<string,string>=origin?{'Access-Control-Allow-Origin':origin,'Access-Control-Expose-Headers':'Content-Length, Content-Disposition, ETag','Vary':'Origin'}:{};
  const part=url.pathname.replace(/^\/db\/exportacao\/?/,'');
  const rows=(await history(env,owner)).filter(r=>['complete','partial'].includes(r.status)&&['database','project','media'].includes(r.type)&&(!tokenScope||tokenScope==='migration'||r.id===tokenScope));
  if(part==='manifest'){
   const exports=Object.fromEntries(['database','project','media'].map(type=>{const r=rows.find(r=>r.type===type);return [type,r?{id:r.id,url:url.origin+'/db/exportacao/'+r.id,format:type==='database'?'json':'zip',size_bytes:r.size_bytes,status:r.status,generated_at:r.completed_at,sha256:r.integrity_hash,volumes:r.metadata.artifacts.map((a:any,i:number)=>({filename:a.filename,size_bytes:a.size,sha256:a.sha256,url:url.origin+'/db/exportacao/'+r.id+'?volume='+i})),warnings:r.metadata.warnings}:{status:'pending'}];}));
   return Response.json({project:'Jornal Balcão',format_version:'1.0',authentication:'Use Authorization: Bearer <token> em cada URL; links não propagam credenciais.',exports},{headers:{...headers,...cors}});
  }
  const type=part==='projeto.zip'?'project':part==='midias.zip'?'media':'database';
  const row=part&& !['download','projeto.zip','midias.zip'].includes(part)?rows.find(r=>r.id===part):rows.find(r=>r.type===type);
  if(!row)return response({error:'Nenhuma exportação concluída disponível para este acesso.'},404);
  const index=Number(url.searchParams.get('volume')||0);if(!Number.isSafeInteger(index)||index<0)throw new Error('Volume inválido.');const artifact=row.metadata.artifacts[index];if(!artifact)return response({error:'Volume não encontrado.'},404);
  const stored=await readObject(env,artifact.key);return new Response(request.method==='HEAD'?null:stored.body,{headers:{...headers,...cors,'Content-Type':row.type==='database'?'application/json; charset=utf-8':'application/zip','Content-Length':String(stored.size),'ETag':'"'+artifact.sha256+'"',...(part==='download'||url.searchParams.has('download')||row.type!=='database'?{'Content-Disposition':`attachment; filename="${artifact.filename}"`}:{})}});
 }catch(error){return response({error:error instanceof Error?error.message:'Falha no módulo de migração.'},400);}
}
