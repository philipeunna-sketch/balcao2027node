"use client";
import ReviewsSection from "../../reviews-section";
import {recordVideoClick} from "../../video-click-client";
import {PublicContactLinks} from "../../public-profile-links";
import {hasPublicContacts,publicAvatarFallback,type PublicProfile} from "../../../lib/public-profile";
import BannerSlot from "../../banner-slot";
import VideoContactLinks from "./video-contact-links";
/* eslint-disable @next/next/no-html-link-for-pages */

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Bath,
  BedDouble,
  CalendarDays,
  Car,
  Check,
  ChevronRight,
  Clock,
  Fuel,
  Gauge,
  Heart,
  MapPin,
  MessageCircle,
  Phone,
  Ruler,
  Send,
  Settings2,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
} from "lucide-react";
import { categoryPath, listingPath } from "../../../lib/listing-url";
import {
  LatestNews,
  PortalFooter,
  PortalHeader,
  type PortalListing,
  useImportedListings,
} from "../../shared";
import { ListingCard, ListingRail } from "../../home-sections";
import { ListingDescription } from "../../listing-description";
import { ListingGallery } from "./listing-gallery";
import { ListingShare } from "./listing-share";
import { AdvertiserIdentity, type AdvertiserVerification } from "./advertiser-identity";
import {publicListingLocality,type AdvertiserCardData} from "../../../lib/advertiser-card";
import {useNearViewport} from "../../use-near-viewport";
import PlacementDeals from "../../placement-deals";
import type {Deal} from "../../../lib/deals";
import "./advertiser-identity.css";
import "./photo-detail.css";

const attributeLabels: Record<string, string> = { propertyType: "Tipo do imóvel", bedrooms: "Quartos", suites: "Suítes", bathrooms: "Banheiros", parkingSpaces: "Vagas", area: "Área útil (m²)", totalArea: "Área total (m²)", builtArea: "Área construída (m²)", condition: "Condição", vehicleType: "Tipo", brand: "Marca", model: "Modelo", version: "Versão", year: "Ano de fabricação", modelYear: "Ano modelo", doors: "Portas", plateEnding: "Final da placa", color: "Cor", transmission: "Câmbio", fuel: "Combustível", mileage: "Quilometragem", durationLabel: "Duração" };

type VideoPlayer = { kind: "embed" | "file"; src: string };
function resolveVideoPlayer(value?: string): VideoPlayer | null {
  if (!value) return null;
  if (/^\/(?!\/).+\.(mp4|webm)(?:\?.*)?$/i.test(value)) return { kind: "file", src: value };
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtu.be" || host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      const id = host === "youtu.be" ? url.pathname.split("/").filter(Boolean)[0] : url.searchParams.get("v") || url.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1];
      return id && /^[\w-]{6,20}$/.test(id) ? { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0` } : null;
    }
    if (host.endsWith("vimeo.com")) {
      const id = url.pathname.match(/\/(\d+)/)?.[1];
      return id ? { kind: "embed", src: `https://player.vimeo.com/video/${id}` } : null;
    }
    return /\.(mp4|webm)$/i.test(url.pathname) ? { kind: "file", src: url.toString() } : null;
  } catch { return null; }
}

type KeyFact = { icon: ReactNode; label: string; value: string };
function keyFactsFor(item: PortalListing): KeyFact[] {
  const attr = item.attributes || {};
  const text = (value: unknown) => (value === undefined || value === null || value === "" ? "" : String(value));
  const candidates: (KeyFact | null)[] = item.vehicle || attr.mileage || attr.transmission
    ? [
        text(item.vehicle?.year || attr.modelYear || attr.year) ? { icon: <CalendarDays aria-hidden="true" />, label: "Ano", value: text(item.vehicle?.year || attr.modelYear || attr.year) } : null,
        text(attr.mileage) ? { icon: <Gauge aria-hidden="true" />, label: "Quilometragem", value: /km/i.test(text(attr.mileage)) ? text(attr.mileage) : `${Number(attr.mileage).toLocaleString("pt-BR")} km` } : null,
        text(item.vehicle?.transmission || attr.transmission) ? { icon: <Settings2 aria-hidden="true" />, label: "Câmbio", value: text(item.vehicle?.transmission || attr.transmission) } : null,
        text(item.vehicle?.fuel || attr.fuel) ? { icon: <Fuel aria-hidden="true" />, label: "Combustível", value: text(item.vehicle?.fuel || attr.fuel) } : null,
      ]
    : [
        text(attr.area || attr.builtArea || attr.totalArea) ? { icon: <Ruler aria-hidden="true" />, label: "Área", value: `${text(attr.area || attr.builtArea || attr.totalArea)} m²` } : null,
        text(attr.bedrooms) ? { icon: <BedDouble aria-hidden="true" />, label: "Quartos", value: text(attr.bedrooms) } : null,
        text(attr.bathrooms) ? { icon: <Bath aria-hidden="true" />, label: "Banheiros", value: text(attr.bathrooms) } : null,
        text(attr.parkingSpaces) ? { icon: <Car aria-hidden="true" />, label: "Vagas", value: text(attr.parkingSpaces) } : null,
      ];
  return candidates.filter((fact): fact is KeyFact => Boolean(fact));
}

