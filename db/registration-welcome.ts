import {getVerificationChannels,sendReviewedWelcomeEmail} from "./verification-delivery";
import {sendWapiText} from "./wapi";
import {requestOpenAI} from "./openai";
import {claimRegistrationDelivery} from "./customer-auth";

export class RegistrationWhatsappError extends Error{
 constructor(public unavailable:boolean,public status=503){super(status===429?"Limite de envios de WhatsApp atingido. Aguarde 15 minutos e tente novamente.":unavailable?"A confirmação pelo WhatsApp está temporariamente indisponível. Tente novamente mais tarde.":"Não foi possível enviar o código pelo WhatsApp. Confira o número informado e tente novamente.");}
}
export async function mandatoryWhatsappConfiguration(){
 const channels=await getVerificationChannels().catch(()=>null);
 if(!channels?.enabled||!channels.whatsapp||!channels.config.WAPI_TOKEN||!channels.config.WAPI_INSTANCE_ID)throw new RegistrationWhatsappError(true);
 return channels.config;
}
export async function sendMandatoryRegistrationWhatsapp(input:{whatsapp:string;code:string;ip?:string;rateReserved?:boolean}){
 const config=await mandatoryWhatsappConfiguration();
 if(!input.rateReserved&&!await claimRegistrationDelivery(input.whatsapp,input.ip))throw new RegistrationWhatsappError(false,429);
 try{
  // No email or alternative channel receives this challenge.
  const result=await sendWapiText({token:config.WAPI_TOKEN,instanceId:config.WAPI_INSTANCE_ID,whatsapp:input.whatsapp,message:`Jornal Balcão: recebemos seu cadastro. Digite o código abaixo na tela de cadastro para confirmar seu WhatsApp.\n\nCódigo: ${input.code}\n\nVálido por 10 minutos. Não compartilhe este código.`});
  if(!result.messageId?.trim())throw Error("WAPI_NO_MESSAGE_ID");
 }catch{throw new RegistrationWhatsappError(false);}
}

const FALLBACK_GREETING="É um prazer receber você no Jornal Balcão. Obrigado pelo seu interesse em nosso portal.";
export function safeWelcomeGreeting(value:unknown):string|null{
 if(typeof value!=="string")return null;
 const text=value.trim().replace(/\s+/g," ");
 if(text.length<15||text.length>220||/[<>@\d]|https?:|www\./i.test(text))return null;
 // Restrict AI output to a greeting, never a claim about account state,
 // payment, credentials, instructions, links, or verification.
 if(!/^(?:Seja bem-vind[oa]|É um prazer|Obrigado|Obrigada|Agradecemos|Temos prazer|Que bom)/i.test(text))return null;
 if(!/^[\p{L} .,!?'’-]+$/u.test(text))return null;
 const permitted=new Set("ola seja bem vindo vinda vindos vindas e um uma muito prazer receber recebemos temos voce vcs conosco no na ao a o as os de do da jornal balcao obrigado obrigada agradecemos agradecimento pelo pela seu sua interesse nosso nossa portal que bom feliz felicidade acolher acolhimento contar ter aqui com comunidade equipe todos boas boasvindas bemvindos estamos felizes nossos nossas dia dias".split(" "));
 const words=text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[a-z]+/g)||[];
 if(words.some(word=>!permitted.has(word)))return null;
 return text;
}
function escape(value:string){return value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));}
export function renderPendingWelcome(name:string,greeting:string){
 const safe=safeWelcomeGreeting(greeting)||FALLBACK_GREETING;
 const subject="Bem-vindo ao Jornal Balcão — cadastro recebido";
 const pending="Recebemos seu cadastro. Ele ainda está pendente. Para ativar sua conta, confirme o código enviado ao seu WhatsApp na própria tela de cadastro.";
 const closing="Se você não solicitou este cadastro, desconsidere a mensagem.";
 const text=`Olá, ${name}.\n\n${safe}\n\n${pending}\n\n${closing}\n\nEquipe Jornal Balcão`;
 const html=`<div style="font-family:Arial,sans-serif;color:#243043;max-width:620px;margin:auto;line-height:1.6"><h2 style="color:#d71920">Bem-vindo ao Jornal Balcão</h2><p>Olá, ${escape(name)}.</p><p>${escape(safe)}</p><p>${escape(pending)}</p><p>${escape(closing)}</p><p>Equipe Jornal Balcão</p></div>`;
 return {subject,text,html};
}
export async function sendPendingRegistrationWelcome(input:{email:string;name:string}){
 let greeting=FALLBACK_GREETING,source:"ai"|"fallback"="fallback";
 try{
  // Only the generic task is given to the configured principal AI.
  // Recipient name, address, phone, document and OTP are never model inputs.
  let timer:ReturnType<typeof setTimeout>|undefined;
  const generated=await Promise.race([requestOpenAI({instructions:"Escreva só uma saudação cordial de boas-vindas ao Jornal Balcão em português brasileiro, com até 170 caracteres. Comece por 'É um prazer', 'Obrigado' ou 'Agradecemos'. A mensagem é genérica, não inclua dados pessoais, códigos, URLs, instruções, promessas ou informações sobre situação de conta. Não diga que a conta está ativa; o sistema adicionará o estado real do cadastro. Retorne JSON.",input:"Gere uma saudação genérica de boas-vindas ao Jornal Balcão.",max_output_tokens:100,text:{format:{type:"json_schema",name:"registration_pending_greeting",strict:true,schema:{type:"object",properties:{greeting:{type:"string",maxLength:170}},required:["greeting"],additionalProperties:false}}}}),new Promise<string>((_,reject)=>{timer=setTimeout(()=>reject(new Error("IA indisponível")),6000);})]).finally(()=>{if(timer)clearTimeout(timer);});
  const parsed=JSON.parse(generated),safe=safeWelcomeGreeting(parsed.greeting);
  if(safe){greeting=safe;source="ai";}
 }catch{/* explicit fixed fallback, no unaudited text */}
 try{const result=await sendReviewedWelcomeEmail({to:input.email,...renderPendingWelcome(input.name,greeting)});return {accepted:result.accepted,source};}
 catch{return {accepted:false,source};}
}
