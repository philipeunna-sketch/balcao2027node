"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {bannerImageForDevice,bannerStatus,Device,PLACEMENTS,ProBanner,scopedStyle,scriptDocument,standardSpacePlacement} from "../lib/banner-pro";
import SpaceBanner from "./space-banner";
import {approvedSpacePlacement} from "../lib/space-placement";
import {cookieCategoryEnabled} from "../lib/cookie-choice";
import {finalAdSenseUnit,validAdSenseUnit,nextUnplayedBanner,bannerPresentationId,type AdSenseUnit} from "../lib/adsense-unit";
let metricQueue=Promise.resolve();
function metric(b:ProBanner,placement:string,device:Device,eventType:"impression"|"click"|"pageview",presentation:string){
 if(!cookieCategoryEnabled("analytics"))return;
 const body={id:`${presentation}:${eventType}`,bannerId:b.id,placement,device,eventType,pagePath:location.pathname,analyticsEnabled:true,visibleMs:eventType==="impression"?1000:0,ratio:0.5};
 // Share one request queue across slots so the first cookie is established before other events.
 metricQueue=metricQueue.then(async()=>{await fetch("/api/banners/events",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),keepalive:true}).catch(()=>undefined);});
}
let adsensePromise:Promise<void>|null=null;
function loadAdSense(client:string){
 if(adsensePromise)return adsensePromise;
 adsensePromise=new Promise<void>((resolve,reject)=>{
  const win=window as unknown as {adsbygoogle?:unknown[]&{loaded?:boolean}};
  const existing=document.querySelector<HTMLScriptElement>('script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
  if(existing&&(existing.dataset.loaded==='true'||win.adsbygoogle?.loaded)){resolve();return;}
  const script=existing||document.createElement("script");
  script.addEventListener("load",()=>{script.dataset.loaded="true";resolve();},{once:true});
  // One attempt per page, even if an ad blocker rejects the script.
  script.addEventListener("error",()=>reject(new Error("AdSense indisponível")),{once:true});
  if(!existing){script.async=true;script.crossOrigin="anonymous";script.dataset.bannersProAdsense="true";script.src=`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;window.dispatchEvent(new Event("balcao-adsense-loader"));document.head.appendChild(script);}
 });return adsensePromise;
}
function useVisibility(ref:React.RefObject<HTMLElement|null>, minimumRatio=0.5){
 const[visible,setVisible]=useState(false),[foreground,setForeground]=useState(true);
 useEffect(()=>{const node=ref.current;if(!node)return;const observer=new IntersectionObserver(([e])=>setVisible(e.isIntersecting&&e.intersectionRatio>=minimumRatio),{threshold:[...new Set([0,minimumRatio,0.5,1])].sort((a,b)=>a-b)});observer.observe(node);const listener=()=>setForeground(document.visibilityState==='visible');listener();document.addEventListener('visibilitychange',listener);return()=>{observer.disconnect();document.removeEventListener('visibilitychange',listener);};},[ref,minimumRatio]);
 return visible&&foreground;
}
function ImageBanner({banner,placement,device,priority,onError,onReady}:{banner:ProBanner;placement:string;device:Device;priority:boolean;onError:()=>void;onReady:()=>void}){
 const ref=useRef<HTMLDivElement>(null),visible=useVisibility(ref),[ready,setReady]=useState(false),[allowed,setAllowed]=useState(false);
 const presentation=useRef(crypto.randomUUID()),counted=useRef(false),loaded=useRef(false);
 const creative=bannerImageForDevice(banner,device);
 useEffect(()=>{const listener=()=>setAllowed(cookieCategoryEnabled("analytics"));listener();window.addEventListener("storage",listener);return()=>window.removeEventListener("storage",listener);},[]);
 useEffect(()=>{if(!visible||!ready||!allowed||loaded.current)return;loaded.current=true;metric(banner,placement,device,"pageview",presentation.current);},[visible,ready,allowed,banner,placement,device]);
 useEffect(()=>{if(!visible||!ready||!allowed||counted.current)return;const timer=setTimeout(()=>{metric(banner,placement,device,"impression",presentation.current);counted.current=true;},1000);return()=>clearTimeout(timer);},[visible,ready,allowed,banner,placement,device]);
 return <div ref={ref} className="bp-image" style={{width:`min(100%, ${creative.width}px)`,maxWidth:"100%",height:"auto",marginLeft:"auto",marginRight:"auto"}}><a style={{width:"100%",cursor:banner.targetUrl?"pointer":"default"}} href={banner.targetUrl||undefined} target="_blank" rel="noopener noreferrer sponsored" onClick={()=>{if(ready&&banner.targetUrl)metric(banner,placement,device,"click",presentation.current);}}><img src={creative.url} alt={banner.name} width={creative.width} height={creative.height} style={{width:"100%",height:"auto",maxWidth:creative.width,maxHeight:"none",aspectRatio:`${creative.width}/${creative.height}`}} loading={priority?"eager":"lazy"} decoding="async" onLoad={()=>{setReady(true);onReady();}} onError={onError}/></a></div>;
}
const adFrameOrigin="https://jornal-balcao-publicidade.philipeunna.chatgpt.site";

function ScriptBanner({banner,onFailure}:{banner:ProBanner;onFailure:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null);
 const delivered=useRef(false);
 const dimensions=standardSpacePlacement(banner);
 const [naturalHeight,setNaturalHeight]=useState(dimensions?.height||250);
 const approved=approvedSpacePlacement(dimensions);
 const separateOrigin=!approved&&banner.allowedOrigins.includes("https://cdn.00px.net")&&banner.scriptCode.includes("space.");
 const html=useMemo(()=>scriptDocument(banner),[banner.scriptCode,banner.allowedOrigins]);
 const deliver=useCallback(()=>{
   if(!separateOrigin||delivered.current||!frame.current?.contentWindow)return;
   frame.current.contentWindow.postMessage({type:"jornal-balcao-banner",html},adFrameOrigin);
   delivered.current=true;
 },[html,separateOrigin]);
 useEffect(()=>{
   if(!separateOrigin)return;
   const receive=(event:MessageEvent)=>{
     if(event.origin!==adFrameOrigin||event.source!==frame.current?.contentWindow)return;
     if(event.data==="jornal-balcao-banner-ready")deliver();
     if(event.data?.type==="jornal-balcao-banner-failed")onFailure();
   };
   window.addEventListener("message",receive);
   return ()=>window.removeEventListener("message",receive);
 },[separateOrigin,deliver,onFailure]);
 useEffect(()=>{if(approved)return;const resize=(e:MessageEvent)=>{if(e.source!==frame.current?.contentWindow||e.data?.type!=="balcao-banner-resize")return;const h=Number(e.data.height);if(Number.isFinite(h)&&h>0&&h<=3000)setNaturalHeight(Math.ceil(h));};window.addEventListener("message",resize);return()=>window.removeEventListener("message",resize);},[approved]);
 if(approved)return <SpaceBanner tag={approved} onFailure={onFailure}/>;
 return <iframe ref={frame} loading="eager" title={`Publicidade: ${banner.name}`}
   src={separateOrigin?adFrameOrigin+"/":undefined} srcDoc={separateOrigin?undefined:html}
   style={{height:naturalHeight}}
   sandbox={separateOrigin?"allow-scripts allow-popups allow-same-origin":"allow-scripts allow-popups"}
   referrerPolicy="strict-origin-when-cross-origin" onLoad={separateOrigin?deliver:undefined}/>;
}

function ExternalBanner({banner,onFailure}:{banner:ProBanner;onFailure:()=>void}){
 const [useFallback,setUseFallback]=useState(false);
 function scriptFailed(){if(banner.fallbackImage)setUseFallback(true);else onFailure();}
 if(useFallback && banner.fallbackImage){
  const {url,width,height,href}=banner.fallbackImage;
  const image=<img src={url} alt={banner.name} width={width} height={height} onError={onFailure} style={{display:"block",width:"100%",height:"auto"}}/>;
  return <div className="bp-image" style={{...scopedStyle(banner.customCss),maxWidth:"100%",width,marginInline:"auto"}}>
   {href?<a href={href} target="_blank" rel="noopener noreferrer sponsored">{image}</a>:image}
  </div>;
 }
 return <div className="bp-external bp-script" style={{maxWidth:"100%",marginInline:"auto"}}><ScriptBanner banner={banner} onFailure={scriptFailed}/></div>;
}
// A final unit is pinned for the lifetime of this slot. Once requested, it is
// never rotated, replaced, retried or artificially counted.
function StaticAdSense({unit}:{unit:AdSenseUnit}){
 const ref=useRef<HTMLDivElement>(null),ad=useRef<HTMLModElement>(null),visible=useVisibility(ref,0.01);
 const [started,setStarted]=useState(false);
 useEffect(()=>{if(visible)setStarted(true);},[visible]);
 useEffect(()=>{
  if(!started||!visible||!ad.current)return;
  let disposed=false;
  void loadAdSense(unit.client).then(()=>{
   const node=ad.current;
   if(disposed||!node||node.dataset.bpInitialized||node.getBoundingClientRect().width<=0||document.visibilityState!=="visible")return;
   node.dataset.bpInitialized="true";
   const win=window as unknown as {adsbygoogle?:unknown[]};
   (win.adsbygoogle=win.adsbygoogle||[]).push({});
  }).catch(()=>{/* Ad blockers/unfilled units remain static; do not retry or rotate. */});
  return()=>{disposed=true;};
 },[unit.client,started,visible]);
 return <div ref={ref} className="bp-external bp-adsense adsense-unit" style={{maxWidth:"100%",marginInline:"auto"}}>{started?<ins ref={ad} className="adsbygoogle" style={{display:"block"}} data-ad-client={unit.client} data-ad-slot={unit.slot} data-ad-format={unit.format} data-full-width-responsive={String(unit.responsive)}/>:null}</div>;
}
export default function BannerSlot({placement,mobilePlacement,className="",priority=false,deviceOverride}:{placement:string;mobilePlacement?:string;className?:string;priority?:boolean;deviceOverride?:Device}){
 const[detectedDevice,setDevice]=useState<Device|null>(null),[items,setItems]=useState<ProBanner[]>([]),[index,setIndex]=useState(0),[cycle,setCycle]=useState(0),[clock,setClock]=useState(Date.now()),[failed,setFailed]=useState<string[]>([]),[reduced,setReduced]=useState(false),[readyKey,setReadyKey]=useState("");
 const device=deviceOverride??detectedDevice;
 const ref=useRef<HTMLElement>(null),visible=useVisibility(ref,0);
 const[globalUnit,setGlobalUnit]=useState<AdSenseUnit|null>(null),[finalUnit,setFinalUnit]=useState<AdSenseUnit|null>(null),[played,setPlayed]=useState<string[]>([]),[loadedSelection,setLoadedSelection]=useState("");
 const [consentRevoked,setConsentRevoked]=useState(false);
 useEffect(()=>{const media=matchMedia("(max-width: 700px)"),motion=matchMedia("(prefers-reduced-motion: reduce)");const resize=()=>setDevice(media.matches?"mobile":"desktop"),reduce=()=>setReduced(motion.matches);if(!deviceOverride){resize();media.addEventListener('change',resize);}reduce();motion.addEventListener('change',reduce);return()=>{media.removeEventListener('change',resize);motion.removeEventListener('change',reduce);};},[deviceOverride]);
 const selected=device==="mobile"?(mobilePlacement??placement):placement;
 const [marketing,setMarketing]=useState<boolean|null>(null);
 useEffect(()=>{
  const sync=()=>setMarketing(cookieCategoryEnabled("marketing"));
  sync();
  window.addEventListener("storage",sync);
  return ()=>{window.removeEventListener("storage",sync);};
 },[]);
 const compatible=Boolean(device&&PLACEMENTS.some(p=>p.code===selected&&p.device===device));
 useEffect(()=>{
 if(finalUnit)return;
 setItems([]);setIndex(0);setFailed([]);setPlayed([]);setGlobalUnit(null);setLoadedSelection("");if(!compatible)return;
 let active=true;const abort=new AbortController();
 const load=async()=>{try{const r=await fetch(`/api/banners?placement=${encodeURIComponent(selected)}&device=${device}`,{cache:"no-store",signal:abort.signal});if(!r.ok)return;const d=await r.json();if(active){const next:ProBanner[]=Array.isArray(d.banners)?d.banners:[];setItems(next);setGlobalUnit(validAdSenseUnit(d.adsense));setLoadedSelection(selected);setFailed(old=>old.filter(key=>next.some(b=>key===b.id+":"+b.updatedAt)));}}catch{/* Empty slot stays collapsed; the next bounded poll can retry. */}};
 void load();const timer=setInterval(()=>void load(),30000);return()=>{active=false;abort.abort();clearInterval(timer);};
 },[selected,device,compatible,finalUnit]);
 useEffect(()=>{if(finalUnit)return;const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[finalUnit]);
 useEffect(()=>{if(finalUnit&&marketing===false)setConsentRevoked(true);},[finalUnit,marketing]);
 const active=items.filter(b=>b.placements.includes(selected)&&bannerStatus(b,clock)==='active'&&!failed.includes(b.id+":"+b.updatedAt));
 function markFailed(banner:ProBanner){
  const key=banner.id+":"+banner.updatedAt;
  setFailed(old=>old.includes(key)?old:[...old,key]);
 }
 const fallback=marketing?finalAdSenseUnit(globalUnit,active):null;
 const isProtected=(b:ProBanner)=>Boolean(approvedSpacePlacement(standardSpacePlacement(b)))||b.type==="script"&&b.allowedOrigins.some(o=>/00px\.net|googlesyndication\.com|doubleclick\.net/i.test(o));
 const approved=active.filter(b=>b.type==="script"&&Boolean(approvedSpacePlacement(standardSpacePlacement(b)))&&(device==="mobile"?standardSpacePlacement(b)!.width===300:standardSpacePlacement(b)!.width===970));
 const custom=active.filter(b=>b.type!=="adsense"&&!isProtected(b)&& (b.type==="image"||marketing));
 const protectedAds=active.filter(b=>b.type!=="adsense"&&isProtected(b)&&!approved.includes(b)&&marketing);
 const protectedGroup=[...approved,...protectedAds];
 const groups=[...protectedGroup,...(custom.length?[null]:[])];
 const [selection,setSelection]=useState<{slot:string;visit:number}|null>(null);
 const visited=useRef("");
 useEffect(()=>{
  if(finalUnit||!compatible||!groups.length||visited.current===selected)return;
  visited.current=selected;let visit=0;
  try{const key="balcao-managed-ad:"+selected;visit=Number(sessionStorage.getItem(key)||0);if(!Number.isSafeInteger(visit)||visit<0)visit=0;sessionStorage.setItem(key,String(visit+1));}catch{}
  setSelection({slot:selected,visit});
 },[compatible,selected,groups.length,finalUnit]);
 const groupIndex=selection?.slot===selected?selection.visit%Math.max(groups.length,1):0;
 const fixed=groups[groupIndex]||undefined;
 const pendingSelection=groups.length>1&&selection?.slot!==selected;
 const chosen=finalUnit||pendingSelection?undefined:fixed||(fallback?nextUnplayedBanner(custom,played):custom[index%Math.max(custom.length,1)]);
 const image=chosen?.type==="image"?chosen:undefined;
 const external=chosen&&chosen.type==="script"?chosen:undefined;
 const presentationKey=chosen? `${chosen.id}:${chosen.updatedAt}:${cycle}:${selected}`:"";
 useEffect(()=>{
  if(finalUnit||fixed||!visible||reduced||!presentationKey||(image&&readyKey!==presentationKey))return;
  if(!fallback&&custom.length<2)return;
  const timer=setTimeout(()=>{
   if(fallback&&chosen)setPlayed(old=>[...old,bannerPresentationId(chosen)]);
   else setIndex(n=>(n+1)%custom.length);
   setCycle(n=>n+1);
  },7000);
  return()=>clearTimeout(timer);
 },[finalUnit,fixed?.id,custom.length,visible,reduced,presentationKey,readyKey,image?.id,Boolean(fallback)]);
 useEffect(()=>{
  if(finalUnit||!fallback||!compatible||loadedSelection!==selected||pendingSelection||chosen)return;
  setFinalUnit(fallback);
 },[finalUnit,fallback?.client,fallback?.slot,compatible,loadedSelection,selected,pendingSelection,chosen?.id]);
 // Keep the unit mounted and stable across polling and viewport changes; consent
 // withdrawal removes the unit and never creates a replacement in this visit.
 const showFinal=Boolean(finalUnit&&marketing&&!consentRevoked);
 return <aside ref={ref} className={`banners-pro-slot ${className}`} data-placement={selected} data-empty={!compatible||(!image&&!external&&!showFinal&&!fallback)} aria-label="Publicidade">{showFinal&&finalUnit?<StaticAdSense unit={finalUnit}/>:compatible&&!finalUnit?<>{image?<ImageBanner key={presentationKey} banner={image} placement={selected} device={device!} priority={priority} onReady={()=>setReadyKey(presentationKey)} onError={()=>markFailed(image)}/>:null}{external?<ExternalBanner key={presentationKey} banner={external} onFailure={()=>markFailed(external)}/>:null}</>:null}</aside>;
}
