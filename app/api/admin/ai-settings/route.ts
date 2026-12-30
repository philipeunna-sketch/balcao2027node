// Compatibility endpoint for older dashboard clients. New credentials always use
// the same encrypted storage as the AI integrator.
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { getAiIntegratorState, saveAiChatSettings, saveAiProvider, connectionForAiAction } from "../../../../db/ai-integrator-config";
import { testTextAIIntegration } from "../../../../db/ai-text";
import { AiConfigError } from "../../../../lib/ai-provider-network";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const allowed=async(r:Request)=>Boolean(await getAdminFromRequest(r));
const denied=()=>json({error:"Acesso não autorizado."},401);
const sameOrigin=(r:Request)=>r.headers.get("origin")===new URL(r.url).origin;
const fail=(e:unknown)=>json({error:e instanceof AiConfigError?e.message:"Não foi possível concluir a integração de IA."},400);
export async function GET(request: Request) {
  if(!await allowed(request))return denied();
  try{
    const state=await getAiIntegratorState(),provider=state.providers.find(p=>p.id==="openai");
    return json({configured:provider?.configured??false,model:provider?.model||"gpt-5.2",chatEnabled:state.chatEnabled,chatPrompt:state.chatPrompt});
  }catch(e){return fail(e);}
}
export async function POST(request: Request) {
  if(!await allowed(request))return denied();
  if(!sameOrigin(request))return json({error:"Origem da solicitação inválida."},403);
  try{
    const p=await request.json() as {openai_api_key?:string;ai_chat_enabled?:boolean;ai_chat_prompt?:string};
    const existing=(await getAiIntegratorState()).providers.find(p=>p.id==="openai");
    if(p.openai_api_key||!existing?.configured)await saveAiProvider("openai",{apiKey:p.openai_api_key,model:existing?.model||"gpt-5.2"});
    await saveAiChatSettings(p.ai_chat_enabled!==false,(p.ai_chat_prompt||"").trim().slice(0,4000));
    return json({ok:true,model:existing?.model||"gpt-5.2"});
  }catch(e){return fail(e);}
}
export async function PUT(request: Request) {
  if(!await allowed(request))return denied();
  if(!sameOrigin(request))return json({error:"Origem da solicitação inválida."},403);
  try{
    const p=await request.json() as {openai_api_key?:string};
    const {connection}=await connectionForAiAction("openai",{apiKey:p.openai_api_key});
    await testTextAIIntegration(connection);
    return json({ok:true,model:connection.model,message:"Integração operacional."});
  }catch(e){return fail(e);}
}
