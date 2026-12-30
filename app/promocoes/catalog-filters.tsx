"use client";

import {useEffect,useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {Search} from "lucide-react";
import {catalogHref,DEAL_SORTS,type CatalogQuery,type DealSort} from "./catalog-query";

export default function CatalogFilters({initial,categories}:{initial:CatalogQuery;categories:{id:string;name:string;slug:string}[]}){
 const router=useRouter(),[pending,startTransition]=useTransition();
 const [q,setQ]=useState(initial.q),[category,setCategory]=useState(initial.category),[sort,setSort]=useState(initial.sort);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),typing=useRef(false);
 const snapshot=useRef(initial);
 useEffect(()=>{
  snapshot.current=initial;
  if(!typing.current)setQ(initial.q);
  setCategory(initial.category);
  setSort(initial.sort);
 },[initial.q,initial.category,initial.sort,initial.partnerKey,initial.page]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 function navigate(values:Partial<Pick<CatalogQuery,"q"|"category"|"sort">>,replace=false){
  if(timer.current)clearTimeout(timer.current);
  const next={...snapshot.current,q,category,sort,...values,page:1};
  snapshot.current=next;
  const href=catalogHref(next);
  startTransition(()=>replace?router.replace(href,{scroll:false}):router.push(href,{scroll:false}));
 }
 return <form className="achadinhos-filters" role="search" aria-label="Filtrar promoções" action="/promocoes" onSubmit={e=>{e.preventDefault();typing.current=false;navigate({q:q.trim()});}}>
   {initial.partnerKey&&<input type="hidden" name="loja" value={initial.partnerKey}/>}
   <label>Categoria<select name="categoria" value={category} onChange={e=>{const value=e.target.value;setCategory(value);typing.current=false;navigate({category:value,q:q.trim()});}}>
    <option value="">Todas as categorias</option>{categories.map(entry=><option key={entry.id} value={entry.slug}>{entry.name}</option>)}
   </select></label>
   <label>Buscar promoção<div className="achadinhos-search-box"><Search size={19} aria-hidden="true"/><input name="q" type="search" value={q} placeholder="Digite o nome do produto…" maxLength={100} onFocus={()=>{typing.current=true;}} onBlur={()=>{typing.current=false;}} onChange={e=>{const value=e.target.value;setQ(value);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>navigate({q:value.trim()},true),250);}}/><button type="submit" className="achadinhos-search-submit" aria-label="Buscar promoções">Buscar</button></div></label>
   <label>Ordenar por<select name="ordem" value={sort} onChange={e=>{const value=e.target.value as DealSort;setSort(value);typing.current=false;navigate({sort:value,q:q.trim()});}}>
    {DEAL_SORTS.map(([key,label])=><option key={key} value={key}>{label}</option>)}
   </select></label>
   <span className="achadinhos-filter-status" role="status" aria-live="polite">{pending?"Buscando promoções…":""}</span>
 </form>;
}
