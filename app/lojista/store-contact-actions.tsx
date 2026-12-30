"use client";
import {useState,type FormEvent} from "react";

function ProposalFields({disabled=false,busy=false}:{disabled?:boolean;busy?:boolean}){
 return <fieldset disabled={disabled||busy} className="store-proposal-fields"><label>Nome<input name="name" required minLength={2} maxLength={120} autoComplete="name"/></label><label>E-mail<input name="email" type="email" required maxLength={180} autoComplete="email"/></label><label>Telefone<input name="phone" type="tel" maxLength={30} autoComplete="tel"/></label><label className="full">Proposta<textarea name="message" required minLength={10} maxLength={3000} rows={4} placeholder="Olá! Tenho interesse no anúncio. Minha proposta é…"/></label><button type={disabled?"button":"submit"} className="bx-btn bx-btn-primary" disabled={disabled||busy}>{busy?"Enviando…":"Enviar proposta"}</button></fieldset>;
}
export default function StoreContactActions({listingId,demo=false}:{listingId:string;demo?:boolean}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 async function chat(){
  if(demo||busy)return;setBusy(true);setNotice("");
  try{const r=await fetch("/api/chat/conversations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId})});if(r.status===401){location.assign(`/entrar?returnTo=${encodeURIComponent(location.pathname+location.search)}`);return;}const result=await r.json();if(!r.ok||!result.conversationId)throw new Error(result.error||"Não foi possível iniciar o chat.");location.assign(`/minha-conta/mensagens?conversation=${encodeURIComponent(result.conversationId)}`);}catch(e){setNotice(e instanceof Error?e.message:"Não foi possível iniciar o chat.");}finally{setBusy(false);}
 }
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(demo||busy)return;const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));setBusy(true);setNotice("");
  try{const r=await fetch(`/api/listings/${encodeURIComponent(listingId)}/contact`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,action:"proposal"})});const result=await r.json();if(!r.ok)throw new Error(result.error||"Não foi possível enviar a proposta.");setNotice(result.emailSent?"Proposta enviada.":"Proposta registrada; não foi possível enviar a notificação por e-mail.");form.reset();}catch(e){setNotice(e instanceof Error?e.message:"Não foi possível enviar a proposta.");}finally{setBusy(false);}
 }
 if(demo)return <section className="store-contact-data store-proposal-demo" aria-label="Exemplo de formulário de proposta"><h2>Enviar proposta</h2><p className="bx-ad-note">Formulário demonstrativo. Não é possível enviar propostas reais.</p><ProposalFields disabled/></section>;
 return <section className="store-contact-data" aria-label="Contato e proposta"><div className="store-purchase-actions"><button disabled={busy} type="button" className="bx-btn bx-btn-ghost" onClick={()=>void chat()}>Conversar no chat</button></div><h2>Enviar proposta</h2><form className="store-proposal-form" onSubmit={submit}><ProposalFields busy={busy}/></form>{notice&&<p role="status" className="bx-ad-status">{notice}</p>}</section>;
}
