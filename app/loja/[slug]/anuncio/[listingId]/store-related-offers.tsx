"use client";
import {useEffect,useState} from "react";
import type {RelatedOffer} from "../../../../../db/store-related-offers";
import {OptimizedImage} from "../../../../shared";
import {useNearViewport} from "../../../../use-near-viewport";
import BannerSlot from "../../../../banner-slot";
import ListingDetailLink from "../../../../listing-detail-link";
function cardPrice(item:RelatedOffer){
 if(!item.demo&&item.priceLabel)return item.priceLabel;
 const known=typeof item.priceCents==="number"&&Number.isFinite(item.priceCents)&&item.priceCents>=0;
 return item.demo?(known?"Preço ilustrativo: "+(item.priceCents!/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"Sem valor cadastrado"):(known?(item.priceCents!/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"Valor a combinar");
}

export default function StoreRelatedOffers({storeSlug,itemSlug}:{storeSlug:string;itemSlug:string}){
 const {ref,near}=useNearViewport<HTMLElement>(true,450),[items,setItems]=useState<RelatedOffer[]|null>(null);
 useEffect(()=>{
  if(!near)return;
  const controller=new AbortController();
  void fetch("/api/store-related?"+new URLSearchParams({store:storeSlug,item:itemSlug}),{signal:controller.signal,credentials:"omit"}).then(async response=>{if(!response.ok)throw new Error("Não foi possível carregar");const result=await response.json();if(!controller.signal.aborted)setItems(Array.isArray(result.items)?result.items.slice(0,6):[]);}).catch(()=>{if(!controller.signal.aborted)setItems([]);});
  return()=>controller.abort();
 },[near,storeSlug,itemSlug]);
 if(items&&!items.length)return null;
 return <section ref={ref} className="bx-store-related" aria-labelledby="bx-store-related-title"><div className="section-heading"><h2 id="bx-store-related-title">Anúncios semelhantes</h2><a href={"/shop/"+encodeURIComponent(storeSlug)}>Ver todos ›</a></div>{items?<div className="bx-store-related-grid">{items.map(item=><ListingDetailLink key={item.href} className="bx-store-related-card" href={item.href} listingId={item.listingKey} track={!item.demo}><div className="bx-store-related-image"><OptimizedImage src={item.cover} fallbackSources={item.images} alt="" width={380} height={270} loading="lazy" decoding="async"/></div><div className="bx-store-related-copy"><small>{item.category}</small><h3>{item.title}</h3><span className="bx-store-related-seller">{item.storeName}</span>{item.demo&&<span className="bx-badge bx-store-demo-badge">Demonstração</span>}<strong>{cardPrice(item)}</strong></div></ListingDetailLink>)}</div>:<div className="bx-store-related-grid" aria-live="polite" aria-busy="true">{Array.from({length:6},(_,index)=><div key={index} className="bx-store-related-placeholder" aria-hidden="true"/>)}</div>}</section>;
}
export function StoreFooterBanner(){
 const {ref,near}=useNearViewport<HTMLDivElement>(true,450);
 return <div ref={ref} className="bx-store-footer-banner-anchor">{near&&<BannerSlot placement="DETALHE_RODAPE_DESKTOP" mobilePlacement="DETALHE_RODAPE_MOBILE" className="bx-store-detail-footer-banner"/>}</div>;
}
