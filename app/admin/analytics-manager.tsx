"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { BarChart3, CheckCircle2, Eye, ExternalLink, FileKey, Globe, RefreshCw, Search, Users } from "lucide-react";
import { categoryPath, listingPath } from "../../lib/listing-url";
import "./analytics-manager.css";

type Category={name:string;subs?:string[]};
type Period="today"|"yesterday"|"7d"|"month"|"quarter"|"year"|"custom";
type DataSource="local"|"ga4";
type Row={path:string;pageviews:number;sessions:number;users?:number};
type Day={date:string;label?:string;pageviews:number;sessions:number;users?:number};
type LocalReport={generatedAt:string;period:{start:string;end:string;timeZone:string;granularity:string};summary:{activeVisitors:number;pageviews:number;sessions:number;totalPageviews:number;totalSessions:number;activeListings:number};series:Day[];topPages:Row[];activePages:{path:string;visitors:number}[];listings:{id:string;slug:string;title:string;pageviews:number;sessions:number}[];popularSearches:{term:string;searches:number}[]};
type GoogleConfig={propertyId:string;configured:boolean;enabled:boolean;credentialHint:string;encryptionReady:boolean;lastTestAt:string;lastSyncAt:string};
type GoogleReport={startDate:string;endDate:string;path?:string;matchType?:string;totals:{pageviews:number;sessions:number;users:number};daily:Day[];topPages:Row[];activeUsers:number|null;generatedAt:string;warnings?:string[];thresholded?:boolean};
type Filter={range:Period;start:string;end:string;section:string;category:string;path:string;matchType:"exact"|"prefix"|"search"};
const number=(x:number|null|undefined)=>x==null?"—":x.toLocaleString("pt-BR");
const time=(x?:string)=>x?new Date(x).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Ainda não realizado";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const initialFilter=():Filter=>({range:"7d",start:today(),end:today(),section:"",category:"",path:"",matchType:"exact"});
const gaUrl="/api/admin/analytics/ga4";
async function jsonFetch<T>(url:string,init?:RequestInit):Promise<T>{
 const response=await fetch(url,{cache:"no-store",...init});
 const data=await response.json().catch(()=>({}));
 if(!response.ok) throw new Error(typeof data.error==="string"?data.error:"Não foi possível consultar os dados.");
 return data as T;
}
function gaPost<T>(body:Record<string,unknown>){return jsonFetch<T>(gaUrl,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}
function dateLabel(value:string){if(/^\d{8}$/.test(value))return value.slice(6,8)+"/"+value.slice(4,6);if(/^\d{4}-\d\d-\d\d$/.test(value))return value.slice(8)+"/"+value.slice(5,7);return value;}

export function GA4Connection({onChanged}:{onChanged?:(config:GoogleConfig)=>void}){
 const [config,setConfig]=useState<GoogleConfig|null>(null);
 const [propertyId,setPropertyId]=useState("");
 const [credentials,setCredentials]=useState("");
 const [enabled,setEnabled]=useState(true);
 const [busy,setBusy]=useState("");
 const [status,setStatus]=useState("");
 const [error,setError]=useState(false);
 const [fileName,setFileName]=useState("");
 const inputRef=useRef<HTMLInputElement>(null);
 function apply(c:GoogleConfig){setConfig(c);onChanged?.(c);}
 useEffect(()=>{let active=true;jsonFetch<{config:GoogleConfig}>(gaUrl).then(({config:c})=>{if(active){apply(c);setPropertyId(c.propertyId);setEnabled(c.configured?c.enabled:true);}}).catch(e=>{if(active){setError(true);setStatus(e.message)}});return()=>{active=false}},[]);
 async function act(action:"save"|"test"|"sync"|"remove"){
  setBusy(action);setError(false);setStatus("");
  try{
   const base={action,propertyId:propertyId.trim(),credentials:credentials||undefined,enabled};
   const body=action==="sync"?{action,startDate:today(),endDate:today(),realtime:true}:action==="remove"?{action,confirm:"REMOVER",confirmation:"REMOVER"}:base;
   const result=await gaPost<{ok:true;config:GoogleConfig;report?:GoogleReport}>(body);
   if(action==="test"){const saved=await jsonFetch<{config:GoogleConfig}>(gaUrl);apply(saved.config);}else apply(result.config);
   if(action==="save"||action==="remove"){setCredentials("");setFileName("");if(inputRef.current)inputRef.current.value="";setPropertyId(result.config.propertyId);setEnabled(result.config.enabled);}
   setStatus(action==="save"?"Configuração salva com segurança. Teste a conexão com o Google.":action==="test"?"Conexão com o GA4 validada.":action==="sync"?"Consulta de hoje sincronizada com sucesso. Gere relatórios na seção Analytics.":"Integração removida.");
  }catch(e){setError(true);setStatus(e instanceof Error?e.message:"Falha ao consultar o Google.");}finally{setBusy("");}
 }
 return <section className="panel-card ga4-config">
  <div className="analytics-panel-head"><div><span className="hero-kicker">Integração de relatórios</span><h2>Google Analytics Data API (GA4)</h2><p>Importe métricas oficiais da propriedade, com permissão somente de leitura.</p></div><span className={"ga4-badge "+(config?.configured&&config.enabled?"ga4-on":"")}>{config?.configured?(config.enabled?"Configurada":"Desativada"):"Não conectada"}</span></div>
  <div className="analytics-form-grid ga4-fields">
   <label>ID numérico da propriedade GA4<input value={propertyId} onChange={e=>setPropertyId(e.target.value)} inputMode="numeric" pattern="[0-9]+" placeholder="Ex.: 123456789" autoComplete="off"/><small>Administrador › Detalhes da propriedade. Não é o ID G- de medição.</small></label>
   <label>Credencial JSON da conta de serviço<input ref={inputRef} type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>25_000){setError(true);setStatus("Arquivo de credencial muito grande.");e.target.value="";return;}try{setCredentials(await f.text());setFileName(f.name);setStatus("");}catch{setError(true);setStatus("Não foi possível ler o arquivo.")}}}/><small>{fileName?"Arquivo selecionado: "+fileName:config?.credentialHint||"Selecione o JSON baixado do Google Cloud."} A chave permanece protegida no servidor.</small></label>
   <label className="ga4-paste">Ou cole o JSON da credencial<textarea className="ga4-secret" value={credentials} onChange={e=>{setCredentials(e.target.value);setFileName("");}} rows={3} autoComplete="off" spellCheck={false} placeholder={config?.configured?"Deixe vazio para manter a credencial atual":"Cole aqui o JSON da conta de serviço"}/></label>
   <label className="ga4-enable"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Ativar relatórios do Google Analytics</label>
  </div>
  <p className="ga4-help">No Google Cloud, habilite a <a href="https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart?account_type=service" target="_blank" rel="noreferrer">Google Analytics Data API <ExternalLink size={12}/></a>, crie uma conta de serviço e conceda a ela acesso de Leitor na propriedade GA4. Não envie a chave por chat.</p>
  {config&&!config.encryptionReady?<p className="analytics-error">O servidor precisa de uma chave de criptografia antes de salvar a credencial.</p>:null}
  <div className="analytics-actions"><button type="button" className="primary-button" disabled={!!busy||!propertyId||!config?.encryptionReady||(!credentials&&!config.configured)} onClick={()=>void act("save")}><FileKey size={16}/> {busy==="save"?"Salvando…":"Salvar integração"}</button><button type="button" className="soft-button" disabled={!!busy||!propertyId||(!credentials&&!config?.configured)} onClick={()=>void act("test")}><CheckCircle2 size={16}/> {busy==="test"?"Testando…":"Testar conexão"}</button><button type="button" className="soft-button" disabled={!!busy||!config?.configured||!config.enabled} onClick={()=>void act("sync")}><RefreshCw size={16}/> {busy==="sync"?"Sincronizando…":"Sincronizar dados"}</button>{config?.configured?<button type="button" className="soft-button ga4-remove" disabled={!!busy} onClick={()=>{if(window.confirm("Remover apenas a credencial de relatórios GA4 deste painel? O rastreamento do site continuará configurado."))void act("remove")}}>Remover integração</button>:null}</div>
  <div className="analytics-connection-times"><small>Último teste: {time(config?.lastTestAt)}</small><small>Última sincronização: {time(config?.lastSyncAt)}</small></div>
  {status?<p className={error?"analytics-error":"analytics-success"} role="status">{status}</p>:null}
 </section>;
}

