import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { getPublicOrDemoStoreBySlug, listPublicStorefrontListings } from "../../../db/stores";
import { PortalFooter, PortalHeader } from "../../shared";
import { StoreListingCard, StoreLogo,storefrontPath,storeTypeLabel,storeSearchValue,searchKey,safeStoreLink,phoneLink } from "../../storefront";
import { SITE_URL } from "../../../lib/site-url";
import StoreProfileContacts from "./store-profile-contacts";

export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>};
const PER_PAGE=30;
const orderOptions=[["recentes","Mais recentes"],["antigos","Mais antigos"],["preco-menor","Menor preço"],["preco-maior","Maior preço"],["nome","Nome (A–Z)"]] as const;
const safeColor=(value:string,fallback:string)=>/^#[\da-f]{6}$/i.test(value)?value:fallback;

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params,store=await getPublicOrDemoStoreBySlug(slug);
 if(!store)return {title:"Loja não encontrada | Balcão",robots:{index:false,follow:true}};
 const url=new URL(storefrontPath(store.slug),SITE_URL).href;
 const title=`${store.name} | Loja Balcão`,description=store.description.slice(0,220);
 return {title,description,alternates:{canonical:url},robots:{index:!store.isDemo,follow:true},openGraph:{type:"website",title,description,url,images:store.logoUrl?[store.logoUrl]:["/logo-balcao.jpg"]}};
}

export default async function ShopPage({params,searchParams}:Props){
 const {slug}=await params,store=await getPublicOrDemoStoreBySlug(slug);
 if(!store)notFound();
 const listings=await listPublicStorefrontListings(store.id);
 const query=await searchParams||{},q=storeSearchValue(query.q),category=storeSearchValue(query.categoria),requestedSort=storeSearchValue(query.ordem);
 const sort=orderOptions.some(([value])=>value===requestedSort)?requestedSort:"recentes";
 const categories=[...new Set(listings.map(item=>item.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
 const filtered=listings.filter(item=>(!category||item.category===category)&&(!q||searchKey(`${item.title} ${item.description} ${item.subcategory} ${item.category}`).includes(searchKey(q)))).sort((a,b)=>{
  if(sort==="nome")return a.title.localeCompare(b.title,"pt-BR");
  if(sort==="antigos")return a.createdAt.localeCompare(b.createdAt);
  if(sort==="preco-menor"||sort==="preco-maior"){if(a.priceCents==null)return b.priceCents==null?0:1;if(b.priceCents==null)return -1;return sort==="preco-menor"?a.priceCents-b.priceCents:b.priceCents-a.priceCents;}
  return Number(b.featured)-Number(a.featured)||b.createdAt.localeCompare(a.createdAt);
 });
 const totalPages=Math.max(1,Math.ceil(filtered.length/PER_PAGE)),page=Math.max(1,Math.min(totalPages,Math.floor(Number(storeSearchValue(query.pagina))||1)));
 const path=storefrontPath(store.slug),href=(p:number)=>path+"?"+new URLSearchParams({...(q?{q}:{}),...(category?{categoria:category}:{}),ordem:sort,pagina:String(p)})+"#estoque";
 const typeLabel=storeTypeLabel(store.type),style={"--store-primary":safeColor(store.primaryColor,"#d71920"),"--store-secondary":safeColor(store.secondaryColor,"#17191e")} as CSSProperties;
 const site=safeStoreLink(store.websiteUrl),phone=phoneLink(store.phone),email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(store.email)?store.email:"";
 const socials=Object.entries(store.socialLinks).map(([network,url])=>({network,url:safeStoreLink(url)})).filter(item=>item.url);
 return <main className="custom-storefront" style={style}><PortalHeader/>
 {store.bannerUrl&&<img className="store-custom-banner" src={store.bannerUrl} alt={`Banner da ${store.name}`}/>}
 <section className="store-profile-hero"><div className="store-profile-shell"><StoreLogo store={store} large/><div><span>{typeLabel}</span>{store.isDemo&&<span className="public-store-demo-tag"> Modelo demonstrativo</span>}<h1>{store.name}</h1><p>{store.description}</p>{!store.isDemo&&<StoreProfileContacts key={store.id} whatsapp={store.whatsapp} website={site} address={[store.address,store.city,store.state].filter(Boolean).join(" · ")} phone={phone?store.phone:""} email={email} socials={socials}/>}</div><aside><strong>{listings.length}</strong><span>{store.isDemo?"itens demonstrativos":"anúncios ativos"}</span><a href="#estoque">Ver catálogo</a></aside></div></section>
 <section className="store-profile-nav"><div><a href="#estoque">Anúncios</a><a href="#sobre">Sobre a loja</a><a href="/lojas-virtuais#diretorio-lojas">Outras lojas</a></div></section>
 <section id="estoque" className="store-inventory-shell">
  <header><div><h2>Anúncios da loja</h2></div><strong>{filtered.length} resultado(s)</strong></header>
  {store.offerBannerUrl&&<div className="store-offer-banner"><img src={store.offerBannerUrl} alt={`Banner de ofertas da ${store.name}`} loading="lazy" decoding="async"/></div>}
  <form className="public-store-filters" method="get" action={path+"#estoque"}><label>Categoria<select name="categoria" defaultValue={category}><option value="">Todas</option>{categories.map(value=><option key={value}>{value}</option>)}</select></label><label>Buscar na loja<input type="search" name="q" maxLength={160} defaultValue={q} placeholder="O que você está procurando?"/></label><label>Ordenar por<select name="ordem" defaultValue={sort}>{orderOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><button className="primary-button" type="submit">Buscar</button></form>
  {filtered.length?<div className="store-listing-grid">{filtered.slice((page-1)*PER_PAGE,page*PER_PAGE).map(listing=><StoreListingCard key={listing.id} store={store} listing={listing}/>)}</div>:<p className="public-store-empty">Nenhum anúncio encontrado.</p>}
  {totalPages>1&&<nav className="public-store-pages" aria-label="Paginação do catálogo">{page>1&&<a href={href(page-1)} rel="prev">Anterior</a>}<span>Página {page} de {totalPages}</span>{page<totalPages&&<a href={href(page+1)} rel="next">Próxima</a>}</nav>}
 </section>
 <section id="sobre" className="store-about-shell"><div><span>Sobre</span><h2>{store.name}</h2><p>{store.description}</p>{store.isDemo?<p>Este modelo é apenas uma demonstração da plataforma. Não representa uma loja comercial nem oferece produtos à venda.</p>:<><dl><div><dt>Especialidade</dt><dd>{typeLabel}</dd></div>{(store.address||store.city||store.state)&&<div><dt>Localização</dt><dd>{[store.address||store.city,store.state].filter(Boolean).join(" · ")}</dd></div>}<div><dt>Catálogo</dt><dd>{listings.length} anúncios ativos</dd></div></dl>{socials.length>0&&<nav className="store-social-links" aria-label="Redes sociais">{socials.map(({network,url})=><a key={network} href={url} target="_blank" rel="noopener noreferrer">{network}</a>)}</nav>}</>}</div>
 <aside><StoreLogo store={store} large/>{store.isDemo?<p>Modelo de loja virtual</p>:<div className="store-contact-actions">{email&&<a href={"mailto:"+email}>{email}</a>}{site&&<a className="primary-button" href={site} target="_blank" rel="noopener noreferrer">Visitar site</a>}{!email&&!store.phone&&!store.whatsapp&&!site&&<span>Contatos não informados.</span>}</div>}</aside></section>
 <PortalFooter/></main>;
}
