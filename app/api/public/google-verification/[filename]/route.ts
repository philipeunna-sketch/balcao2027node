import {readPortalSettings} from '../../../../../db/settings';
import {verificationFile} from '../../../../../lib/seo-admin';
export const dynamic='force-dynamic';
export async function GET(_r:Request,context:{params:Promise<{filename:string}>}){const{filename}=await context.params;const s=await readPortalSettings(),file=s.google_verification_file as any;if(!file||filename!==file.name)return new Response('Não encontrado',{status:404});try{verificationFile(file.name,file.content);}catch{return new Response('Não encontrado',{status:404});}return new Response(file.content,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'none'",'X-Content-Type-Options':'nosniff'}});}
