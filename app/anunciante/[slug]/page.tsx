import {readPublicProfile} from "../../../db/public-profiles";
import {AdvertiserContactLinks} from "../../public-profile-links";
import AdvertiserOwnerEditLink from "./advertiser-owner-edit-link";
/* eslint-disable @next/next/no-img-element */
import { notFound, permanentRedirect } from "next/navigation";
import { getAdvertiserBySlug } from "../../../db/advertisers";
import { listUserListings } from "../../../db/listings";
import { listDealsForAdvertiser } from "../../../db/deals";
import DealOffer from "../../achadinhos/deal-offer";
import { getVirtualStoreByUser,getVirtualStoreById,listStoreListings } from "../../../db/stores";
import { OptimizedImage, PortalFooter, PortalHeader } from "../../shared";
import AdvertiserChatButton from "./advertiser-chat-button";
import { LISTING_IMAGE_PLACEHOLDER, listingCoverImage, normalizeListingImages } from "../../../lib/listing-images";
import { DEFAULT_AVATAR,isSelectableAvatar } from "../../../lib/avatar-defaults";
import ListingDetailLink from "../../listing-detail-link";
import { listingPath,storeListingPath,storeItemSlug } from "../../../lib/listing-url";

export const dynamic = "force-dynamic";

export default async function AdvertiserPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const advertiser = await getAdvertiserBySlug(slug); if (!advertiser) notFound(); if(advertiser.slug!==slug)permanentRedirect("/anunciante/"+advertiser.slug);
  const profile=await readPublicProfile(advertiser.id,true);

  const displayName=advertiser.name;
  const now=new Date().toISOString(),owned=await getVirtualStoreByUser(advertiser.id);
  const store=owned?await getVirtualStoreById(owned.id):null;
  const [personal,products,offers]=await Promise.all([listUserListings(advertiser.id),store?listStoreListings(store.id):[],listDealsForAdvertiser(advertiser.id).catch(()=>[])]);
  const listings=[...personal.filter(item=>item.status==="active"&&(!item.expiresAt||item.expiresAt>now)),...products.map(item=>({...item,id:`store:${item.storeId}:${item.id}`,negotiable:item.priceCents===null}))].filter(item=>!!item.slug).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  return <main><PortalHeader /><section className="advertiser-profile-shell"><header className="advertiser-profile-card"><OptimizedImage src={advertiser.profileImageUrl||DEFAULT_AVATAR} fallbackSources={[DEFAULT_AVATAR]} alt={isSelectableAvatar(advertiser.profileImageUrl||DEFAULT_AVATAR)?"Avatar padrão ilustrativo":`Foto de ${displayName}`} width={105} height={105} style={{width:"100%",height:"auto",aspectRatio:"1",objectFit:"cover",borderRadius:"50%"}}/><div><small>Anunciante no Balcão desde {new Date(advertiser.createdAt).toLocaleDateString("pt-BR")}</small><h1>{displayName}</h1><AdvertiserContactLinks profile={profile}/><AdvertiserOwnerEditLink slug={advertiser.slug}/>{profile?.description&&<p>{profile.description}</p>}<p>{listings.length} anúncio(s) publicado(s){offers.length>0?` · ${offers.length} oferta(s) publicada(s)`:""}</p></div><nav aria-label="Conversar com anunciante"><AdvertiserChatButton listingId={listings.find(item=>!item.id.startsWith("store:"))?.id || ""} /></nav></header>{offers.length>0&&<section className="advertiser-deals"><div className="advertiser-listing-head"><div><span>Achadinhos Balcão</span><h2>Ofertas de {displayName}</h2></div><small>Mais recentes primeiro</small></div><div className="achadinhos-list">{offers.map(deal=><DealOffer key={deal.id} deal={deal}/>)}</div><p className="achadinhos-disclosure">Confirme preços e disponibilidade na loja ou no anúncio. Alguns links podem gerar comissão; exemplos demonstrativos não representam ofertas verificadas.</p></section>}{(listings.length>0||offers.length===0)&&<div className="advertiser-listing-head"><div><span>Publicações</span><h2>Anúncios de {displayName}</h2></div><small>Mais recentes primeiro</small></div>}{listings.length ? <div className="advertiser-listing-grid">{listings.map((item) => { let raw:unknown=[];try{raw=JSON.parse(item.imagesJson||"[]");}catch{}const images = normalizeListingImages(Array.isArray(raw)?raw:[]); const coverImage = listingCoverImage(item.coverImage, images) || LISTING_IMAGE_PLACEHOLDER; const value = item.negotiable || item.priceCents == null ? "Valor a combinar" : (item.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); return <article key={item.id}><ListingDetailLink href={store&&item.id.startsWith("store:")?storeListingPath(store.slug,storeItemSlug(item)):listingPath(item.slug || "")} listingId={item.id}><OptimizedImage src={coverImage} fallbackSources={images} alt="" width="400" height="282" loading="lazy" decoding="async" /><span>{item.category}</span><h3>{item.title}</h3><p>{item.address}</p><strong>{value}</strong></ListingDetailLink></article>; })}</div> : offers.length===0?<div className="empty-state"><h2>Nenhum anúncio publicado</h2><p>Este anunciante ainda não possui anúncios ativos.</p></div>:null}</section><PortalFooter /></main>;
}