type MeasurementSettings={analyticsConfigured:boolean;analyticsHint?:string;analyticsMobileConfigured:boolean;analyticsMobileHint?:string;analyticsDesktopConfigured:boolean;analyticsDesktopHint?:string};
export function GA4TrackingSettings(){
 const [config,setConfig]=useState<MeasurementSettings|null>(null);
 const [principal,setPrincipal]=useState(""),[mobile,setMobile]=useState(""),[desktop,setDesktop]=useState("");
 const [clearMobile,setClearMobile]=useState(false),[clearDesktop,setClearDesktop]=useState(false);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState(false);
 useEffect(()=>{jsonFetch<MeasurementSettings>("/api/admin/seo-settings").then(setConfig).catch(e=>{setError(true);setStatus(e.message)})},[]);
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setStatus("");setError(false);try{
  const next=await jsonFetch<MeasurementSettings>("/api/admin/seo-settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({analyticsCode:principal,analyticsMobileCode:mobile,analyticsDesktopCode:desktop,analyticsMobileClear:clearMobile,analyticsDesktopClear:clearDesktop})});
  setConfig(next);setPrincipal("");setMobile("");setDesktop("");setClearMobile(false);setClearDesktop(false);setStatus("Códigos de rastreamento salvos.");
 }catch(e){setError(true);setStatus(e instanceof Error?e.message:"Não foi possível salvar.");}finally{setBusy(false)}}
 return <form className="panel-card ga4-config" onSubmit={submit}>
  <div className="analytics-panel-head"><div><h2>Códigos de rastreamento GA4</h2><p>Informe o ID G- ou o script oficial. O site seleciona apenas um código por dispositivo e respeita o consentimento. Para reunir os relatórios, use fluxos da mesma propriedade GA4.</p></div></div>
  <div className="analytics-form-grid ga4-fields">
   <label className="ga4-paste">Script principal<textarea rows={4} value={principal} onChange={e=>setPrincipal(e.target.value)} maxLength={10000} placeholder={config?.analyticsConfigured?"Configurado "+(config.analyticsHint||"")+" — deixe vazio para manter":"G-XXXXXXXXXX ou script oficial"}/><small>Usado quando não houver configuração específica para o dispositivo.</small></label>
   <label>Script para celular<textarea rows={4} value={mobile} onChange={e=>{setMobile(e.target.value);setClearMobile(false)}} maxLength={10000} placeholder={config?.analyticsMobileConfigured?"Configurado "+(config.analyticsMobileHint||"")+" — deixe vazio para manter":"Opcional; usa o principal se vazio"}/></label>
   <label>Script para desktop<textarea rows={4} value={desktop} onChange={e=>{setDesktop(e.target.value);setClearDesktop(false)}} maxLength={10000} placeholder={config?.analyticsDesktopConfigured?"Configurado "+(config.analyticsDesktopHint||"")+" — deixe vazio para manter":"Opcional; usa o principal se vazio"}/></label>
   {config?.analyticsMobileConfigured?<label className="ga4-enable"><input type="checkbox" checked={clearMobile} onChange={e=>{setClearMobile(e.target.checked);if(e.target.checked)setMobile("")}}/> Remover código específico do celular</label>:null}
   {config?.analyticsDesktopConfigured?<label className="ga4-enable"><input type="checkbox" checked={clearDesktop} onChange={e=>{setClearDesktop(e.target.checked);if(e.target.checked)setDesktop("")}}/> Remover código específico do desktop</label>:null}
  </div>
  <div className="analytics-actions"><button type="submit" className="primary-button" disabled={busy||!config}>{busy?"Salvando…":"Salvar códigos de rastreamento"}</button></div>
  {status?<p role="status" className={error?"analytics-error":"analytics-success"}>{status}</p>:null}
 </form>;
}

