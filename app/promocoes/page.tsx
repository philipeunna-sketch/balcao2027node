import type { Metadata } from "next";
import { ShoppingBag } from "lucide-react";
import { listPublicDeals, listDealCategories } from "../../db/deals";
import { readAchadinhosPublisher } from "../../db/achadinhos-profile";
import {listStorePromoCatalog,listStorePromoCategories} from "../../db/store-promo-catalog";
import StorePromotionCard from "./store-promotions";
import { partnerStores } from "../../lib/deals";
import { SITE_URL } from "../../lib/site-url";
import CatalogInstagramStrip from "./instagram-strip";
import { PortalHeader, PortalFooter } from "../shared";
import DealOffer from "../achadinhos/deal-offer";
import CatalogFilters from "./catalog-filters";
import { catalogHref, catalogQuery } from "./catalog-query";
import "../achadinhos/deals.css";

export type DealSearchParams=Record<string,string|string[]|undefined>;
type Props={searchParams:Promise<DealSearchParams>};
const title="Achadinhos Balcão — Ofertas e promoções";
const description="Encontre produtos e ofertas selecionadas de lojas online. Confira o preço diretamente no site da loja.";
export const dynamic="force-dynamic";

export async function generateMetadata({searchParams}:Props):Promise<Metadata>{
 const query=catalogQuery(await searchParams);
 const canonical=new URL(catalogHref({...query,q:"",sort:"recent",partnerKey:""}),SITE_URL).href;
 const filtered=Boolean(query.q||query.sort!=="recent"||query.partnerKey);
 return {title,description,alternates:{canonical},robots:{index:!filtered,follow:true},openGraph:{title,description,url:canonical,type:"website",locale:"pt_BR",siteName:"Jornal Balcão"}};
}

