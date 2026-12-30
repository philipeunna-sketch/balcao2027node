"use client";
import AnalyticsPreference from "./analytics-preference";
import {useNearViewport} from "./use-near-viewport";
/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-img-element */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ImgHTMLAttributes,
  type ReactNode,
} from "react";
import {
  Building2,
  Shield,
  ChevronDown,
  Heart,
  Home,
  LayoutGrid,
  Menu,
  Newspaper,
  Phone,
  Plus,
  Search,
  Settings,
  Store,
  Tags,
  User,
  X,
} from "lucide-react";
import FixedTopBanner from "./fixed-top-banner";
import { fromApi, type ApiListing, type PortalListing } from "./listing-presentation";
import {fetchSearchPreview,type SearchPreview} from "../lib/public-search-client";
import {recordDealAccess} from "./deal-access-client";
import ListingDetailLink from "./listing-detail-link";
import { imageVariant, responsiveImageSet } from "../lib/responsive-image";
export { fromApi, type ApiListing, type PortalListing } from "./listing-presentation";
import { listingPath } from "../lib/listing-url";
import {listingSearchTerms,matchesListingSearch} from "../lib/public-listing-search";
import { categoryPath } from "../lib/listing-url";
import {
  mapCategory,
  migrateCategoryName,
  normalizePortalCategories,
  PortalCategory,
  portalCategories,
} from "./categories";
import {
  LISTING_IMAGE_PLACEHOLDER,
  normalizeListingImages,
} from "../lib/listing-images";

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

type OptimizedImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  fallbackSources?: string[];
  responsiveWidths?: number[];
};

export function OptimizedImage({
  src = "",
  alt = "",
  fallbackSources = [],
  responsiveWidths,
  onError,
  ...props
}: OptimizedImageProps) {
  const requestedSource = typeof src === "string" ? src : "";
  const candidates = normalizeListingImages([requestedSource, ...fallbackSources]);
  const candidatesKey = candidates.join("\u0000");
  const [candidateState, setCandidateState] = useState(() => ({
    key: candidatesKey,
    index: 0,
    direct: false,
  }));
  const candidateIndex = candidateState.key === candidatesKey ? candidateState.index : 0;
  const source = candidates[candidateIndex] || LISTING_IMAGE_PLACEHOLDER;
  const direct = candidateState.key === candidatesKey && candidateState.direct;
  const width =
    typeof props.width === "number"
      ? props.width
      : Number(props.width) || undefined;
  const remote = /^https?:\/\//i.test(source);
  const avif = direct ? undefined : imageVariant(source, "avif", width);
  const webp = direct ? undefined : imageVariant(source, "webp", width);
  const avifSet = !direct && responsiveWidths?.length && props.sizes ? responsiveImageSet(source, "avif", responsiveWidths) : undefined;
  const webpSet = !direct && responsiveWidths?.length && props.sizes ? responsiveImageSet(source, "webp", responsiveWidths) : undefined;
  return (
    <picture>
      {avif ? <source srcSet={avifSet || avif} sizes={avifSet ? props.sizes : undefined} type="image/avif" /> : null}
      {webp ? <source srcSet={webpSet || webp} sizes={webpSet ? props.sizes : undefined} type="image/webp" /> : null}
      <img
        src={!direct ? webp || source : source}
        alt={alt}
        {...props}
        onError={(event) => {
          if ((remote || source.startsWith("/api/media/")) && !direct) {
            setCandidateState({ key: candidatesKey, index: candidateIndex, direct: true });
            return;
          }
          if (candidateIndex + 1 < candidates.length) {
            setCandidateState((current) => ({
              key: candidatesKey,
              index: Math.min(
                (current.key === candidatesKey ? current.index : 0) + 1,
                candidates.length,
              ),
              direct: false,
            }));
            return;
          }
          if (source !== LISTING_IMAGE_PLACEHOLDER) {
            setCandidateState({ key: candidatesKey, index: candidates.length, direct: false });
            return;
          }
          onError?.(event);
        }}
      />
    </picture>
  );
}

