import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { listDealBySlug } from "../../../../db/deals";
import { dealExternalDestination } from "../../../../lib/deals";
import { PortalHeader,PortalFooter } from "../../../shared";
import { dealImages } from "../../../achadinhos/deal-display";
import DealImage from "../../../achadinhos/deal-image";
import ReviewsSection from "../../../reviews-section";
import { DealBuyButton } from "../deal-detail-client";
import "../../../achadinhos/deals.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Avaliações e depoimentos | Jornal Balcão",robots:{index:false,follow:true}};

export default async function DirectOfferReviews({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const deal=await listDealBySlug(slug).catch(()=>null);
 if(!deal)notFound();
 if(deal.publishMode==="product")redirect("/promocoes/"+encodeURIComponent(deal.slug||slug)+"#avaliacoes");
 const destination=dealExternalDestination(deal);
 const demo=Boolean(deal.isDemo);
 return <main className="deal-detail"><PortalHeader topPlacement={{desktop:"DETALHE_TOPO_DESKTOP",mobile:"DETALHE_TOPO_MOBILE"}}/>
  <div className="bx-container deal-detail-shell">
   <nav className="deal-detail-breadcrumb"><a href="/promocoes">‹ Todas as promoções</a></nav>
   <article className="deal-detail-card direct-offer-review-card">
    <DealImage src={dealImages(deal)[0]} alt={deal.title} className="direct-offer-review-image" width={360} height={300} loading="eager"/>
    <div className="deal-detail-info"><span className="achadinhos-kicker">Avaliações da oferta</span><h1>{deal.title}</h1><p>{deal.merchant}</p>{demo?<span className="achadinhos-demo">Exemplo demonstrativo</span>:null}<DealBuyButton id={deal.id} href={destination.href} external={destination.external} affiliate={destination.affiliate} demo={demo} merchant={deal.merchant}/>{destination.affiliate?<p className="deal-detail-disclosure">O link da loja pode gerar comissão, sem custo adicional para você.</p>:null}</div>
   </article>
   {demo?<section className="deal-detail-description" id="avaliacoes"><h2>Avaliações e depoimentos</h2><p>Este exemplo demonstrativo não recebe avaliações.</p></section>:<ReviewsSection kind="deal" targetId={deal.id} targetTitle={deal.title}/>}
  </div><PortalFooter/>
 </main>;
}