function pageNumbers(page:number,total:number){
 if(total<=1)return [];
 return [...new Set([1,Math.max(1,page-1),page,Math.min(total,page+1),total])].sort((a,b)=>a-b);
}
export default async function DealsPage({searchParams}:Props){
 const params=await searchParams;
 const query=catalogQuery(params);
 const selected=partnerStores.find(store=>store.key===query.partnerKey);
 const [result,categories,publisher,storeCategories]=await Promise.all([
  listPublicDeals({q:query.q,category:query.category||undefined,sort:query.sort,placement:"catalog",page:query.page,limit:24,partnerKey:query.partnerKey||undefined}).catch(()=>null),
  listDealCategories().catch(()=>[]),
  readAchadinhosPublisher().catch(()=>null),
  selected?Promise.resolve([] as string[]):listStorePromoCategories().catch(()=>[]),
 ]);
 const deals=result?.deals||[];
 const total=result?.total||0;
 const page=result?.page||1;
 const totalPages=result?.totalPages||0;
 const categoryKey=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
 const combinedCategories=[...categories,...storeCategories.filter(name=>!categories.some(category=>categoryKey(category.name)===categoryKey(name))).map(name=>({id:"loja-"+categoryKey(name),slug:"loja-"+categoryKey(name),name}))];
 const activeCategory=combinedCategories.find(category=>category.slug===query.category||category.id===query.category);
 const storeCategory=activeCategory?.name||query.category;
 const storePage=typeof params.lojaPagina==="string"?Math.max(1,Math.min(100000,Math.trunc(Number(params.lojaPagina))||1)):1;
 const storeOffers=selected?null:await listStorePromoCatalog({q:query.q,category:storeCategory,sort:query.sort,page:storePage,limit:12}).catch(()=>null);
 const storeLink=(next:number)=>{const path=catalogHref(query);return path+(path.includes("?")?"&":"?")+"lojaPagina="+next+"#ofertas-lojas";};
 const filtersActive=Boolean(query.q||query.category||query.partnerKey||query.sort!=="recent");
 const link=(nextPage:number)=>catalogHref({...query,page:nextPage});
 return <main className="achadinhos-catalog"><PortalHeader topPlacement={{desktop:"CATEGORIA_TOPO_DESKTOP",mobile:"CATEGORIA_TOPO_MOBILE"}}/><section className="bx-container achadinhos-shell">
  <div className="achadinhos-heading"><h1>Achadinhos Balcão</h1>{publisher&&<a className="achadinhos-publisher" href={"/anunciante/"+encodeURIComponent(publisher.slug)}>Perfil oficial de {publisher.name}</a>}</div>
  <CatalogInstagramStrip/>
  <CatalogFilters initial={{...query,category:activeCategory?.slug||query.category}} categories={combinedCategories}/>
  <nav className="achadinhos-partners" aria-label="Filtrar ofertas por loja"><a className={!selected?"selected":""} aria-current={!selected?"page":undefined} href={catalogHref({...query,partnerKey:"",page:1})}>Todas as lojas</a>{partnerStores.map(store=><a key={store.key} className={selected?.key===store.key?"selected":""} aria-current={selected?.key===store.key?"page":undefined} href={catalogHref({...query,partnerKey:store.key,page:1})}>{store.name}</a>)}</nav>
  <div className="achadinhos-list-head"><div><h2>{selected?`Ofertas de ${selected.name}`:activeCategory?`Promoções de ${activeCategory.name}`:"Todas as promoções"}</h2>{query.q&&<p>Resultados para “{query.q}”</p>}</div><span>{result?`${total.toLocaleString("pt-BR")} ${total===1?"oferta":"ofertas"}`:""}</span></div>
  {!result?<div className="achadinhos-empty" role="status"><ShoppingBag size={32} aria-hidden="true"/><h3>Não foi possível carregar as promoções</h3><p>Tente novamente em alguns instantes.</p><a className="achadinhos-clear" href={catalogHref(query)}>Tentar novamente</a></div>:deals.length?<><div className="achadinhos-list">{deals.map(deal=><DealOffer key={deal.id} deal={deal}/>)}</div>
   {totalPages>1&&<nav className="achadinhos-pagination" aria-label="Páginas de promoções">
    {page>1?<a href={link(page-1)} rel="prev">‹ Anterior</a>:<span aria-disabled="true">‹ Anterior</span>}
    {pageNumbers(page,totalPages).map((number,index,items)=><span key={number} className="achadinhos-page-index">{index>0&&number>items[index-1]+1&&<span aria-hidden="true">…</span>}{number===page?<span aria-current="page" className="selected">{number}</span>:<a href={link(number)}>{number}</a>}</span>)}
    {page<totalPages?<a href={link(page+1)} rel="next">Próxima ›</a>:<span aria-disabled="true">Próxima ›</span>}
   </nav>}
  </>:<div className="achadinhos-empty"><ShoppingBag size={32} aria-hidden="true"/><h3>{selected?`Nenhuma oferta de ${selected.name} no momento`:filtersActive?"Nenhuma oferta correspondente":"Novas ofertas em breve"}</h3><p>{filtersActive?"Altere os filtros para encontrar outros achadinhos.":"Estamos selecionando os próximos achadinhos. Volte para conferir as novidades."}</p>{filtersActive&&<a className="achadinhos-clear" href="/promocoes">Ver todas as ofertas</a>}</div>}
  {storeOffers&&storeOffers.total>0&&<section id="ofertas-lojas" aria-labelledby="ofertas-lojas-title"><div className="achadinhos-list-head"><div><h2 id="ofertas-lojas-title">Ofertas das lojas virtuais</h2>{(query.sort==="popular"||query.sort==="ending")&&<p>As ofertas das lojas são ordenadas por destaque e publicação recente.</p>}</div><span>{storeOffers.total} anúncio(s)</span></div><div className="achadinhos-list">{storeOffers.items.map(item=><StorePromotionCard key={item.id} item={item}/>)}</div>{storeOffers.totalPages>1&&<nav className="achadinhos-pagination" aria-label="Páginas das ofertas das lojas">{storeOffers.page>1&&<a href={storeLink(storeOffers.page-1)}>‹ Anterior</a>}<span>Página {storeOffers.page} de {storeOffers.totalPages}</span>{storeOffers.page<storeOffers.totalPages&&<a href={storeLink(storeOffers.page+1)}>Próxima ›</a>}</nav>}</section>}
  <p className="achadinhos-disclosure">Os preços e a disponibilidade podem mudar a qualquer momento. Confira as condições na loja. Os exemplos demonstrativos não representam ofertas verificadas. Alguns links podem gerar comissão ao Jornal Balcão, sem custo adicional para você. O prazo de destaque de cada oferta no Balcão é editorial e não indica a validade do preço ou da oferta na loja.</p>
 </section><PortalFooter/></main>;
}
