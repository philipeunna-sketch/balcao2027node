"use client";
import {useEffect,useMemo,useState,type FormEvent} from "react";
import {plainNewsText,validatedNewsDate} from "../../lib/news-publication";
import type {WordPressNewsPost} from "../../lib/wordpress-news";
import NewsArticleEditor from "./news-article-editor";
import "./news-manager.css";
type Metric={sessions:number;pageviews:number};
const blank:WordPressNewsPost={id:0,slug:"",title:"",subtitle:"",excerpt:"",content:"",image:"",imageAlt:"",date:"",modified:"",author:"Jornal Balcão",sourceLink:"",link:"",sourceName:"Jornal Balcão",category:""};
function sourceName(post:WordPressNewsPost){
 if(post.sourceName)return plainNewsText(post.sourceName);
 try{const hostname=new URL(post.sourceLink).hostname.replace(/^www\./,"");return hostname==="balcaonews.com.br"?"Balcão News":hostname;}catch{return "Jornal Balcão";}
}
const format=(n:number)=>n.toLocaleString("pt-BR");
export default function NewsManager({onSettings}:{onSettings:()=>void}){
 const [posts,setPosts]=useState<WordPressNewsPost[]>([]),[categories,setCategories]=useState<string[]>([]);
 const [metrics,setMetrics]=useState<Record<string,Metric>|null>(null),[metricError,setMetricError]=useState(false);
 const [query,setQuery]=useState(""),[source,setSource]=useState(""),[category,setCategory]=useState(""),[page,setPage]=useState(1);
 const [editing,setEditing]=useState<WordPressNewsPost|null>(null),[fromUrl,setFromUrl]=useState(false),[loading,setLoading]=useState(true),[deleting,setDeleting]=useState<number|null>(null),[notice,setNotice]=useState("");
 async function loadMetrics(){setMetricError(false);try{const response=await fetch("/api/admin/news-metrics",{cache:"no-store"});const data=await response.json();if(!response.ok||!data.metrics)throw Error();setMetrics(data.metrics);}catch{setMetricError(true);setMetrics(null);}}
 async function load(){setLoading(true);try{const response=await fetch("/api/admin/news-settings",{cache:"no-store"});const data=await response.json();if(!response.ok)throw Error(data.error||"Não foi possível carregar as matérias.");setPosts(Array.isArray(data.posts)?data.posts:[]);setCategories(Array.isArray(data.categories)?data.categories.filter((x:unknown)=>typeof x==="string"):[]);}catch(error){setNotice(error instanceof Error?error.message:"Não foi possível carregar as matérias.");}finally{setLoading(false);}}
 useEffect(()=>{void load();void loadMetrics();},[]);
 const sources=useMemo(()=>[...new Set(posts.map(sourceName))].sort(),[posts]);
 const filtered=useMemo(()=>{const normalized=query.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return posts.filter(p=>(!source||sourceName(p)===source)&&(!category||p.category===category)&&(!normalized||plainNewsText(p.title).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(normalized)));},[posts,query,source,category]);
 const pages=Math.max(1,Math.ceil(filtered.length/25)),safePage=Math.min(page,pages),visible=filtered.slice((safePage-1)*25,safePage*25);
 const total=useMemo(()=>metrics===null?null:posts.reduce((sum,p)=>({sessions:sum.sessions+(metrics[p.slug]?.sessions||0),pageviews:sum.pageviews+(metrics[p.slug]?.pageviews||0)}),{sessions:0,pageviews:0}),[posts,metrics]);
 // Sum of per-article sessions, not deduplicated audience for the entire site.
 async function remove(post:WordPressNewsPost){
  if(deleting!==null||!window.confirm('Remover a matéria “'+plainNewsText(post.title)+'” do site? Ela deixará de aparecer nos feeds e não será reimportada.'))return;
  setDeleting(post.id);setNotice("");
  try{const response=await fetch("/api/admin/news-settings/articles?id="+encodeURIComponent(post.id),{method:"DELETE"});const data=await response.json();if(!response.ok||!Array.isArray(data.posts))throw Error(data.error||"Não foi possível remover a matéria.");setPosts(data.posts);setNotice("Matéria removida do site.");}
  catch(error){setNotice(error instanceof Error?error.message:"Não foi possível remover a matéria.");}finally{setDeleting(null);}
 }
 function start(url:boolean){setFromUrl(url);setEditing({...blank});setNotice("");}
 if(editing)return <NewsArticleEditor key={editing.id===0?"new":editing.id} post={editing} categories={categories} openFromUrl={fromUrl} metrics={editing.slug&&metrics?metrics[editing.slug]||{sessions:0,pageviews:0}:undefined} onSaved={next=>{setPosts(next);setEditing(null);setNotice(editing.id===0?"Matéria publicada.":"Matéria atualizada.");void loadMetrics();}} onCancel={()=>{setEditing(null);setFromUrl(false);}}/>;
 return <section className="admin-section news-manager">
  <header className="admin-section-head"><div><span className="hero-kicker">Conteúdo editorial</span><h1>Matérias do site</h1><p>Gerencie notícias importadas e publicações próprias.</p></div><div className="news-manager-actions"><button type="button" className="soft-button" onClick={()=>start(true)}>Gerar matéria com IA</button><button type="button" className="primary-button" onClick={()=>start(false)}>+ Adicionar nova matéria</button></div></header>
  {notice&&<p role="status" className="integration-status">{notice}</p>}
  <div className="news-manager-kpis"><article><small>Matérias publicadas</small><strong>{format(posts.length)}</strong></article><article><small>Sessões por matéria somadas</small><strong>{total?format(total.sessions):"—"}</strong></article><article><small>Pageviews das matérias</small><strong>{total?format(total.pageviews):"—"}</strong></article></div>
  <p className="settings-help">As métricas refletem os acessos registrados pelo portal, respeitando o consentimento de análise. Uma sessão pode visitar mais de uma matéria.</p>
  {metricError&&<p role="status">Métricas temporariamente indisponíveis. <button type="button" className="soft-button" onClick={()=>void loadMetrics()}>Tentar novamente</button></p>}
  <div className="panel-card news-manager-panel"><header><h2>Matérias cadastradas <small>({format(filtered.length)})</small></h2><div className="news-manager-actions"><button type="button" className="soft-button" onClick={()=>{void load();void loadMetrics();}}>Atualizar lista</button><button type="button" className="soft-button" onClick={onSettings}>Configurar origem WordPress</button></div></header>
   <div className="news-manager-filters"><label>Pesquisar título<input type="search" placeholder="Buscar matéria" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><label>Origem<select value={source} onChange={e=>{setSource(e.target.value);setPage(1);}}><option value="">Todas</option>{sources.map(x=><option key={x}>{x}</option>)}</select></label><label>Categoria<select value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}><option value="">Todas</option>{categories.map(x=><option key={x}>{x}</option>)}</select></label></div>
   <div className="news-manager-table-wrap"><table className="news-manager-table"><thead><tr><th>Foto</th><th>Matéria</th><th>Origem</th><th>Sessões</th><th>Pageviews</th><th>Ações</th></tr></thead><tbody>{visible.map(post=><tr key={post.id}><td><img src={post.image||"/logo-balcao.jpg"} alt="" loading="lazy" onError={e=>{if(!e.currentTarget.src.endsWith("/logo-balcao.jpg"))e.currentTarget.src="/logo-balcao.jpg";}}/></td><td><strong>{plainNewsText(post.title)}</strong><small>{validatedNewsDate(post.date)?new Date(validatedNewsDate(post.date)!).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Sem data"}{post.category?" · "+post.category:""}{post.editorEditedAt?" · Editada":""}</small></td><td>{sourceName(post)}</td><td>{metrics===null?"—":format(metrics[post.slug]?.sessions||0)}</td><td>{metrics===null?"—":format(metrics[post.slug]?.pageviews||0)}</td><td><div className="news-manager-row-actions"><a className="soft-button" href={"/noticias/"+encodeURIComponent(post.slug)} target="_blank" rel="noreferrer">Ver matéria</a><button type="button" className="soft-button" onClick={()=>{setFromUrl(false);setEditing(post);}}>Editar</button><button type="button" className="news-remove" disabled={deleting!==null} onClick={()=>void remove(post)}>{deleting===post.id?"Removendo…":"Remover"}</button></div></td></tr>)}</tbody></table></div>
   {!visible.length&&<p className="news-manager-empty">{loading?"Carregando matérias…":"Nenhuma matéria encontrada."}</p>}
   {pages>1&&<footer className="news-manager-pagination"><button type="button" className="soft-button" disabled={safePage===1} onClick={()=>setPage(safePage-1)}>Anterior</button><span>{safePage} de {pages}</span><button type="button" className="soft-button" disabled={safePage===pages} onClick={()=>setPage(safePage+1)}>Próxima</button></footer>}
  </div>
 </section>;
}

export function NewsWordPressSettings(){
 const [url,setUrl]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 useEffect(()=>{let active=true;fetch("/api/admin/news-settings",{cache:"no-store"}).then(r=>r.json()).then(d=>{if(active&&typeof d.wordpressApi==="string")setUrl(d.wordpressApi);}).catch(()=>{if(active)setNotice("Não foi possível carregar a configuração.");});return()=>{active=false;};},[]);
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setNotice("");try{const r=await fetch("/api/admin/news-settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({wordpressApi:url})});const d=await r.json();if(!r.ok)throw Error(d.error||"Não foi possível sincronizar.");setNotice("Configuração salva. Matérias sincronizadas sem duplicar ou substituir edições locais.");}catch(error){setNotice(error instanceof Error?error.message:"Não foi possível sincronizar.");}finally{setBusy(false);}}
 return <form className="panel-card admin-form news-settings" onSubmit={save}><h2>Importação de notícias do WordPress</h2><p className="settings-help">Configure o endereço da fonte das matérias. A sincronização preserva edições manuais e não restaura matérias removidas.</p><label>URL do WordPress ou endpoint<input type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://balcaonews.com.br" required/></label><button className="primary-button" disabled={busy}>{busy?"Sincronizando…":"Salvar e importar matérias"}</button>{notice&&<p role="status">{notice}</p>}</form>;
}
