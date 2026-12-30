import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {HealthBusy,pageSpeedHealthState,savePageSpeedKey,testPageSpeedHealth} from "../../../../db/portal-health";
import {SITE_URL} from "../../../../lib/site-url";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 try{return json(await pageSpeedHealthState());}catch{return json({error:"Não foi possível consultar a saúde do portal."},503);}
}
export async function POST(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 const origin=request.headers.get("origin"),current=new URL(request.url).origin,site=new URL(SITE_URL);
 if(origin!==current&&origin!==site.origin&&origin!==`https://www.${site.hostname.replace(/^www\./,"")}`)return json({error:"Origem não autorizada."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return json({error:"Formato inválido."},400);
 if(Number(request.headers.get("content-length")||0)>4096)return json({error:"Solicitação muito grande."},413);
 let body:Record<string,unknown>;
 try{
  const reader=request.body?.getReader();if(!reader)return json({error:"Solicitação inválida."},400);
  const decoder=new TextDecoder();let bytes=0,raw="";
  try{while(true){const {done,value}=await reader.read();if(done)break;if(value){bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return json({error:"Solicitação muito grande."},413);}raw+=decoder.decode(value,{stream:true});}}raw+=decoder.decode();}finally{reader.releaseLock();}
  const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error();body=parsed;
 }catch{return json({error:"Solicitação inválida."},400);}
 try{
  if(body.action==="save-key"){await savePageSpeedKey(body.key);return json(await pageSpeedHealthState());}
  if(body.action==="test")return json(await testPageSpeedHealth());
  return json({error:"Ação inválida."},400);
 }catch(error){
  if(error instanceof HealthBusy)return json({error:error.message},409);
  if(body.action==="save-key")return json({error:"Não foi possível salvar a chave. Verifique a chave e a proteção de credenciais no servidor."},400);
  return json({error:"Não foi possível iniciar o teste. Confira a chave protegida e tente novamente."},503);
 }
}
