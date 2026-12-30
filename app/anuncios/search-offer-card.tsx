"use client";
import type {SearchPreview} from "../../lib/public-search-client";
import DealImage from "../achadinhos/deal-image";
import {recordDealAccess} from "../deal-access-client";
import "./search-offer-card.css";

export default function SearchOfferCard({offer,variant="grid"}:{offer:SearchPreview;variant?:"grid"|"list"}){
 const href=offer.url||"/promocoes", direct=!href.startsWith("/promocoes/");
 const track=()=>{if(direct&&offer.dealId)recordDealAccess(offer.dealId,"click");};
 const label=`${offer.title} — ${offer.priceLabel} — Ver promoção${offer.external?" (abre em nova aba)":""}`;
 const link={href,target:offer.external?"_blank":undefined,rel:offer.external?(offer.affiliate?"noopener noreferrer sponsored":"noopener noreferrer"):undefined,
  onClick:track,onAuxClick:(event:React.MouseEvent)=>{if(event.button===1)track();},"aria-label":label};
 const merchant="Oferta Balcão"+(offer.merchant?" · "+offer.merchant:"");
 if(variant==="list")return <a className="global-search-card search-offer-list" {...link}>
   <DealImage src={offer.image} alt="" width={220} height={150}/><span><small>{merchant}</small><strong>{offer.title}</strong><b>{offer.priceLabel}</b><em>Ver promoção ›{offer.affiliate?" · Link de afiliado":""}</em></span>
 </a>;
 return <a className="listing-card search-offer-card" {...link}>
   <div className="image-wrap"><DealImage src={offer.image} alt="" width={400} height={282}/></div>
   <div className="card-copy"><span className="eyebrow">{merchant}</span><h3>{offer.title}</h3>
    <div className="price-row"><strong>{offer.priceLabel}</strong></div><span className="search-offer-cta">Ver promoção ›</span>
    {offer.affiliate?<small className="search-offer-disclosure">Link de afiliado</small>:null}
   </div>
 </a>;
}
