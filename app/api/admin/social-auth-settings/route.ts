import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { readSocialAuthAdminState, saveSocialAuthProvider, removeSocialAuthProvider } from "../../../../db/social-auth-config";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 try{return json(await readSocialAuthAdminState());}catch{return json({error:"Configuração indisponível."},503);}
}
export async function POST(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 const origin=request.headers.get("origin"),current=new URL(request.url).origin;
 if(!origin||![current,"https://jornalbalcao.com.br","https://www.jornalbalcao.com.br"].includes(origin))return json({error:"Origem não autorizada."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return json({error:"Formato inválido."},400);
 let body:Record<string,unknown>;
 try{
  const reader=request.body?.getReader();if(!reader)throw Error();
  const decoder=new TextDecoder();let n=0,raw="";
  try{while(true){const {done,value}=await reader.read();if(done)break;if(value){n+=value.length;if(n>4096){await reader.cancel();return json({error:"Solicitação muito grande."},413);}raw+=decoder.decode(value,{stream:true});}}raw+=decoder.decode();}finally{reader.releaseLock();}
  const p=JSON.parse(raw);if(!p||typeof p!=="object"||Array.isArray(p))throw Error();body=p;
 }catch{return json({error:"Solicitação inválida."},400);}
 const provider=body.provider;
 if(provider!=="google"&&provider!=="facebook")return json({error:"Provedor inválido."},400);
 try{
  if(body.action==="remove"&&body.confirmation==="REMOVER")return json(await removeSocialAuthProvider(provider));
  if(body.action==="save")return json(await saveSocialAuthProvider(provider,body));
  return json({error:"Ação inválida."},400);
 }catch{return json({error:"Não foi possível salvar. Confira o ID, o segredo de cliente e a proteção das credenciais no servidor."},400);}
}
