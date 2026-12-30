"use client";

import {useEffect,useRef,useState} from "react";
import {HOME_DEALS_LIMIT,carouselTarget,homeDealEligible,mixHomeOffers} from "../lib/home-deals-carousel";

import {DEAL_PLACEHOLDER} from "../lib/deals";
import {useNearViewport} from "./use-near-viewport";
import {recordDealAccess} from "./deal-access-client";

type HomeDeal={
 id:string;title:string;merchant:string;imageUrl:string;href:string;external:boolean;
 affiliate:boolean;isDemo:boolean;partnerKey:string|null;highlightUntil:string|null;countdownEnabled?:boolean;publishMode?:"direct"|"product"|"store";
};
type HomeDealsPayload={offers:HomeDeal[];publisher:{name:string;slug:string}|null};

function OfferThumbnail({src,title}:{src:string;title:string}){
 const [failed,setFailed]=useState(false);
 return <img src={failed||!src?DEAL_PLACEHOLDER:src} alt={title} width={192} height={144} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>;
}

function safeOffer(offer:HomeDeal){
 if(!offer?.id||!offer.title||!offer.href)return false;
 if(!offer.external)return offer.href.startsWith("/")&&!offer.href.startsWith("//");
 try{return new URL(offer.href).protocol==="https:";}catch{return false;}
}

