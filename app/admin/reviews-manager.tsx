"use client";
import { useEffect, useState } from "react";
import { Check, X, Star, ExternalLink, RefreshCw, ChevronLeft, ChevronRight, Search, Image as ImageIcon, Video } from "lucide-react";
import "./reviews-manager.css";

type ReviewStatus="pending"|"approved"|"rejected";
type StatusFilter=ReviewStatus|"all";
type TargetKind="listing"|"deal";
type ReviewMediaItem={id:string;url:string;type:"image"|"video";contentType:string;size:number};
export type AdminReview={
 id:string;rating:number;comment:string;userId:number|string;userName:string;userEmail:string;
 targetKind:TargetKind;targetId:string;targetTitle:string;targetUrl:string;
 status:ReviewStatus;createdAt:string;moderatedAt:string|null;reason:string|null;revision:string;media:ReviewMediaItem[];
};
type ReviewCounts=Record<StatusFilter,number>;
type ReviewResponse={reviews:AdminReview[];total:number;page:number;limit:number;totalPages:number;counts:ReviewCounts;error?:string};
type Moderation={id:string;status:"approved"|"rejected";reason:string;expectedRevision:string};
const labels:Record<ReviewStatus,string>={pending:"Pendente",approved:"Aprovada",rejected:"Rejeitada"};
const filters:Array<{id:StatusFilter;label:string}>=[{id:"pending",label:"Pendentes"},{id:"approved",label:"Aprovadas"},{id:"rejected",label:"Rejeitadas"},{id:"all",label:"Todas"}];
const pageSize=20;
const dateFormatter=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
export function formatReviewDate(value:string|null|undefined){return value&&Number.isFinite(Date.parse(value))?dateFormatter.format(new Date(value)):"—";}
export function reviewListUrl(status:StatusFilter="pending",kind:TargetKind|"all"="all",query="",page=1){
 const params=new URLSearchParams({status,page:String(Math.max(1,Math.floor(page)||1)),limit:String(pageSize)});
 if(kind!=="all")params.set("kind",kind);if(query.trim())params.set("q",query.trim().slice(0,180));
 return "/api/admin/reviews?"+params.toString();
}
// Only link to known public portal pages, never execute untrusted stored links.
export function safeReviewTarget(value:unknown):string|null{
 if(typeof value!=="string"||!value||/[\u0000-\u001f\\]/.test(value)||value.startsWith("//"))return null;
 try{
  const url=new URL(value,"https://jornalbalcao.com.br");
  if(url.protocol!=="https:"||url.username||url.password||url.port||!["jornalbalcao.com.br","www.jornalbalcao.com.br","portal-balcao.philipeunna.chatgpt.site"].includes(url.hostname))return null;
  if(!/^\/(?:anuncio|loja|promocoes|achadinhos|avaliacoes)(?:\/|$)/.test(url.pathname))return null;
  return url.pathname+url.search+url.hash;
 }catch{return null;}
}
export function reviewMediaUrl(id:unknown){
 return typeof id==="string"&&/^[A-Za-z0-9_-]{8,100}$/.test(id)?"/api/reviews/media/"+encodeURIComponent(id):null;
}
function ReviewDate({value}:{value:string|null|undefined}){return <time dateTime={value||undefined}>{formatReviewDate(value)}</time>;}
function ReviewRating({rating}:{rating:number}){
 const stars=Math.max(0,Math.min(5,Math.floor(Number(rating)||0)));
 return <span className="review-stars" aria-label={stars+" de 5 estrelas"}>{Array.from({length:5},(_,i)=><Star key={i} size={16} aria-hidden="true" className={i<stars?"filled":""}/>)}<b>{stars}/5</b></span>;
}
function MediaPreview({item,index}:{item:ReviewMediaItem;index:number}){
 const [failed,setFailed]=useState(false);
 const url=reviewMediaUrl(item.id);
 if(!url)return null;
 const isVideo=item.type==="video";
 return <figure className="review-media-preview">
  {failed?<div className="review-media-failed">{isVideo?<Video size={22}/>:<ImageIcon size={22}/>}<small>Prévia indisponível</small></div>:isVideo?<video controls preload="none" playsInline src={url} aria-label={`Vídeo ${index+1} da avaliação`} onError={()=>setFailed(true)}/>:<img src={url} alt={`Foto ${index+1} da avaliação`} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>}
  <a href={url} target="_blank" rel="noopener noreferrer">{isVideo?"Abrir vídeo":"Abrir foto"} <ExternalLink size={12} aria-hidden="true"/></a>
 </figure>;
}
export function ReviewModerationCard({review,moderation,busy,onSelect,onCancel,onReason,onConfirm}:{
 review:AdminReview;moderation:Moderation|null;busy:boolean;
 onSelect:(id:string,status:"approved"|"rejected",revision:string)=>void;onCancel:()=>void;
 onReason:(value:string)=>void;onConfirm:()=>void;
}){
 const target=safeReviewTarget(review.targetUrl),active=moderation?.id===review.id,withdraw=review.status==="approved";
 const media=Array.isArray(review.media)?review.media:[];
 return <article className="review-moderation-card" aria-label={`Avaliação de ${review.userName||"usuário"}`}>
  <header className="review-card-header"><div className="review-card-subject"><span className="review-kind">{review.targetKind==="deal"?"Produto / oferta":"Anúncio"}</span><h3>{review.targetTitle||"Conteúdo não encontrado"}</h3>{target&&<a className="review-target-link" href={target} target="_blank" rel="noopener noreferrer">Ver {review.targetKind==="deal"?"produto/oferta":"anúncio"} <ExternalLink size={13} aria-hidden="true"/></a>}</div><div className="review-card-state"><span className={`review-status ${review.status}`}>{labels[review.status]||"Indefinida"}</span><ReviewRating rating={review.rating}/></div></header>
  <div className="review-card-body"><div className="review-content"><strong className="review-small-heading">Depoimento</strong>{review.comment?.trim()?<p className="review-comment">{review.comment}</p>:<p className="review-muted">Avaliação sem comentário escrito.</p>}
   {media.length>0&&<div className="review-media"><strong className="review-small-heading">Anexos para conferência ({media.length})</strong><div className="review-media-grid">{media.map((item,i)=><MediaPreview key={item.id} item={item} index={i}/>)}</div></div>}
  </div><aside className="review-meta"><div><span className="review-small-heading">Autor da avaliação</span><strong>{review.userName||"Usuário"}</strong><span className="review-user-email">{review.userEmail||"E-mail indisponível"}</span><small>Dados da conta: somente administração.</small></div><dl><div><dt>Enviado em</dt><dd><ReviewDate value={review.createdAt}/></dd></div>{review.moderatedAt&&<div><dt>Última moderação</dt><dd><ReviewDate value={review.moderatedAt}/></dd></div>}{review.reason&&<div><dt>Motivo interno</dt><dd className="review-reason">{review.reason}</dd></div>}</dl></aside></div>
  {active&&moderation?<div className="review-confirmation" role="group" aria-label="Confirmar moderação">
   <strong>{moderation.status==="approved"?"Confirmar aprovação":withdraw?"Retirar aprovação":"Confirmar rejeição"}</strong>
   <p>{moderation.status==="approved"?"A avaliação poderá ser exibida publicamente no anúncio ou na oferta, incluindo as mídias aprovadas.":withdraw?"A avaliação deixará de aparecer publicamente, e seus anexos ficarão restritos à administração e ao autor.":"A avaliação não será exibida ao público. Esta decisão pode ser revista depois."}</p>
   {moderation.status==="rejected"&&<label>Motivo interno (opcional)<textarea rows={3} maxLength={500} value={moderation.reason} onChange={e=>onReason(e.target.value)} disabled={busy} placeholder="Registre o motivo para a equipe de moderação."/><small>O motivo não será publicado no site.</small></label>}
   <div className="review-actions"><button type="button" className={moderation.status==="approved"?"primary-button":"review-reject-button"} disabled={busy} onClick={onConfirm}>{busy?"Salvando…":moderation.status==="approved"?"Confirmar aprovação":withdraw?"Confirmar retirada":"Confirmar rejeição"}</button><button type="button" className="soft-button" disabled={busy} onClick={onCancel}>Cancelar</button></div>
  </div>:<footer className="review-card-footer"><span>{review.revision?"Moderação manual":"Atualize a lista para confirmar a versão."}</span><div className="review-actions">{review.status!=="approved"&&<button type="button" className="primary-button" disabled={busy||!review.revision} onClick={()=>onSelect(review.id,"approved",review.revision)}><Check size={16} aria-hidden="true"/> Aprovar</button>}{review.status!=="rejected"&&<button type="button" className="review-reject-button" disabled={busy||!review.revision} onClick={()=>onSelect(review.id,"rejected",review.revision)}><X size={16} aria-hidden="true"/> {withdraw?"Retirar aprovação":"Rejeitar"}</button>}</div></footer>}
 </article>;
}
export default function ReviewsManager(){
 const [status,setStatus]=useState<StatusFilter>("pending"),[kind,setKind]=useState<TargetKind|"all">("all"),[query,setQuery]=useState(""),[appliedQuery,setAppliedQuery]=useState(""),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
 const [reviews,setReviews]=useState<AdminReview[]>([]),[counts,setCounts]=useState<ReviewCounts|null>(null),[total,setTotal]=useState(0),[pages,setPages]=useState(1),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [moderation,setModeration]=useState<Moderation|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>{setAppliedQuery(query);setPage(1);setModeration(null);},300);return()=>clearTimeout(timer);},[query]);
 useEffect(()=>{
  const controller=new AbortController();let active=true;
  setLoading(true);setError("");setModeration(null);
  (async()=>{
   try{
    const response=await fetch(reviewListUrl(status,kind,appliedQuery,page),{cache:"no-store",signal:controller.signal});
    const data=await response.json().catch(()=>({})) as ReviewResponse;
    if(!response.ok||!Array.isArray(data.reviews))throw new Error(data.error||"Não foi possível carregar as avaliações.");
    if(!active)return;
    setTotal(Number.isFinite(data.total)?Math.max(0,data.total):data.reviews.length);
    const totalPages=Math.max(1,Math.floor(Number(data.totalPages)||1));setPages(totalPages);
    if(page>totalPages){setPage(totalPages);return;}
    setReviews(data.reviews);
    if(data.counts&&filters.every(f=>typeof data.counts[f.id]==="number"))setCounts(data.counts);
   }catch(e){if(active&&!controller.signal.aborted){setReviews([]);setTotal(0);setPages(1);setError(e instanceof Error?e.message:"Não foi possível carregar as avaliações.");}}
   finally{if(active)setLoading(false);}
  })();return()=>{active=false;controller.abort();};
 },[status,kind,appliedQuery,page,revision]);
 function changeStatus(value:StatusFilter){setStatus(value);setPage(1);setModeration(null);setNotice("");}
 function refresh(){setRevision(v=>v+1);}
 async function submitModeration(){
  if(!moderation||busy||loading)return;
  const pending=moderation;setBusy(true);setNotice("");setError("");
  try{
   const response=await fetch("/api/admin/reviews",{method:"POST",cache:"no-store",headers:{"content-type":"application/json"},body:JSON.stringify({id:pending.id,status:pending.status,expectedRevision:pending.expectedRevision,...(pending.reason.trim()?{reason:pending.reason.trim()}:{})})});
   const data=await response.json().catch(()=>({}));
   if(response.status===409){setModeration(null);setNotice("A avaliação foi alterada. Confira a versão mais recente antes de decidir.");refresh();return;}
   if(!response.ok||data.ok!==true)throw new Error(data.error||"Não foi possível atualizar a avaliação.");
   setModeration(null);setNotice(pending.status==="approved"?"Avaliação aprovada.":"Avaliação retirada ou rejeitada.");
   setReviews(old=>status==="all"?old.map(r=>r.id===pending.id?{...r,status:pending.status,reason:pending.reason||null}:r):old.filter(r=>r.id!==pending.id));
   refresh();
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível atualizar a avaliação.");}
  finally{setBusy(false);}
 }
 const uiBusy=busy||loading;
 return <section className="admin-section reviews-manager">
  <header className="admin-section-head reviews-manager-header"><div><span className="hero-kicker">Moderação de conteúdo</span><h1>Avaliações e depoimentos</h1><p>Revise as avaliações enviadas pelos usuários nos anúncios e ofertas. A publicação depende de aprovação manual.</p></div><button type="button" className="soft-button" disabled={uiBusy} onClick={refresh}><RefreshCw size={16} aria-hidden="true"/> {loading?"Atualizando…":"Atualizar lista"}</button></header>
  <div className="review-kpis" aria-label="Filtrar avaliações por situação">{filters.map(f=><button type="button" key={f.id} className={`review-kpi ${status===f.id?"selected":""}`} aria-pressed={status===f.id} disabled={busy} onClick={()=>changeStatus(f.id)}><span>{f.label}</span><strong>{counts?Math.max(0,counts[f.id]||0).toLocaleString("pt-BR"):"—"}</strong></button>)}</div>
  <section className="panel-card review-list-panel" aria-label="Lista de avaliações">
   <header className="review-list-header"><div><h2>Fila de moderação</h2><p>{loading?"Carregando…":`${total.toLocaleString("pt-BR")} avaliação(ões) no filtro`}</p></div></header>
   <div className="review-filters"><label><span>Pesquisar anúncio, produto ou usuário</span><div className="review-search-field"><Search size={17} aria-hidden="true"/><input type="search" value={query} maxLength={180} disabled={busy} placeholder="Título, nome ou e-mail" onChange={e=>setQuery(e.target.value)}/></div></label><label>Situação<select value={status} disabled={busy} onChange={e=>changeStatus(e.target.value as StatusFilter)}>{filters.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label><label>Tipo de conteúdo<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as TargetKind|"all");setPage(1);setModeration(null);}}><option value="all">Todos</option><option value="listing">Anúncios</option><option value="deal">Produtos e ofertas</option></select></label><button type="button" className="soft-button" disabled={busy} onClick={()=>{setQuery("");setAppliedQuery("");setKind("all");changeStatus("pending");}}>Limpar filtros</button></div>
   {notice&&<p role="status" className="review-notice">{notice}</p>}{error&&<p role="alert" className="review-error">{error}</p>}
   {loading?<p role="status" className="review-empty">Carregando avaliações…</p>:!reviews.length?<div className="review-empty"><Star size={26} aria-hidden="true"/><strong>{error?"Não foi possível obter a lista.":"Nenhuma avaliação encontrada."}</strong><small>{error?"Tente atualizar a lista.":status==="pending"?"Não há avaliações pendentes neste filtro.":"Altere os filtros para consultar outras avaliações."}</small></div>:
    <div className="review-card-list">{reviews.map(review=><ReviewModerationCard key={review.id} review={review} moderation={moderation} busy={busy} onSelect={(id,targetStatus,expectedRevision)=>{setModeration({id,status:targetStatus,reason:"",expectedRevision});setNotice("");setError("");}} onCancel={()=>setModeration(null)} onReason={reason=>setModeration(current=>current?{...current,reason}:null)} onConfirm={()=>void submitModeration()}/>)}</div>}
   {pages>1&&<footer className="review-pagination"><small>Página {page} de {pages}</small><button type="button" className="soft-button" disabled={uiBusy||page<=1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16} aria-hidden="true"/> Anterior</button><button type="button" className="soft-button" disabled={uiBusy||page>=pages} onClick={()=>setPage(p=>p+1)}>Próxima <ChevronRight size={16} aria-hidden="true"/></button></footer>}
  </section>
  <p className="review-privacy-note">Somente administradores têm acesso aos dados de contato e ao motivo interno. Os anexos de avaliações pendentes ou rejeitadas são protegidos; os vídeos só são reproduzidos por ação da pessoa que está revisando.</p>
 </section>;
}
