import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {requestOpenAI} from "../../../../db/openai";
import {sendReviewedWelcomeEmail} from "../../../../db/verification-delivery";
import {adminHistoryActor,ensureUserHistoryTable,validHistoryUserId,validHistoryRequestId} from "../../../../db/user-history";
import {defaultWelcomeCopy,normalizeWelcomeCopy,renderCustomerWelcome,validWelcomeEmail,welcomeLoginUrl,welcomeResetUrl} from "../../../../lib/customer-welcome-email";
import {SITE_URL} from "../../../../lib/site-url";
export const dynamic="force-dynamic";
const response=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
type Account={id:number;name:string;email:string;status:string;isAdmin:number};
async function generate(){
 try{
  // Only a generic portal description goes to the configured primary AI.
  // The actual customer name, login, email or account information is never supplied.
  const raw=await requestOpenAI({instructions:"Escreva em português brasileiro uma mensagem de boas-vindas para um anunciante com conta ativa no Jornal Balcão. Sugira um assunto de uma linha e uma introdução cordial, objetiva e profissional, explicando que o usuário pode buscar e publicar anúncios e acompanhar publicações. Termine com Equipe Jornal Balcão. Não insira nome, e-mail, senhas, códigos, URLs, valores comerciais, promessas, HTML ou dados de acesso; esses dados serão incluídos automaticamente pelo sistema após a revisão. Não envie mensagem.",input:"Redija um texto genérico para um novo anunciante do Jornal Balcão.",reasoning:{effort:"low"},max_output_tokens:550,text:{format:{type:"json_schema",name:"customer_welcome",strict:true,schema:{type:"object",properties:{subject:{type:"string",maxLength:150},message:{type:"string",maxLength:1500}},required:["subject","message"],additionalProperties:false}}}});
  const copy=JSON.parse(raw);
  return {...normalizeWelcomeCopy(copy.subject,copy.message),source:"ai" as const};
 }catch{return {...defaultWelcomeCopy,source:"fallback" as const,warning:"A integração de IA não retornou um texto válido. O modelo padrão está disponível para revisão."};}
}
async function readBody(request:Request):Promise<Record<string,unknown>>{
 if(!request.headers.get("content-type")?.includes("application/json")||Number(request.headers.get("content-length")||0)>16000)throw Error("Solicitação inválida.");
 const reader=request.body?.getReader();if(!reader)throw Error("Solicitação inválida.");
 const decoder=new TextDecoder();let raw="",bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(value){bytes+=value.byteLength;if(bytes>16000){await reader.cancel();throw Error("Solicitação muito grande.");}raw+=decoder.decode(value,{stream:true});}}raw+=decoder.decode();}finally{reader.releaseLock();}
 const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error("Solicitação inválida.");return parsed;
}
function trustedOrigin(request:Request){
 const origin=request.headers.get("origin"),main=new URL(SITE_URL);
 return origin===new URL(request.url).origin||origin===main.origin||origin===`https://www.${main.hostname.replace(/^www\./,"")}`;
}
export async function POST(request:Request){
 const admin=await getAdminFromRequest(request);
 if(!admin)return response({error:"Acesso não autorizado."},401);
 if(!trustedOrigin(request))return response({error:"Origem não autorizada."},403);
 let body:Record<string,unknown>;try{body=await readBody(request);}catch{return response({error:"Solicitação inválida."},400);}
 const id=validHistoryUserId(body.userId);if(!id)return response({error:"Selecione um anunciante válido."},400);
 if(body.action!=="draft"&&body.action!=="send")return response({error:"Ação inválida."},400);
 try{
  const {env}=await import("cloudflare:workers");
  const account=await env.DB.prepare("SELECT id,name,email,status,is_admin AS isAdmin FROM portal_users WHERE id=?").bind(id).first<Account>();
  if(!account)return response({error:"Anunciante não localizado."},404);
  const to=account.email.trim().toLowerCase();
  if(account.status!=="active"||account.isAdmin)return response({error:"Envio disponível somente para anunciantes com conta ativa."},409);
  if(!validWelcomeEmail(to))return response({error:"O anunciante não possui um e-mail válido para envio."},400);
  if(body.action==="draft"){
   const copy=await generate();
   return response({ok:true,to,accountName:account.name,loginUrl:welcomeLoginUrl,resetUrl:welcomeResetUrl,...copy});
  }
  if(body.confirmed!==true||!validHistoryRequestId(body.requestId))return response({error:"Revise e confirme o envio ao destinatário."},400);
  if(typeof body.expectedTo!=="string"||body.expectedTo.trim().toLowerCase()!==to||body.expectedName!==account.name)return response({error:"Os dados cadastrais mudaram. Gere uma nova prévia e confirme o destinatário."},409);
  let rendered;try{rendered=renderCustomerWelcome({name:account.name,email:to},normalizeWelcomeCopy(body.subject,body.message));}catch(e){return response({error:e instanceof Error?e.message:"Mensagem inválida."},400);}
  const eventId="welcome:"+body.requestId.toLowerCase(),actor=adminHistoryActor(admin),now=new Date().toISOString();
  const db=await ensureUserHistoryTable();
  // Account, current email and active status are rechecked atomically with the idempotent reservation.
  const entry=await db.prepare(`INSERT OR IGNORE INTO portal_user_history(id,user_id,event_type,detail,actor,created_at)
  SELECT ?,id,'welcome_email_sending','Envio de boas-vindas solicitado para o e-mail cadastrado.',?,? FROM portal_users
  WHERE id=? AND status='active' AND COALESCE(is_admin,0)=0 AND lower(trim(email))=?`).bind(eventId,actor,now,id,to).run();
  if(!entry.meta.changes){
   const previous=await db.prepare("SELECT event_type AS type FROM portal_user_history WHERE id=? AND user_id=?").bind(eventId,id).first<{type:string}>();
   if(previous?.type==="welcome_email_sent")return response({ok:true,sent:true,duplicate:true,to,message:"Este envio já foi aceito pelo serviço de e-mail. A entrega na caixa postal não foi confirmada."});
   return response({error:previous?"Esta tentativa já foi registrada. Confira o histórico antes de gerar novo envio.":"O cadastro mudou. Revise o destinatário."},409);
  }
  let sent=false,provider="",message="Não foi possível confirmar o envio. Confira a configuração de e-mail e o histórico.";
  try{
   const result=await sendReviewedWelcomeEmail({to,subject:rendered.subject,html:rendered.html,text:rendered.text});sent=result.accepted;provider=result.provider;
   if(sent)message="E-mail aceito pelo serviço "+provider+". A entrega na caixa postal não foi confirmada.";
   else if(provider==="não configurado")message="Nenhum serviço de e-mail está configurado no portal. Configure SMTP ou Resend antes de reenviar.";
  }catch{/* Never expose provider diagnostics, credentials or assume delivery. */}
  try{await db.prepare("UPDATE portal_user_history SET event_type=?,detail=? WHERE id=? AND user_id=?").bind(sent?"welcome_email_sent":"welcome_email_failed",sent?"E-mail de boas-vindas aceito pelo serviço "+provider+". A entrega na caixa postal não foi confirmada.":message,eventId,id).run();}
  catch{if(sent)return response({ok:true,sent:true,to,message:"E-mail aceito pelo serviço. O histórico não foi finalizado; não reenvie automaticamente."});return response({error:"O envio não foi confirmado e o histórico está inconclusivo. Confira antes de reenviar."},502);}
  return sent?response({ok:true,sent:true,to,message}):response({error:message},502);
 }catch{return response({error:"Não foi possível concluir a operação de boas-vindas. Confira o histórico antes de reenviar."},503);}
}
