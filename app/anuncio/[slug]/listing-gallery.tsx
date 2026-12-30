"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images, Maximize2, X } from "lucide-react";
import { galleryImageRequest,type GalleryImageMode } from "../../../lib/gallery-image";
import { LISTING_IMAGE_PLACEHOLDER, normalizeListingImages } from "../../../lib/listing-images";
import "./listing-gallery.css";

type GalleryImageProps={src:string;alt:string;mode:GalleryImageMode;fallbackSources?:string[];onSettled?:()=>void;};
function GalleryImage({src,alt,mode,fallbackSources=[],onSettled}:GalleryImageProps){
  const candidates=normalizeListingImages([src,...fallbackSources]);
  const key=candidates.join("\u0000");
  const [attempt,setAttempt]=useState({key,index:0,alternate:false});
  const current=attempt.key===key?attempt:{key,index:0,alternate:false};
  const source=candidates[current.index]||LISTING_IMAGE_PLACEHOLDER;
  const plan=galleryImageRequest(source,mode,current.alternate)||{src:LISTING_IMAGE_PLACEHOLDER};
  const imageRef=useRef<HTMLImageElement>(null);
  const handled=useRef("");
  const attemptKey=key+"\u0001"+current.index+"\u0001"+current.alternate+"\u0001"+mode;
  function settled(){if(handled.current===attemptKey)return;handled.current=attemptKey;onSettled?.();}
  function failed(){
    if(handled.current===attemptKey)return;
    handled.current=attemptKey;
    const alternate=galleryImageRequest(source,mode,true);
    if(!current.alternate&&alternate&&alternate.src!==plan.src){setAttempt({key,index:current.index,alternate:true});return;}
    if(current.index<candidates.length){setAttempt({key,index:current.index+1,alternate:false});return;}
    onSettled?.();
  }
  // A cached image may finish before hydration attaches its load listeners.
  useEffect(()=>{const img=imageRef.current;if(img?.complete){if(img.naturalWidth)settled();else failed();}},[attemptKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const thumb=mode==="thumb";
  return <picture>
    {plan.avifSet&&<source type="image/avif" srcSet={plan.avifSet} sizes={plan.sizes}/>}
    {plan.webpSet&&<source type="image/webp" srcSet={plan.webpSet} sizes={plan.sizes}/>}
    <img ref={imageRef} src={plan.src} alt={alt} width={thumb?160:mode==="lightbox"?1600:1100} height={thumb?110:mode==="lightbox"?1060:710}
      loading={thumb?"lazy":"eager"} fetchPriority={thumb?"low":"high"} decoding="async" onLoad={settled} onError={failed}/>
  </picture>;
}

function GalleryThumbnail({photo,index,selected,enabled,onSelect,lightbox=false}:{photo:string;index:number;selected:boolean;enabled:boolean;onSelect:()=>void;lightbox?:boolean}){
  const ref=useRef<HTMLButtonElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    if(!enabled||visible||!ref.current)return;
    if(!("IntersectionObserver" in window)){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}
    },{root:null,rootMargin:"100px 0px",threshold:0.01});
    observer.observe(ref.current);
    return ()=>observer.disconnect();
  },[enabled,visible]);
  return <button ref={ref} type="button" onClick={onSelect} aria-label={(lightbox?"Abrir":"Exibir")+" foto "+(index+1)} aria-pressed={selected}>
    {enabled&&visible?<GalleryImage src={photo} alt="" mode="thumb"/>:<span className="bx-gallery-thumb-placeholder" aria-hidden="true">{index+1}</span>}
  </button>;
}