function DetailLoading() {
  return (
    <>
      <PortalHeader hideTopBanner />
      <div className="bx-container bx-ad bx-ad--loading" aria-busy="true" aria-label="Carregando anúncio">
        <div className="bx-skeleton" style={{ width: "40%", height: 16 }} />
        <div className="bx-ad-layout">
          <div className="bx-ad-head"><div className="bx-skeleton" style={{ aspectRatio: "16 / 10" }} /><div className="bx-skeleton" style={{ width: "70%", height: 36 }} /></div>
          <div className="bx-ad-side"><div className="bx-skeleton" style={{ height: 320 }} /></div>
        </div>
      </div>
      <PortalFooter />
    </>
  );
}

function readFavorites() {
  if (typeof window === "undefined") return [] as string[];
  try { return JSON.parse(localStorage.getItem("balcao-favorites") || "[]") as string[]; }
  catch { return [] as string[]; }
}

export function RelatedCards({ item, video = false, candidates }: { item: Pick<PortalListing, "id" | "category" | "subcategory">; video?: boolean;candidates?:PortalListing[] }) {
  const { items:bootstrapped } = useImportedListings(false,candidates===undefined);
  const items=candidates??bootstrapped;
  const [favorites, setFavorites] = useState<string[]>(readFavorites);
  const related = useMemo(() => {
    const seed = [...item.id].reduce((total, character) => total + character.charCodeAt(0), 0);
    return items
      .filter((entry) => entry.id !== item.id && (!video || entry.category === item.category))
      .map((entry, index) => ({
        entry,
        relevance: (entry.category === item.category ? 4 : 0) + (entry.subcategory && entry.subcategory === item.subcategory ? 3 : 0),
        sort: ((index + 1) * 9301 + seed * 49297) % 233280,
      }))
      .sort((a, b) => b.relevance - a.relevance || a.sort - b.sort)
      .map(({ entry }) => entry)
      .slice(0, video?12:10);
  }, [item, items, video]);
  const toggleFavorite = (id: string) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((entry) => entry !== id) : [id, ...current];
      try { localStorage.setItem("balcao-favorites", JSON.stringify(next)); } catch { /* Storage unavailable. */ }
      return next;
    });
  };
  if(video)return related.length?<section className="bx-section bx-video-related" aria-label="Anúncios da mesma categoria"><div className="bx-grid bx-video-related-grid">{related.slice(0,12).map(entry=><ListingCard key={entry.id} item={entry} favorite={favorites.includes(entry.id)} onToggleFavorite={toggleFavorite} hideLocation/>)}</div></section>:null;
  return (
    <ListingRail
      title="Anúncios semelhantes"
      description={`Mais opções em ${item.category}`}
      href={categoryPath(item.category)}
      items={related}
      favorites={favorites}
      onToggleFavorite={toggleFavorite}
    />
  );
}

