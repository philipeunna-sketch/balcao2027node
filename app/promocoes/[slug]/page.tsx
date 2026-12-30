import type {Metadata} from "next";
import {cache} from "react";
import {notFound,redirect} from "next/navigation";
import {Tag,ChevronLeft,ShoppingBag} from "lucide-react";
import {listDealBySlug,listDealCategories} from "../../../db/deals";
import {dealExternalDestination,formatDealPrice,DEAL_PLACEHOLDER} from "../../../lib/deals";
import {SITE_URL} from "../../../lib/site-url";
import {PortalHeader,PortalFooter} from "../../shared";
import ReviewsSection from "../../reviews-section";
import {dealImages,hasDisplayedDealPrice} from "../../achadinhos/deal-display";
import {DealBuyButton,DealDetailView,DealGallery} from "./deal-detail-client";
import DealCountdown from "../../achadinhos/deal-countdown";
import "../../achadinhos/deals.css";

export const dynamic="force-dynamic";
const resolve=cache(listDealBySlug);
type Props={params:Promise<{slug:string}>};
const productUrl=(slug:string)=>`${SITE_URL}/promocoes/${encodeURIComponent(slug)}`;
const absolute=(value:string)=>new URL(value,SITE_URL).href;

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params;
 const deal=await resolve(slug).catch(()=>null);
 if(!deal||deal.publishMode!=="product")return {title:"Promoção | Jornal Balcão",robots:{index:false,follow:true}};
 const canonical=productUrl(deal.slug||slug);
 const title=deal.title+" | Achadinhos Balcão";
 const description=(deal.description||deal.productDescription||`Consulte o produto de ${deal.merchant} no site da loja.`).slice(0,220);
 const image=absolute(dealImages(deal)[0]||DEAL_PLACEHOLDER);
 return {title,description,alternates:{canonical},robots:{index:!deal.isDemo,follow:true},openGraph:{type:"website",locale:"pt_BR",title:deal.title,description,url:canonical,siteName:"Jornal Balcão",images:[{url:image,alt:deal.title}]},twitter:{card:"summary_large_image",title:deal.title,description,images:[image]}};
}

export default async function DealProductPage({params}:Props){
 const {slug}=await params;
 const deal=await resolve(slug);
 if(!deal)notFound();
 const destination=dealExternalDestination(deal);
 // Direct-mode promotions never expose an indexable placeholder detail.
 if(deal.publishMode!=="product")redirect(destination.href.startsWith("/achadinhos")?"/promocoes":destination.href);
 const images=dealImages(deal);
 const demo=Boolean(deal.isDemo),showPrice=hasDisplayedDealPrice(deal);
 const categories=await listDealCategories().catch(()=>[]);
 const category=categories.find(item=>item.id===deal.categoryId);
 const canonical=productUrl(deal.slug||slug);
 // No fabricated inventory, reviews, rating, discount, seller brand or offer
 // expiry. Offer is emitted only with an explicit approved product price.
 const productSchema=!demo?{
  "@context":"https://schema.org","@type":"Product",name:deal.title,url:canonical,...(images.some(image=>image!==DEAL_PLACEHOLDER)?{image:images.filter(image=>image!==DEAL_PLACEHOLDER).map(absolute)}:{}),
  ...(deal.productDescription||deal.description?{description:deal.productDescription||deal.description}:{}),
  ...(showPrice?{offers:{"@type":"Offer",url:absolute(destination.href),price:((deal.priceCents||0)/100).toFixed(2),priceCurrency:"BRL",seller:{"@type":"Organization",name:deal.merchant}}}:{})
 }:null;
 return <main className="deal-detail"><PortalHeader topPlacement={{desktop:"DETALHE_TOPO_DESKTOP",mobile:"DETALHE_TOPO_MOBILE"}}/>
 <div className="bx-container deal-detail-shell">
  <nav className="deal-detail-breadcrumb" aria-label="Localização"><a href="/promocoes"><ChevronLeft size={18} aria-hidden="true"/> Todas as promoções</a>{category&&<a href={"/promocoes?categoria="+encodeURIComponent(category.slug)}>{category.name}</a>}</nav>
  <DealDetailView id={deal.id} demo={demo}/>
  <article className="deal-detail-card">
   <DealGallery images={images} title={deal.title}/>
   <div className="deal-detail-info">
    {category&&<div className="achadinhos-kicker"><Tag size={16} aria-hidden="true"/>{category.name}</div>}
    {demo&&<span className="achadinhos-demo">Exemplo demonstrativo</span>}
    <h1>{deal.title}</h1><p className="deal-detail-merchant"><ShoppingBag size={17} aria-hidden="true"/> {deal.merchant}{destination.affiliate?" · Link de afiliado":""}</p>
    {deal.description&&<p className="deal-detail-summary">{deal.description}</p>}
    <div className="deal-detail-price-box">
     {showPrice?<><small>Preço cadastrado — confirme condições na loja</small><strong>{formatDealPrice(deal.priceCents!)}</strong><p>{deal.priceNote||"Confirme o preço e a disponibilidade na loja."}</p></>:<><strong>{demo?"Oferta ilustrativa":"Consulte o preço na loja"}</strong><p>{demo?"Este exemplo não representa oferta verificada.":"Preço e disponibilidade sujeitos a alteração."}</p></>}
     <DealCountdown until={deal.highlightUntil} enabled={deal.countdownEnabled} demo={demo}/>
    </div>
    <DealBuyButton id={deal.id} href={destination.href} external={destination.external} affiliate={destination.affiliate} demo={demo} merchant={deal.merchant}/>
    <p className="deal-detail-disclosure">{destination.affiliate?"Este link pode gerar comissão ao Jornal Balcão, sem custo adicional para você. ":""}A compra é realizada diretamente na loja parceira ou com o responsável pelo anúncio; confira as condições antes de comprar.</p>
   </div>
  </article>
  {deal.productDescription&&<section className="deal-detail-description"><h2>Descrição do produto</h2><div>{deal.productDescription}</div></section>}
  {demo?<section className="deal-detail-description" id="avaliacoes"><h2>Avaliações e depoimentos</h2><p>Este exemplo demonstrativo não recebe avaliações.</p></section>:<ReviewsSection kind="deal" targetId={deal.id} targetTitle={deal.title}/>}
  {productSchema&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(productSchema).replace(/</g,"\\u003c")}}/>}
 </div><PortalFooter/></main>;
}
