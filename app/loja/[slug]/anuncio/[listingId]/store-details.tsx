/* eslint-disable @next/next/no-img-element */
import type {ReactNode} from "react";
import {ChevronRight,MapPin,Clock,Store,Star,ShieldCheck} from "lucide-react";
import ReviewsSection from "../../../../reviews-section";
import type { StoreListingRecord, VirtualStoreRecord } from "../../../../../db/stores";
import { PortalFooter, PortalHeader,LatestNews } from "../../../../shared";
import {StoreFooterBanner} from "./store-related-offers";
import { StoreLogo,storefrontPath } from "../../../../storefront";
import StoreOutboundLink from "../../../../lojista/store-outbound-link";
import StoreContactActions from "../../../../lojista/store-contact-actions";
import { ListingGallery } from "../../../../anuncio/[slug]/listing-gallery";
import { LISTING_IMAGE_PLACEHOLDER, listingCoverImage, normalizeListingImages } from "../../../../../lib/listing-images";
import { demoStoreItemImage } from "../../../../../lib/demo-store-item";
import { SITE_URL } from "../../../../../lib/site-url";
import {storePurchaseLink} from "../../../../../lib/store-purchase";
import { storeListingPath,storeItemSlug } from "../../../../../lib/listing-url";
import { plainListingDescription } from "../../../../../lib/listing-description";
import { ListingDescription } from "../../../../listing-description";
import { profileForListing } from "../../../../../db/public-profiles";
import { hasPublicContacts } from "../../../../../lib/public-profile";
import { PublicContactDirectLinks } from "../../../../public-profile-links";
import "./store-details.css";

