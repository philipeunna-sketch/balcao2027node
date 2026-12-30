"use client";

import { ExternalLink, ChevronRight } from "lucide-react";
import {dealDestination,formatDealPrice,type Deal} from "../../lib/deals";
import {dealImages,hasDisplayedDealPrice,hasRegisteredDealPrice} from "./deal-display";
import {recordDealAccess} from "../deal-access-client";
import DealImage from "./deal-image";
import DealCountdown from "./deal-countdown";
import "./deals.css";

export default function DealOffer({deal}:{deal:Deal}){
 const destination=dealDestination(deal);
 const demo=Boolean(deal.isDemo);
 const showPrice=hasDisplayedDealPrice(deal);
 const productPage=!destination.external&&destination.href.startsWith("/promocoes/");
 const cta="Ver promoção";
 const hint=demo?"Exemplo ilustrativo. Confira se a oferta existe na loja.":showPrice?(hasRegisteredDealPrice(deal)?"Preço cadastrado — confirme condições na loja":deal.priceNote||"Preço consultado recentemente"):destination.external||productPage?"Consulte o preço atualizado na loja":"Confira os detalhes do anúncio";

 return <article className="achadinhos-offer-wrap"><a className="achadinhos-offer" href={destination.href} target={destination.external?"_blank":undefined}
  rel={destination.external?(destination.affiliate?"noopener noreferrer sponsored":"noopener noreferrer"):undefined}
  onClick={()=>{if(!productPage&&!demo)recordDealAccess(deal.id,"click");}}
  onAuxClick={event=>{if(event.button===1&&!productPage&&!demo)recordDealAccess(deal.id,"click");}}
  aria-label={deal.title+" — "+(showPrice?formatDealPrice(deal.priceCents!):"Preço não informado")+" — "+cta+(destination.external?" em "+deal.merchant+" (abre em nova aba)":"")}>
  <DealImage src={dealImages(deal)[0]} alt={deal.title}/>
  <div className="achadinhos-info">
   <span className="achadinhos-merchant">{deal.merchant}{destination.affiliate?" · Link de afiliado":""}</span>
   {demo&&<span className="achadinhos-demo">Exemplo demonstrativo</span>}
   <h3>{deal.title}</h3>
   <span className="achadinhos-hint">{hint}</span>
   <strong className={showPrice?"achadinhos-price":"achadinhos-price achadinhos-price-unknown"} aria-label={showPrice?undefined:"Preço não informado"}>{showPrice?formatDealPrice(deal.priceCents!):"R$ —"}</strong>
   <DealCountdown until={deal.highlightUntil} enabled={deal.countdownEnabled} demo={demo} compact/>
  </div>
  <span className="achadinhos-cta">{cta}{destination.external?<ExternalLink size={16} aria-hidden="true"/>:<ChevronRight size={16} aria-hidden="true"/>}</span>
 </a></article>;
}