function OfferCountdown({deadline,now}:{deadline:string;now:number}){
 const end=Date.parse(deadline);
 if(!Number.isFinite(end))return null;
 const seconds=Math.max(0,Math.ceil((end-now)/1000));
 const clock=[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(value=>String(value).padStart(2,"0")).join(":");
 return <span className="home-deals-countdown"><span>{seconds?"Destaque termina em":"Destaque encerrado"}</span> <time dateTime={deadline}>{clock}</time></span>;
}
export default function HomeDeals(){
 const {ref,near}=useNearViewport<HTMLElement>(true,350);
 const [data,setData]=useState<HomeDealsPayload|null>(null);
 const [error,setError]=useState(false);
 const [attempt,setAttempt]=useState(0),[now,setNow]=useState(()=>Date.now());
 const [refreshDeadline,setRefreshDeadline]=useState("");
 const [refreshing,setRefreshing]=useState(false);
 const refreshedDeadlines=useRef(new Set<number>());
 const eligible=homeDealEligible;
 const visibleOffers=data?.offers.filter(offer=>eligible(offer,now)).slice(0,HOME_DEALS_LIMIT)||[];
 const demoOnly=visibleOffers.length>0&&visibleOffers.every(offer=>offer.isDemo);
 const rail=useRef<HTMLDivElement>(null);
 const [range,setRange]=useState({first:1,last:6});
 const [canRotate,setCanRotate]=useState(false);
 function measure(){const el=rail.current;if(!el)return;const card=el.querySelector<HTMLElement>(".home-deals-card");if(!card)return;const gap=parseFloat(getComputedStyle(el).columnGap)||12,step=card.getBoundingClientRect().width+gap;const first=Math.min(visibleOffers.length,Math.max(1,Math.round(el.scrollLeft/step)+1));const count=Math.max(1,Math.round((el.clientWidth+gap)/step));setRange(previous=>previous.first===first&&previous.last===Math.min(visibleOffers.length,first+count-1)?previous:{first,last:Math.min(visibleOffers.length,first+count-1)});setCanRotate(el.scrollWidth-el.clientWidth>2);}
 function rotate(direction:-1|1){const el=rail.current;if(!el)return;const card=el.querySelector<HTMLElement>(".home-deals-card");if(!card)return;const gap=parseFloat(getComputedStyle(el).columnGap)||12;const step=card.getBoundingClientRect().width+gap;el.scrollTo({left:carouselTarget(el.scrollLeft,el.clientWidth,el.scrollWidth,step,direction),behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});}
 useEffect(()=>{const el=rail.current;if(!el){setCanRotate(false);return;}const observer=new ResizeObserver(measure);observer.observe(el);measure();return()=>observer.disconnect();},[visibleOffers.length]);
 // One visual clock for the whole strip. Only an actual deadline (or a manual retry) requests the server again.
 useEffect(()=>{
  if(!data?.offers.some(offer=>offer.countdownEnabled!==false&&offer.highlightUntil))return;
  const timer=window.setInterval(()=>setNow(Date.now()),1000);
  setNow(Date.now());
  return()=>window.clearInterval(timer);
 },[data]);
 useEffect(()=>{
  if(!data?.offers.length)return;
  const next=Math.min(...data.offers.filter(offer=>offer.countdownEnabled!==false).map(offer=>Date.parse(offer.highlightUntil||"")).filter(deadline=>Number.isFinite(deadline)&&!refreshedDeadlines.current.has(deadline)));
  if(!Number.isFinite(next))return;
  let timer:number;
  const schedule=()=>{
   const remaining=next-Date.now();
   if(remaining>0){
    timer=window.setTimeout(schedule,Math.min(2147483647,remaining+30));
    return;
   }
   const timestamp=Date.now();
   // Several cards can expire together (or while the tab sleeps): coalesce them into a single refill.
   for(const offer of data.offers){const deadline=offer.countdownEnabled===false?NaN:Date.parse(offer.highlightUntil||"");if(Number.isFinite(deadline)&&deadline<=timestamp)refreshedDeadlines.current.add(deadline);}
   setNow(timestamp);
   setRefreshDeadline(new Date(next).toISOString());
   setAttempt(n=>n+1);
  };
  timer=window.setTimeout(schedule,Math.min(2147483647,Math.max(1,next-Date.now()+30)));
  return()=>window.clearTimeout(timer);
 },[data,attempt]);
 useEffect(()=>{
  if(!near)return;
  const abort=new AbortController();
  setError(false);setRefreshing(true);
  const path="/api/home-deals"+(refreshDeadline?"?refresh="+encodeURIComponent(refreshDeadline):"");
  fetch(path,{signal:abort.signal,credentials:"omit",cache:refreshDeadline?"no-store":"default"})
   .then(async response=>{if(!response.ok)throw new Error("Ofertas indisponíveis");return response.json();})
   .then((payload:HomeDealsPayload)=>{
    if(!payload||!Array.isArray(payload.offers))throw new Error("Ofertas inválidas");
    const timestamp=Date.now();
    const distinct=Array.from(new Map(payload.offers.filter(offer=>safeOffer(offer)&&eligible(offer,timestamp)).map(offer=>[offer.id,offer])).values());
    if(!abort.signal.aborted){
     setNow(timestamp);
     // Keep up to twelve still-approved highlights in place on refill; initial load is randomized.
     setData(previous=>{
      const byId=new Map(distinct.map(offer=>[offer.id,offer]));
      const retained=(previous?.offers||[]).filter(offer=>eligible(offer,timestamp)&&byId.has(offer.id)).slice(0,HOME_DEALS_LIMIT)
       .map(offer=>byId.get(offer.id)!);
      const retainedIds=new Set(retained.map(offer=>offer.id));
      return {...payload,offers:retained.length?[...retained,...mixHomeOffers(distinct.filter(offer=>!retainedIds.has(offer.id)),HOME_DEALS_LIMIT-retained.length)].slice(0,HOME_DEALS_LIMIT):mixHomeOffers(distinct)};
     });
    }
   })
   .catch(()=>{if(!abort.signal.aborted)setError(true);})
   .finally(()=>{if(!abort.signal.aborted)setRefreshing(false);});
  return()=>abort.abort();
 },[near,attempt,refreshDeadline]);

 return <section ref={ref} className="home-deals" aria-labelledby="home-deals-title">
  <div className="home-deals-heading"><div className="home-deals-title-wrap"><h2 id="home-deals-title">Achadinhos Balcão</h2>{demoOnly&&<small className="home-deals-sample-note">Demonstração</small>}</div>
   <div className="home-deals-heading-actions">
    {canRotate&&visibleOffers.length>1&&<div className="home-deals-controls" aria-label="Navegação das ofertas"><button type="button" aria-label="Ofertas anteriores" aria-controls="home-deals-carousel" onClick={()=>rotate(-1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m15 5-7 7 7 7" strokeLinecap="round" strokeLinejoin="round"/></svg></button><span aria-live="polite">{range.first}–{range.last} de {visibleOffers.length}</span><button type="button" aria-label="Próximas ofertas" aria-controls="home-deals-carousel" onClick={()=>rotate(1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m9 5 7 7-7 7" strokeLinecap="round" strokeLinejoin="round"/></svg></button></div>}
    <a className="home-deals-view-all" href="/promocoes">Ver todas as ofertas <span aria-hidden="true">›</span></a>
   </div>
  </div>
  {error&&!visibleOffers.length?<div className="home-deals-empty" role="status"><p>Não foi possível carregar as ofertas. Confira a página de Achadinhos ou tente novamente.</p><button className="bx-btn bx-btn-primary" type="button" onClick={()=>setAttempt(value=>value+1)}>Tentar novamente</button></div>:
   data&&(!refreshing||visibleOffers.length)?visibleOffers.length?<div ref={rail} id="home-deals-carousel" className="home-deals-grid" role="region" aria-roledescription="carrossel" aria-label="Achadinhos Balcão" tabIndex={0} onScroll={measure} onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();rotate(e.key==="ArrowLeft"?-1:1);}}}>{visibleOffers.map(offer=><a className="home-deals-card home-deals-card-link" key={offer.id} href={offer.href} onClick={()=>{if(offer.publishMode!=="product"&&offer.publishMode!=="store"&&!offer.isDemo)recordDealAccess(offer.id)}} target={offer.external?"_blank":undefined} rel={offer.external?"noopener noreferrer sponsored":undefined} aria-label={"Ver oferta de "+offer.title+(offer.isDemo?" (item de teste)":"")+(offer.external?" (abre em nova aba)":"")}>
    <div className="home-deals-photo"><OfferThumbnail src={offer.imageUrl} title={offer.title}/></div>
    <div className="home-deals-card-body"><span className="home-deals-merchant">{offer.merchant}{offer.affiliate&&" · Afiliado"}{offer.isDemo&&!demoOnly&&" · Demonstração"}</span><h4 title={offer.title}>{offer.title}</h4>
     {offer.countdownEnabled!==false&&offer.highlightUntil?<OfferCountdown deadline={offer.highlightUntil} now={now}/>:null}<span className="home-deals-cta"><span className="home-deals-cta-text">{offer.publishMode==="store"?(offer.isDemo?"Ver modelo":"Ver loja"):"Ver oferta"}</span><span aria-hidden="true">›</span></span>
    </div>
   </a>)}</div>:<div className="home-deals-empty" role="status"><p>Nenhuma oferta disponível no momento. Novos achadinhos serão exibidos assim que publicados.</p><a href="/promocoes">Consultar todas as ofertas</a></div>:
   <div className="home-deals-grid" aria-hidden="true">{Array.from({length:6},(_,index)=><div key={index} className="home-deals-skeleton"><span/><i/><i/><b/></div>)}</div>}
  {visibleOffers.some(offer=>offer.affiliate)&&<p className="home-deals-disclosure">Links de afiliados podem gerar comissão, sem custo adicional.</p>}
 </section>;
}
