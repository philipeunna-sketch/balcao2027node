import {partnerStores} from "../../lib/deals";

export const DEAL_SORTS=[
 ["recent","Mais recentes"],["popular","Mais acessadas"],["ending","Destaques terminando"],["price-desc","Maior preço"],["price-asc","Menor preço"],["oldest","Mais antigas"]
] as const;
export type DealSort=(typeof DEAL_SORTS)[number][0];
export type CatalogQuery={q:string;category:string;sort:DealSort;partnerKey:string;page:number};
type Params=Record<string,string|string[]|undefined>;
const first=(value:Params[string])=>typeof value==="string"?value:"";
export function catalogQuery(params:Params):CatalogQuery{
 const sort=first(params.ordem),rawPage=Number(first(params.page)||first(params.pagina));
 const category=first(params.categoria).trim().slice(0,120);
 const partner=first(params.loja);
 return {q:first(params.q||params.busca).trim().slice(0,100),category,sort:DEAL_SORTS.some(([key])=>key===sort)?sort as DealSort:"recent",partnerKey:partnerStores.some(p=>p.key===partner)?partner:"",page:Number.isSafeInteger(rawPage)&&rawPage>0?Math.min(rawPage,100_000):1};
}
export function catalogHref(query:CatalogQuery):string{
 const params=new URLSearchParams();
 if(query.category)params.set("categoria",query.category);
 if(query.q)params.set("q",query.q);
 if(query.sort!=="recent")params.set("ordem",query.sort);
 if(query.partnerKey)params.set("loja",query.partnerKey);
 if(query.page>1)params.set("page",String(query.page));
 return "/promocoes"+(params.size?"?"+params.toString():"");
}
