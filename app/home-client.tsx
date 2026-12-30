"use client";

import { useEffect, useState } from "react";
import type { HomeCatalogSelection } from "../lib/home-presentation";
import { shuffleHome } from "../lib/home-random";
import { SITE_URL } from "../lib/site-url";
import { listingPath } from "../lib/listing-url";
import { OptimizedImage, type PortalListing } from "./shared";
import { ListingRail, SectionHead, VideoRail } from "./home-sections";
import { useNearViewport } from "./use-near-viewport";
import BannerSlot from "./banner-slot";
import ListingDetailLink from "./listing-detail-link";

function LoadingCards({count=6,video=false}:{count?:number;video?:boolean}){
  return <div className={"home-placeholder-grid"+(video?" home-placeholder-videos":"")} aria-hidden="true">{Array.from({length:count},(_,i)=><div key={i} className="home-placeholder-card"><span/><i/><i/></div>)}</div>;
}
function LoadError({message,onRetry}:{message:string;onRetry:()=>void}){
 return <div className="home-progressive-error" role="status"><p>{message}</p><button type="button" className="bx-btn bx-btn-primary" onClick={onRetry}>Tentar novamente</button></div>;
}
function VideoPlaceholder({error,onRetry}:{error:boolean;onRetry:()=>void}){
 return <section className="bx-section bx-video-section" id="itatiaia-anunciou-vendeu" aria-label="Itatiaia - Anunciou, Vendeu!">
  <SectionHead title="Itatiaia - Anunciou, Vendeu!" description="Vídeo anúncios patrocinados exibidos na Rádio Itatiaia" href="/anuncios?video=1"/>
  {error?<LoadError message="Não foi possível carregar os vídeos." onRetry={onRetry}/>:<LoadingCards count={5} video/>}
 </section>;
}
function ClassifiedsAdPlaceholder({mobileLayout}:{mobileLayout:boolean}){
 return <aside className="banners-pro-slot home-classifieds-banner" data-placement={mobileLayout?"HOME_MOBILE_ANUNCIOS":"HOME_ANUNCIOS"} data-empty="true" aria-label="Publicidade"/>;
}
function HomeClassifiedsBanner({mobileLayout}:{mobileLayout:boolean}){
 const ad=useNearViewport<HTMLDivElement>(true,350);
 const [layoutMatches,setLayoutMatches]=useState(false);
 useEffect(()=>{const media=matchMedia("(max-width: 760px)");const sync=()=>setLayoutMatches(media.matches===mobileLayout);sync();media.addEventListener("change",sync);return()=>media.removeEventListener("change",sync);},[mobileLayout]);
 return <div ref={ad.ref} className="home-classifieds-ad" data-progressive-section={mobileLayout?"classifieds-banner-mobile":"classifieds-banner-desktop"}>{ad.near&&layoutMatches?<BannerSlot placement="HOME_ANUNCIOS" mobilePlacement="HOME_MOBILE_ANUNCIOS" deviceOverride={mobileLayout?"mobile":"desktop"} className="home-classifieds-banner"/>:<ClassifiedsAdPlaceholder mobileLayout={mobileLayout}/>}</div>;
}
function MobileRows({items}:{items:PortalListing[]}){return <>{items.map(item=><ListingDetailLink className="home-mobile-row" key={item.id} href={item.url||listingPath(item.slug||"")} listingId={item.id} track={item.status!=="demo"}>
 <OptimizedImage src={item.image} fallbackSources={item.images} alt={item.title} width="96" height="96" sizes="96px" responsiveWidths={[160,240,320]} loading="lazy" decoding="async"/>
 <div><small>{item.category}</small><h3>{item.title}</h3><strong>{item.priceLabel||"Valor a combinar"}</strong>{item.createdAt&&Number.isFinite(Date.parse(item.createdAt))&&<time dateTime={item.createdAt}>{item.age}</time>}</div>
 </ListingDetailLink>)}</>;}
