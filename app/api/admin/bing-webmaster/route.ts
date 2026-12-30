import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { bingAdminState,saveBingXml,removeBingXml,saveBingKey,removeBingKey,bingAction } from "../../../../db/bing-webmaster";
export const dynamic="force-dynamic";
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request){if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);try{return json(await bingAdminState());}catch{return json({error:"Integração indisponível."},503);}}
export async function POST(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 if(![new URL(request.url).origin,"https://jornalbalcao.com.br","https://www.jornalbalcao.com.br"].includes(request.headers.get("origin")||""))return json({error:"Origem não autorizada."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return json({error:"Formato inválido."},400);
 let body:Record<string,unknown>;try{
  let raw="",size=0;const reader=request.body?.getReader();if(!reader)throw Error();const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;if(value){size+=value.length;if(size>16384){await reader.cancel();return json({error:"Arquivo muito grande."},413);}raw+=decoder.decode(value,{stream:true});}}raw+=decoder.decode();}finally{reader.releaseLock();}
  const p=JSON.parse(raw);if(!p||typeof p!=="object"||Array.isArray(p))throw Error();body=p;
 }catch{return json({error:"Solicitação inválida."},400);}
 try{
  if(body.action==="save-xml")await saveBingXml(body.xml);
  else if(body.action==="remove-xml"&&body.confirmation==="REMOVER")await removeBingXml();
  else if(body.action==="save-key")await saveBingKey(body.key);
  else if(body.action==="remove-key"&&body.confirmation==="REMOVER")await removeBingKey();
  else if(body.action==="test"||body.action==="sync"||body.action==="submit"&&body.confirmation==="ENVIAR")return json(await bingAction(body.action,typeof body.feedUrl==="string"?body.feedUrl:undefined));
  else return json({error:"Ação inválida."},400);
  return json(await bingAdminState());
 }catch(error){const msg=error instanceof Error?error.message:"Falha na integração.";return json({error:/^(Envie o arquivo|O XML não|Informe uma chave|Proteção de credenciais|Cadastre a chave|O Bing|A credencial foi|Sitemap inválido)/.test(msg)?msg:"Não foi possível concluir a configuração. Tente novamente."},400);}
}