export const portalListings: PortalListing[] = [];

let listingsCache: PortalListing[] | null = null;
let listingsRequest: Promise<PortalListing[]> | null = null;
const ListingsContext = createContext<PortalListing[] | null>(null);

export function ListingsBootstrap({
  data,
  children,
}: {
  data: ApiListing[];
  children: ReactNode;
}) {
  const normalized = useMemo(() => data.map(fromApi), [data]);
  return (
    <ListingsContext.Provider value={normalized}>
      {children}
    </ListingsContext.Provider>
  );
}

function loadImportedListings(fresh = false) {
  if (!fresh && listingsCache) return Promise.resolve(listingsCache);
  if (!fresh && listingsRequest) return listingsRequest;
  const request = fetch(
    fresh ? "/api/listings?fresh=1" : "/api/listings",
    fresh ? { cache: "no-store" } : undefined,
  )
    .then((response) => (response.ok ? response.json() : Promise.reject()))
    .then((payload) => {
      const normalized = Array.isArray(payload.data)
        ? payload.data.map(fromApi)
        : [];
      if (normalized.length && !fresh) listingsCache = normalized;
      return normalized;
    })
    .catch(() => [])
    .finally(() => {
      if (!fresh) listingsRequest = null;
    });
  if (!fresh) listingsRequest = request;
  return request;
}

