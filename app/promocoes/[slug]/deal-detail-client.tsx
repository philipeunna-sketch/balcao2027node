"use client";

import {useEffect,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,ExternalLink} from "lucide-react";
import DealImage from "../../achadinhos/deal-image";
import {recordDealAccess} from "../../deal-access-client";

export function DealGallery({images,title}:{images:string[];title:string}){
 const [index,setIndex]=useState(0);
 const current=Math.min(index,images.length-1);
 const move=(delta:number)=>setIndex((current+delta+images.length)%images.length);
 return <section className="deal-detail-gallery" aria-label="Galeria de imagens do produto">
  <div className="deal-detail-image-stage">
   <DealImage src={images[current]||""} alt={`${title} — foto ${current+1}`} className="deal-detail-main-image" width={660} height={540} loading="eager"/>
   {images.length>1&&<><button type="button" className="deal-detail-gallery-prev" onClick={()=>move(-1)} aria-label="Imagem anterior"><ChevronLeft size={23}/></button><button type="button" className="deal-detail-gallery-next" onClick={()=>move(1)} aria-label="Próxima imagem"><ChevronRight size={23}/></button></>}
   <span className="deal-detail-image-count" aria-live="polite">{current+1} / {images.length}</span>
  </div>
  {images.length>1&&<div className="deal-detail-thumbnails">{images.map((image,i)=><button type="button" key={image} aria-pressed={i===current} onClick={()=>setIndex(i)} aria-label={`Exibir foto ${i+1}`}><DealImage src={image} alt="" className="deal-detail-thumbnail" width={76} height={76}/></button>)}</div>}
 </section>;
}
export function DealDetailView({id,demo}:{id:string;demo:boolean}){
 const recorded=useRef<string|null>(null);
 useEffect(()=>{if(!demo&&recorded.current!==id){recorded.current=id;recordDealAccess(id,"view");}},[id,demo]);
 return null;
}
export function DealBuyButton({id,href,external,affiliate,demo,merchant}:{id:string;href:string;external:boolean;affiliate:boolean;demo:boolean;merchant:string}){
 const record=()=>{if(!demo)recordDealAccess(id,"click");};
 return <a className="deal-detail-buy" href={href} target={external?"_blank":undefined} rel={external?(affiliate?"noopener noreferrer sponsored":"noopener noreferrer"):undefined} onClick={record} onAuxClick={event=>{if(event.button===1)record();}}>
  {demo?"Consultar loja":external?`Comprar em ${merchant}`:"Ver anúncio"}{external?<ExternalLink size={19} aria-hidden="true"/>:<ChevronRight size={19} aria-hidden="true"/>}
 </a>;
}
