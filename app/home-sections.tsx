"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import type { ReactNode } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Clock,
  Heart,
  MapPin,
  Megaphone,
  Play,
  Search,
  Sparkles,
  Star,
  Store,
} from "lucide-react";
import { listingPath } from "../lib/listing-url";
import { categoryPath } from "../lib/listing-url";
import { InstantSearch, OptimizedImage, type PortalListing } from "./shared";
import ListingDetailLink from "./listing-detail-link";

const categoryTiles: Array<{ name: string; label: string; icon: string }> = [
  { name: "Imóveis", label: "Imóveis", icon: "imoveis" },
  { name: "Veículos", label: "Veículos", icon: "veiculos" },
  { name: "Celulares e Telefonia", label: "Celulares", icon: "celulares" },
  { name: "Informática", label: "Informática", icon: "informatica" },
  { name: "Eletrônicos, Áudio e Vídeo", label: "Eletrônicos", icon: "eletronicos" },
  { name: "Casa, Decoração e Utensílios", label: "Casa e decoração", icon: "casa-decoracao" },
  { name: "Empregos", label: "Empregos", icon: "empregos" },
  { name: "Serviços", label: "Serviços", icon: "servicos" },
  { name: "Moda e Beleza", label: "Moda e beleza", icon: "moda-beleza" },
  { name: "Esportes e Fitness", label: "Esportes", icon: "esportes" },
  { name: "Animais", label: "Animais", icon: "animais" },
  { name: "Comércio e Negócios", label: "Negócios", icon: "negocios" },
];

const heroSearches = ["Apartamento", "Chevrolet Onix", "iPhone", "Vagas de emprego", "Moto usada"];

