import {getAdminFromRequestReadOnly} from '../../../../../db/admin-auth';
import {readAdminOwnPhoto} from '../../../../../db/admin-profile';
export const dynamic='force-dynamic';
const HEADERS={'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'};
const absent=()=>new Response('Foto não encontrada.',{status:404,headers:HEADERS});
export async function GET(request:Request){try{const admin=await getAdminFromRequestReadOnly(request);if(!admin||admin.role!=='admin'||admin.status!=='active')return absent();const photo=await readAdminOwnPhoto(admin.id);if(!photo)return absent();return new Response(photo.body,{headers:{...HEADERS,'Content-Type':photo.type,'Content-Length':String(photo.size)}});}catch{return absent();}}