function whatsappNumber(value: string) {
 const digits = value.replace(/\D/g, "");
 if (digits.length === 10 || digits.length === 11) return `55${digits}`;
 return digits.startsWith("55") && (digits.length === 12 || digits.length === 13) ? digits : "";
}
function formatPhone(value:string){
 const digits=value.replace(/\D/g,""),local=digits.startsWith("55")&&digits.length>=12?digits.slice(2):digits;
 if(local.length===11)return local.replace(/(\d{2})(\d{5})(\d{4})/,"($1) $2-$3");
 if(local.length===10)return local.replace(/(\d{2})(\d{4})(\d{4})/,"($1) $2-$3");
 return value||"Não informado";
}
function readArray(value:string){try{const parsed=JSON.parse(value||"[]");return Array.isArray(parsed)?parsed:[];}catch{return [];}}
function readAttributes(value:string):[string,string][]{
 try{
  const parsed=JSON.parse(value||"{}");
  return parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?Object.entries(parsed).filter(([,value])=>typeof value==="string"||typeof value==="number").filter(([,value])=>String(value).trim()).map(([key,value])=>[key.replace(/_/g," "),String(value)]):[];
 }catch{return [];}
}
function displayDate(value:string){
 if(!value||!Number.isFinite(Date.parse(value)))return "";
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value.split("-").reverse().join("/");
 return new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"});
}
type Props={store:VirtualStoreRecord;listing:StoreListingRecord;promotions?:ReactNode;relatedCards?:ReactNode;canonicalPath?:string};
export async function StoreListingView({store,listing,promotions,relatedCards,canonicalPath}:Props){
 const demo=Boolean(store.isDemo);
 if(!demo&&!listing.slug&&!canonicalPath)throw new Error("STORE_LISTING_SLUG_MISSING");
 const shopPath=storefrontPath(store.slug);
 const fallbackPath=storeListingPath(store.slug,storeItemSlug(listing));
 const publicPath=canonicalPath?.startsWith("/")&&!canonicalPath.startsWith("//")&&!canonicalPath.includes("\\")?canonicalPath:fallbackPath;
 const canonical=new URL(publicPath,SITE_URL).href;
 const listingId=`store:${store.id}:${listing.id}`;
 const publicProfile=demo?null:await profileForListing(listingId).catch(()=>null);
 const images=normalizeListingImages(readArray(listing.imagesJson));
 const coverImage=demo?demoStoreItemImage(listing):listingCoverImage(listing.coverImage,images)||LISTING_IMAGE_PLACEHOLDER;
 const gallery=demo?images.map(coverImage=>demoStoreItemImage({coverImage})).filter(img=>img!==LISTING_IMAGE_PLACEHOLDER):images;
 const photos=[...new Set([coverImage,...gallery])];
 const attributes=readAttributes(listing.attributesJson);
 const hasPrice=typeof listing.priceCents==="number"&&Number.isFinite(listing.priceCents)&&listing.priceCents>=0;
 const price=hasPrice?(listing.priceCents!/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):demo?"Sem valor cadastrado":"Valor a combinar";
 const plainDescription=plainListingDescription(listing.description);
 const descriptionForMessage=plainDescription.length>800?plainDescription.slice(0,800)+"…":plainDescription;
 const phone=demo?"":whatsappNumber(store.whatsapp);
 const whatsappMessage=`Olá, vi seu produto publicado no site do Jornal Balcão. Gostaria de saber mais.\n\nTítulo: ${listing.title}\nPreço: ${price}\nDescrição: ${descriptionForMessage}\n${canonical}`;
 const whatsappUrl=phone?"https://api.whatsapp.com/send?phone="+phone+"&text="+encodeURIComponent(whatsappMessage):"";
 const purchaseUrl=demo?"":storePurchaseLink(store.purchaseMode,listing.externalUrl);
 const location=demo?"":[store.address,store.city,store.state].filter(Boolean).join(" · ");
 const listingLocation=demo?"":listing.address||location;
 const published=displayDate(listing.createdAt);
 const structuredData={"@context":"https://schema.org","@type":"Product",name:listing.title,description:plainDescription,
  image:photos.filter(image=>image!==LISTING_IMAGE_PLACEHOLDER).map(image=>new URL(image,SITE_URL).href),url:canonical,category:listing.category,
  ...(hasPrice?{offers:{"@type":"Offer",priceCurrency:"BRL",price:listing.priceCents!/100,url:purchaseUrl||canonical,seller:{"@type":"Organization",name:store.name}}}:{}),
 };
 return <main>
  {!demo&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structuredData).replace(/</g,"\\u003c")}}/>}
  <PortalHeader topPlacement={{desktop:"DETALHE_TOPO_DESKTOP",mobile:"DETALHE_TOPO_MOBILE"}}/>
  <div className="bx-container bx-ad bx-store-detail">
   <div className="bx-ad-topline"><nav className="bx-crumbs" aria-label="Navegação estrutural"><ol><li><a href="/">Início</a></li><li><ChevronRight aria-hidden="true"/><a href="/lojas-virtuais#diretorio-lojas">Lojas virtuais</a></li><li><ChevronRight aria-hidden="true"/><a href={shopPath}>{store.name}</a></li><li aria-current="page"><ChevronRight aria-hidden="true"/><span>{listing.title}</span></li></ol></nav></div>
   <div className="bx-ad-layout">
    <section className="bx-ad-head" aria-label="Resumo do anúncio">
     <ListingGallery title={listing.title} photos={photos}/>
     <header className="bx-ad-title"><div className="bx-ad-badges">
      {listing.featured&&!demo&&<span className="bx-badge bx-badge--featured"><Star aria-hidden="true"/>Anúncio destacado</span>}
      <span className="bx-badge bx-badge--neutral"><Store aria-hidden="true"/>{demo?"Loja modelo":"Loja"}</span>
      {(listing.subcategory||listing.category)&&<span className="bx-badge bx-badge--neutral">{listing.subcategory||listing.category}</span>}
      {demo&&<span className="bx-badge bx-store-demo-badge">Anúncio demonstrativo</span>}
     </div><h1>{listing.title}</h1>{!demo&&(listingLocation||published)&&<p className="bx-ad-meta">{listingLocation&&<span><MapPin aria-hidden="true"/>{listingLocation}</span>}{published&&<span><Clock aria-hidden="true"/>Publicado em {published}</span>}</p>}</header>
    </section>
    <aside className="bx-ad-side" aria-label={demo?"Loja modelo":"Contato com a loja"}>
     <section className="bx-ad-card bx-ad-contact">
      <div className="bx-ad-price"><small>{demo?hasPrice?"Preço ilustrativo (demonstração)":"Preço (demonstração)":"Preço"}</small><strong className={!hasPrice?"is-muted":""}>{price}</strong></div>
      <div className="bx-ad-seller bx-store-seller"><StoreLogo store={store}/><div><small>{demo?"Modelo de loja":"Vendido por"}</small><strong>{store.name}</strong><a href={shopPath}>Ver loja<ChevronRight aria-hidden="true"/></a></div></div>
      {demo?<><p className="bx-ad-note bx-store-demo-disclosure">Este item é ilustrativo. Não representa uma oferta comercial e não está disponível para compra ou negociação.</p><StoreContactActions listingId={listingId} demo/><a className="bx-btn bx-btn-ghost" href={shopPath}>Ver outros anúncios do modelo</a></>:<>
       <div className="bx-ad-cta">
        {purchaseUrl&&<StoreOutboundLink className="bx-btn bx-btn-primary" href={purchaseUrl} listingId={listingId} event="purchase_click">Comprar</StoreOutboundLink>}
        {whatsappUrl?<StoreOutboundLink className="bx-btn bx-btn-whatsapp" href={whatsappUrl} listingId={listingId} event="whatsapp_click">Chamar no WhatsApp</StoreOutboundLink>:<span className="bx-btn bx-btn-ghost bx-store-disabled" aria-disabled="true">WhatsApp não configurado</span>}
       </div>
       <StoreContactActions listingId={listingId}/>
       <section className="bx-store-contact-info" aria-label="Informações da loja"><h2>Informações da loja</h2><dl>{location&&<div><dt>Localização</dt><dd>{location}</dd></div>}{store.phone&&<div><dt>Telefone</dt><dd>{formatPhone(store.phone)}</dd></div>}{store.email&&<div><dt>E-mail</dt><dd>{store.email}</dd></div>}{!location&&!store.phone&&!store.email&&<div><dd>Informações não cadastradas.</dd></div>}</dl></section>
       <a className="bx-btn bx-btn-ghost" href={shopPath}>Ver todos os anúncios da loja</a>
       <p className="bx-ad-consent">Ao entrar em contato, você concorda em compartilhar seus dados com a loja.</p>
      </>}
      {!demo&&<section className="bx-ad-safety"><h2><ShieldCheck aria-hidden="true"/>Negocie com segurança</h2><ul><li>Confira os dados do anunciante e as condições da oferta.</li><li>Evite pagamentos antecipados sem verificar a negociação.</li></ul></section>}
     </section>
    </aside>
    <div className="bx-ad-body">
     <section className="bx-ad-card"><h2>Descrição</h2><div className="bx-ad-description"><ListingDescription value={listing.description}/></div></section>
     {!demo&&publicProfile&&hasPublicContacts(publicProfile)&&<section className="bx-ad-card bx-public-contact-card" aria-label="Dados de contato"><h2>Dados de contato</h2><PublicContactDirectLinks profile={publicProfile}/></section>}
     {attributes.length>0&&<section className="bx-ad-card"><h2>Detalhes</h2><dl className="bx-ad-specs">{attributes.map(([key,value],index)=><div key={key+index}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></section>}
     {!demo&&listingLocation&&<section className="bx-ad-card"><h2>Localização</h2><p className="bx-ad-location"><MapPin aria-hidden="true"/>{listingLocation}</p><a className="bx-store-map-link" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(listingLocation)} target="_blank" rel="noopener noreferrer">Ver no mapa</a></section>}

    </div>
   </div>
   {!demo&&<ReviewsSection kind="listing" targetId={listingId} targetTitle={listing.title}/>}
   <div className="bx-home bx-ad-more bx-store-more">
    {relatedCards}
    {!demo&&promotions}
    <LatestNews limit={12} deferUntilNear/>
    <StoreFooterBanner/>
   </div>
  </div>
  <PortalFooter/>
 </main>;
}
export default StoreListingView;
