"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import "./reviews-section.css";
import {useNearViewport} from "./use-near-viewport";

export type ReviewKind="listing"|"deal";
type Media={id:string;url:string;type:"image"|"video";contentType:string;size:number};
type Review={id:string;rating:number;comment:string;authorName?:string;createdAt:string;media?:Media[];status?:string};
type ReviewResponse={reviews:Review[];summary:{count:number;average:number;distribution?:Record<string,number>};authenticated:boolean;canReview:boolean;myReview:Review|null};
type Preview={file:File;url:string};
const MAX_VIDEO=15*1024*1024,MAX_IMAGE=5*1024*1024,MAX_TOTAL=25*1024*1024;
const IMAGE_TYPES=["image/jpeg","image/png","image/webp"];
const STATUS:Record<string,string>={pending:"Aguardando moderação",approved:"Publicada",rejected:"Não aprovada"};

export function reviewMediaError(files:ReadonlyArray<Pick<File,"type"|"size">>):string|null{
 if(!files.length)return null;
 if(files.some(file=>file.size<=0))return "O arquivo não pode estar vazio.";
 if(files.some(file=>file.type==="video/mp4"&&file.size>MAX_VIDEO))return "O vídeo deve ter no máximo 15 MB.";
 if(files.some(file=>IMAGE_TYPES.includes(file.type)&&file.size>MAX_IMAGE))return "Cada foto deve ter no máximo 5 MB.";
 if(files.reduce((total,file)=>total+file.size,0)>MAX_TOTAL)return "O total dos anexos deve ter no máximo 25 MB.";
 if(files.some(file=>!IMAGE_TYPES.includes(file.type)&&file.type!=="video/mp4"))return "Use apenas fotos JPEG, PNG ou WebP, ou um vídeo MP4.";
 if(files.some(file=>file.type==="video/mp4")&&files.length!==1)return "Envie um vídeo MP4 ou até cinco fotos, não os dois.";
 if(files.length>5)return "Envie no máximo cinco fotos.";
 return null;
}

export function isReviewMediaUrl(url:string):boolean{
 return /^\/api\/reviews\/media\/[a-zA-Z0-9_-]+$/.test(url);
}

