import {searchPublicGlobal,globalSearchPreview,type GlobalSearchMatch} from "../../db/public-global-search";
import {CompactCard,ListingsBootstrap,PortalHeader,PortalFooter} from "../shared";
import {fromApi} from "../listing-presentation";
import BannerSlot from "../banner-slot";
import SearchOfferCard from "./search-offer-card";
import DemoSearchCard from "./demo-search-card";

export const SEARCH_RESULTS_PER_PAGE=48;
export default async function ListingSearchGrid({query,page:requestedPage}:{query:string;page:number}){
 const page=Math.max(1,Math.min(100000,Number.isFinite(requestedPage)?Math.trunc(requestedPage):1));
 const result=await searchPublicGlobal(query,{limit:SEARCH_RESULTS_PER_PAGE,offset:(page-1)*SEARCH_RESULTS_PER_PAGE});
 const totalPages=Math.max(1,Math.ceil(result.total/SEARCH_RESULTS_PER_PAGE));
 // A visitor following an outdated pagination link can return to the last available page.
 const safePage=Math.min(page,totalPages);
 const rows=safePage===page?result.data:(await searchPublicGlobal(query,{limit:SEARCH_RESULTS_PER_PAGE,offset:(safePage-1)*SEARCH_RESULTS_PER_PAGE})).data;
 const render=(result:GlobalSearchMatch)=>result.kind==="demo"?<DemoSearchCard key={result.item.id} item={globalSearchPreview(result)}/>:result.kind==="deal"?<SearchOfferCard key={"deal:"+result.item.id} offer={globalSearchPreview(result)}/>:<CompactCard key={result.item.id} item={fromApi(result.item)}/>;
 const href=(n:number)=>`/anuncios?busca=${encodeURIComponent(query)}&pagina=${n}`;
 return <ListingsBootstrap data={[]}><main className="listing-search-page">
  <PortalHeader topPlacement={{desktop:"CATEGORIA_TOPO_DESKTOP",mobile:"CATEGORIA_TOPO_MOBILE"}}/>
  <section className="page-shell listing-search-shell">
   <header className="listing-search-header"><div><a href="/anuncios">Todos os anúncios</a><h1>Resultados para “{query}”</h1><p role="status">{result.total.toLocaleString("pt-BR")} {result.total===1?"resultado encontrado":"resultados encontrados"}: {result.listingTotal} {result.listingTotal===1?"anúncio":"anúncios"} e {result.dealTotal} {result.dealTotal===1?"oferta":"ofertas"}{result.demoTotal>0?", "+result.demoTotal+" "+(result.demoTotal===1?"demonstração":"demonstrações"):""} em todas as categorias</p></div><span>Mais recentes primeiro</span></header>
   {rows.length?<><div className="results-grid generic-results grid-view listing-search-grid">{rows.slice(0,24).map(render)}</div>
    <BannerSlot placement="CATEGORIA_MEIO_DESKTOP" mobilePlacement="CATEGORIA_MEIO_MOBILE"/>
    {rows.length>24&&<div className="results-grid generic-results grid-view listing-search-grid">{rows.slice(24).map(render)}</div>}</>:<div className="empty-state"><h2>Nenhum anúncio ou oferta encontrado</h2><p>Tente um termo mais amplo ou consulte todos os anúncios.</p><a className="bx-btn bx-btn-primary" href="/anuncios">Ver todos os anúncios</a></div>}
   {totalPages>1&&<nav className="listing-search-pagination" aria-label="Páginas dos resultados"><a aria-disabled={safePage<=1} href={safePage>1?href(safePage-1):undefined}>‹ Anterior</a><strong>Página {safePage} de {totalPages}</strong><a aria-disabled={safePage>=totalPages} href={safePage<totalPages?href(safePage+1):undefined}>Próxima ›</a></nav>}
   <BannerSlot placement="CATEGORIA_RODAPE_DESKTOP" mobilePlacement="CATEGORIA_RODAPE_MOBILE"/>
  </section>
  <PortalFooter/>
 </main></ListingsBootstrap>;
}
