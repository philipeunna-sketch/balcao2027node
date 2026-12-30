"use client";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {formatLeadPhone,leadWhatsappUrl} from "../../lib/lead-phone";
import LeadDetails,{type LeadRecord} from "./lead-details";
import LeadEditorPage,{emptyLeadDraft,leadStageLabels,type LeadDraft} from "./lead-editor-page";
import "./leads-manager.css";

const PAGE_SIZE=20;
type LeadView="list"|"editor"|"details";
const fold=(text:string)=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const date=(value:string)=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString("pt-BR"):"—";

export default function LeadsManager(){
 const [leads,setLeads]=useState<LeadRecord[]>([]),[draft,setDraft]=useState<LeadDraft>(emptyLeadDraft),[editing,setEditing]=useState<LeadRecord|null>(null);
 const [view,setView]=useState<LeadView>("list"),[filter,setFilter]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[selected,setSelected]=useState<LeadRecord|null>(null);
 const listScroll=useRef(0),previousView=useRef<LeadView>("list");
 useLayoutEffect(()=>{
  if(previousView.current===view)return;
  previousView.current=view;
  window.scrollTo({top:view==="list"?listScroll.current:0,behavior:"instant"});
 },[view]);

 async function load(){
  setLoading(true);
  try{
   const response=await fetch("/api/admin/leads",{cache:"no-store"});const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(response.status===401?"Sua sessão expirou. Entre novamente no painel.":data.error||"Não foi possível carregar os leads.");
   setLeads(Array.isArray(data.leads)?data.leads:[]);
  }finally{setLoading(false);}
 }
 useEffect(()=>{void load().catch(error=>setNotice(error.message));},[]);

 function edit(lead?:LeadRecord){
  if(view==="list")listScroll.current=window.scrollY;
  setDraft(lead?{name:lead.name,email:lead.email,whatsapp:formatLeadPhone(lead.whatsapp),notes:lead.notes,status:lead.status}:{...emptyLeadDraft});
  setEditing(lead||null);setSelected(null);setNotice("");setView("editor");
 }
 function closeEditor(){setEditing(null);setNotice("");setView("list");}
 function openDetails(lead:LeadRecord){listScroll.current=window.scrollY;setSelected(lead);setNotice("");setView("details");}
 function closeDetails(){setSelected(null);setNotice("");setView("list");}
 async function save(event:FormEvent){
  event.preventDefault();
  if(!draft.name.trim()||(!draft.email.trim()&&!draft.whatsapp.trim())){setNotice("Informe nome e pelo menos um contato.");return;}
  if(draft.whatsapp&&!leadWhatsappUrl(draft.whatsapp)){setNotice("Informe um WhatsApp brasileiro válido com DDD.");return;}
  setBusy(true);setNotice("");
  try{
   const response=await fetch("/api/admin/leads",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...draft,id:editing?.id||""})});const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(response.status===401?"Sua sessão expirou. Entre novamente no painel antes de salvar.":data.error||"Não foi possível salvar o lead.");
   const success=editing?"Lead atualizado com sucesso.":"Lead cadastrado com sucesso.";
   closeEditor();setNotice(success);
   await load().catch(()=>setNotice(success+" Não foi possível atualizar a lista agora."));
  }catch(error){setNotice(error instanceof Error?error.message:"Não foi possível salvar o lead.");}finally{setBusy(false);}
 }
 const query=fold(search),digits=/^[\d()\s+.-]+$/.test(query)?query.replace(/\D/g,""):"";
 const visible=leads.filter(lead=>(!filter||lead.status===filter)&&(!query||fold([lead.name,lead.email,lead.whatsapp,lead.notes].join(" ")).includes(query)||Boolean(digits&&lead.whatsapp.replace(/\D/g,"").includes(digits))));
 const currentPage=Math.min(page,Math.max(0,Math.ceil(visible.length/PAGE_SIZE)-1));
 const changeFilter=(value:string)=>{setFilter(value);setPage(0);};
 function clearFilters(){setSearch("");setFilter("");setPage(0);}

 // The editor and relationship sheet occupy the dashboard content, like Banners Pro.
 // The list and its filters retain state but are not rendered behind either dedicated view.
 if(view==="editor")return <LeadEditorPage draft={draft} editing={editing} busy={busy} notice={notice} onChange={setDraft} onSave={save} onCancel={closeEditor}/>;
 if(view==="details"&&selected)return <section className="admin-section lead-detail-page"><header className="lead-editor-header"><div><button type="button" className="lead-back" onClick={closeDetails}>‹ Voltar para leads</button><h1>Ficha do lead</h1><p>Acompanhe o relacionamento e as oportunidades deste contato.</p></div></header><LeadDetails key={selected.id} initial={selected} onClose={closeDetails} onChange={()=>{void load().catch(error=>setNotice(error.message));}} onEdit={edit}/></section>;

 return <section className="admin-section lead-list-page">
  <header className="admin-section-head lead-list-page-head"><div><span className="hero-kicker">Clientes · CRM</span><h1>Leads</h1><p>Organize contatos e acompanhe oportunidades de negócio.</p></div><button type="button" className="primary-button" onClick={()=>edit()}>＋ Novo lead</button></header>
  {notice&&<p role="status" className="integration-status">{notice}</p>}
  <div className="lead-stage-grid" role="group" aria-label="Filtrar etapas de oportunidade">
   {Object.entries(leadStageLabels).map(([key,label])=>{const count=leads.filter(lead=>lead.status===key).length;return <button key={key} type="button" className="lead-stage-card" aria-pressed={filter===key} onClick={()=>changeFilter(filter===key?"":key)}><span className={"lead-stage lead-stage-"+key}>{label}</span><strong>{count}</strong><small>Lead{count===1?"":"s"}</small></button>;})}
  </div>
  <div className="panel-card lead-filter-panel"><div className="lead-filters">
   <label>Pesquisar<input placeholder="Nome, e-mail, WhatsApp ou observações" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}}/></label>
   <label>Situação<select value={filter} onChange={event=>changeFilter(event.target.value)}><option value="">Todas as situações</option>{Object.entries(leadStageLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <button type="button" className="soft-button" onClick={clearFilters}>Limpar</button>
  </div></div>
  <section className="panel-card lead-list-panel" aria-labelledby="lead-list-title">
   <div className="lead-list-heading"><h2 id="lead-list-title">Contatos cadastrados</h2><small>{visible.length} de {leads.length} contatos</small></div>
   {visible.length>0&&<div className="lead-table-wrap"><table className="lead-table"><thead><tr>{["Nome","E-mail","WhatsApp","Observações","Cadastro","Cadastrado por","Situação","Ações"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
    {visible.slice(currentPage*PAGE_SIZE,currentPage*PAGE_SIZE+PAGE_SIZE).map(lead=>{const contact=leadWhatsappUrl(lead.whatsapp);return <tr key={lead.id}>
     <td data-label="Nome"><button type="button" className="lead-name" onClick={()=>openDetails(lead)}><span className="lead-avatar" aria-hidden="true">{lead.name.slice(0,2).toUpperCase()}</span><span>{lead.name}</span></button></td>
     <td data-label="E-mail">{lead.email||"—"}</td><td data-label="WhatsApp">{formatLeadPhone(lead.whatsapp)||"—"}</td>
     <td data-label="Observações" className="lead-notes">{lead.notes||"—"}</td><td data-label="Cadastro"><time dateTime={lead.createdAt}>{date(lead.createdAt)}</time></td>
     <td data-label="Cadastrado por">{lead.createdBy||"Não registrado"}</td><td data-label="Situação"><span className={"lead-stage lead-stage-"+lead.status}>{leadStageLabels[lead.status]}</span></td>
     <td data-label="Ações"><div className="lead-actions"><button type="button" className="soft-button" onClick={()=>openDetails(lead)}>Abrir ficha</button><button type="button" className="soft-button" onClick={()=>edit(lead)}>Editar</button>{contact&&<a className="lead-whatsapp" href={contact} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>}</div></td>
    </tr>;})}
   </tbody></table></div>}
   {loading?<p className="lead-empty" role="status">Carregando contatos…</p>:!visible.length?<div className="lead-empty"><p>{leads.length?"Nenhum lead corresponde aos filtros.":"Nenhum lead cadastrado."}</p>{leads.length?<button type="button" className="soft-button" onClick={clearFilters}>Limpar filtros</button>:<button type="button" className="soft-button" onClick={()=>edit()}>Cadastrar primeiro lead</button>}</div>:null}
   {visible.length>PAGE_SIZE&&<nav className="lead-pagination" aria-label="Páginas de leads"><span>Página {currentPage+1} de {Math.ceil(visible.length/PAGE_SIZE)}</span><div><button type="button" className="soft-button" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</button><button type="button" className="soft-button" disabled={(currentPage+1)*PAGE_SIZE>=visible.length} onClick={()=>setPage(currentPage+1)}>Próxima</button></div></nav>}
  </section>
 </section>;
}