export function ListingGallery({ title, photos }: { title: string; photos: string[]; kind?:string }) {
  const [active, setActive] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [openedFrom, setOpenedFrom] = useState(0);
  const [mainReadyKey,setMainReadyKey]=useState("");
  const [lightboxReadyKey,setLightboxReadyKey]=useState("");
  const total = photos.length;
  const photosKey=photos.join("\u0000");
  const index = Math.min(active, Math.max(total - 1, 0));
  // While expanded, don't request another main-gallery image behind it.
  const galleryIndex=lightboxOpen?Math.min(openedFrom,Math.max(total-1,0)):index;
  const shown = photos[index] || "";
  const previous = () => setActive((current) => (current - 1 + Math.max(total, 1)) % Math.max(total, 1));
  const next = () => setActive((current) => (current + 1) % Math.max(total, 1));
  const openLightbox=()=>{setOpenedFrom(index);setLightboxOpen(true);};

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxOpen(false);
      if (event.key === "ArrowLeft") setActive((current) => (current - 1 + Math.max(total, 1)) % Math.max(total, 1));
      if (event.key === "ArrowRight") setActive((current) => (current + 1) % Math.max(total, 1));
    };
    document.body.classList.add("detail-lightbox-open");
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.classList.remove("detail-lightbox-open");
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxOpen, total]);

  if (!total) return null;
  return <>
    <div className="bx-gallery">
      <div className="bx-gallery-stage">
        <button className="bx-gallery-main" type="button" onClick={openLightbox} aria-label={"Ampliar foto "+(galleryIndex+1)+" de "+total}>
          <GalleryImage src={photos[galleryIndex]||""} fallbackSources={photos} alt={title+" - foto "+(galleryIndex+1)} mode="main" onSettled={()=>setMainReadyKey(photosKey)}/>
        </button>
        {total>1?<><button className="bx-gallery-arrow bx-gallery-arrow--prev" type="button" onClick={previous} aria-label="Foto anterior"><ChevronLeft aria-hidden="true"/></button><button className="bx-gallery-arrow bx-gallery-arrow--next" type="button" onClick={next} aria-label="Próxima foto"><ChevronRight aria-hidden="true"/></button></>:null}
        <div className="bx-gallery-hud"><span><Images aria-hidden="true"/>{galleryIndex+1} / {total}</span><button type="button" onClick={openLightbox}><Maximize2 aria-hidden="true"/>Tela cheia</button></div>
      </div>
      {total>1?<div className="bx-gallery-thumbs" aria-label="Fotos do anúncio">
        {photos.map((photo,i)=><GalleryThumbnail key={photo+"-"+i} photo={photo} index={i} selected={i===galleryIndex} enabled={mainReadyKey===photosKey} onSelect={()=>setActive(i)}/>)}
      </div>:null}
    </div>
    {lightboxOpen?<div className="bx-lightbox" role="dialog" aria-modal="true" aria-label={"Galeria de fotos de "+title} onClick={()=>setLightboxOpen(false)}>
      <div className="bx-lightbox-bar" onClick={event=>event.stopPropagation()}><span>{index+1} / {total}</span><strong>{title}</strong><button type="button" onClick={()=>setLightboxOpen(false)} aria-label="Fechar galeria"><X aria-hidden="true"/></button></div>
      <div className="bx-lightbox-stage" onClick={event=>event.stopPropagation()}>
        <GalleryImage src={shown} fallbackSources={photos} alt={title+" - foto ampliada "+(index+1)} mode="lightbox" onSettled={()=>setLightboxReadyKey(photosKey)}/>
        {total>1?<><button className="bx-gallery-arrow bx-gallery-arrow--prev" type="button" onClick={previous} aria-label="Foto anterior"><ChevronLeft aria-hidden="true"/></button><button className="bx-gallery-arrow bx-gallery-arrow--next" type="button" onClick={next} aria-label="Próxima foto"><ChevronRight aria-hidden="true"/></button></>:null}
      </div>
      {total>1?<div className="bx-lightbox-thumbs" onClick={event=>event.stopPropagation()}>
        {photos.map((photo,i)=><GalleryThumbnail key={photo+"-lightbox-"+i} photo={photo} index={i} selected={i===index} enabled={lightboxReadyKey===photosKey} onSelect={()=>setActive(i)} lightbox/>)}
      </div>:null}
    </div>:null}
  </>;
}
