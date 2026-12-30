"use client";
import {useEffect,useRef,useState} from "react";
import {Mail,Sparkles,Send,ShieldCheck} from "lucide-react";
import "./customer-welcome-email.css";

type User={id:string;name:string;email:string;status:string};
type Draft={to:string;accountName:string;subject:string;message:string;loginUrl:string;resetUrl:string;source:"ai"|"fallback";warning?:string};
export default function CustomerWelcomeEmail({user,disabled=false,onBusyChange}:{user:User;disabled?:boolean;onBusyChange?:(busy:boolean)=>void}){
 const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState<"draft"|"send"|null>(null),[notice,setNotice]=useState(""),[error,setError]=useState(""),[sent,setSent]=useState(false);
 const requestId=useRef<string|null>(null);
 // Never reuse a prepared message from another ficha.
 useEffect(()=>{setDraft(null);setSent(false);setError("");setNotice("");requestId.current=null;},[user.id,user.email,user.name]);
 const eligible=user.status==="Ativo"&&Boolean(user.email?.trim());
 async function request(data:Record<string,unknown>){
  const response=await fetch("/api/admin/user-welcome-email",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({userId:Number(user.id.replace("customer-","")),...data})});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||"Não foi possível concluir.");return result;
 }
 async function generate(){
  if(busy||disabled||!eligible)return;
  setBusy("draft");onBusyChange?.(true);setError("");setNotice("");
  try{
   const result=await request({action:"draft"});setDraft(result);requestId.current=crypto.randomUUID();setSent(false);setNotice(result.warning||"Texto gerado com a IA principal. Revise antes de enviar.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível gerar a prévia.");}
  finally{setBusy(null);onBusyChange?.(false);}
 }
 function edit(field:"subject"|"message",value:string){
  setDraft(prior=>prior?{...prior,[field]:value}:null);setSent(false);requestId.current=crypto.randomUUID();setNotice("");setError("");
 }
 async function send(){
  if(!draft||busy||disabled||sent||!eligible||!draft.subject.trim()||!draft.message.trim())return;
  if(!window.confirm("Confirma o envio deste e-mail de boas-vindas para "+draft.to+"?"))return;
  setBusy("send");onBusyChange?.(true);setNotice("");setError("");requestId.current ||= crypto.randomUUID();
  try{
   const result=await request({action:"send",expectedTo:draft.to,expectedName:draft.accountName,subject:draft.subject,message:draft.message,requestId:requestId.current,confirmed:true});
   if(result.sent===true){setSent(true);setNotice(result.message||"E-mail aceito pelo serviço de envio.");}
   else setError("Não foi possível confirmar o envio.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível confirmar o envio. Consulte o histórico antes de tentar novamente.");}
  finally{setBusy(null);onBusyChange?.(false);}
 }
 return <section className="au-card au-welcome-card" aria-labelledby="au-welcome-title">
  <header><h2 id="au-welcome-title"><Mail size={18} aria-hidden="true"/> E-mail de boas-vindas</h2><p>Crie uma mensagem de boas-vindas com a IA integrada e confira antes de enviar ao anunciante.</p></header>
  <div className="au-welcome-recipient"><span>Destinatário cadastrado</span><strong>{user.email||"E-mail não informado"}</strong></div>
  {!eligible&&<p className="au-hint">Disponível para anunciantes ativos com e-mail cadastrado.</p>}
  <button className="soft-button au-welcome-generate" type="button" disabled={disabled||!!busy||!eligible} onClick={()=>void generate()}><Sparkles size={16} aria-hidden="true"/>{busy==="draft"?"Gerando mensagem…":draft?"Gerar novo texto com IA":"Gerar e-mail de boas-vindas com IA"}</button>
  {draft&&<div className="au-welcome-preview">
   <div className="au-welcome-preview-head"><h3>Prévia da mensagem</h3><span>{draft.source==="ai"?"Gerado por IA":"Modelo padrão"}</span></div>
   <label>Assunto<input type="text" maxLength={150} value={draft.subject} onChange={event=>edit("subject",event.target.value)} onKeyDown={event=>{if(event.key==="Enter")event.preventDefault();}} disabled={disabled||!!busy||sent}/></label>
   <label>Mensagem de boas-vindas<textarea rows={6} maxLength={3000} value={draft.message} onChange={event=>edit("message",event.target.value)} disabled={disabled||!!busy||sent}/></label>
   <section className="au-welcome-account" aria-label="Dados de acesso incluídos automaticamente">
    <h4><ShieldCheck size={16} aria-hidden="true"/> Dados de acesso (incluídos automaticamente)</h4><p>Olá, {draft.accountName||"anunciante"}!</p><dl><div><dt>E-mail</dt><dd>{draft.to}</dd></div><div><dt>Entrar</dt><dd>{draft.loginUrl}</dd></div><div><dt>Definir ou recuperar senha</dt><dd>{draft.resetUrl}</dd></div></dl><p>Por segurança, a senha atual não é enviada. O cliente pode definir uma nova senha pelo link oficial.</p>
   </section>
   <button className="primary-button au-welcome-send" type="button" disabled={disabled||!!busy||sent||!draft.subject.trim()||!draft.message.trim()} onClick={()=>void send()}><Send size={16} aria-hidden="true"/>{sent?"Envio aceito":busy==="send"?"Enviando…":"Enviar e-mail de boas-vindas"}</button>
   {sent&&<p className="au-hint">O envio foi registrado no histórico do anunciante.</p>}
  </div>}
  {notice&&<p className="au-profile-success" role="status">{notice}</p>}{error&&<p className="au-error" role="alert">{error}</p>}
 </section>;
}
