"use client";
import {FormEvent,useEffect,useRef,useState} from "react";
import {BannerInput,ProBanner,PLACEMENTS,SELECTABLE_PLACEMENTS,STATUS_LABELS,bannerStatus,ctr,localDate,scopedStyle} from "../../lib/banner-pro";
import type {BannerReport as Report} from "../../lib/banner-report";
import {reportFilename} from "../../lib/banner-report";
import BannerReportView from "./banner-report-view";
import BannerEditorPage from "./banner-editor-page";
import type {AdminRoute} from "../../lib/admin-history";
import {navigateAdmin,closeAdminRoute,confirmAdminDiscard,clearAdminDirty,markAdminEditorDirty} from "./admin-navigation";
const empty=():BannerInput=>({name:"",description:"",pi:"",campaignName:"",theme:"",agency:"",advertiser:"",contractedImpressions:null,contractValue:null,contractedCpm:null,mobileImageUrl:"",mobileWidth:0,mobileHeight:0,type:"image",placements:[],imageUrl:"",targetUrl:"",width:0,height:0,scriptCode:"",allowedOrigins:[],adsenseClient:"",adsenseSlot:"",customCss:"",startAt:localDate(new Date().toISOString()),endAt:"",status:"active"});
type Stats={label?:string;impressions:number;clicks:number;sessions:number};
const label=(code:string)=>PLACEMENTS.find(p=>p.code===code)?.label||code;
const date=(v:string)=>v?new Date(v).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Sem término";
function csvCell(v:unknown){const s=String(v??"");return '"'+(/^[=+\-@\t\r]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';}
function chart(rows:Stats[],title:string){const max=Math.max(1,...rows.map(r=>Math.max(Number(r.impressions),Number(r.clicks))));return <section className="bp-chart"><h3>{title}</h3>{rows.length?<><div className="bp-chart-legend"><span>■ Impressões</span><span>■ Cliques</span></div><div className="bp-chart-bars">{rows.map(r=><div key={r.label} className="bp-chart-row"><small>{r.label}</small><div><span style={{width:`${Number(r.impressions)/max*100}%`}}/><i style={{width:`${Number(r.clicks)/max*100}%`}}/></div><b>{r.impressions||0} / {r.clicks||0}</b></div>)}</div></>:<p>Sem eventos neste período.</p>}</section>;}
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),returnFocus=useRef<HTMLElement|null>(null);
 useEffect(()=>{returnFocus.current=document.activeElement as HTMLElement;ref.current?.showModal();return()=>returnFocus.current?.focus();},[]);
 return <dialog ref={ref} className="bp-dialog" aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}><header><h2>{title}</h2><button type="button" aria-label="Fechar" onClick={onClose}>×</button></header>{children}</dialog>;
}
export default function BannersManager({userId,route}:{userId?:number;route?:AdminRoute}={}){
 const[items,setItems]=useState<ProBanner[]>([]),[archive,setArchive]=useState<{kind:string;count:number}[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const routeOpened=useRef<string|undefined>(undefined);
 const[form,setForm]=useState<BannerInput|null>(null),[editId,setEditId]=useState<string|undefined>(),[preview,setPreview]=useState<BannerInput|null>(null),[previewDevice,setPreviewDevice]=useState("desktop");
 const[filters,setFilters]=useState({name:"",type:"",status:"",placement:"",device:"",from:"",to:""});
 const[reportId,setReportId]=useState<string|null>(null),[report,setReport]=useState<Report|null>(null),[reportBusy,setReportBusy]=useState(false),[reportError,setReportError]=useState("");
 const reportQuery=useRef("");
 const[reportScope,setReportScope]=useState("banner"),[pdfBusy,setPdfBusy]=useState(false);
 const[period,setPeriod]=useState("all"),[reportFilters,setReportFilters]=useState({from:"",to:"",device:"",placement:""});
 async function api(url:string,init?:RequestInit){const r=await fetch(url,{cache:"no-store",...init});const d=await r.json().catch(()=>({error:"O servidor não respondeu corretamente. Tente novamente."}));if(!r.ok)throw new Error(r.status===401?"Sua sessão expirou. Entre novamente no painel antes de salvar.":d.error||"A operação não foi concluída.");return d;}
 async function load(){setLoading(true);try{const d=await api("/api/admin/banners");setItems(d.banners||[]);setArchive(d.archive||[]);}catch(e){setNotice(e instanceof Error?e.message:"Falha ao carregar.");}finally{setLoading(false);}}
 useEffect(()=>{void load();},[]);
 function openForm(item?:ProBanner){setNotice("");setEditId(item?.id);setForm(item?{...item,startAt:localDate(item.startAt),endAt:localDate(item.endAt)}:{...empty(),userId});}
 function edit(item?:ProBanner){if(userId||!route){openForm(item);window.scrollTo({top:0,behavior:"auto"});return;}navigateAdmin({section:"banners",banner:item?.id||"novo"});}
 function closeEditor(saved=false){
  if(route&&!userId){if(!closeAdminRoute({section:"banners"},saved))return;}
  else if(!saved&&!confirmAdminDiscard())return;
  if(saved)clearAdminDirty();
  setForm(null);setEditId(undefined);setNotice("");window.scrollTo({top:0,behavior:"auto"});
 }
 useEffect(()=>{
  if(userId||!route)return;
  const target=route.banner;if(target===routeOpened.current)return;
  if(!target){routeOpened.current=undefined;setForm(null);setEditId(undefined);return;}
  if(target==="novo"){routeOpened.current=target;openForm();return;}
  if(loading)return;
  routeOpened.current=target;const item=items.find(b=>b.id===target);
  if(item)openForm(item);else{setForm(null);setNotice("Banner não encontrado.");}
 },[route?.banner,items,loading,userId]);
 async function save(e:FormEvent){e.preventDefault();if(!form)return;if(!form.placements.some(code=>SELECTABLE_PLACEMENTS.some(p=>p.code===code))){setNotice("Selecione ao menos um local de exibição.");return;}setBusy(true);try{const result=await api("/api/admin/banners",{method:editId?"PUT":"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...form,placements:form.placements.filter(code=>SELECTABLE_PLACEMENTS.some(p=>p.code===code)),id:editId,allowedOrigins:form.type==="script" && items.find(item=>item.id===editId)?.scriptCode!==form.scriptCode ? undefined : form.allowedOrigins})});closeEditor(true);setNotice(result.invoiceWarning||(editId?"Banner atualizado com sucesso.":"Banner cadastrado com sucesso."));await load();}catch(e){setNotice(e instanceof Error?e.message:"Falha ao salvar.");}finally{setBusy(false);}}
 async function upload(file?:File,destination:"main"|"mobile"="main"){if(!file)return;setBusy(true);try{
 if(!(/\.(jpe?g|png|webp|avif|gif)$/i.test(file.name)||['image/jpeg','image/png','image/webp','image/avif','image/gif'].includes(file.type))||file.size>10*1024*1024)throw new Error("Selecione JPG, PNG, WebP, AVIF ou GIF de até 10 MB.");
 const dimensions=await new Promise<{width:number;height:number}>((resolve,reject)=>{const image=new Image(),url=URL.createObjectURL(file);image.onload=()=>{resolve({width:image.naturalWidth,height:image.naturalHeight});URL.revokeObjectURL(url);};image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("A imagem não pôde ser aberta."));};image.src=url;});
 const result=await api("/api/admin/banners/upload",{method:"POST",headers:{"content-type":file.type||"application/octet-stream"},body:file});
 markAdminEditorDirty();setForm(current=>current?{...current,...(destination==="mobile"?{mobileImageUrl:result.url,mobileWidth:dimensions.width,mobileHeight:dimensions.height}:{imageUrl:result.url,...dimensions})}:current);setNotice("Imagem enviada. Salve o banner para concluir.");
 }catch(e){setNotice(e instanceof Error?e.message:"Falha no upload.");}finally{setBusy(false);}}
 async function toggle(b:ProBanner){setBusy(true);try{await api("/api/admin/banners",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:b.id,status:b.status==='active'?'paused':'active'})});await load();setNotice("Status atualizado.");}catch(e){setNotice(e instanceof Error?e.message:"Falha ao atualizar.");}finally{setBusy(false);}}
 async function remove(b:ProBanner){if(!confirm(`Excluir “${b.name}” da veiculação? O histórico e a imagem serão preservados.`))return;setBusy(true);try{await api(`/api/admin/banners?id=${encodeURIComponent(b.id)}`,{method:"DELETE"});await load();setNotice("Banner removido da veiculação; histórico preservado.");}catch(e){setNotice(e instanceof Error?e.message:"Falha ao excluir.");}finally{setBusy(false);}}
 useEffect(()=>{
 if(!reportId)return;let current=true;setReportBusy(true);setReport(null);setReportError("");
 const today=new Date(Date.now()-3*3600000).toISOString().slice(0,10);let from:string,to:string;
 if(period==='all'){const selected=items.find(b=>b.id===reportId);const members=reportScope==='campaign'&&selected?.pi?items.filter(b=>!userId||b.userId===userId).filter(b=>b.pi===selected.pi):selected?[selected]:[];from=members.map(b=>b.startAt).sort()[0]||new Date().toISOString();to=new Date(Math.max(Date.now(),Date.parse(from)+1000)).toISOString();}
 else if(period==='custom'){from=reportFilters.from?`${reportFilters.from}T00:00:00-03:00`:"";to=reportFilters.to?new Date(Date.parse(`${reportFilters.to}T00:00:00-03:00`)+86400000).toISOString():"";}
 else{to=new Date(Date.parse(`${today}T00:00:00-03:00`)+86400000).toISOString();from=new Date(Date.parse(`${today}T00:00:00-03:00`)-(Number(period)-1)*86400000).toISOString();}
 if(!from||!to||Date.parse(from)>=Date.parse(to)){setReportBusy(false);setReportError("Informe um período válido.");return;}
 const q=new URLSearchParams({report:reportId,from:new Date(from).toISOString(),to,device:reportFilters.device,placement:reportFilters.placement,scope:reportScope,period});
 reportQuery.current=`/api/admin/banners?${q}`;
 void api(reportQuery.current).then(d=>{if(current)setReport(d);}).catch(e=>{if(current)setReportError(e.message);}).finally(()=>{if(current)setReportBusy(false);});return()=>{current=false;};
 },[reportId,period,reportFilters,reportScope,items]);
 async function pdf(action:"download"|"view"|"print"){
  if(!report)return;
  const viewer=action!=="download"?window.open("about:blank","_blank"):null;
  setPdfBusy(true);setReportError("");
  try{const fresh:Report=await api(reportQuery.current);setReport(fresh);const response=await fetch(fresh.logoUrl);if(!response.ok)throw new Error("Não foi possível carregar a logomarca oficial.");
   const {createBannerReportPdf}=await import("../../lib/banner-report-pdf");const bytes=await createBannerReportPdf(fresh,new Uint8Array(await response.arrayBuffer()));
   const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
   if(action==="download"){const a=document.createElement("a");a.href=url;a.download=reportFilename(fresh);a.click();}
   else if(viewer){viewer.location.href=url;if(action==="print")viewer.addEventListener("load",()=>{try{viewer.print();}catch{}},{once:true});}
   else{URL.revokeObjectURL(url);throw new Error("Permita abrir a janela do relatório para visualizar ou imprimir.");}
   setTimeout(()=>URL.revokeObjectURL(url),300000);
  }catch(e){viewer?.close();setReportError(e instanceof Error?e.message:"Falha ao gerar PDF.");}finally{setPdfBusy(false);}
 }
 function exportCsv(){if(!report)return;const rows:unknown[][]=[["Banner",report.banner.name],["Período inicial",report.from],["Período final exclusivo",report.to],["Grupo","Valor","Impressões","Cliques","CTR (%)","Sessões","Visualizações de banner"]];for(const[group,list]of Object.entries({total:[{...report.totals,label:"Total"}],dispositivo:report.byDevice,local:report.byPlacement,dia:report.daily,mes:report.monthly})){for(const r of list)rows.push([group,r.label,r.impressions||0,r.clicks||0,ctr(r.impressions,r.clicks).toFixed(2),r.sessions,r.pageviews??""]);}const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(csvCell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="banners-pro-relatorio.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const [page,setPage]=useState(0);
 useEffect(()=>setPage(0),[filters,userId]);
 const filtered=items.filter(b=>!userId||b.userId===userId).filter(b=>(!filters.name||b.name.toLocaleLowerCase('pt-BR').includes(filters.name.toLocaleLowerCase('pt-BR')))&&(!filters.type||b.type===filters.type)&&(!filters.status||bannerStatus(b)===filters.status)&&(!filters.placement||b.placements.includes(filters.placement))&&(!filters.device||b.placements.some(p=>PLACEMENTS.find(x=>x.code===p)?.device===filters.device))&&(!filters.from||!b.endAt||Date.parse(b.endAt)>=Date.parse(`${filters.from}T00:00:00-03:00`))&&(!filters.to||Date.parse(b.startAt)<Date.parse(`${filters.to}T00:00:00-03:00`)+86400000));
 const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/20)-1));
 function showReport(b:ProBanner){setReport(null);setReportId(b.id);setPeriod("all");setReportScope("banner");setReportFilters({from:"",to:"",device:"",placement:""});}
 let previewStyle:React.CSSProperties={};try{previewStyle=scopedStyle(preview?.customCss||"");}catch{/* Validation errors are shown when saving; preview stays scoped. */}
 if(form)return <BannerEditorPage form={form} editing={Boolean(editId)} busy={busy} notice={notice} onChange={next=>{markAdminEditorDirty();setForm(next);}} onSave={save} onCancel={()=>closeEditor(false)} onUpload={file=>void upload(file)}/>;
 return <section className="admin-section banners-pro-admin"><div className="admin-section-head"><div><span className="hero-kicker">Publicidade</span><h1>Banners Pro</h1><p>Escolha os locais, o anunciante e o tipo. Imagens e scripts comuns compartilham o espaço a cada sete segundos quando visíveis. Campanhas com mensuração externa mantêm as regras do fornecedor.</p></div><button className="primary-button" onClick={()=>edit()}>＋ Adicionar banner</button></div>
 {notice&&!form?<p role="status" className="integration-status">{notice}</p>:null}
 <div className="bp-filters panel-card"><label>Nome<input value={filters.name} onChange={e=>setFilters({...filters,name:e.target.value})} placeholder="Buscar banner"/></label><label>Tipo<select value={filters.type} onChange={e=>setFilters({...filters,type:e.target.value})}><option value="">Todos</option><option value="image">Imagem</option><option value="script">Script</option><option value="adsense">AdSense</option></select></label><label>Status<select value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">Todos</option>{Object.entries(STATUS_LABELS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Local<select value={filters.placement} onChange={e=>setFilters({...filters,placement:e.target.value})}><option value="">Todos</option>{PLACEMENTS.map(p=><option key={p.code} value={p.code}>{p.label}</option>)}</select></label><label>Dispositivo<select value={filters.device} onChange={e=>setFilters({...filters,device:e.target.value})}><option value="">Todos</option><option value="desktop">Desktop</option><option value="mobile">Celular</option></select></label><label>Data inicial<input type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label><label>Data final<input type="date" value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label><button className="soft-button" onClick={()=>setFilters({name:"",type:"",status:"",placement:"",device:"",from:"",to:""})}>Limpar</button></div>
 <div className="panel-card bp-table-wrap"><table className="bp-table"><thead><tr>{["Miniatura","Nome","Tipo","Locais","Dispositivo","Início","Término","Status","Sessões","Visualizações","Cliques","CTR","Ações"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{filtered.slice(currentPage*20,currentPage*20+20).map(b=><tr key={b.id}><td>{b.type==='image'?<img src={b.imageUrl} alt={b.name} width={90} height={50}/>:<span className="bp-code-mark">{b.type==='adsense'?"AdSense":"</>"}</span>}</td><td><strong>{b.name}</strong>{!b.userId?<small>Responsável pendente</small>:<small>{b.ownerName||`Anunciante #${b.userId}`}</small>}</td><td>{b.type==='image'?"Imagem":b.type==='script'?"Script":"AdSense"}</td><td>{b.placements.map(p=><small key={p}>{label(p)}</small>)}</td><td>{[...new Set(b.placements.map(p=>PLACEMENTS.find(x=>x.code===p)?.device==='mobile'?"Celular":"Desktop"))].join(" / ")}</td><td>{date(b.startAt)}</td><td>{date(b.endAt)}</td><td><span className={`bp-status bp-status-${bannerStatus(b)}`}>{STATUS_LABELS[bannerStatus(b)]}</span></td><td>{b.type==='image'?b.sessions:"Externo"}</td><td>{b.type==='image'?(b.pageviews??'—'):"Externo"}</td><td>{b.type==='image'?b.clicks:"Externo"}</td><td>{b.type==='image'?`${ctr(b.impressions,b.clicks).toFixed(2)}%`:"—"}</td><td><div className="bp-actions"><button onClick={()=>setPreview(b)}>Visualizar</button><button onClick={()=>edit(b)}>Editar</button><button onClick={()=>showReport(b)}>Relatórios</button><button disabled={busy} onClick={()=>void toggle(b)}>{b.status==='active'?"Pausar":"Ativar"}</button><button className="danger" disabled={busy} onClick={()=>void remove(b)}>Excluir</button></div></td></tr>)}</tbody></table><div className="integration-actions"><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage+1}</span><button disabled={(currentPage+1)*20>=filtered.length} onClick={()=>setPage(currentPage+1)}>Próxima</button></div>{loading?<p role="status">Carregando campanhas…</p>:!filtered.length?<p>Nenhum banner encontrado.</p>:null}</div>
 <details className="panel-card bp-archive"><summary>Histórico do sistema anterior</summary><p>Registros e arquivos preservados. Os eventos antigos não utilizavam o novo critério de impressão e permanecem separados dos relatórios Banners Pro.</p><p>{archive.map(a=>`${a.count} ${a.kind==='banner'?'banners':a.kind==='event'?'eventos':'configurações'}`).join(" · ")||"Nenhum registro antigo."}</p><a className="soft-button" href="/api/admin/banners?backup=1" download>Baixar backup histórico JSON</a></details>
 {preview?<Modal title={`Visualizar: ${preview.name||'banner'}`} onClose={()=>setPreview(null)}><div className="bp-preview-controls"><button onClick={()=>setPreviewDevice('desktop')} aria-pressed={previewDevice==='desktop'}>Desktop</button><button onClick={()=>setPreviewDevice('mobile')} aria-pressed={previewDevice==='mobile'}>Celular</button></div><div className={`bp-preview bp-preview-${previewDevice}`} style={previewStyle}>{preview.type==='image'?preview.imageUrl?<img src={previewDevice==='mobile'&&preview.mobileImageUrl?preview.mobileImageUrl:preview.imageUrl} alt={preview.name} width={preview.width||undefined} height={preview.height||undefined} style={{display:"block",width:"auto",height:"auto",maxWidth:"100%",maxHeight:"none",objectFit:"contain",marginInline:"auto"}}/>:<p>Selecione uma imagem.</p>:preview.type==='script'?<pre>{preview.scriptCode||'Sem código'}</pre>:<p>Unidade AdSense: {preview.adsenseClient} / {preview.adsenseSlot}<br/>A prévia não realiza pedidos de anúncios.</p>}</div><p>{preview.placements.filter(p=>PLACEMENTS.find(x=>x.code===p)?.device===previewDevice).map(label).join(' · ')||'Nenhum local selecionado para este dispositivo.'}</p></Modal>:null}
 {reportId?<Modal title="Relatório de publicidade" onClose={()=>setReportId(null)}><div className="bp-report">
 <div className="bp-filters no-print"><label>Período<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">Todo o período da campanha</option><option value="1">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="custom">Intervalo personalizado</option></select></label>
 <label>Agrupamento<select value={reportScope} onChange={e=>setReportScope(e.target.value)}><option value="banner">Este banner</option><option value="campaign" disabled={!items.find(b=>b.id===reportId)?.pi}>Todos os banners do mesmo PI</option></select></label>
 {period==='custom'?<><label>Data inicial<input type="date" value={reportFilters.from} onChange={e=>setReportFilters({...reportFilters,from:e.target.value})}/></label><label>Data final<input type="date" value={reportFilters.to} onChange={e=>setReportFilters({...reportFilters,to:e.target.value})}/></label></>:null}
 <label>Dispositivo<select value={reportFilters.device} onChange={e=>setReportFilters({...reportFilters,device:e.target.value})}><option value="">Todos</option><option value="desktop">Desktop</option><option value="mobile">Celular</option></select></label><label>Local<select value={reportFilters.placement} onChange={e=>setReportFilters({...reportFilters,placement:e.target.value})}><option value="">Todos</option>{PLACEMENTS.map(p=><option key={p.code} value={p.code}>{p.label}</option>)}</select></label></div>
 {reportError?<p role="alert">{reportError}</p>:null}{reportBusy?<p role="status">Carregando relatório…</p>:report?<>
 <BannerReportView report={report}/>
 <div className="bp-actions no-print"><button disabled={pdfBusy} onClick={()=>void pdf('download')}>{pdfBusy?'Gerando…':'Gerar relatório'}</button><button disabled={pdfBusy} onClick={()=>void pdf('view')}>Visualizar relatório</button><button disabled={pdfBusy} onClick={()=>void pdf('print')}>Imprimir relatório</button><button onClick={exportCsv}>Exportar CSV</button></div>
 </>:null}</div></Modal>:null}
 </section>;
}