function filterPath(filter:Filter):{path:string;matchType:Filter["matchType"]}{
 if(filter.path.trim()){
  const raw=filter.path.trim();
  if(filter.matchType==="search")return {path:raw,matchType:"search"};
  const url=new URL(raw,"https://jornalbalcao.com.br");
  return {path:url.pathname.replace(/\/+$/,"")||"/",matchType:filter.matchType};
 }
 if(filter.category) return {path:categoryPath(filter.category),matchType:"prefix"};
 const paths:Record<string,string>={home:"/",listings:"/anuncio",category:"/categoria",news:"/noticias",videos:"/videos",stores:"/loja",offers:"/promocoes",search:"/busca"};
 return {path:paths[filter.section]||"",matchType:filter.section==="home"?"exact":"prefix"};
}

function PageTable({rows,onSelect,google=false}:{rows:Row[];onSelect:(path:string)=>void;google?:boolean}){
 return <div className="analytics-data-table"><table><thead><tr><th>Página</th><th>Visualizações</th><th>Sessões</th>{google?<th>Usuários</th>:null}<th></th></tr></thead><tbody>{rows.map(row=><tr key={row.path}><td><button type="button" className="analytics-path" onClick={()=>onSelect(row.path)} title={row.path}>{row.path}</button></td><td>{number(row.pageviews)}</td><td>{number(row.sessions)}</td>{google?<td>{number(row.users)}</td>:null}<td><button className="soft-button analytics-detail" type="button" onClick={()=>onSelect(row.path)}>Relatório</button></td></tr>)}</tbody></table>{rows.length===0?<p className="analytics-empty">Nenhum acesso registrado nesse período e filtro.</p>:null}</div>;
}
export default function AnalyticsManager({categories}:{categories:Category[]}){
 const [filter,setFilter]=useState<Filter>(initialFilter);
 const [applied,setApplied]=useState<Filter|null>(null);
 const [source,setSource]=useState<DataSource>("local");
 const [config,setConfig]=useState<GoogleConfig|null>(null);
 const [local,setLocal]=useState<LocalReport|null>(null);
 const [google,setGoogle]=useState<GoogleReport|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [query,setQuery]=useState("");
 const [showConnection,setShowConnection]=useState(false);
 const [live,setLive]=useState<{activeVisitors:number;activePages:LocalReport["activePages"]}|null>(null);
 const seq=useRef(0);
 const mounted=useRef(true);
 async function report(next:Filter,selected:DataSource){
  const id=++seq.current;setBusy(true);setError("");setLocal(null);setGoogle(null);setApplied(next);setQuery("");
  try{
   const params=new URLSearchParams({range:next.range});
   if(next.range==="custom"){params.set("start",next.start);params.set("end",next.end);}
   if(next.path.trim()){params.set("path",next.path.trim());params.set("matchType",next.matchType);}
   else {if(next.section)params.set("section",next.section);if(next.category)params.set("category",next.category);}
   const result=await jsonFetch<LocalReport>("/api/admin/analytics?"+params);
   if(!mounted.current||id!==seq.current)return;setLocal(result);
   if(selected==="ga4"){
    const path=filterPath(next);
    const g=await gaPost<{config:GoogleConfig;report:GoogleReport}>({action:"report",startDate:result.period.start,endDate:result.period.end,...path,realtime:true});
    if(!mounted.current||id!==seq.current)return;setConfig(g.config);setGoogle(g.report);
   }
  }catch(e){if(mounted.current&&id===seq.current)setError(e instanceof Error?e.message:"Erro ao gerar relatório.");}
  finally{if(mounted.current&&id===seq.current)setBusy(false);}
 }
 useEffect(()=>{mounted.current=true;jsonFetch<{config:GoogleConfig}>(gaUrl).then(r=>{if(!mounted.current)return;setConfig(r.config);const next=r.config.configured&&r.config.enabled?"ga4":"local";setSource(next);void report(initialFilter(),next)}).catch(()=>{if(mounted.current)void report(initialFilter(),"local")});return()=>{mounted.current=false;seq.current++}},[]);
 useEffect(()=>{let active=true;const update=()=>jsonFetch<LocalReport>("/api/admin/analytics?range=24h").then(d=>{if(active)setLive({activeVisitors:d.summary.activeVisitors,activePages:d.activePages})}).catch(()=>undefined);void update();const timer=window.setInterval(update,60_000);return()=>{active=false;window.clearInterval(timer)}},[]);
 const selected=source==="ga4"?google:local;
 const rows=source==="ga4"?google?.topPages:local?.topPages;
 const shown=useMemo(()=>(rows||[]).filter(row=>row.path.toLowerCase().includes(query.toLowerCase())),[rows,query]);
 const chartData=source==="ga4"?google?.daily:local?.series;
 const active=source==="ga4"?google?.activeUsers:(live?.activeVisitors??local?.summary.activeVisitors);
 const totals=source==="ga4"?google?.totals:local?.summary;
 function selectPath(path:string){const next={...filter,path,matchType:"exact" as const,category:"",section:""};setFilter(next);void report(next,source);}
 function submit(e:FormEvent){e.preventDefault();void report(filter,source);}
 function set<K extends keyof Filter>(key:K,value:Filter[K]){setFilter(f=>({...f,[key]:value}));}
 return <section className="admin-section analytics-manager">
  <div className="admin-section-head"><div><span className="hero-kicker">Audiência e desempenho</span><h1>Analytics em tempo real</h1><p>Relatórios de audiência por período, página e categoria do Jornal Balcão.</p></div><button type="button" className="soft-button" onClick={()=>setShowConnection(x=>!x)}><Globe size={16}/> {showConnection?"Fechar integração":"Configurar Google Analytics"}</button></div>
  {showConnection?<GA4Connection onChanged={setConfig}/>:null}
  <form className="panel-card analytics-filters" onSubmit={submit}>
   <div className="analytics-panel-head"><div><h2>Gerar relatório</h2><p>Escolha a fonte e o conteúdo, ou informe uma URL específica.</p></div><span className="ga4-badge">{source==="ga4"?"Google Analytics":"Métricas próprias"}</span></div>
   <div className="analytics-form-grid">
    <label>Fonte dos dados<select value={source} onChange={e=>{const next=e.target.value as DataSource;setSource(next);void report(filter,next)}}><option value="local">Analytics do portal</option><option value="ga4" disabled={!config?.configured||!config.enabled}>Google Analytics (GA4){!config?.configured?" — conectar primeiro":""}</option></select></label>
    <label>Período<select value={filter.range} onChange={e=>set("range",e.target.value as Period)}><option value="today">Hoje</option><option value="yesterday">Ontem</option><option value="7d">Últimos 7 dias</option><option value="month">Mês atual</option><option value="quarter">Trimestre atual</option><option value="year">Ano atual</option><option value="custom">Personalizado</option></select></label>
    {filter.range==="custom"?<><label>Data inicial<input type="date" required value={filter.start} max={filter.end} onChange={e=>set("start",e.target.value)}/></label><label>Data final<input type="date" required value={filter.end} min={filter.start} max={today()} onChange={e=>set("end",e.target.value)}/></label></>:null}
    <label>Tipo de página<select value={filter.section} onChange={e=>setFilter(f=>({...f,section:e.target.value,category:"",path:""}))}><option value="">Todas as páginas</option><option value="home">Página inicial</option><option value="listings">Detalhes de anúncios (inclui vídeos)</option><option value="category">Páginas de categoria</option><option value="news">Notícias e matérias</option><option value="videos">Página de vídeos</option><option value="stores">Lojas virtuais</option><option value="offers">Achadinhos e ofertas</option><option value="search">Resultados de busca</option></select></label>
    <label>Categoria<select value={filter.category} onChange={e=>setFilter(f=>({...f,category:e.target.value,section:e.target.value?"category":f.section,path:""}))}><option value="">Todas as categorias</option>{categories.map(c=><option key={c.name}>{c.name}</option>)}</select></label>
    <label className="analytics-url-field">URL ou caminho da página<input type="search" value={filter.path} onChange={e=>set("path",e.target.value)} placeholder="https://jornalbalcao.com.br/anuncio/..." maxLength={500}/><small>Para uma matéria, vídeo ou anúncio específico, cole a URL. Este filtro prevalece sobre tipo e categoria.</small></label>
    <label>Correspondência<select value={filter.matchType} onChange={e=>set("matchType",e.target.value as Filter["matchType"])} disabled={!filter.path.trim()}><option value="exact">URL exata</option><option value="prefix">Começa com</option><option value="search">Contém</option></select></label>
   </div>
   <div className="analytics-actions"><button type="submit" className="primary-button" disabled={busy}><BarChart3 size={17}/>{busy?"Gerando…":"Gerar relatório"}</button><button type="button" className="soft-button" onClick={()=>{const next=initialFilter();setFilter(next);void report(next,source)}} disabled={busy}>Limpar filtros</button></div>
   {error?<p className="analytics-error" role="alert">{error}</p>:null}
  </form>
  <div className="analytics-report-label"><strong>{source==="ga4"?"Dados oficiais do Google Analytics 4":"Dados registrados pelo Jornal Balcão"}</strong><small>{local?.period?local.period.start+" até "+local.period.end+" · "+local.period.timeZone:""}{applied?.path?" · "+applied.path:applied?.category?" · "+applied.category:""}</small></div>
  <div className="analytics-kpis">
   <article><span><Users size={17}/> Ativos agora</span><strong>{number(active)}</strong><small>{source==="ga4"?"Últimos 30 min · propriedade inteira":"Últimos 5 min · portal"}</small></article>
   <article><span><Eye size={17}/> Pageviews</span><strong>{number(totals?.pageviews)}</strong><small>Visualizações no filtro</small></article>
   <article><span><BarChart3 size={17}/> Sessões</span><strong>{number(totals?.sessions)}</strong><small>Sessões no período e filtro</small></article>
   <article><span><Users size={17}/> {source==="ga4"?"Usuários":"Histórico de pageviews"}</span><strong>{number(source==="ga4"?google?.totals.users:local?.summary.totalPageviews)}</strong><small>{source==="ga4"?"Usuários reportados pelo GA4":"Total registrado no portal"}</small></article>
   <article><span><Globe size={17}/> Anúncios ativos</span><strong>{number(local?.summary.activeListings)}</strong><small>Catálogo atual · banco do portal</small></article>
  </div>
  <section className="panel-card analytics-chart">
   <div className="analytics-panel-head"><div><h2>Evolução da audiência</h2><p>Visualizações e sessões por {source==="ga4"?"dia":local?.period.granularity==="hour"?"hora":local?.period.granularity==="month"?"mês":"dia"}.</p></div></div>
   {chartData?.length?<div className="analytics-chart-box"><ResponsiveContainer width="100%" height={310}><BarChart data={chartData} margin={{top:12,left:5,right:10,bottom:6}}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="date" tickFormatter={(v)=>chartData?.find(d=>d.date===v)?.label||dateLabel(v)} minTickGap={20} tick={{fontSize:11}}/><YAxis allowDecimals={false} tickFormatter={v=>number(v)} tick={{fontSize:11}}/><Tooltip labelFormatter={v=>chartData?.find(d=>d.date===v)?.label||dateLabel(String(v))} formatter={(v)=>number(Number(v))}/><Legend/><Bar dataKey="pageviews" name="Visualizações" fill="#d71920" maxBarSize={32}/><Bar dataKey="sessions" name="Sessões" fill="#202a3a" maxBarSize={32}/></BarChart></ResponsiveContainer></div>:<p className="analytics-empty">{busy?"Consultando os dados…":selected?"Nenhum dado no período.":"Gere um relatório para visualizar o gráfico."}</p>}
   {source==="ga4"?<p className="analytics-note">O GA4 pode aplicar atrasos de processamento, limites e diferenças de identidade de relatórios; sessões únicas do período não são a soma das barras diárias. {google?.warnings?.join(" ")||""}</p>:<p className="analytics-note">Fonte própria: a coleta respeita o consentimento dos visitantes. Os totais podem diferir do Google Analytics.</p>}
  </section>
  <section className="panel-card analytics-pages">
   <div className="analytics-panel-head"><div><h2>Páginas mais acessadas</h2><p>Selecione uma página para abrir o relatório individual.</p></div><label className="analytics-search-field"><Search size={16}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Pesquisar nesta lista"/></label></div>
   <PageTable rows={shown} onSelect={selectPath} google={source==="ga4"}/>
  </section>
  <div className="analytics-secondary-grid">
   <section className="panel-card"><div className="analytics-panel-head"><div><h2>O que estão pesquisando</h2><p>Buscas internas agregadas · portal</p></div></div><div className="analytics-data-table"><table><thead><tr><th>Termo</th><th>Buscas</th></tr></thead><tbody>{local?.popularSearches?.map(r=><tr key={r.term}><td>{r.term}</td><td>{number(r.searches)}</td></tr>)}</tbody></table>{!local?.popularSearches?.length?<p className="analytics-empty">Sem termos agregados suficientes no período e filtro. São exibidas buscas autorizadas e recorrentes, sem dados pessoais. A coleta começa após a atualização.</p>:null}</div></section>
   <section className="panel-card"><div className="analytics-panel-head"><div><h2>Visitantes por página agora</h2><p>Últimos 5 minutos · portal · atualização a cada minuto</p></div></div><div className="analytics-data-table"><table><thead><tr><th>Página</th><th>Ativos</th></tr></thead><tbody>{(live?.activePages??local?.activePages)?.map(r=><tr key={r.path}><td><button className="analytics-path" type="button" onClick={()=>selectPath(r.path)}>{r.path}</button></td><td>{number(r.visitors)}</td></tr>)}</tbody></table>{!(live?.activePages??local?.activePages)?.length?<p className="analytics-empty">Nenhum visitante ativo registrado.</p>:null}</div></section>
  </div>
  <section className="panel-card"><div className="analytics-panel-head"><div><h2>Desempenho dos anúncios</h2><p>Dados internos do portal; selecione o anúncio para consultar a fonte escolhida.</p></div></div><div className="analytics-data-table"><table><thead><tr><th>Anúncio</th><th>Visualizações</th><th>Sessões</th><th></th></tr></thead><tbody>{local?.listings.map(r=><tr key={r.id}><td>{r.title}</td><td>{number(r.pageviews)}</td><td>{number(r.sessions)}</td><td><button type="button" className="soft-button analytics-detail" onClick={()=>selectPath(listingPath(r.slug))}>Relatório</button></td></tr>)}</tbody></table>{!local?.listings.length?<p className="analytics-empty">Nenhum anúncio com dados no filtro.</p>:null}</div></section>
  {selected?<p className="analytics-updated">Atualizado: {time(selected.generatedAt)} · fonte: {source==="ga4"?"Google Analytics 4":"Portal Balcão"}</p>:null}
 </section>;
}
