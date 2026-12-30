import {NextResponse} from 'next/server';
import {getAdminFromRequestReadOnly} from '../../../../db/admin-auth';
import {AdminProfileError,MAX_ADMIN_PHOTO,readAdminOwnProfile,saveAdminOwnProfile,sanitizeAdminPhoto} from '../../../../db/admin-profile';
import {SITE_URL} from '../../../../lib/site-url';
export const dynamic='force-dynamic';
const HEADERS={'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:HEADERS});
async function owner(request:Request){const admin=await getAdminFromRequestReadOnly(request).catch(()=>null);return admin?.role==='admin'&&admin.status==='active'?admin:null;}
const sameOrigin=(request:Request)=>{const origin=request.headers.get('origin');return origin===new URL(request.url).origin||origin===SITE_URL||(SITE_URL==='https://jornalbalcao.com.br'&&origin==='https://www.jornalbalcao.com.br');};
function errorReply(error:unknown){return error instanceof AdminProfileError?reply({error:error.message},error.status):reply({error:'Não foi possível acessar ou salvar seu perfil.'},500);}
export async function GET(request:Request){const admin=await owner(request);if(!admin)return reply({error:'Não autorizado.'},401);try{return reply({profile:await readAdminOwnProfile(admin.id)});}catch(e){return errorReply(e);}}
async function readForm(request:Request){
 const contentType=request.headers.get('content-type')||'',max=MAX_ADMIN_PHOTO+64*1024;
 if(!/^multipart\/form-data;\s*boundary=/i.test(contentType)||Number(request.headers.get('content-length')||0)>max||!request.body)throw new AdminProfileError('Envie o formulário do perfil e uma foto de até 5 MB.');
 const reader=request.body.getReader(),parts:Uint8Array<ArrayBuffer>[]=[];let size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>max)throw new AdminProfileError('A foto deve ter até 5 MB.');parts.push(new Uint8Array(part.value));}}finally{void reader.cancel().catch(()=>undefined);reader.releaseLock();}
 try{return await new Request('https://jornalbalcao.com.br/profile-form',{method:'POST',headers:{'Content-Type':contentType},body:new Blob(parts)}).formData();}catch{throw new AdminProfileError('Formulário inválido.');}
}
export async function PUT(request:Request){
 const admin=await owner(request);if(!admin)return reply({error:'Não autorizado.'},401);if(!sameOrigin(request))return reply({error:'Origem não autorizada.'},403);
 try{const form=await readForm(request);if([...form.keys()].some(k=>!['name','photo','removePhoto'].includes(k))||form.getAll('name').length!==1||form.getAll('photo').length>1||form.getAll('removePhoto').length>1)return reply({error:'Somente nome e foto do próprio perfil podem ser alterados.'},400);
  const file=form.get('photo'),remove=form.get('removePhoto');if(remove!==null&&remove!=='true'&&remove!=='false'||file!==null&&(!(file instanceof File)||remove==='true'))return reply({error:'Foto inválida.'},400);
  const photo=file instanceof File?sanitizeAdminPhoto(new Uint8Array(await file.arrayBuffer()),file.type):remove==='true'?null:undefined;
  return reply({profile:await saveAdminOwnProfile(admin.id,{name:form.get('name'),photo})});
 }catch(e){return errorReply(e);}
}
