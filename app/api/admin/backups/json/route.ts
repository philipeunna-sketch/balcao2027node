import {getAdminFromRequestReadOnly} from '../../../../../db/admin-auth';
import {exportManifest,exportPage} from '../../../../../lib/database-json-export';
export const dynamic='force-dynamic';
const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function GET(request:Request){
 try{
  if(!await getAdminFromRequestReadOnly(request))return response({error:'Acesso não autorizado.'},401);
  const {env}=await import('cloudflare:workers');
  const url=new URL(request.url),table=url.searchParams.get('table');
  return response(table===null?await exportManifest(env.DB):await exportPage(env.DB,table,Number(url.searchParams.get('offset')),Number(url.searchParams.get('expected'))));
 }catch(error){return response({error:error instanceof Error?error.message:'Falha ao exportar o banco.'},400);}
}
