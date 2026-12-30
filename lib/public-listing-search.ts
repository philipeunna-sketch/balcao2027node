// One public search definition for autocomplete and the full results grid.
type SearchableListing={
 id:string;title?:string|null;description?:string|null;category?:string|null;subcategory?:string|null;
 locationLabel?:string|null;location?:string|null;createdAt?:string|null;status?:string|null;
 negotiationType?:string|null;attributes?:Record<string,string|number|boolean>|null;features?:string[]|null;
};
export function normalizeListingSearch(value:unknown){return String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g," ").trim();}
export function listingSearchTerms(value:string){return [...new Set(normalizeListingSearch(value).split(/\s+/).filter(Boolean))].slice(0,8);}
export function listingSearchText(item:SearchableListing){
 const attributes=Object.entries(item.attributes||{}).filter(([k,v])=>!/url|link|token|email|phone|whatsapp|cpf|cnpj|password/i.test(k)&&typeof v!=="boolean").map(([,v])=>v);
 return normalizeListingSearch([item.title,item.description,item.category,item.subcategory,item.locationLabel??item.location,item.negotiationType,...attributes,...(item.features||[])].filter(v=>v!=null).join(" "));
}
export function matchesListingSearch(item:SearchableListing,terms:readonly string[]){const content=listingSearchText(item);return terms.every(term=>content.includes(term));}
const date=(value?:string|null)=>{const n=Date.parse(value||"");return Number.isFinite(n)?n:0;};
export function recentListingOrder(a:SearchableListing,b:SearchableListing){return date(b.createdAt)-date(a.createdAt)||a.id.localeCompare(b.id);}
export function buildPublicSearchIndex<T extends SearchableListing>(items:readonly T[]){
 const seen=new Map<string,T>();
 for(const item of items){if(item.id&&item.status==="active")seen.set(item.id,item);}
 return [...seen.values()].sort(recentListingOrder).map(item=>({item,text:listingSearchText(item)}));
}
export function searchPublicIndex<T extends SearchableListing>(index:readonly {item:T;text:string}[],query:string,options:{limit?:number;offset?:number;city?:string}={}){
 const limit=Math.min(100,Math.max(1,Math.trunc(options.limit||48)));
 const offset=Math.max(0,Math.trunc(options.offset||0));
 const matched=matchingPublicSearchIndex(index,query,options.city);
 return {data:matched.slice(offset,offset+limit),total:matched.length};
}
/** Full, already sorted public matches for the merged global catalogue.
 * The API callers still slice a bounded result before serialization. */
export function matchingPublicSearchIndex<T extends SearchableListing>(index:readonly {item:T;text:string}[],query:string,cityValue?:string):T[]{
 const terms=listingSearchTerms(query);
 if(!terms.length)return [];
 const city=normalizeListingSearch(cityValue);
 return index.filter(({item,text})=>terms.every(term=>text.includes(term))&&(!city||normalizeListingSearch(item.locationLabel??item.location).includes(city))).map(entry=>entry.item);
}