export function HomeHero() {
  return (
    <section className="bx-hero" aria-labelledby="home-hero-title">
      <div className="bx-hero-media" aria-hidden="true">
        <img src="/images/hero-classificados.webp" alt="" width="1200" height="675" fetchPriority="high" decoding="async" />
      </div>
      <div className="bx-container bx-hero-inner">
        <span className="bx-hero-kicker"><i aria-hidden="true" />Classificados de Belo Horizonte e região</span>
        <h1 id="home-hero-title">Anunciou, <em>vendeu.</em></h1>
        <p>Imóveis, veículos, empregos e milhares de oportunidades perto de você. Encontre o que procura ou anuncie grátis em minutos.</p>
        <InstantSearch variant="hero" />
        <div className="bx-hero-chips">
          <span>Mais buscados:</span>
          {heroSearches.map((term) => (
            <a key={term} href={`/busca?busca=${encodeURIComponent(term)}`}>{term}</a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CategoryTiles() {
  return (
    <nav className="bx-container bx-cats-wrap" aria-label="Navegar por categoria">
      <div className="bx-cats">
        {categoryTiles.map(({ name, label, icon }) => (
          <a className="bx-cat-tile" key={name} href={categoryPath(name)}>
            <span><img src={`/category-icons/${icon}.webp`} alt="" width="48" height="48" loading="lazy" decoding="async" /></span>
            <strong>{label}</strong>
          </a>
        ))}
      </div>
    </nav>
  );
}

export function SectionHead({ title, description, href, linkLabel = "Ver todos" }: { title: string; description?: string; href?: string; linkLabel?: string }) {
  return (
    <div className="bx-section-head">
      <div>
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {href ? <a href={href}>{linkLabel}<ChevronRight aria-hidden="true" /></a> : null}
    </div>
  );
}

function isSuper(item: PortalListing) {
  return /super|ultra/i.test(`${item.publicationType || ""} ${item.featuredPlan || ""}`);
}

export function ListingCard({ item, favorite, onToggleFavorite, priority = false, compact = false, hideLocation = false }: {
  item: PortalListing;
  favorite: boolean;
  onToggleFavorite: (id: string) => void;
  priority?: boolean;
  compact?: boolean;
  hideLocation?: boolean;
}) {
  const href = item.url || listingPath(item.slug || "");
  const superFeatured = isSuper(item);
  const variant = superFeatured ? "bx-card--super" : item.featured ? "bx-card--featured" : "";
  return (
    <article className={`bx-card ${variant}${compact?" bx-card--home-compact":""}`.trim()}>
      <ListingDetailLink className="bx-card-media" href={href} listingId={item.id} track={item.status!=="demo"} aria-label={`Ver anúncio: ${item.title}`}>
        <OptimizedImage src={item.image} fallbackSources={item.images} alt={item.title} width="480" height="360" sizes="(max-width: 760px) 45vw, (max-width: 1100px) 30vw, (max-width: 1500px) 16vw, 240px" responsiveWidths={[240, 320, 480, 640]} loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"} />
        <div className="bx-badges">
          {superFeatured ? <span className="bx-badge bx-badge--super"><Sparkles aria-hidden="true" />Super destaque</span>
            : item.featured ? <span className="bx-badge bx-badge--featured"><Star aria-hidden="true" />Destaque</span> : null}
          {item.storeListing ? <span className="bx-badge bx-badge--store"><Store aria-hidden="true" />Loja</span> : null}
          {item.videoUrl ? <span className="bx-badge bx-badge--video"><Play aria-hidden="true" />Vídeo</span> : null}
        </div>
      </ListingDetailLink>
      <button
        className="bx-fav"
        type="button"
        aria-pressed={favorite}
        aria-label={favorite ? `Remover ${item.title} dos favoritos` : `Salvar ${item.title} nos favoritos`}
        onClick={() => onToggleFavorite(item.id)}
      >
        <Heart aria-hidden="true" />
      </button>
      <div className="bx-card-body">
        <ListingDetailLink className="bx-card-cat" href={href} listingId={item.id} track={item.status!=="demo"}>{item.subcategory || item.category}</ListingDetailLink>
        <h3 className="bx-card-title"><ListingDetailLink href={href} listingId={item.id} track={item.status!=="demo"}>{item.title}</ListingDetailLink></h3>
        <strong className={item.price > 0 ? "bx-card-price" : "bx-card-price bx-card-price--muted"}>
          {item.price > 0 ? item.priceLabel : "Valor a combinar"}
        </strong>
        {!compact&&<>
        {item.category === "Veículos" && <small><ListingDetailLink href={href} listingId={item.id} track={item.status!=="demo"}>{[item.vehicle?.year, item.attributes?.mileage && `${item.attributes.mileage} km`, item.attributes?.transmission].filter(Boolean).join(" · ")}</ListingDetailLink></small>}
        {item.category === "Imóveis" && <small><ListingDetailLink href={href} listingId={item.id} track={item.status!=="demo"}>{[item.attributes?.bedrooms && `${item.attributes.bedrooms} quartos`, item.attributes?.area && `${item.attributes.area} m²`, item.attributes?.parkingSpaces && `${item.attributes.parkingSpaces} vagas`].filter(Boolean).join(" · ")}</ListingDetailLink></small>}
        <div className="bx-card-meta">
          {!hideLocation?<span className="bx-card-meta-item"><MapPin aria-hidden="true" /><span>{item.location || "Belo Horizonte"}</span></span>:null}
          {item.age ? <span className="bx-card-meta-item"><Clock aria-hidden="true" /><span>{item.age}</span></span> : null}
        </div>
        </>}
      </div>
    </article>
  );
}

export function VideoCard({ item, priority = false }: { item: PortalListing; priority?: boolean }) {
  const href=item.status==="video-static"?(item.url?.startsWith("/anuncio/")?item.url:item.videoUrl||""):item.url||listingPath(item.slug||"");
  const track=item.status!=="demo"&&item.status!=="video-static";
  const duration = typeof item.attributes?.durationLabel === "string" ? item.attributes.durationLabel : "";
  return (
    <article className="bx-video-card">
      <ListingDetailLink className="bx-video-media" href={href} listingId={item.id} track={track} aria-label={`Assistir ao vídeo anúncio: ${item.title}`}>
        <OptimizedImage src={item.image} alt={item.title} width="640" height="400" sizes="(max-width: 760px) 96px, (max-width: 1500px) 19vw, 280px" responsiveWidths={[160, 240, 320, 480, 640]} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />
        <span className="bx-video-play" aria-hidden="true"><Play /></span>
        {duration ? <span className="bx-video-duration">{duration}</span> : null}
      </ListingDetailLink>
      <div className="bx-video-body">
        <small><ListingDetailLink href={href} listingId={item.id} track={track}>Itatiaia - Anunciou, Vendeu!</ListingDetailLink></small>
        <h3><ListingDetailLink href={href} listingId={item.id} track={track} aria-label={`Assistir ao vídeo anúncio: ${item.title}`}>{item.title}</ListingDetailLink></h3>
      </div>
    </article>
  );
}

export function ListingRail({ title, description, href, items, favorites, onToggleFavorite, priorityCount = 0, size = 5, compact = false }: {
  title: string;
  description?: string;
  href: string;
  items: PortalListing[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  priorityCount?: number;
  size?: number;
  compact?: boolean;
}) {

  return (
    <section className="bx-section" aria-label={title}>
      <SectionHead title={title} description={description} href={href} />
      <div className={size === 4 ? "bx-grid bx-grid--4" : "bx-grid"}>
        {!items.length && <p>Nenhum anúncio com foto disponível.</p>}
        {items.slice(0, size).map((item, index) => (
          <ListingCard key={item.id} item={item} favorite={favorites.includes(item.id)} onToggleFavorite={onToggleFavorite} priority={index < priorityCount} compact={compact} />
        ))}
      </div>
    </section>
  );
}

export function VideoRail({ items }: { items: PortalListing[] }) {

  return (
    <section className="bx-section bx-video-section" id="itatiaia-anunciou-vendeu" aria-label="Itatiaia - Anunciou, Vendeu!">
      <SectionHead title="Itatiaia - Anunciou, Vendeu!" description="Vídeo anúncios patrocinados exibidos na Rádio Itatiaia" href="/anuncios?video=1" />
      <div className="bx-grid bx-grid--4">
        {!items.length && <p>Nenhum vídeo de imóvel ou veículo disponível.</p>}
        {items.slice(0, 5).map((item, index) => <VideoCard key={item.id} item={item} priority={index === 0} />)}
      </div>
    </section>
  );
}

export function PromoCtas() {
  return (
    <section className="bx-cta-grid" aria-label="Anuncie no Balcão">
      <div className="bx-cta bx-cta--brand">
        <div>
          <span className="bx-cta-icon" aria-hidden="true"><Megaphone /></span>
          <h3>Venda até 10x mais rápido com Destaque</h3>
          <p>Seu anúncio no topo das buscas e na página inicial, com selo de destaque.</p>
        </div>
        <a className="bx-btn" href="/campanha/anuncio-destacado">Destacar anúncio<ArrowUpRight aria-hidden="true" /></a>
      </div>
      <div className="bx-cta bx-cta--light">
        <div>
          <span className="bx-cta-icon" aria-hidden="true"><Sparkles /></span>
          <h3>Crie seu anúncio com inteligência artificial</h3>
          <p>Envie as fotos e a IA escreve título, descrição e sugere o preço para você.</p>
        </div>
        <a className="bx-btn bx-btn-dark" href="/criar-anuncio-ia">Começar agora<ArrowUpRight aria-hidden="true" /></a>
      </div>
    </section>
  );
}

export function EmptyCatalog() {
  return (
    <section className="bx-empty">
      <span className="bx-empty-icon" aria-hidden="true"><Megaphone /></span>
      <h2>Seja o primeiro a anunciar</h2>
      <p>Ainda não há anúncios publicados por aqui. Publique o seu grátis e alcance compradores de toda Belo Horizonte.</p>
      <a className="bx-btn bx-btn-primary" href="/anunciar">Anunciar grátis</a>
    </section>
  );
}

export function PopularSearches({ terms }: { terms: string[] }) {
  return (
    <section className="bx-section" aria-label="Buscas mais populares">
      <SectionHead title="Buscas mais populares" />
      <div className="bx-popular">
        {terms.map((term) => (
          <a key={term} href={`/anuncios?busca=${encodeURIComponent(term)}`}><Search aria-hidden="true" />{term}</a>
        ))}
      </div>
    </section>
  );
}

export function SectionShell({ children }: { children: ReactNode }) {
  return <div className="bx-container bx-home">{children}</div>;
}