function videoDuration(file:File):Promise<number>{
 return new Promise((resolve,reject)=>{
  const video=document.createElement("video");const url=URL.createObjectURL(file);
  let settled=false;
  const finish=(error?:Error)=>{
   if(settled)return;settled=true;window.clearTimeout(timeout);
   const duration=video.duration;video.removeAttribute("src");URL.revokeObjectURL(url);
   error?reject(error):resolve(duration);
  };
  const timeout=window.setTimeout(()=>finish(new Error("Não foi possível verificar a duração do vídeo.")),8000);
  video.preload="metadata";video.onloadedmetadata=()=>finish();video.onerror=()=>finish(new Error("Não foi possível abrir o vídeo."));
  video.src=url;
 });
}
const dateLabel=(value:string)=>{const date=new Date(value);return Number.isNaN(date.getTime())?"":date.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"});};
const normalizedRating=(value:number)=>Math.min(5,Math.max(0,Number.isFinite(value)?value:0));
export function ReviewStars({rating}:{rating:number}){
 const n=normalizedRating(rating);
 return <span className="bx-review-stars" aria-label={n.toLocaleString("pt-BR",{maximumFractionDigits:1})+" de 5 estrelas"}><span aria-hidden="true">★★★★★</span><span aria-hidden="true" className="bx-review-stars-fill" style={{width:(n/5*100)+"%"}}>★★★★★</span></span>;
}

function ReviewMedia({items=[]}:{items?:Media[]}){
 const safe=items.filter(item=>isReviewMediaUrl(item.url)&&(item.type==="image"||item.type==="video")).slice(0,5);
 const [index,setIndex]=useState(0);
 if(!safe.length)return null;
 const active=safe[Math.min(index,safe.length-1)];
 return <div className="bx-review-gallery">
  {active.type==="video"?<video key={active.id} src={active.url} controls preload="none" playsInline aria-label="Vídeo da avaliação"/>:<a href={active.url} target="_blank" rel="noopener noreferrer"><img src={active.url} alt="Foto enviada na avaliação" loading="lazy" decoding="async"/></a>}
  {safe.length>1&&<div className="bx-review-thumbs" aria-label="Fotos da avaliação">{safe.map((item,i)=><button type="button" key={item.id} onClick={()=>setIndex(i)} aria-label={"Foto "+(i+1)} aria-pressed={active.id===item.id}><img src={item.url} alt="" loading="lazy" decoding="async"/></button>)}</div>}
 </div>;
}

function ReviewCard({review}: {review:Review}){
 const name=(review.authorName||"Usuário").trim().split(/\s+/)[0]||"Usuário";
 return <article className="bx-review-card"><div className="bx-review-card-head"><strong>{name}</strong><time dateTime={review.createdAt}>{dateLabel(review.createdAt)}</time></div><ReviewStars rating={review.rating}/><p>{review.comment}</p><ReviewMedia items={review.media}/></article>;
}

function ReviewForm({kind,targetId,previous,onSubmitted}:{kind:ReviewKind;targetId:string;previous:Review|null;onSubmitted:()=>void}){
 const [rating,setRating]=useState(previous?.rating||0),[comment,setComment]=useState(previous?.comment||""),[previews,setPreviews]=useState<Preview[]>([]);
 const [checking,setChecking]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const previewsRef=useRef<Preview[]>([]),selection=useRef(0);
 useEffect(()=>()=>{selection.current++;for(const item of previewsRef.current)URL.revokeObjectURL(item.url);},[]);
 function setFiles(files:File[]){for(const item of previewsRef.current)URL.revokeObjectURL(item.url);const next=files.map(file=>({file,url:URL.createObjectURL(file)}));previewsRef.current=next;setPreviews(next);}
 async function choose(files:File[]){
  const seq=++selection.current;setError("");setChecking(false);
  const validation=reviewMediaError(files);if(validation){setError(validation);return;}
  if(files[0]?.type==="video/mp4"){
   setChecking(true);try{const duration=await videoDuration(files[0]);if(seq!==selection.current)return;if(!Number.isFinite(duration)||duration<=0||duration>30){setError("O vídeo precisa ter no máximo 30 segundos.");return;}}catch(e){if(seq===selection.current)setError(e instanceof Error?e.message:"Vídeo inválido.");return;}finally{if(seq===selection.current)setChecking(false);}
  }
  if(seq===selection.current)setFiles(files);
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||checking)return;setError("");
  if(!Number.isInteger(rating)||rating<1||rating>5){setError("Selecione de 1 a 5 estrelas.");return;}
  const data=new FormData();data.set("kind",kind);data.set("targetId",targetId);data.set("rating",String(rating));data.set("comment",comment.trim());if(previous)data.set("resubmit","true");for(const item of previews)data.append("files",item.file);
  setBusy(true);
  try{
   const response=await fetch("/api/reviews",{method:"POST",body:data,credentials:"same-origin"});const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"Não foi possível enviar a avaliação. Tente novamente.");
   setFiles([]);onSubmitted();
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível enviar a avaliação.");}finally{setBusy(false);}
 }
 return <form className="bx-review-form" onSubmit={submit}>
  <fieldset disabled={busy}><legend>{previous?"Editar e reenviar avaliação":"Sua avaliação"}</legend><div className="bx-review-rating-picker" role="radiogroup" aria-label="Nota de 1 a 5 estrelas">{[1,2,3,4,5].map(value=><label key={value} className={rating>=value?"selected":""}><input type="radio" name="rating" value={value} checked={rating===value} onChange={()=>setRating(value)} required aria-label={value===1?"1 estrela":value+" estrelas"}/><span aria-hidden="true">★</span></label>)}</div>
  <label className="bx-review-text-label">Comentário (opcional)<textarea rows={4} maxLength={2000} value={comment} onChange={event=>setComment(event.target.value)} placeholder="Conte como foi sua experiência."/></label><small>{comment.length}/2000 caracteres. Não publique telefone, e-mail, endereço, documentos ou outros dados pessoais.</small>
  <label className="bx-review-upload">Anexos opcionais<input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4" onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value="";void choose(files);}}/></label><small>Até 5 fotos ou 1 vídeo MP4 de até 30 segundos. Cada foto até 5 MB (total 25 MB); vídeo até 15 MB.{previous?" Ao reenviar, os anexos anteriores serão substituídos.":""}</small>
  {!!previews.length&&<div className="bx-review-preview">{previews.map(item=><div key={item.url}>{item.file.type==="video/mp4"?<video src={item.url} controls preload="metadata" playsInline/>:<img src={item.url} alt="Prévia da foto"/>}<button type="button" aria-label={"Remover "+item.file.name} onClick={()=>{selection.current++;setChecking(false);setFiles(previews.filter(p=>p!==item).map(p=>p.file));}}>Remover</button></div>)}</div>}
  {checking&&<p role="status">Verificando o vídeo…</p>}{error&&<p className="bx-review-error" role="alert">{error}</p>}
  <p className="bx-review-moderation">O comentário e os anexos passam por moderação antes de aparecer no site. A avaliação não confirma uma compra.</p>
  <button type="submit" className="bx-review-primary" disabled={busy||checking}>{busy?"Enviando…":previous?"Reenviar avaliação":"Enviar avaliação"}</button>
  </fieldset>
 </form>;
}

