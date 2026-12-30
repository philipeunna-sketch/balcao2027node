"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {clearAdminDirty,markAdminEditorDirty} from "./admin-navigation";
import "./user-history.css";

export type UserHistoryEvent={id:string;type:string;detail:string;actor:string|null;createdAt:string;source:"recorded"|"derived"};
type HistoryPage={events:UserHistoryEvent[];page:number;limit:number;total:number;hasMore:boolean};
const MAX_NOTE=4000;
const labels:Record<string,string>={
 welcome_email_sending:"E-mail de boas-vindas solicitado",welcome_email_sent:"E-mail de boas-vindas enviado",welcome_email_failed:"Envio de boas-vindas não confirmado",
 note:"Observação administrativa",admin_note:"Observação administrativa",account_created:"Cadastro do anunciante",user_created:"Cadastro do anunciante",registration:"Cadastro do anunciante",
 profile_updated:"Perfil atualizado",account_updated:"Dados atualizados",user_updated:"Dados atualizados",status_changed:"Situação da conta alterada",user_blocked:"Conta bloqueada",user_unblocked:"Conta reativada",
 listing_created:"Anúncio cadastrado",listing_updated:"Anúncio atualizado",listing_status:"Situação do anúncio",video_created:"Vídeo cadastrado",banner_created:"Banner cadastrado",invoice_issued:"Fatura emitida",invoice_updated:"Fatura atualizada",invoice_created:"Fatura registrada",invoice_paid:"Fatura quitada",payment_received:"Pagamento registrado",payment_created:"Transação registrada",payment_paid:"Pagamento confirmado",payment_updated:"Transação atualizada",store_created:"Loja cadastrada",store_updated:"Dados da loja atualizados",store_plan:"Plano da loja",store_renewal:"Renovação de loja",store_payment:"Pagamento da loja",renewal_created:"Renovação solicitada",renewal_paid:"Renovação paga",renewal_updated:"Renovação atualizada",store_listing_created:"Anúncio da loja cadastrado",store_listing_draft_created:"Rascunho da loja cadastrado",store_listing_published:"Anúncio da loja publicado",store_listing_updated:"Anúncio da loja atualizado",store_listing_deleted:"Anúncio da loja excluído",proposal:"Proposta recebida",contact:"Contato registrado",
};
export function historyEventLabel(type:string){return Object.hasOwn(labels,type)?labels[type]:"Registro administrativo";}
export function historyDate(value:string){
 if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
  const [year,month,day]=value.split("-");const d=new Date(value+"T00:00:00Z");return Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==value?"Data não registrada":day+"/"+month+"/"+year;
 }
 if(!value||!Number.isFinite(Date.parse(value)))return "Data não registrada";
 return new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
}

export function UserHistoryEventCard({event}:{event:UserHistoryEvent}){
 return <li className="au-history-event"><span className="au-history-dot" aria-hidden="true"/>
 <article><header><strong>{historyEventLabel(event.type)}</strong><time dateTime={event.createdAt||undefined}>{historyDate(event.createdAt)}</time></header>
 <p>{event.detail}</p><footer><small>{event.actor||"Sistema / não registrado"}</small><span className={`au-history-source ${event.source==="derived"?"derived":""}`}>{event.source==="derived"?"Registro de origem":"Registrado no histórico"}</span></footer></article></li>;
}
export default function UserHistory({userId,onBusyChange}:{userId:number;onBusyChange?:(busy:boolean)=>void}){
 const id=useId(),noteRequest=useRef<string|null>(null);
 const [page,setPage]=useState(1),[version,setVersion]=useState(0),[data,setData]=useState<HistoryPage|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[note,setNote]=useState("");
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError("");setData(null);
  void fetch("/api/admin/user-history?"+new URLSearchParams({userId:String(userId),page:String(page),limit:"25"}),{cache:"no-store",credentials:"same-origin",signal:controller.signal})
  .then(async response=>{const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Não foi possível carregar o histórico.");if(!controller.signal.aborted)setData(result);})
  .catch(reason=>{if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:"Não foi possível carregar o histórico.");})
  .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[userId,page,version]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!note.trim())return;setBusy(true);onBusyChange?.(true);setError("");setNotice("");
  try{
   noteRequest.current ||= crypto.randomUUID();
   const response=await fetch("/api/admin/user-history",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId,note:note.trim(),requestId:noteRequest.current})});const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"Não foi possível registrar a observação.");
   noteRequest.current=null;setNote("");clearAdminDirty();setNotice("Observação registrada no histórico.");setPage(1);setVersion(value=>value+1);
  }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível registrar a observação.");}
  finally{setBusy(false);onBusyChange?.(false);}
 }
 return <section className="au-user-history" aria-labelledby={id+"-title"}><section className="au-card au-history-form-card">
  <header><h2 id={id+"-title"}>Histórico do anunciante</h2><p>Registro privado de acontecimentos e observações administrativas. Não aparece no site público.</p></header>
  <form onSubmit={submit}><label htmlFor={id+"-note"}>Nova observação</label><textarea id={id+"-note"} value={note} maxLength={MAX_NOTE} rows={4} required disabled={busy} placeholder="Registre uma informação ou ocorrência relevante sobre este anunciante." onChange={event=>{const value=event.target.value;noteRequest.current=null;setNote(value);if(value.trim())markAdminEditorDirty();else clearAdminDirty();}}/><div className="au-history-form-footer"><small>{note.length} / {MAX_NOTE} caracteres. Data e autor são registrados automaticamente.</small><button type="submit" className="primary-button" disabled={busy||!note.trim()}>{busy?"Registrando…":"Registrar observação"}</button></div></form>
  {notice&&<p className="au-profile-success" role="status">{notice}</p>}
 </section>
 <section className="au-card au-history-list"><header><h2>Linha do tempo</h2><p>Eventos mais recentes primeiro. Registros de origem mostram fatos disponíveis, sem reconstruir alterações não documentadas.</p></header>
 {error&&<p className="au-error" role="alert">{error} <button className="soft-button" type="button" disabled={busy} onClick={()=>setVersion(value=>value+1)}>Atualizar histórico</button></p>}
 {loading?<p role="status">Carregando histórico…</p>:data&&<>
  {data.events.length?<ol className="au-history-timeline">{data.events.map(event=><UserHistoryEventCard key={event.id} event={event}/>)}</ol>:<p>Nenhum evento registrado.</p>}
  <nav className="au-pagination" aria-label="Paginação do histórico"><button type="button" disabled={busy||data.page<=1} onClick={()=>setPage(value=>Math.max(1,value-1))}>Anterior</button><span>Página {data.page} · {data.total} registro(s)</span><button type="button" disabled={busy||!data.hasMore} onClick={()=>setPage(value=>value+1)}>Próxima</button></nav>
 </>}
 </section></section>;
}