function DeferredDetailBanner({placement,mobilePlacement,className=""}:{placement:string;mobilePlacement:string;className?:string}){
 const {ref,near}=useNearViewport<HTMLDivElement>(true,450);
 return <div ref={ref} className="bx-detail-deferred-banner">{near?<BannerSlot placement={placement} mobilePlacement={mobilePlacement} className={className}/>:null}</div>;
}
function DeferredLocationMap({latitude,longitude,location}:{latitude:number;longitude:number;location:string}){
 const {ref,near}=useNearViewport<HTMLDivElement>(true,350);
 return <div ref={ref}>{near?<iframe className="bx-ad-map" title={`Mapa do anúncio em ${location}`} src={`/api/maps/embed?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}&label=${encodeURIComponent(location)}`} loading="lazy" referrerPolicy="same-origin" allowFullScreen />:<div className="bx-photo-map-placeholder" role="status">O mapa será carregado nesta seção.</div>}</div>;
}
function DeferredPhotoMore({item,publicSlug}:{item:PortalListing;publicSlug:string}){
 const {ref,near}=useNearViewport<HTMLDivElement>(true,500);
 const [data,setData]=useState<{related:PortalListing[];promotions:Deal[]}|null>(null);
 const [failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!near)return;
  const controller=new AbortController();setFailed(false);
  void fetch("/api/listing-detail-related?slug="+encodeURIComponent(publicSlug),{cache:"no-store",credentials:"omit",signal:controller.signal})
   .then(async response=>{if(!response.ok)throw new Error();const result=await response.json();if(!controller.signal.aborted)setData({related:Array.isArray(result.related)?result.related:[],promotions:Array.isArray(result.promotions)?result.promotions:[]});})
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return()=>controller.abort();
 },[near,publicSlug,retry]);
 return <div ref={ref} className="bx-photo-related-deferred">
  {data?<><RelatedCards item={item} candidates={data.related}/>{data.promotions.length?<PlacementDeals deals={data.promotions} placement="detail"/>:null}</>:
   <section aria-label="Anúncios semelhantes" className="bx-section bx-photo-related-placeholder">
    <div className="section-heading"><h2>Anúncios semelhantes</h2><a href={categoryPath(item.category)}>Ver categoria ›</a></div>
    {failed?<p role="status">Não foi possível carregar as sugestões. <button type="button" onClick={()=>setRetry(value=>value+1)}>Tentar novamente</button></p>:
     <div className="bx-photo-related-skeleton" aria-hidden="true">{Array.from({length:6},(_,i)=><span key={i}/>)}</div>}
    <a className="bx-photo-related-offer-link" href="/promocoes">Ver ofertas e promoções ›</a>
   </section>}
 </div>;
}

