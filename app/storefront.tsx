/* eslint-disable @next/next/no-img-element */
import type { StoreListingRecord, StoreType, VirtualStoreRecord } from "../db/stores";
import { OptimizedImage, PortalFooter, PortalHeader } from "./shared";
import { LISTING_IMAGE_PLACEHOLDER, listingCoverImage, normalizeListingImages } from "../lib/listing-images";
import { storeListingPath,storeItemSlug } from "../lib/listing-url";
import { demoStoreItemPath } from "../lib/demo-store-item";
import ListingDetailLink from "./listing-detail-link";
import "./public-storefront.css";

export const storeTypes:Record<StoreType,string>={real_estate:"Imobiliárias",vehicle:"Lojas de veículos",general:"Lojas virtuais"};
export const storeTypeLabel=(type:StoreType)=>type==="real_estate"?"Imobiliária":type==="vehicle"?"Loja de veículos":"Loja virtual";
export const storefrontPath=(slug:string)=>"/shop/"+encodeURIComponent(slug);
export function storeSearchValue(value:unknown){if(Array.isArray(value))value=value[0];return typeof value==="string"?value.trim().slice(0,160):"";}
export function searchKey(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");}
export function safeStoreLink(value:unknown){try{if(typeof value!=="string"||!value)return "";const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password?url.href:"";}catch{return "";}}
export function phoneLink(value:string,whatsapp=false){let digits=value.replace(/\D/g,"");if(digits.length===10||digits.length===11)digits="55"+digits;return /^\d{8,15}$/.test(digits)?(whatsapp?"https://wa.me/":"tel:+")+digits:"";}
function storeListingImages(listing: StoreListingRecord) {
  try { return normalizeListingImages(JSON.parse(listing.imagesJson || "[]") as unknown[]); }
  catch { return []; }
}

export function StoreLogo({ store, large = false }: { store: VirtualStoreRecord; large?: boolean }) {
  const initials = store.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "L";
  return store.logoUrl
    ? <img className={`store-logo ${large ? "large" : ""}`} src={store.logoUrl} alt={`Logo da ${store.name}`} />
    : <span className={`store-logo store-logo-mark ${large ? "large" : ""}`} aria-label={`Logo da ${store.name}`}>{initials}</span>;
}

export function StoreCard({ store, listingCount }: { store: VirtualStoreRecord; listingCount?: number }) {
  return <article className="store-directory-card">
    <div className="store-card-top"><StoreLogo store={store} /><div><span>{storeTypeLabel(store.type)}{store.isDemo?" · Modelo demonstrativo":""}</span><h2>{store.name}</h2><small>{store.isDemo?"Exemplo de loja":`${store.city}${store.city&&store.state?" · ":""}${store.state}`}</small></div></div>
    <p>{store.description}</p>
    <div className="store-card-footer"><span>{store.isDemo?"Exemplo de vitrine":listingCount==null?"Loja ativa":`${listingCount} anúncio(s)`}</span><a href={storefrontPath(store.slug)}>{store.isDemo?"Ver modelo":"Visitar loja"}</a></div>
  </article>;
}

export function StoreListingCard({ store, listing }: { store: VirtualStoreRecord; listing: StoreListingRecord }) {
  const images = storeListingImages(listing);
  const coverImage = listingCoverImage(listing.coverImage, images) || LISTING_IMAGE_PLACEHOLDER;
  const href=store.isDemo?demoStoreItemPath(store,listing):storeListingPath(store.slug,storeItemSlug(listing));
  const price=listing.priceCents == null ? "Valor a combinar" : (listing.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const image=<>{store.isDemo&&/^\/demo-stores\/[a-z0-9-]+\.svg$/i.test(coverImage)?<img src={coverImage} alt="" width="520" height="390" loading="lazy" decoding="async"/>:<OptimizedImage src={coverImage} fallbackSources={images} alt="" width="520" height="390" loading="lazy" decoding="async"/>}{listing.featured&&!store.isDemo?<span>Destaque</span>:null}</>;
  return <article className="store-listing-card">
    {href?<ListingDetailLink href={href} listingId={`store:${store.id}:${listing.id}`} track={!store.isDemo} className="store-listing-image" aria-label={`Ver anúncio: ${listing.title}`}>{image}</ListingDetailLink>:<div className="store-listing-image">{image}</div>}
    <div className="store-listing-body"><small>{href?<ListingDetailLink href={href} listingId={`store:${store.id}:${listing.id}`} track={!store.isDemo}>{listing.subcategory||listing.category}</ListingDetailLink>:listing.subcategory||listing.category}</small><h3>{href?<ListingDetailLink href={href} listingId={`store:${store.id}:${listing.id}`} track={!store.isDemo}>{listing.title}</ListingDetailLink>:listing.title}</h3>{!store.isDemo&&listing.address&&<p>{listing.address}</p>}<strong>{store.isDemo?"Exemplo demonstrativo":price}</strong></div>
  </article>;
}

export type DirectoryOptions={q?:string;type?:StoreType;category?:string;sort?:string};
type DirectoryStore=VirtualStoreRecord&{categories?:string[]};
export function directoryOptions(params:Record<string,unknown>,fallbackType?:StoreType):DirectoryOptions{
 const raw=storeSearchValue(params.categoria),sort=storeSearchValue(params.ordem);
 return {q:storeSearchValue(params.q),type:Object.hasOwn(storeTypes,raw)?raw as StoreType:raw?undefined:fallbackType,category:raw.startsWith("cat:")?raw.slice(4):undefined,sort:["name","recent","offers"].includes(sort)?sort:"name"};
}
export function StoreDirectorySection({stores,counts,models=[],options={},action="/lojas"}:{stores:DirectoryStore[];counts:Record<string,number>;models?:VirtualStoreRecord[];options?:DirectoryOptions;action?:string}){
 const active=stores.filter(store=>store.active&&!store.isDemo);
 const query=searchKey(options.q||"");
 const filtered=active.filter(store=>(!options.type||store.type===options.type)&&(!options.category||store.categories?.includes(options.category))&&(!query||searchKey(`${store.name} ${store.description} ${store.city} ${store.state}`).includes(query))).sort((a,b)=>options.sort==="recent"?b.createdAt.localeCompare(a.createdAt):options.sort==="offers"?(counts[b.id]??-1)-(counts[a.id]??-1)||a.name.localeCompare(b.name,"pt-BR"):a.name.localeCompare(b.name,"pt-BR"));
 const modelStores=models.filter(store=>store.active&&store.isDemo);
 const listingCategories=[...new Set(active.flatMap(store=>store.categories||[]))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
 return <section id="diretorio-lojas" className="store-directory-shell public-store-directory">
  <div className="store-directory-heading"><div><span>Diretório de lojas</span><h2>Lojas cadastradas</h2></div><strong>{filtered.length.toLocaleString("pt-BR")} {filtered.length===1?"loja":"lojas"}</strong></div>
  <form className="public-store-filters" method="get" action={action+"#diretorio-lojas"}>
   <label>Categoria<select name="categoria" defaultValue={options.category?"cat:"+options.category:options.type||""}><option value="">Todas as lojas</option>{Object.entries(storeTypes).filter(([type])=>active.some(store=>store.type===type)||options.type===type).map(([type,label])=><option value={type} key={type}>{label}</option>)}{listingCategories.length>0&&<optgroup label="Categorias dos anúncios">{listingCategories.map(category=><option key={category} value={"cat:"+category}>{category}</option>)}</optgroup>}</select></label>
   <label>Pesquisar lojas<input type="search" name="q" defaultValue={options.q||""} placeholder="Nome, cidade ou descrição" maxLength={160}/></label>
   <label>Ordenar por<select name="ordem" defaultValue={options.sort||"name"}><option value="name">Nome (A–Z)</option><option value="recent">Mais recentes</option><option value="offers">Mais anúncios</option></select></label><button type="submit" className="primary-button">Buscar</button>
  </form>
  {filtered.length?<div className="store-directory-grid">{filtered.map(store=><StoreCard key={store.id} store={store} listingCount={counts[store.id]}/>)}</div>:<p className="public-store-empty">Nenhuma loja ativa encontrada com esses filtros.</p>}
  {modelStores.length>0&&<section className="public-store-models"><h2>Conheça os modelos de loja</h2><p>Vitrines de demonstração para você conhecer o funcionamento da plataforma. Não são lojas comerciais reais.</p><div className="store-directory-grid">{modelStores.map(store=><StoreCard key={store.id} store={store}/>)}</div></section>}
 </section>;
}
export function StoreDirectory({title,eyebrow,description,stores,counts,options,models}:{title:string;eyebrow:string;description:string;stores:DirectoryStore[];counts:Record<string,number>;options?:DirectoryOptions;models?:VirtualStoreRecord[]}){
 return <main><PortalHeader/><section className="store-directory-hero"><div><span>{eyebrow}</span><h1>{title}</h1><p>{description}</p><div className="store-directory-actions"><a className="primary-button" href="/lojas-virtuais#planos-loja">Criar minha loja</a><a className="secondary-button" href="/lojas">Ver todas as lojas</a></div></div></section><StoreDirectorySection stores={stores} counts={counts} options={options} models={models}/><PortalFooter/></main>;
}
