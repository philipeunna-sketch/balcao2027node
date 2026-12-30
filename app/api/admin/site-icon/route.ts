import {getAdminFromRequest} from "../../../../db/admin-auth";
import {readPortalSettings,writePortalSettings} from "../../../../db/settings";
import {publicSiteIcon,siteIconKey,siteIconSet,SITE_ICON_SIZES} from "../../../../db/site-icon";
import {validSiteIcon,MAX_SITE_ICON_BYTES} from "../../../../lib/site-icon";
import {mediaBucket} from "../../../../lib/r2-external";
import {SITE_URL} from "../../../../lib/site-url";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
function sameOrigin(request:Request){const origin=request.headers.get("origin");return origin===new URL(request.url).origin||origin===SITE_URL||(SITE_URL==="https://jornalbalcao.com.br"&&origin==="https://www.jornalbalcao.com.br");}
async function boundedForm(request:Request){
 const maximum=MAX_SITE_ICON_BYTES+64*1024;
 if(!/^multipart\/form-data;/i.test(request.headers.get("content-type")||"")||Number(request.headers.get("content-length"))>maximum||!request.body)throw new Error("Envie as imagens PNG, com até 5 MB no total.");
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>maximum){await reader.cancel();throw new Error("As imagens devem ter até 5 MB no total.");}chunks.push(next.value);}}
 finally{reader.releaseLock();}
 const body=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
 return new Response(body,{headers:{"Content-Type":request.headers.get("content-type")!}}).formData();
}
export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 if(request.headers.has("origin")&&!sameOrigin(request))return json({error:"Origem inválida."},403);
 try{return json({icon:publicSiteIcon(await readPortalSettings())});}catch{return json({error:"Não foi possível consultar o ícone."},503);}
}
export async function POST(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 if(!sameOrigin(request))return json({error:"Origem inválida."},403);
 let files:{size:typeof SITE_ICON_SIZES[number];bytes:ArrayBuffer}[]=[];
 try{
  const form=await boundedForm(request);let total=0;
  for(const size of SITE_ICON_SIZES){
   const values=form.getAll(`icon${size}`),file=values[0];
   if(values.length!==1||!(file instanceof File)||file.type!=="image/png"||file.size===0||file.size>MAX_SITE_ICON_BYTES)throw new Error(`Envie um PNG válido de ${size} × ${size}.`);
   total+=file.size;if(total>MAX_SITE_ICON_BYTES)throw new Error("As imagens devem ter até 5 MB no total.");
   const bytes=await file.arrayBuffer();if(!validSiteIcon(bytes,size))throw new Error(`PNG de ${size} × ${size} inválido.`);
   files.push({size,bytes});
  }
 }catch(error){return json({error:error instanceof Error?error.message:"Imagem inválida."},400);}
 try{
  const {env}=await import("cloudflare:workers");const bucket=await mediaBucket(env.BUCKET),version=crypto.randomUUID();
  await Promise.all(files.map(file=>bucket.put(siteIconKey(version,file.size),file.bytes,{httpMetadata:{contentType:"image/png",cacheControl:"public, max-age=31536000, immutable"}})));
  // Atomic publication of the complete set. Existing icons keep working if any upload fails.
  await writePortalSettings({site_icon_set:version});
  return json({ok:true,icon:siteIconSet(version)});
 }catch{return json({error:"Não foi possível salvar o ícone. O ícone anterior foi preservado."},503);}
}