export default function ReviewsSection({kind,targetId,targetTitle}:{kind:ReviewKind;targetId:string;targetTitle?:string}){
 const {ref,near}=useNearViewport<HTMLElement>(true,350);
 const [data,setData]=useState<ReviewResponse|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[editing,setEditing]=useState(false),[returnPath,setReturnPath]=useState("/"),[version,setVersion]=useState(0);
 useEffect(()=>{setReturnPath(location.pathname+location.search+"#avaliacoes");},[]);
 useEffect(()=>{
  if(!near)return;
  const controller=new AbortController();setLoading(true);setError("");setData(null);setEditing(false);
  void fetch("/api/reviews?"+new URLSearchParams({kind,targetId}),{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async response=>{
   if(!response.ok)throw new Error("Não foi possível carregar as avaliações.");
   const result=await response.json() as ReviewResponse;if(!controller.signal.aborted)setData(result);
  }).catch(()=>{if(!controller.signal.aborted)setError("Não foi possível carregar as avaliações.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[kind,targetId,version,near]);
 const mine=data?.myReview??null;
 return <section ref={ref} className="bx-reviews" id="avaliacoes" aria-label={targetTitle?"Avaliações de "+targetTitle:"Avaliações"}><header className="bx-review-heading"><h2>Avaliações e depoimentos</h2><p>Leia os comentários da comunidade.</p></header>
 {notice&&<p role="status" className="bx-review-notice">{notice}</p>}
 {loading?<p role="status">{near?"Carregando avaliações…":"As avaliações serão carregadas ao se aproximar desta seção."}</p>:error?<div role="alert">{error} <button className="bx-review-link" type="button" onClick={()=>setVersion(v=>v+1)}>Tentar novamente</button></div>:data&&<>
  {data.summary.count>0?<div className="bx-review-summary"><strong className="bx-review-average">{normalizedRating(data.summary.average).toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1})}</strong><div><ReviewStars rating={data.summary.average}/><p>{data.summary.count} {data.summary.count===1?"avaliação":"avaliações"} publicada{data.summary.count===1?"":"s"}</p></div></div>:<p className="bx-review-empty">Ainda não há avaliações publicadas.</p>}
  <div className="bx-review-list">{(data.reviews||[]).filter(review=>!review.status||review.status==="approved").map(review=><ReviewCard key={review.id} review={review}/>)}</div>
  {!data.authenticated?<div className="bx-review-login"><p>Entre em sua conta para deixar uma avaliação.</p><a className="bx-review-primary" href={"/entrar?returnTo="+encodeURIComponent(returnPath)}>Entrar para avaliar</a></div>:<div className="bx-review-personal">
   {mine&&<div className="bx-review-own"><strong>Sua avaliação: {STATUS[mine.status||""]||"Em análise"}</strong><ReviewStars rating={mine.rating}/><p>{mine.comment}</p><ReviewMedia items={mine.media}/>{data.canReview&&mine.status!=="approved"&&!editing&&<button className="bx-review-link" type="button" onClick={()=>setEditing(true)}>Editar e reenviar</button>}</div>}
   {data.canReview&&(!mine||editing)?<ReviewForm key={mine?.id||targetId} kind={kind} targetId={targetId} previous={mine} onSubmitted={()=>{setEditing(false);setNotice("Avaliação enviada! Ela será exibida após aprovação da moderação.");setVersion(v=>v+1);}}/>:!mine&&<p>Não é possível avaliar este item com sua conta.</p>}
  </div>}
 </>}
 </section>;
}
