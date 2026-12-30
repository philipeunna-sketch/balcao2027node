import { DEFAULT_AVATAR,isSelectableAvatar } from "../../lib/avatar-defaults";
/* eslint-disable @next/next/no-img-element */
import { listAdvertisers, type AdvertiserSort } from "../../db/advertisers";
import { PortalHeader,PortalFooter,OptimizedImage } from "../shared";
import type { Metadata } from "next";
import {Search} from "lucide-react";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Anunciantes | Jornal Balcão",description:"Conheça os anunciantes do Jornal Balcão e veja seus anúncios publicados."};
const choices:{key:AdvertiserSort;label:string}[]=[{key:"recentes",label:"Mais recentes"},{key:"antigos",label:"Mais antigos"},{key:"acessados",label:"Mais acessados"}];
export default async function Directory({searchParams}:{searchParams:Promise<{ordem?:string;pagina?:string;q?:string}>}){
 const query=await searchParams;
 const sort=choices.some(c=>c.key===query.ordem)?query.ordem as AdvertiserSort:"recentes";
 const page=Math.max(1,Math.min(100000,Math.floor(Number(query.pagina)||1))),pageSize=24;
 const search=typeof query.q==="string"?query.q.trim().slice(0,120):"";
 const {items,total}=await listAdvertisers(sort,page,pageSize,search);
 const pages=Math.max(1,Math.ceil(total/pageSize));
 function href(order:AdvertiserSort=sort,number=1,term=search){
  const params=new URLSearchParams({ordem:order});if(term)params.set("q",term);if(number>1)params.set("pagina",String(number));return "/anunciantes?"+params.toString();
 }
 return <main><PortalHeader/><section className="advertiser-profile-shell"><header className="advertiser-listing-head"><div><span>Jornal Balcão</span><h1>Anunciantes</h1></div><nav aria-label="Ordenar anunciantes" style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>{choices.map(c=><a key={c.key} className={sort===c.key?"primary-button":"soft-button"} aria-current={sort===c.key?"true":undefined} href={href(c.key)}>{c.label}</a>)}</nav></header>
 <form action="/anunciantes" method="get" role="search" className="advertiser-directory-search">
  <input type="hidden" name="ordem" value={sort}/>
  <label htmlFor="advertiser-search"><Search aria-hidden="true" size={20}/><input id="advertiser-search" name="q" type="search" aria-label="Pesquisar pelo nome do anunciante" defaultValue={search} placeholder="Pesquisar pelo nome do anunciante" maxLength={120}/></label>
  <button type="submit" className="primary-button">Pesquisar</button>
  {search&&<a className="soft-button" href={href(sort,1,"")}>Limpar busca</a>}
 </form>
 {search&&<p className="advertiser-search-result" role="status">{total} anunciante{total===1?" encontrado":"s encontrados"} para “{search}”.</p>}
 {items.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:16,margin:"24px 0"}}>{items.map(item=><a key={item.slug} href={"/anunciante/"+item.slug} style={{border:"1px solid #e2e8f0",borderRadius:5,padding:20,display:"flex",flexDirection:"column",alignItems:"center",gap:12,textAlign:"center",color:"inherit",textDecoration:"none",background:"white"}}><OptimizedImage src={item.profileImageUrl||DEFAULT_AVATAR} fallbackSources={[DEFAULT_AVATAR]} alt={isSelectableAvatar(item.profileImageUrl||DEFAULT_AVATAR)?"Avatar padrão ilustrativo":""} width={76} height={76} loading="lazy" style={{width:76,height:76,borderRadius:"50%",objectFit:"cover"}}/><strong>{item.name}</strong></a>)}</div>:<div className="empty-state"><h2>Nenhum anunciante encontrado</h2>{search&&<p>Tente outro nome ou limpe a busca.</p>}</div>}
 {pages>1&&<nav aria-label="Paginação de anunciantes" style={{display:"flex",gap:16,justifyContent:"center",alignItems:"center",margin:"24px 0"}}>{page>1&&<a href={href(sort,page-1)}>Anterior</a>}<span>Página {Math.min(page,pages)} de {pages}</span>{page<pages&&<a href={href(sort,page+1)}>Próxima</a>}</nav>}</section><PortalFooter/></main>;
}
