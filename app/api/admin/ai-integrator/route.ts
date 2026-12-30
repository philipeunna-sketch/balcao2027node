import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { aiProviderId, connectionForAiAction, getAiIntegratorState, listAiProviderModels, recordAiProviderTest, saveAiChatSettings, saveAiProvider, selectAiPrimary } from "../../../../db/ai-integrator-config";
import { AiConfigError } from "../../../../lib/ai-provider-network";
import { testTextAIIntegration } from "../../../../db/ai-text";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const denied=()=>json({error:"Acesso não autorizado."},401);
const failure=(error:unknown)=>json({error:error instanceof AiConfigError?error.message:"Não foi possível concluir a integração de IA. Verifique a configuração, a chave e o modelo."},400);
export async function GET(request:Request){
  if(!(await getAdminFromRequest(request)))return denied();
  try{return json(await getAiIntegratorState());}catch(error){return failure(error);}
}
export async function POST(request:Request){
  if(!(await getAdminFromRequest(request)))return denied();
  if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Origem da solicitação inválida."},403);
  if(Number(request.headers.get("content-length")||0)>32000)return json({error:"Solicitação muito grande."},413);
  try{
    const input=await request.text();
    if(input.length>32000)return json({error:"Solicitação muito grande."},413);
    const body=JSON.parse(input);
    if(!body||typeof body!=="object"||Array.isArray(body))throw new AiConfigError("Solicitação inválida.");
    if(body.action==="chat")return json(await saveAiChatSettings(body.chatEnabled,body.chatPrompt));
    const provider=aiProviderId(body.provider);
    if(body.action==="save")return json(await saveAiProvider(provider,body));
    if(body.action==="primary")return json(await selectAiPrimary(provider,body.model));
    if(body.action==="models"){
      const {connection}=await connectionForAiAction(provider,body,true);
      return json({models:await listAiProviderModels(connection)});
    }
    if(body.action==="test"){
      const {connection,fingerprint}=await connectionForAiAction(provider,body);
      await testTextAIIntegration(connection);
      const saved=await recordAiProviderTest(provider,connection.model,fingerprint);
      return json({ok:true,provider,model:connection.model,saved});
    }
    throw new AiConfigError("Operação inválida.");
  }catch(error){return failure(error);}
}