export function useImportedListings(fresh = false, enabled = true) {
  const bootstrapped = useContext(ListingsContext);
  const [items, setItems] = useState<PortalListing[]>(() => bootstrapped || []);
  const [loading, setLoading] = useState(() => !bootstrapped);
  const [external, setExternal] = useState(() => Boolean(bootstrapped));
  useEffect(() => {
    if (!enabled || (bootstrapped && !fresh)) return;
    let active = true;
    loadImportedListings(fresh)
      .then((normalized) => {
        if (active && normalized.length) {
          setItems(normalized);
          setExternal(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bootstrapped, fresh, enabled]);
  return { items, loading, external };
}

export function MiniLogo() {
  return (
    <a className="logo" href="/" aria-label="Balcão — página inicial">
      <picture>
        <source srcSet="/logo-balcao.webp" type="image/webp" />
        <img
          src="/logo-balcao.jpg"
          alt="Balcão — anunciou, vendeu"
          width="304"
          height="76"
          decoding="async"
        />
      </picture>
    </a>
  );
}

type InstantNewsResult = {
  id: number;
  slug: string;
  title: string;
  subtitle?: string;
  excerpt?: string;
  image: string;
  date?: string;
  link: string;
};

function plainSearchLabel(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:0?39|x27);/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function InstantSearch({
  initialListings,
  variant = "header",
}: {
  initialListings?: PortalListing[];
  variant?: "header" | "hero";
}) {
  const bootstrapped = useContext(ListingsContext);
  const { items: loadedItems } = useImportedListings(false,variant==="hero");
  const items = initialListings?.length
    ? initialListings
    : bootstrapped || loadedItems;
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const searchRoot = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [remoteResults, setRemoteResults] = useState<SearchPreview[]>([]);
  const [searchAttempt,setSearchAttempt]=useState(0);
  const [newsResults, setNewsResults] = useState<InstantNewsResult[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [remoteQuery, setRemoteQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const normalizedQuery = useMemo(
    () =>
      query
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase(),
    [query],
  );
  const localResults = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    const terms=listingSearchTerms(query);
    return items.filter(item=>matchesListingSearch(item,terms))
      .slice(0, 5);
  }, [items, normalizedQuery]);
  useEffect(() => {
    if (normalizedQuery.length < 2) {
      queueMicrotask(() => {
        setRemoteResults([]);
        setNewsResults([]);
        setRemoteQuery("");
        setSearching(false);
      });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      setSearchFailed(false);
      Promise.all([
        fetchSearchPreview(normalizedQuery,controller.signal),
        variant === "header" ? Promise.resolve({ posts: [] }) : fetch(`/api/news?search=${encodeURIComponent(query.trim())}&limit=5`, { signal: controller.signal })
          .then((response) => (response.ok ? response.json() : Promise.reject())),
      ])
        .then(([listingPayload, newsPayload]: [{ data?: SearchPreview[] }, { posts?: InstantNewsResult[] }]) => {
          if (controller.signal.aborted) return;
          setRemoteResults(
            Array.isArray(listingPayload.data) ? listingPayload.data : [],
          );
          setNewsResults(Array.isArray(newsPayload.posts) ? newsPayload.posts : []);
          setRemoteQuery(normalizedQuery);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchFailed(true);
            setRemoteResults([]);
            setNewsResults([]);
            setRemoteQuery(normalizedQuery);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalizedQuery, query, variant,searchAttempt]);
  const results:SearchPreview[] =
    remoteQuery === normalizedQuery ? remoteResults : variant === "header" ? [] : localResults;
  const currentNewsResults = remoteQuery === normalizedQuery ? newsResults : [];
  const instantResults = useMemo(() => [
    ...results.map((item) => ({ kind: "listing" as const, item, date: item.createdAt || "" })),
    ...currentNewsResults.map((item) => ({ kind: "news" as const, item, date: item.date || "" })),
  ].sort((a, b) => Date.parse(b.date || "") - Date.parse(a.date || "")).slice(0, 5), [currentNewsResults, results]);
  const open = focused && query.trim().length >= 2;
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !searchRoot.current?.contains(event.target)) setFocused(false);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [open]);
  return (
    <div className={`instant-search bx-search bx-search--${variant}`}
      ref={searchRoot}
      onBlur={(event) => {
        // Keep the suggestions available while focus traverses the search controls.
        // A click/tap with no related focus target is handled by the outside-pointer listener.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        searchInput.current?.focus();
        setFocused(false);
      }}>
      <form className="bx-search-form" action={variant === "header" ? "/anuncios" : "/busca"} role="search">
        <Search aria-hidden="true" />
        <input
          ref={searchInput}
          name="busca"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setFocused(true); }}
          onFocus={() => setFocused(true)}
          onClick={() => setFocused(true)}
          autoComplete="off"
          enterKeyHint="search"
          aria-expanded={open}
          aria-controls={`instant-search-results-${variant}`}
          aria-autocomplete="list"
          role="combobox"
          aria-label={variant === "header" ? "Buscar anúncios" : "Buscar anúncios e matérias"}
          placeholder={variant === "hero" ? "Buscar carros, imóveis, ofertas, empregos…" : "Buscar anúncios e ofertas no Jornal Balcão"}
        />
        <button aria-label="Buscar" type="submit">
          <Search aria-hidden="true" />
          <span>Buscar</span>
        </button>
      </form>
      {open && (
        <div
          className="search-suggestions"
          id={`instant-search-results-${variant}`}
          role="listbox"
          aria-label={variant === "header" ? "Sugestões de anúncios e ofertas" : "Sugestões de anúncios, ofertas e matérias"}
        >
          {(searching || remoteQuery !== normalizedQuery) && !instantResults.length ? (
            <p role="status">Buscando…</p>
          ) : instantResults.length ? (
            <>
              {instantResults.map((result) => result.kind === "listing" ? (
                <ListingDetailLink key={`listing-${result.item.id}`} href={result.item.url || listingPath(result.item.slug || "")} listingId={result.item.id} track={result.item.kind!=="deal"&&result.item.kind!=="demo"} role="option" aria-selected="false"
                  target={result.item.kind==="deal"&&result.item.external?"_blank":undefined}
                  rel={result.item.kind==="deal"&&result.item.external?(result.item.affiliate?"noopener noreferrer sponsored":"noopener noreferrer"):undefined}
                  onClick={()=>{if(result.item.kind==="deal"&&result.item.dealId&&!result.item.url?.startsWith("/promocoes/"))recordDealAccess(result.item.dealId,"click");}}
                  onAuxClick={event=>{if(event.button===1&&result.item.kind==="deal"&&result.item.dealId&&!result.item.url?.startsWith("/promocoes/"))recordDealAccess(result.item.dealId,"click");}}>
                  {result.item.kind==="demo"?<img src={result.item.image} alt="" width="64" height="52" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:<OptimizedImage src={result.item.image} fallbackSources={result.item.images} alt="" width="64" height="52" loading="lazy" decoding="async" />}
                  <span><small>{result.item.kind==="demo"?"Demonstração"+(result.item.merchant?" · "+result.item.merchant:""):result.item.kind==="deal"?"Oferta Balcão"+(result.item.merchant?" · "+result.item.merchant:""):result.item.storeListing?"Loja virtual":"Anúncio"}</small><b>{result.item.title}</b><strong>{result.item.kind==="demo"||result.item.kind==="deal"||result.item.price>0?result.item.priceLabel:"Valor a combinar"}</strong></span>
                </ListingDetailLink>
              ) : (
                <a key={`news-${result.item.id || result.item.slug}`} href={`/noticias/${encodeURIComponent(result.item.slug)}`} role="option" aria-selected="false">
                  <OptimizedImage src={result.item.image} alt="" width="64" height="52" loading="lazy" decoding="async" />
                  <span><small>Matéria</small><b>{plainSearchLabel(result.item.title)}</b><strong>{result.item.date ? new Date(result.item.date).toLocaleDateString("pt-BR") : "Balcão News"}</strong></span>
                </a>
              ))}
            </>
          ) : (
            <p role="status">{searchFailed ? <>Não foi possível consultar a busca. <button type="button" className="search-retry" onClick={()=>setSearchAttempt(value=>value+1)}>Tentar novamente</button></> : variant === "header" ? "Nenhum anúncio ou oferta encontrado" : "Nenhum anúncio, oferta ou matéria encontrado."}</p>
          )}
          <a
            className="all-search-results"
            href={`${variant === "header" ? "/anuncios" : "/busca"}?busca=${encodeURIComponent(query.trim())}`}
          >
            Ver todos os resultados
          </a>
        </div>
      )}
    </div>
  );
}

export function PortalHeader({
  initialListings, topPlacement, hideTopBanner = false,
}: { initialListings?: PortalListing[]; topPlacement?:{desktop:string;mobile:string}; hideTopBanner?:boolean } = {}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const embedded = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("embed") === "1",
    () => false,
  );
  const [allOpen, setAllOpen] = useState(false);
  const [menuCategories, setMenuCategories] = useState(portalCategories);
  useEffect(() => {
    const sync = () => {
      try {
        const saved = JSON.parse(
          localStorage.getItem("balcao-categories") || "[]",
        );
        if (Array.isArray(saved) && saved.length) {
          setMenuCategories(normalizePortalCategories(saved));
        } else {
          setMenuCategories(portalCategories);
        }
      } catch {
        setMenuCategories(portalCategories);
      }
    };
    queueMicrotask(sync);
    window.addEventListener("storage", sync);
    window.addEventListener("balcao-categories-updated", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("balcao-categories-updated", sync);
    };
  }, []);
  const requestedMenu = useMemo(() => {
    const requested = [
      ["Imóveis", "Imóveis"],
      ["Veículos", "Veículos"],
      ["Eletrônicos", "Eletrônicos, Áudio e Vídeo"],
      ["Tecnologia", "Informática"],
      ["Esportes", "Esportes e Fitness"],
      ["Serviços", "Serviços"],
      ["Empregos", "Empregos"],
      ["Animais", "Animais"],
      ["Celulares", "Celulares e Telefonia"],
    ];
    return requested
      .map(([label, categoryName]) => {
        const category =
          menuCategories.find((item) => item.name === categoryName) ||
          portalCategories.find((item) => item.name === categoryName);
        return category ? { ...category, label } : null;
      })
      .filter((item): item is PortalCategory & { label: string } =>
        Boolean(item),
      );
  }, [menuCategories]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  if (embedded) return null;
  const sortedCategories = menuCategories.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return (
    <>
    <header className="bx-header">
      <div className="bx-container bx-header-main">
        <button
          className="mobile-category-button bx-icon-btn bx-only-mobile"
          type="button"
          aria-label="Abrir categorias"
          aria-expanded={menuOpen}
          aria-controls="category-menu"
          onClick={() => setMenuOpen((current) => !current)}
        >
          <Menu aria-hidden="true" />
        </button>
        <MiniLogo />
        <InstantSearch initialListings={initialListings} />
        <nav className="bx-header-actions" aria-label="Acesso rápido">
          <a className="bx-header-link bx-header-deals" href="/promocoes" aria-label="Promoções — Achadinhos Balcão"><Tags aria-hidden="true" /><span>Promoções</span></a>
          <a className="bx-header-link" href="/favoritos" aria-label="Favoritos">
            <Heart aria-hidden="true" />
            <span>Favoritos</span>
          </a>
          <a className="bx-header-link" href="/entrar" aria-label="Entrar">

            <User aria-hidden="true" />
            <span>Entrar</span>
          </a>
          <a className="bx-btn bx-btn-primary bx-header-publish" href="/anunciar" aria-label="Anunciar grátis">
            <Plus aria-hidden="true" />
            <span>Anunciar grátis</span>
          </a>
        </nav>
      </div>
      <nav
        id="category-menu"
        className={`bx-catbar ${menuOpen ? "open" : ""}`}
        aria-label="Categorias principais"
      >
        <div className="bx-container bx-catbar-inner">
          <div className="bx-catbar-close">
            <span>Categorias</span>
            <button className="bx-icon-btn" type="button" aria-label="Fechar categorias" onClick={() => setMenuOpen(false)}>
              <X aria-hidden="true" />
            </button>
          </div>
          <div className="bx-catbar-scroll">
            <div
              className="bx-cat-group"
              onMouseEnter={() => setAllOpen(true)}
              onMouseLeave={() => setAllOpen(false)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAllOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !allOpen) return;
                event.stopPropagation();
                setAllOpen(false);
                event.currentTarget.querySelector<HTMLButtonElement>(".bx-cat-all")?.focus();
              }}
            >
              <button
                type="button"
                className="bx-cat-link bx-cat-all"
                onClick={(event) => {
                  // Mouse clicks arrive right after onMouseEnter already opened the menu; only keyboard activation (detail 0) should toggle.
                  if (event.detail === 0) setAllOpen((current) => !current);
                  else setAllOpen(true);
                }}
                aria-expanded={allOpen}
              >
                <LayoutGrid aria-hidden="true" />
                Todas as categorias
                <ChevronDown aria-hidden="true" />
              </button>
              {allOpen ? (
                <div className="bx-mega">
                  {sortedCategories.map((item) => (
                    <section key={item.name}>
                      <a href={categoryPath(item.name)}>{item.name}</a>
                      {item.subs.slice(0, 8).map((sub) => (
                        <a key={sub} href={categoryPath(item.name, sub)}>{sub}</a>
                      ))}
                    </section>
                  ))}
                </div>
              ) : null}
            </div>
            {requestedMenu.map((item) => (
              <div className="bx-cat-group" key={item.name}>
                <a className="bx-cat-link" href={categoryPath(item.name)}>
                  {item.label}
                </a>
                {item.subs.length ? (
                  <div className="bx-cat-sub">
                    <strong>{item.label}</strong>
                    {item.subs.map((sub: string) => (
                      <a key={sub} href={categoryPath(item.name, sub)}>{sub}</a>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            <a className="bx-cat-link bx-cat-legal" href="/publicidadelegal">
              Publicidade Legal
            </a>
          </div>
          <a className="bx-catbar-phone" href="tel:+553133309600" aria-label="Ligar para anunciar no Balcão: (31) 3330-9600">
            <Phone aria-hidden="true" />
            Para anunciar, ligue <strong>(31) 3330-9600</strong>
          </a>
        </div>
      </nav>
    </header>
      {!hideTopBanner && <FixedTopBanner previous={topPlacement}/>}
    </>
  );
}

const footerDefaultPages = [
  { title: "Quem Somos", slug: "quem-somos" },
  { title: "Fale Conosco", slug: "fale-conosco" },
  { title: "Termos de Uso", slug: "termos-de-uso" },
  { title: "Política de Privacidade", slug: "politica-de-privacidade" },
];
const footerRootPages = new Set(footerDefaultPages.map((page) => page.slug));

export function PortalFooter({deferUntilNear=false}:{deferUntilNear?:boolean}={}) {
  const footer=useNearViewport<HTMLElement>(deferUntilNear,320);
  const [institutionalPages, setInstitutionalPages] = useState<Array<{title:string;slug:string}>>([]);
  useEffect(()=>{if(!footer.near)return;const abort=new AbortController();fetch("/api/site-pages",{signal:abort.signal}).then(response=>response.json()).then(data=>{if(!abort.signal.aborted&&Array.isArray(data.pages))setInstitutionalPages(data.pages);}).catch(()=>undefined);return()=>abort.abort();},[footer.near]);
  const pages = institutionalPages.length ? institutionalPages : footerDefaultPages;
  return (
    <>
      <footer ref={footer.ref} className="bx-footer">
        <div className="bx-container bx-footer-top">
          <div className="bx-footer-brand">
            <MiniLogo />
            <p>Os classificados de Belo Horizonte e região. Compre, venda e anuncie imóveis, veículos, empregos e serviços com quem é referência na cidade.</p>
            <a className="bx-footer-contact" href="tel:+553133309600">
              <Phone aria-hidden="true" />
              <span>Anuncie: <strong>(31) 3330-9600</strong></span>
            </a>
          </div>
          <div className="bx-footer-col">
            <h3>Institucional</h3>
            <a href="/anuncios">Todos os anúncios</a>
            <a href="/anunciantes">Anunciantes</a>
            <a href="/videos">Vídeos</a>
            <a href="/noticias">Notícias</a>
            <a href="/publicidadelegal">Publicidade Legal</a>
            <a href="/promocoes">Achadinhos Balcão</a>
            {pages.map((page) => (
              <a key={page.slug} href={footerRootPages.has(page.slug) ? `/${page.slug}` : `/pagina/${page.slug}`}>{page.title}</a>
            ))}
            <AnalyticsPreference compact/>
          </div>
          <div className="bx-footer-col">
            <h3>Anuncie</h3>
            <a href="/anunciar">Criar anúncio</a>
            <a href="/criar-anuncio-ia">Criar anúncio com IA</a>
            <a href="/campanha/anuncie-seu-imovel">Anunciar imóvel</a>
            <a href="/campanha/anuncie-seu-veiculo">Anunciar veículo</a>
            <a href="/campanha/anuncio-destacado">Anúncio destacado</a>
          </div>
          <div className="bx-footer-col">
            <h3>Lojas e empresas</h3>
            <a href="/lojas-virtuais">Lojas virtuais</a>
            <a href="/imobiliarias">Imobiliárias</a>
            <a href="/lojas-de-carros">Lojas de carros</a>
            <a href="/lojas">Todas as lojas</a>
          </div>
          <div className="bx-footer-col">
            <h3>Minha conta</h3>
            <a href="/entrar">Entrar</a>
            <a href="/cadastro">Criar conta</a>
            <a href="/favoritos">Favoritos</a>
            <h3 className="bx-professional-heading">Acesso profissional</h3>
            <a className="bx-footer-access" href="/lojista/login"><Store aria-hidden="true" />Acesso lojista</a>
            <a className="bx-footer-access" href="/comercial/login"><Building2 aria-hidden="true" />Comercial e Telemarketing</a>
            <a className="bx-footer-access" href="/admin"><Shield aria-hidden="true" />Painel administrativo</a>
          </div>
        </div>
        <div className="bx-container bx-footer-bottom">
          <span>© {new Date().getFullYear()} Jornal Balcão. Todos os direitos reservados.</span>
          <span>Anunciou, vendeu.</span>
        </div>
      </footer>
      <nav className="bx-bottom-nav" aria-label="Navegação principal">
        <a href="/"><Home aria-hidden="true" />Início</a>
        <button
          type="button"
          onClick={() => (document.querySelector(".mobile-category-button") as HTMLButtonElement | null)?.click()}
        >
          <Tags aria-hidden="true" />Categorias
        </button>
        <a className="bx-bottom-add" href="/anunciar"><span><Plus aria-hidden="true" /></span>Anunciar</a>
        <a href="/noticias"><Newspaper aria-hidden="true" />Notícias</a>
        <a href="/minha-conta"><User aria-hidden="true" />Conta</a>
      </nav>
    </>
  );
}

export function CompactCard({ item,hideLocation=false }: { item: PortalListing;hideLocation?:boolean }) {
  const superFeatured = /super|ultra/i.test(
    `${item.publicationType || ""} ${item.featuredPlan || ""}`,
  );
  return (
    <article
      className={`listing-card ${superFeatured ? "super-featured-listing" : item.featured ? "featured-listing" : item.storeListing ? "store-free-listing" : ""}`}
    >
      <ListingDetailLink className="image-wrap" href={item.url || listingPath(item.slug || "")} listingId={item.id} track={item.status!=="demo"} aria-label={`Ver anúncio: ${item.title}`}>
        <OptimizedImage
          src={item.image}
          fallbackSources={item.images}
          alt=""
          width="400"
          height="282"
          loading="lazy"
          decoding="async"
        />
        {item.videoUrl ? (
          <span className="video-play-mark" aria-hidden="true">
            ▶
          </span>
        ) : null}
      </ListingDetailLink>
      <button className="heart" aria-label="Adicionar aos favoritos">
        ♡
      </button>
      <div className="card-copy">
        {superFeatured ? (
          <div className="promotion-strip">
            <span className="promotion-red">★ Super destaque</span>
            <span className="promotion-green">Prioridade máxima</span>
          </div>
        ) : item.featured ? (
          <div className="promotion-strip">
            <span className="promotion-red">Anúncio destacado</span>
          </div>
        ) : null}
        <ListingDetailLink className="eyebrow" href={item.url || listingPath(item.slug || "")} listingId={item.id} track={item.status!=="demo"}>
          {item.storeListing ? "Loja · " : ""}
          {item.category}
        </ListingDetailLink>
        <h3>
          <ListingDetailLink href={item.url || listingPath(item.slug || "")} listingId={item.id} track={item.status!=="demo"}>{item.title}</ListingDetailLink>
        </h3>
        {!hideLocation&&<p>{item.location}</p>}
        <div className="price-row">
          <strong>
            {item.price > 0 ? item.priceLabel : "Valor a combinar"}
          </strong>
          <small>{item.age}</small>
        </div>
      </div>
    </article>
  );
}

export type NewsPost = {
  id: number;
  slug?: string;
  title: string;
  link: string;
  excerpt: string;
  image: string;
  date: string;
};

export function LatestNews({
  title = "Últimas notícias — Balcão News",
  deferUntilNear = false,
  limit = 10,
  category,
  hideWhenEmpty = false,
}: { title?: string; deferUntilNear?: boolean; limit?: number;category?:string;hideWhenEmpty?:boolean } = {}) {
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [loaded, setLoaded] = useState(false);
  const {ref:sectionRef,near}=useNearViewport<HTMLElement>(deferUntilNear,450);
  useEffect(() => {
    if(!near)return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/news?limit=${limit}`+(category?"&category="+encodeURIComponent(category):""),{signal:controller.signal,credentials:"omit"});
        const data = (await response.json()) as {posts?:NewsPost[]};
        if(!controller.signal.aborted)setPosts(Array.isArray(data.posts)?data.posts.slice(0,limit):[]);
      }catch{if(!controller.signal.aborted)setPosts([]);}
      finally{if(!controller.signal.aborted)setLoaded(true);}
    };
    void load();return()=>controller.abort();
  },[near,limit,category]);
  if(hideWhenEmpty&&loaded&&!posts.length)return null;
  return (
    <section ref={sectionRef} className="latest-news" id="balcao-news">
      <div className="section-heading">
        <h2>{title}</h2>
        <a href={category?"/noticias?category="+encodeURIComponent(category):"/noticias"}>Ver todas ›</a>
      </div>
      {posts.length ? (
        <div className="news-grid">
          {posts.slice(0, limit).map((post) => (
            <a href={post.link} key={post.id}>
              <OptimizedImage src={post.image} alt={post.title.replace(/<[^>]+>/g, "")} width="560" height="360" sizes={limit===12?"(max-width: 760px) 96px, (max-width: 1100px) 32vw, (max-width: 1456px) 16vw, 240px":"(max-width: 760px) 70vw, (max-width: 1456px) 19vw, 280px"} responsiveWidths={[240, 320, 480, 640, 960]} loading="lazy" decoding="async" />
              <div>
                <time>
                  {post.date
                    ? new Date(post.date).toLocaleDateString("pt-BR")
                    : "Recente"}
                </time>
                <h3>{post.title.replace(/<[^>]+>/g,"")}</h3>
                <p>{post.excerpt}</p>
                <span className="news-read-link">Ler matéria</span>
              </div>
            </a>
          ))}
        </div>
      ) : deferUntilNear&&!loaded ? (
        <div className="news-grid home-news-placeholder" aria-hidden="true">{Array.from({length:limit},(_,i)=><div className="home-placeholder-card" key={i}><span/><i/><i/></div>)}</div>
      ) : (
        <div className="news-empty" role="status">
          {loaded
            ? "As últimas notícias do Balcão News estarão disponíveis assim que a fonte de notícias responder."
            : "Carregando as últimas notícias do Balcão News…"}
        </div>
      )}
    </section>
  );
}

export function DashboardNav({
  admin = false,
  userName = "João Silva",
  memberSince = "2022",
}: {
  admin?: boolean;
  userName?: string;
  memberSince?: string;
}) {
  const items = admin
    ? [
        "Painel",
        "Anúncios",
        "Usuários",
        "Categorias",
        "Balcão News",
        "Banners Pro",
        "Instagram",
        "Relatórios",
        "Configurações",
      ]
    : [
        "Visão geral",
        "Meus anúncios",
        "Mensagens",
        "Favoritos",
        "Buscas salvas",
        "Planos",
        "Meus dados",
        "Notificações",
        "Configurações",
      ];
  return (
    <aside className="dash-nav">
      <MiniLogo />
      <div className="profile-dot">
        {admin
          ? "AD"
          : userName
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase()}
      </div>
      <strong>{admin ? "Administrador" : userName}</strong>
      <span>
        {admin ? "Gestão da plataforma" : `Membro desde ${memberSince}`}
      </span>
      <nav>
        {items.map((item, index) => (
          <a
            className={index === 0 ? "active" : ""}
            href={
              admin
                ? `#${item
                    .toLowerCase()
                    .normalize("NFD")
                    .replace(/[\u0300-\u036f]/g, "")
                    .replace(/\s+/g, "-")}`
                : "#conteudo"
            }
            key={item}
          >
            <i>{["⌂", "▤", "♙", "♡", "⌕", "◇", "♧", "◌", "⚙"][index]}</i>
            {item}
          </a>
        ))}
      </nav>
      <a className="logout" href={admin ? "/" : "/api/customer/logout"}>
        ↪ Sair
      </a>
    </aside>
  );
}