function CatalogPlaceholder({error,onRetry}:{error:boolean;onRetry:()=>void}){
 return <>
  <div className="home-mobile"><SectionHead title="Anúncios publicados" href="/anuncios"/>
   {error?<LoadError message="Não foi possível carregar os anúncios." onRetry={onRetry}/>:<><div aria-hidden="true" className="home-placeholder-mobile">{Array.from({length:10},(_,i)=><div key={i}><span/><i/></div>)}</div><ClassifiedsAdPlaceholder mobileLayout={true}/><div aria-hidden="true" className="home-placeholder-mobile">{Array.from({length:10},(_,i)=><div key={i}><span/><i/></div>)}</div></>}
  </div>
  <div className="home-desktop home-rails">
   <section className="bx-section" aria-label="Anúncios de Imóveis"><SectionHead title="Anúncios de Imóveis" href="/categoria/imoveis"/>{error?<LoadError message="Não foi possível carregar os anúncios." onRetry={onRetry}/>:<LoadingCards/>}</section>
   <ClassifiedsAdPlaceholder mobileLayout={false}/>
   <section className="bx-section" aria-label="Anúncios de Veículos"><SectionHead title="Anúncios de Veículos" href="/categoria/veiculos"/>{!error&&<LoadingCards/>}</section>
  </div>
 </>;
}