export default function ListingDetailsClient({ slug, publicSlug, videoItem, relatedCards,promotions,deferRelated=false }: { slug: string; publicSlug: string; videoItem?: PortalListing; relatedCards?: ReactNode;promotions?:ReactNode;deferRelated?:boolean }) {
  const { items, loading } = useImportedListings();
  const item = items.find((entry) => entry.id === slug) || videoItem;
  const videoPlayer=resolveVideoPlayer(item?.videoUrl);
  const {ref:sidebarRef,near:sidebarNear}=useNearViewport<HTMLElement>(!videoPlayer,350);
  const [contactPhone, setContactPhone] = useState("Ver telefone");
  const [phoneRevealed, setPhoneRevealed] = useState(false);
  const [whatsappUsed, setWhatsappUsed] = useState(false);
  const [isListingOwner, setIsListingOwner] = useState(false);
  const [contactBusy, setContactBusy] = useState<"phone" | "whatsapp" | "chat" | null>(null);
  const [contactStatus, setContactStatus] = useState("");
  const [proposalBusy, setProposalBusy] = useState(false);
  const [proposalStatus, setProposalStatus] = useState("");
  const [proposalSent, setProposalSent] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(readFavorites);

  const photos = useMemo(() => {
    if (!item) return [];
    const source = item.images?.length ? [item.image, ...item.images] : [item.image];
    return [...new Set(source.filter(Boolean))];
  }, [item]);

  useEffect(() => {
    if (!item || item.status === "demo" || item.status === "video-static") return;
    fetch(`/api/listings/${encodeURIComponent(item.id)}/contact`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "view" }) }).catch(() => undefined);
    try {
      const current = JSON.parse(localStorage.getItem("balcao-view-history") || "[]") as string[];
      localStorage.setItem("balcao-view-history", JSON.stringify([item.id, ...current.filter((id) => id !== item.id)].slice(0, 30)));
    } catch {
      localStorage.setItem("balcao-view-history", JSON.stringify([item.id]));
    }
  }, [item?.id,item?.status]);

  useEffect(() => {
    if (!sidebarNear || !item || item.status === "demo" || item.status === "video-static") return;
    const controller=new AbortController();
    fetch(`/api/listings/${encodeURIComponent(item.id)}/contact`, { cache: "no-store",signal:controller.signal })
      .then(async (response) => ({ response, payload: await response.json().catch(() => ({})) as { maskedPhone?: string; whatsappUsed?: boolean; isOwner?: boolean } }))
      .then(({ response, payload }) => {
        if (!response.ok||controller.signal.aborted) return;
        if (payload.maskedPhone) setContactPhone(payload.maskedPhone);
        setWhatsappUsed(payload.whatsappUsed === true);
        setIsListingOwner(payload.isOwner === true);
      })
      .catch(() => undefined);
    return()=>controller.abort();
  }, [item?.id,item?.status,sidebarNear]);

  const [publicProfile,setPublicProfile]=useState<PublicProfile|null>(null);
  const [advertiserProfileSlug,setAdvertiserProfileSlug]=useState("");
  const [advertiserVerification,setAdvertiserVerification]=useState<AdvertiserVerification|null>(null);
  const [advertiserCard,setAdvertiserCard]=useState<AdvertiserCardData|null>(null);
  const [profileReady,setProfileReady]=useState(false);
  useEffect(()=>{
    if(!sidebarNear)return;
    let active=true, request=0;
    setProfileReady(false);setPublicProfile(null);setAdvertiserProfileSlug("");setAdvertiserVerification(null);setAdvertiserCard(null);
    const read=async()=>{
      const current=++request;
      try {
        const response=await fetch('/api/listing-profile?listingId='+encodeURIComponent(slug),{cache:'no-store'});
        const data=response.ok ? await response.json() as {profile?:PublicProfile|null;advertiserSlug?:string;verification?:AdvertiserVerification;advertiserCard?:AdvertiserCardData|null} : null;
        if(!active||current!==request)return;
        setAdvertiserVerification(data?.verification||null);setAdvertiserCard(data?.advertiserCard||null);
        if(data){setPublicProfile(data.profile||null);setAdvertiserProfileSlug(data.advertiserSlug||"");setProfileReady(true);}
      }catch{if(active&&current===request)setAdvertiserVerification(null);}
    };
    void read();window.addEventListener('focus',read);
    return()=>{active=false;window.removeEventListener('focus',read);};
  },[slug,sidebarNear]);
  if (!item && loading) return <DetailLoading />;
  if (!item) {
    return (
      <main>
        <PortalHeader hideTopBanner />
        <div className="bx-container bx-ad">
          <div className="bx-empty" role="status">
            <h2>Anúncio não encontrado</h2>
            <p>Este anúncio pode ter sido vendido ou removido pelo anunciante.</p>
            <a className="bx-btn bx-btn-primary" href="/anuncios">Ver outros anúncios</a>
          </div>
        </div>
        <PortalFooter />
      </main>
    );
  }

  const staticVideo = item.status === "video-static";
  const favorite = favorites.includes(item.id);
  const details = item.property
    ? [
        ["Negociação", item.property.transaction],
        ["Tipo do imóvel", item.property.type],
        ["Cidade", item.property.city],
        ["Estado", item.property.state],
        ["Bairro", item.property.neighborhood],
        ["Categoria", item.subcategory || item.category],
      ]
    : item.vehicle
      ? [
          ["Marca", item.vehicle.brand],
          ["Modelo", item.vehicle.model],
          ["Ano", item.vehicle.year ? String(item.vehicle.year) : undefined],
          ["Câmbio", item.vehicle.transmission],
          ["Combustível", item.vehicle.fuel],
          ["Categoria", item.subcategory || item.category],
        ]
      : [
          ["Categoria", item.category],
          ["Subcategoria", item.subcategory],
          ["Localização", item.location],
        ];
  const attributeDetails = Object.entries(item.attributes || {}).flatMap(([key, value]) => attributeLabels[key] && value !== "" ? [[attributeLabels[key], key === "mileage" && /^\d+$/.test(String(value)) ? `${Number(value).toLocaleString("pt-BR")} km` : String(value)]] : []);
  const seenLabels = new Set<string>();
  const allDetails = [...details, ...attributeDetails].filter(([label, value]) => {
    if (!value || !label || seenLabels.has(label)) return false;
    seenLabels.add(label);
    return true;
  }) as [string, string][];
  const tags = [...new Set([
    item.category,
    item.subcategory,
    item.property?.transaction,
    item.property?.type,
    item.property?.city,
    item.property?.state,
  ].filter((value): value is string => Boolean(value)))];
  const keyFacts = keyFactsFor(item);
  const superFeatured = /super|ultra/i.test(`${item.publicationType || ""} ${item.featuredPlan || ""}`);
  const legacySellerDisplayName = /importa[cç][aã]o de an[uú]ncios?|balc[aã]o an[uú]ncios balc[aã]o/i.test(item.sellerName || "")
    ? "Anúncios Balcão"
    : item.sellerName || "Anunciante Balcão";
  const sellerDisplayName=!profileReady ? "Anunciante" : publicProfile ? publicProfile.name||"Anunciante" : legacySellerDisplayName;
  const sellerAvatar=profileReady ? publicProfile ? (publicProfile.visible.avatar ? publicProfile.avatar : "") : publicAvatarFallback(item.sellerAvatar) : "";

  const address = item.property?.address || item.location;
  const locality=publicListingLocality(item.location,{city:item.property?.city||item.attributes?.city,state:item.property?.state||item.attributes?.state,neighborhood:item.property?.neighborhood||item.attributes?.neighborhood});
  const priceText = staticVideo ? "Vídeo patrocinado" : item.price > 0 ? item.priceLabel : "Valor a combinar";

  const toggleFavorite = (id: string) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((entry) => entry !== id) : [id, ...current];
      try { localStorage.setItem("balcao-favorites", JSON.stringify(next)); } catch { /* Storage unavailable. */ }
      return next;
    });
  };
  const revealPhone = async () => {
    if (phoneRevealed || contactBusy) return;
    setContactBusy("phone"); setContactStatus("");
    const response = await fetch(`/api/listings/${encodeURIComponent(item.id)}/contact`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "phone" }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) as { phone?: string; error?: string } : {};
    if (response?.ok && payload.phone) { setContactPhone(payload.phone); setPhoneRevealed(true); }
    else setContactStatus(payload.error || "Não foi possível exibir o telefone.");
    setContactBusy(null);
  };
  const openWhatsApp = async () => {
    if (whatsappUsed || contactBusy) return;
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    setContactBusy("whatsapp"); setContactStatus("");
    const response = await fetch(`/api/listings/${encodeURIComponent(item.id)}/contact`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "whatsapp" }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) as { url?: string; error?: string; alreadyUsed?: boolean } : {};
    if (response?.ok && payload.url) {
      setWhatsappUsed(true);
      if (popup) popup.location.href = payload.url; else window.location.assign(payload.url);
    } else {
      popup?.close();
      if (payload.alreadyUsed) setWhatsappUsed(true);
      setContactStatus(payload.error || "Não foi possível abrir o WhatsApp.");
    }
    setContactBusy(null);
  };
  const startChat = async () => {
    if (contactBusy) return;
    setContactBusy("chat"); setContactStatus("");
    const response = await fetch("/api/chat/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listingId: item.id }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) as { conversationId?: string; error?: string } : {};
    if (response?.status === 401) {
      window.location.assign(`/entrar?returnTo=${encodeURIComponent(listingPath(publicSlug))}`);
      return;
    }
    if (response?.ok && payload.conversationId) {
      fetch(`/api/listings/${encodeURIComponent(item.id)}/contact`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "chat" }) }).catch(() => undefined);
      window.location.assign(`/minha-conta/mensagens?conversation=${encodeURIComponent(payload.conversationId)}`);
      return;
    }
    setContactStatus(payload.error || "Não foi possível iniciar o chat."); setContactBusy(null);
  };
  const submitProposal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (proposalBusy || proposalSent) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setProposalBusy(true); setProposalStatus("");
    const response = await fetch(`/api/listings/${encodeURIComponent(item.id)}/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "proposal", name: values.get("name"), email: values.get("email"), phone: values.get("phone"), message: values.get("message") }),
    }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) as { error?: string; emailSent?: boolean } : {};
    if (response?.ok) {
      setProposalSent(true);
      setProposalStatus(payload.emailSent === false ? "Proposta registrada. O envio por e-mail está temporariamente indisponível." : "Proposta enviada ao anunciante com sucesso.");
      form.reset();
    } else setProposalStatus(payload.error || "Não foi possível enviar a proposta agora.");
    setProposalBusy(false);
  };

  const videoContent=videoPlayer ? <div className="bx-ad-video">
              <div className="bx-ad-video-player">
                {videoPlayer.kind === "embed" ? <iframe src={videoPlayer.src} title={`Vídeo: ${item.title}`} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /> : <video controls playsInline preload="metadata" poster={item.image} onPlay={()=>recordVideoClick(item.id,"play")}><source src={videoPlayer.src} type={/\.webm(?:[?#]|$)/i.test(videoPlayer.src)?"video/webm":"video/mp4"} />Seu navegador não oferece suporte à reprodução deste vídeo.</video>}
              </div>
              <div className="bx-ad-video-meta"><span>Vídeo anúncio · Itatiaia - Anunciou, Vendeu!{typeof item.attributes?.durationLabel === "string" ? ` · ${item.attributes.durationLabel}` : ""}</span>{item.videoUrl ? <a href={item.videoUrl} target="_blank" rel="noopener noreferrer" onClick={()=>recordVideoClick(item.id,"open-video")} onAuxClick={event=>{if(event.button===1)recordVideoClick(item.id,"open-video")}}>Abrir vídeo</a> : null}</div>
            </div> : null;
  const contactCard=<section className="bx-ad-card bx-ad-contact">
              {(!videoPlayer||item.price>0||staticVideo)?<div className="bx-ad-price">
                <small>{staticVideo ? "Conteúdo" : "Preço"}</small>
                <strong className={item.price > 0 || staticVideo ? "" : "is-muted"}>{priceText}</strong>
                {item.negotiationType && !staticVideo ? <span>{item.negotiationType}</span> : null}
              </div>:null}

              {staticVideo ? <div className="bx-ad-video-cta">
                <p>Conteúdo patrocinado da série Itatiaia - Anunciou, Vendeu!</p>
                <a className="bx-btn bx-btn-primary" href="/#itatiaia-anunciou-vendeu">Ver outros vídeos</a>
              </div> : <div className="bx-ad-cta">
                <button className="bx-btn bx-btn-primary" type="button" onClick={startChat} disabled={isListingOwner || contactBusy === "chat"}>
                  <MessageCircle aria-hidden="true" />{contactBusy === "chat" ? "Abrindo chat…" : isListingOwner ? "Este é seu anúncio" : "Conversar pelo chat"}
                </button>
              </div>}
              <ListingShare slug={publicSlug} title={item.title} />
            </section>;
  const sellerCard=<section className="bx-ad-card bx-ad-contact bx-ad-seller-card">
              <AdvertiserIdentity name={sellerDisplayName} avatar={sellerAvatar}
                slug={!staticVideo ? advertiserProfileSlug : ""}
                verification={!staticVideo && profileReady ? advertiserVerification : null}
                account={!staticVideo&&profileReady?advertiserCard:null}
                locality={locality}
                description={publicProfile?.description} />
              {!staticVideo&&<>
                <div className="bx-ad-cta">
                  {(profileReady&&(!publicProfile||publicProfile.whatsapp)) ? <button className="bx-btn bx-btn-whatsapp" type="button" onClick={openWhatsApp} disabled={isListingOwner || whatsappUsed || contactBusy === "whatsapp"}>
                    <MessageCircle aria-hidden="true" />{contactBusy === "whatsapp" ? "Abrindo WhatsApp…" : isListingOwner ? "Seu anúncio" : whatsappUsed ? "Contato já iniciado" : "Chamar no WhatsApp"}
                  </button> : null}
                  {(profileReady&&(!publicProfile||publicProfile.phone)) ? <button className="bx-btn bx-btn-ghost" type="button" onClick={revealPhone} disabled={contactBusy === "phone"}>
                    <Phone aria-hidden="true" />{contactBusy === "phone" ? "Carregando…" : contactPhone}
                  </button> : null}
                </div>
                {contactStatus ? <p className="bx-ad-status" role="status">{contactStatus}</p> : null}
                <p className="bx-ad-consent">Ao entrar em contato, você concorda em compartilhar seus dados com o anunciante.</p>
              </>}
            </section>;
  const publicContactCard=profileReady && publicProfile && hasPublicContacts(publicProfile) ? <section className="bx-ad-card bx-public-contact-card" aria-labelledby="bx-public-contact-heading">
              <h2 id="bx-public-contact-heading">Dados de contato</h2>
              <PublicContactLinks profile={publicProfile} onPhone={revealPhone} phoneText={contactPhone} phoneRevealed={phoneRevealed} onWhatsApp={openWhatsApp} whatsappDisabled={isListingOwner||whatsappUsed} contactBusy={!!contactBusy}/>
              {contactStatus ? <p className="bx-ad-status" role="status">{contactStatus}</p> : null}
            </section> : null;
  const proposalCard=!staticVideo ? <section className="bx-ad-card bx-ad-proposal">
              <div>
                <h2>Envie uma proposta</h2>
                <p>Sua proposta será encaminhada ao e-mail cadastrado pelo anunciante.</p>
              </div>
              <form onSubmit={submitProposal}>
                <label>Nome<input name="name" type="text" autoComplete="name" placeholder="Seu nome" minLength={2} maxLength={120} required /></label>
                <label>E-mail<input name="email" type="email" autoComplete="email" placeholder="voce@email.com" maxLength={180} required /></label>
                <label>Telefone<input name="phone" type="tel" autoComplete="tel" placeholder="(31) 90000-0000" maxLength={30} /></label>
                <label className="bx-ad-proposal-full">Proposta<textarea name="message" placeholder="Olá! Tenho interesse no anúncio. Minha proposta é…" minLength={10} maxLength={3000} required /></label>
                <div className="bx-ad-proposal-full bx-ad-proposal-foot">
                  {proposalStatus ? <p className={proposalSent ? "bx-ad-status is-success" : "bx-ad-status"} role="status">{proposalStatus}</p> : <span />}
                  <button className="bx-btn bx-btn-dark" type="submit" disabled={proposalBusy || proposalSent}>{proposalBusy ? "Enviando…" : proposalSent ? "Proposta enviada" : "Enviar proposta"}</button>
                </div>
              </form>
            </section> : null;
  const safetyCard=<section className="bx-ad-safety" aria-labelledby="bx-ad-safety-title">
              <h2 id="bx-ad-safety-title"><ShieldCheck aria-hidden="true" />Negocie com segurança</h2>
              <ul>
                <li>Desconfie de preços muito abaixo do mercado.</li>
                <li>Nunca faça pagamentos antecipados.</li>
                <li>Confira o produto e a documentação.</li>
                <li>Prefira negociar com usuários verificados.</li>
              </ul>
            </section>;
  const descriptionCard=<section className="bx-ad-card">
              <h2>Descrição</h2>
              <div className="bx-ad-description"><ListingDescription value={item.description} /></div>
            </section>;

  return (
    <main>
      <PortalHeader hideTopBanner={Boolean(videoPlayer)} topPlacement={{ desktop: "DETALHE_TOPO_DESKTOP", mobile: "DETALHE_TOPO_MOBILE" }} />
      <div className={`bx-container bx-ad${videoPlayer?" bx-ad--video":" bx-ad--photo"}`}>

        <div className="bx-ad-topline">
          <nav className="bx-crumbs" aria-label="Navegação estrutural">
            <ol>
              <li><a href="/">Início</a></li>
              <li><ChevronRight aria-hidden="true" /><a href="/anuncios">Classificados</a></li>
              <li><ChevronRight aria-hidden="true" /><a href={categoryPath(item.category)}>{item.category}</a></li>
              <li aria-current="page"><ChevronRight aria-hidden="true" /><span>{item.title}</span></li>
            </ol>
          </nav>
          <div className="bx-ad-actions">
            <button className="bx-btn bx-btn-ghost bx-btn-sm" type="button" onClick={() => toggleFavorite(item.id)} aria-pressed={favorite}>
              <Heart aria-hidden="true" className={favorite ? "is-filled" : ""} />{favorite ? "Salvo" : "Salvar"}
            </button>
            <a className="bx-btn bx-btn-ghost bx-btn-sm" href="#compartilhar"><Share2 aria-hidden="true" />Compartilhar</a>
          </div>
        </div>

        {videoPlayer ? <>
          <div className="bx-ad-video-hero">{videoContent}</div>
          <div className="bx-ad-video-columns">
            <section className="bx-ad-video-info" aria-label="Título e descrição do anúncio">
              <header className="bx-ad-title"><h1>{item.title}</h1></header>
              {descriptionCard}
              <VideoContactLinks attributes={item.attributes} listingId={item.id}/>
              <div className="bx-ad-video-details" aria-label="Dados da publicação">
                <a href={categoryPath(item.category)}>{item.subcategory || item.category}</a>
                {address?<span><MapPin aria-hidden="true"/>{address}</span>:null}
                {item.age?<span><Clock aria-hidden="true"/>Publicado {/^h[áa]/i.test(item.age)?item.age:`em ${item.age}`}</span>:null}
              </div>
            </section>
            <aside ref={sidebarRef} className="bx-ad-video-sidebar" aria-label="Contato com o anunciante e segurança">
              {contactCard}
              {sellerCard}
              {publicContactCard}
              {safetyCard}
            </aside>
          </div>
          {!staticVideo&&<div className="bx-ad-video-proposal-row">{proposalCard}</div>}
          <BannerSlot placement="DETALHE_TOPO_DESKTOP" mobilePlacement="DETALHE_TOPO_MOBILE" className="bx-ad-video-description-banner"/>
        </> : <>
        <div className="bx-ad-layout">
          <section className="bx-ad-head" aria-label="Resumo do anúncio">
            <ListingGallery title={item.title} photos={photos} />

            <header className="bx-ad-title">
              <div className="bx-ad-badges">
                {superFeatured ? <span className="bx-badge bx-badge--super"><Sparkles aria-hidden="true" />Super destaque</span>
                  : item.featured ? <span className="bx-badge bx-badge--featured"><Star aria-hidden="true" />Anúncio destacado</span> : null}
                {item.storeListing ? <span className="bx-badge bx-badge--neutral"><Store aria-hidden="true" />Loja</span> : null}
                <a className="bx-badge bx-badge--neutral" href={categoryPath(item.category)}>{item.subcategory || item.category}</a>
              </div>
              <h1>{item.title}</h1>
              <p className="bx-ad-meta">
                <span><MapPin aria-hidden="true" />{address}</span>
                {item.age ? <span><Clock aria-hidden="true" />Publicado {/^h[áa]/i.test(item.age) ? item.age : `em ${item.age}`}</span> : null}
              </p>
            </header>

            {keyFacts.length ? <dl className="bx-ad-facts">
              {keyFacts.map((fact) => (
                <div key={fact.label}>
                  <span aria-hidden="true">{fact.icon}</span>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl> : null}
          </section>

          <aside ref={sidebarRef} className="bx-ad-side" aria-label="Contato com o anunciante e segurança">
            <div className="bx-photo-sidebar-stack">{contactCard}{sellerCard}{safetyCard}</div>
          </aside>

          <div className="bx-ad-body">
            {descriptionCard}

            {publicContactCard}

            {allDetails.length ? <section className="bx-ad-card">
              <h2>Detalhes</h2>
              <dl className="bx-ad-specs">
                {allDetails.map(([label, value]) => <div key={`${label}-${value}`}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
            </section> : null}

            {item.features?.length ? <section className="bx-ad-card">
              <h2>Opcionais e diferenciais</h2>
              <ul className="bx-ad-features">{item.features.map((feature) => <li key={feature}><Check aria-hidden="true" />{feature}</li>)}</ul>
            </section> : null}

            <section className="bx-ad-card">
              <h2>Localização</h2>
              <p className="bx-ad-location"><MapPin aria-hidden="true" />{address}</p>
              {typeof item.latitude === "number" && typeof item.longitude === "number"
                ? <DeferredLocationMap latitude={item.latitude} longitude={item.longitude} location={item.location}/>
                : <p className="bx-ad-note">A localização exata é informada pelo anunciante durante a negociação.</p>}
            </section>

            {tags.length ? <nav className="bx-ad-tags" aria-label="Buscas relacionadas">
              {tags.map((tag) => <a key={tag} href={`/anuncios?busca=${encodeURIComponent(tag)}`}>{tag}</a>)}
            </nav> : null}
          </div>
        </div>
        {!staticVideo&&<div className="bx-ad-photo-proposal-row">{proposalCard}</div>}
        </>}

        {item.status!=="demo"?<ReviewsSection kind="listing" targetId={item.id} targetTitle={item.title}/>:null}
        {videoPlayer?<BannerSlot placement="DETALHE_LATERAL_DESKTOP" mobilePlacement="DETALHE_LATERAL_MOBILE" className="bx-ad-video-full-banner" />:<DeferredDetailBanner placement="DETALHE_LATERAL_DESKTOP" mobilePlacement="DETALHE_LATERAL_MOBILE"/>}
        <div className={`bx-home bx-ad-more${videoPlayer?" bx-ad-video-more":""}`}>
          {deferRelated&&!videoPlayer?<DeferredPhotoMore item={item} publicSlug={publicSlug}/>:relatedCards}
          {videoPlayer?<BannerSlot placement="DETALHE_RECOMENDADOS_DESKTOP" mobilePlacement="DETALHE_RECOMENDADOS_MOBILE" className="bx-ad-video-related-banner"/>:null}
          {deferRelated&&!videoPlayer?null:promotions}
          <LatestNews limit={videoPlayer?12:10} deferUntilNear />
          {videoPlayer?<BannerSlot placement="DETALHE_RODAPE_DESKTOP" mobilePlacement="DETALHE_RODAPE_MOBILE" />:<DeferredDetailBanner placement="DETALHE_RODAPE_DESKTOP" mobilePlacement="DETALHE_RODAPE_MOBILE"/>}
        </div>
      </div>
      <PortalFooter />
    </main>
  );
}
