import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { readPortalSettings,writePortalSettings } from "../../../../db/settings";
import { AUTH_IMAGE_KEYS,authImageKinds,authImageFromSettings,isAuthImageKind,managedAuthImageKey,publicAuthImageFormat } from "../../../../db/auth-image";
import { mediaBucket } from "../../../../lib/r2-external";
export const dynamic="force-dynamic";
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
const allowedOrigin=(request:Request)=>[new URL(request.url).origin,"https://jornalbalcao.com.br","https://www.jornalbalcao.com.br"].includes(request.headers.get("origin")||"");
async function current(){
 const settings=await readPortalSettings();
 return {images:Object.fromEntries(authImageKinds.map(kind=>[kind,authImageFromSettings(settings,kind)]))};
}
export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 try{return json(await current());}catch{return json({error:"Não foi possível consultar as imagens."},503);}
}
export async function POST(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 if(!allowedOrigin(request))return json({error:"Origem inválida."},403);
 try{
  const type=request.headers.get("content-type")||"";
  const {env}=await import("cloudflare:workers");
  const bucket=await mediaBucket(env.BUCKET);
  if(type.includes("multipart/form-data")){
   if(Number(request.headers.get("content-length")||0)>5*1024*1024+65536)return json({error:"A imagem deve ter no máximo 5 MB."},413);
   const form=await request.formData(),kind=form.get("kind"),file=form.get("file");
   if(!isAuthImageKind(kind)||!(file instanceof File)||file.size<16||file.size>5*1024*1024)return json({error:"Envie JPG, PNG ou WebP (até 5 MB)."},400);
   let bytes=await file.arrayBuffer();
   let format=publicAuthImageFormat(new Uint8Array(bytes));
   if(!format||file.type!==format.mime)return json({error:"Formato de imagem inválido."},400);
   const images=(env as unknown as {IMAGES?:{input(stream:ReadableStream):{transform(options:Record<string,unknown>):{output(options:{format:string;quality:number}):Promise<{response():Response}>}}}}).IMAGES;
   if(images){try{
    const result=await images.input(new Blob([bytes]).stream()).transform({width:1920,fit:"scale-down"}).output({format:"image/webp",quality:82});
    const response=result.response();if(response.ok){const converted=await response.arrayBuffer();const shape=publicAuthImageFormat(new Uint8Array(converted));if(shape?.mime==="image/webp"){bytes=converted;format=shape;}}
   }catch{/* Preserve a validated original if image optimization is unavailable. */}}
   const key="auth-image-"+kind+"-"+crypto.randomUUID()+"."+format.extension;
   await bucket.put(key,bytes,{httpMetadata:{contentType:format.mime,cacheControl:"public, max-age=31536000, immutable"}});
   return json({url:"/api/media/"+key});
  }
  if(!type.includes("application/json")||Number(request.headers.get("content-length")||0)>4096)return json({error:"Formato inválido."},400);
  const body=await request.json().catch(()=>({})) as Record<string,unknown>;
  if(!isAuthImageKind(body.kind))return json({error:"Tela inválida."},400);
  if(body.action==="reset"){await writePortalSettings({[AUTH_IMAGE_KEYS[body.kind]]:""});return json(await current());}
  if(body.action!=="save")return json({error:"Ação inválida."},400);
  const key=managedAuthImageKey(body.url,body.kind),object=key?await bucket.get(key):null;
  if(!object)return json({error:"Carregue uma imagem para esta tela antes de salvar."},400);
  await object.body?.cancel().catch(()=>undefined);
  await writePortalSettings({[AUTH_IMAGE_KEYS[body.kind]]:body.url});
  return json(await current());
 }catch{return json({error:"Não foi possível salvar a imagem. Tente novamente."},503);}
}