export default function HomeClient() {
 const banner=useNearViewport<HTMLDivElement>(true,350);
 const video=useNearViewport<HTMLDivElement>(true,350);
 const listings=useNearViewport<HTMLDivElement>(true,450);
 const [videos,setVideos]=useState<PortalListing[]|null>(null);
 const [videoError,setVideoError]=useState(false),[videoAttempt,setVideoAttempt]=useState(0);
 const [catalog,setCatalog]=useState<HomeCatalogSelection|null>(null);
 const [catalogError,setCatalogError]=useState(false),[catalogAttempt,setCatalogAttempt]=useState(0);
 const [mobile,setMobile]=useState<PortalListing[]>([]);
 const [remaining,setRemaining]=useState<PortalListing[]|null>(null);
 const [busy,setBusy]=useState(false),[moreError,setMoreError]=useState(false);
 const [favorites,setFavorites]=useState<string[]>([]);

 useEffect(()=>{try{setFavorites(JSON.parse(localStorage.getItem("balcao-favorites")||"[]"));}catch{}},[]);
 useEffect(()=>{
  if(!video.near)return;
  const abort=new AbortController();setVideoError(false);
  fetch("/api/home-videos?view=initial",{signal:abort.signal,credentials:"omit"})
   .then(async response=>{if(!response.ok)throw new Error("Vídeos indisponíveis");return response.json();})
   .then(data=>{if(!Array.isArray(data.items))throw new Error("Vídeos inválidos");if(!abort.signal.aborted)setVideos(data.items);})
   .catch(()=>{if(!abort.signal.aborted)setVideoError(true);});
  return()=>abort.abort();
 },[video.near,videoAttempt]);
 useEffect(()=>{
  if(!listings.near)return;
  const abort=new AbortController();setCatalogError(false);
  fetch("/api/home-catalog?view=initial",{signal:abort.signal,credentials:"omit"})
   .then(async response=>{if(!response.ok)throw new Error("Catálogo indisponível");return response.json();})
   .then(({catalog:initial})=>{
    if(!initial||!Array.isArray(initial.mobile)||!Array.isArray(initial.realEstate)||!Array.isArray(initial.vehicles)||!Number.isFinite(initial.total))throw new Error("Catálogo inválido");
    if(abort.signal.aborted)return;
    // Select on the visitor's page, not the shared HTTP cache, so every reload gets a new mix.
    const chosen={...initial,realEstate:shuffleHome<PortalListing>(initial.realEstate).slice(0,6),vehicles:shuffleHome<PortalListing>(initial.vehicles).slice(0,6)};
    setCatalog(chosen);setMobile(shuffleHome<PortalListing>(initial.mobile));setRemaining(null);
   })
   .catch(()=>{if(!abort.signal.aborted)setCatalogError(true);});
  return()=>abort.abort();
 },[listings.near,catalogAttempt]);

 function toggle(id:string){
  setFavorites(old=>{const next=old.includes(id)?old.filter(item=>item!==id):[...old,id];try{localStorage.setItem("balcao-favorites",JSON.stringify(next));}catch{}return next;});
 }
 async function loadMore(){
  if(busy||!catalog)return;
  setBusy(true);setMoreError(false);
  try{
   let pool=remaining;
   if(pool===null){
    const response=await fetch("/api/home-catalog?view=more",{credentials:"omit"});if(!response.ok)throw new Error("Catálogo indisponível");
    const payload=await response.json();if(!Array.isArray(payload.items))throw new Error("Catálogo inválido");
    const visibleIds=new Set(mobile.map(item=>item.id));
    pool=shuffleHome<PortalListing>(payload.items.filter((item:PortalListing)=>!visibleIds.has(item.id)));
    setCatalog(old=>old?{...old,total:mobile.length+pool!.length}:old);
   }
   setMobile(old=>[...old,...pool!.slice(0,20)]);setRemaining(pool.slice(20));
  }catch{setMoreError(true);}finally{setBusy(false);}
 }

 return <>
  <div ref={banner.ref} className="home-banner-observer" data-progressive-section="banner">
   {banner.near?<BannerSlot placement="HOME_MEIO" mobilePlacement="" className="home-second-banner"/>:
    <aside className="banners-pro-slot home-second-banner" data-placement="HOME_MEIO" data-empty="true" aria-label="Publicidade"/>}
  </div>
  <div ref={video.ref} className="home-video-wrapper" data-progressive-section="videos">
   {videos!==null?<VideoRail items={videos}/>:<VideoPlaceholder error={videoError} onRetry={()=>setVideoAttempt(n=>n+1)}/>}
  </div>
  <div ref={listings.ref} className="home-catalog-progressive" data-progressive-section="catalog">
   {catalog?<>
    <div className="home-mobile">
     <SectionHead title="Anúncios publicados" href="/anuncios"/>
     <MobileRows items={mobile.slice(0,10)}/><HomeClassifiedsBanner mobileLayout={true}/><MobileRows items={mobile.slice(10)}/>
     {!mobile.length&&<p>Nenhum anúncio com foto disponível.</p>}
     {moreError&&<p role="status">Não foi possível carregar mais anúncios.</p>}
     {(mobile.length<catalog.total||moreError||!mobile.length)&&<button className="bx-btn bx-btn-primary" disabled={busy} onClick={loadMore}>{busy?"Carregando…":moreError||!mobile.length?"Tentar novamente":"Carregar mais"}</button>}
    </div>
    <div className="home-desktop home-rails">
     <ListingRail title="Anúncios de Imóveis" href="/categoria/imoveis" size={6} compact items={catalog.realEstate} favorites={favorites} onToggleFavorite={toggle}/>
     <HomeClassifiedsBanner mobileLayout={false}/>
       <ListingRail title="Anúncios de Veículos" href="/categoria/veiculos" size={6} compact items={catalog.vehicles} favorites={favorites} onToggleFavorite={toggle}/>
     {!catalog.total&&<button className="bx-btn bx-btn-primary" disabled={busy} onClick={()=>setCatalogAttempt(n=>n+1)}>Atualizar anúncios</button>}
    </div>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({"@context":"https://schema.org","@type":"ItemList",itemListElement:[...catalog.realEstate,...catalog.vehicles].map((item,index)=>({"@type":"ListItem",position:index+1,url:new URL(item.url||listingPath(item.slug||""),SITE_URL).toString(),name:item.title}))}).replace(/</g,"\\u003c")}}/>
   </>:<CatalogPlaceholder error={catalogError} onRetry={()=>setCatalogAttempt(n=>n+1)}/>}
  </div>
 </>;
}

export function HomeFooterBanner(){
 const footer=useNearViewport<HTMLDivElement>(true,350);
 return <div ref={footer.ref} className="home-footer-ad-observer">{footer.near?<BannerSlot placement="HOME_RODAPE" mobilePlacement="HOME_MOBILE_RODAPE" className="home-footer-banner"/>:<aside className="banners-pro-slot home-footer-banner" data-placement="HOME_RODAPE" data-empty="true" aria-label="Publicidade"/>}</div>;
}
