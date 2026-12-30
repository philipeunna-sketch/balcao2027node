"use client";

import {useState,useEffect,type FormEvent} from "react";
import "./banner-editor.css";
import {ChevronDown,ChevronLeft,Check,Image as ImageIcon,Code,Monitor,Smartphone,UploadCloud,X} from "lucide-react";
import {BannerInput,PLACEMENTS,SELECTABLE_PLACEMENTS,parseAdSense,bannerImageForDevice} from "../../lib/banner-pro";

const locationGroups=[
 {title:"Home",codes:["HOME_TOP","HOME_MOBILE_TOP","HOME_MEIO","HOME_ANUNCIOS","HOME_MOBILE_ANUNCIOS","HOME_RODAPE","HOME_MOBILE_RODAPE"]},
 {title:"Categorias",codes:SELECTABLE_PLACEMENTS.filter(p=>p.group==="Categorias").map(p=>p.code)},
 {title:"Matérias",codes:SELECTABLE_PLACEMENTS.filter(p=>p.group==="Matérias").map(p=>p.code)},
 {title:"Detalhe do anúncio",codes:SELECTABLE_PLACEMENTS.filter(p=>p.group==="Detalhe do anúncio").map(p=>p.code)}
];
const locationLabel=(code:string)=>PLACEMENTS.find(p=>p.code===code)?.label||code;

export function BannerLocationSelect({value,onChange,disabled}:{value:string[];onChange:(codes:string[])=>void;disabled:boolean}){
 const selected=value.filter(code=>SELECTABLE_PLACEMENTS.some(p=>p.code===code));
 function toggle(code:string){onChange(value.includes(code)?value.filter(x=>x!==code):[...value,code]);}
 return <div className="bp-editor-location">
  <label id="banner-location-label" className="bp-editor-label">1. Locais de exibição <span aria-hidden="true">*</span></label>
  <details className="bp-editor-dropdown">
   <summary aria-labelledby="banner-location-label banner-location-summary" id="banner-location-summary">
    <span>{selected.length?`${selected.length} ${selected.length===1?"local selecionado":"locais selecionados"}`:"Selecione os locais de exibição"}</span>
    <ChevronDown aria-hidden="true" size={18}/>
   </summary>
   <div className="bp-editor-options">
    {locationGroups.map(group=><fieldset key={group.title}><legend>{group.title}</legend>{group.codes.map(code=><label className="bp-editor-option" key={code}><input type="checkbox" checked={selected.includes(code)} disabled={disabled} onChange={()=>toggle(code)}/><span>{locationLabel(code)}</span></label>)}</fieldset>)}
   </div>
  </details>
  <p className="bp-editor-hint">Marque um ou vários locais. O mesmo banner pode aparecer em diferentes páginas e dispositivos.</p>
  {selected.length>0&&<div className="bp-editor-tags" aria-label="Locais selecionados">{selected.map(code=><button key={code} type="button" disabled={disabled} onClick={()=>toggle(code)} aria-label={`Remover ${locationLabel(code)}`}>{locationLabel(code)}<X size={13} aria-hidden="true"/></button>)}</div>}
 </div>;
}

function BannerOwnerSelect({value,onChange,disabled}:{value?:number|null;onChange:(id:number)=>void;disabled:boolean}){
 const [query,setQuery]=useState(""),[owners,setOwners]=useState<{id:number;name:string;email:string}[]>([]),[error,setError]=useState("");
 useEffect(()=>{const ctrl=new AbortController();const timer=setTimeout(async()=>{try{setError("");const params=new URLSearchParams({owners:"1",q:query,selected:String(value||0)});const r=await fetch("/api/admin/banners?"+params,{cache:"no-store",signal:ctrl.signal});if(!r.ok)throw new Error("Não foi possível buscar anunciantes.");const d=await r.json();if(!ctrl.signal.aborted)setOwners(d.users||[]);}catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:"Falha na busca.");}},150);return()=>{clearTimeout(timer);ctrl.abort();};},[query,value]);
 return <div className="bp-editor-owner">
  <label className="bp-editor-field">3. Anunciante responsável <span className="bp-editor-required">*</span><input placeholder="Pesquisar por nome ou e-mail" value={query} onChange={e=>setQuery(e.target.value)} disabled={disabled}/></label>
  <label className="bp-editor-field"><span className="bp-editor-sr">Selecionar anunciante</span><select aria-label="Selecionar anunciante" value={value||""} required disabled={disabled} onChange={e=>onChange(Number(e.target.value))}><option value="">Selecione o anunciante</option>{value&&!owners.some(u=>u.id===value)&&<option value={value}>Anunciante #{value}</option>}{owners.map(u=><option value={u.id} key={u.id}>{u.name} — {u.email}</option>)}</select></label>
  {error&&<p role="alert">{error}</p>}
 </div>;
}

type Props={
 form:BannerInput;editing:boolean;busy:boolean;notice:string;
 onChange:(form:BannerInput)=>void;
 onSave:(e:FormEvent<HTMLFormElement>)=>void;
 onCancel:()=>void;
 onUpload:(file?:File)=>void;
};

export default function BannerEditorPage({form,editing,busy,notice,onChange,onSave,onCancel,onUpload}:Props){
 const [device,setDevice]=useState<"desktop"|"mobile">("desktop");
 const update=<K extends keyof BannerInput>(key:K,value:BannerInput[K])=>onChange({...form,[key]:value});
 const creative=bannerImageForDevice(form,device);
 const selected=form.placements.filter(code=>SELECTABLE_PLACEMENTS.some(p=>p.code===code));
 const title=editing?"Editar banner":"Novo banner";
 return <section className="admin-section bp-editor-page" aria-labelledby="banner-editor-title">
  <header className="bp-editor-header">
   <div><button type="button" className="bp-editor-back" onClick={onCancel} disabled={busy}><ChevronLeft size={17} aria-hidden="true"/> Banners</button><h1 id="banner-editor-title">{title}</h1><p>Configure a veiculação, o anunciante e o conteúdo da peça publicitária.</p></div>
   <button className="primary-button bp-editor-save" type="submit" form="banner-editor-form" disabled={busy}><Check size={16} aria-hidden="true"/>{busy?"Salvando…":"Salvar banner"}</button>
  </header>
  {notice&&<p className="integration-status bp-editor-notice" role="status">{notice}</p>}
  <form id="banner-editor-form" className="bp-editor-layout" onSubmit={onSave}>
   <div className="bp-editor-fields">
    <section className="bp-editor-card">
     <header><h2>Veiculação</h2><p>Escolha onde o banner aparecerá e quem é o responsável.</p></header>
     <BannerLocationSelect value={form.placements} onChange={codes=>update("placements",codes)} disabled={busy}/>
     <label className="bp-editor-field">2. Tipo de banner <span className="bp-editor-required">*</span><select value={form.type} disabled={busy} onChange={e=>update("type",e.target.value as BannerInput["type"])}><option value="image">Imagem</option><option value="script">Script publicitário</option><option value="adsense">Google AdSense</option></select></label>
     <BannerOwnerSelect value={form.userId} onChange={id=>update("userId",id)} disabled={busy}/>
    </section>
    <section className="bp-editor-card">
     <header><h2>Conteúdo do banner</h2><p>{form.type==="image"?"Envie o criativo original e informe seu link de destino.":"Cole o código autorizado da campanha."}</p></header>
     <label className="bp-editor-field">Nome do banner <span className="bp-editor-required">*</span><input value={form.name} required maxLength={120} placeholder="Ex.: Campanha de verão" disabled={busy} onChange={e=>update("name",e.target.value)}/></label>
     {form.type==="script"?<label className="bp-editor-field">Código do banner (HTML ou JavaScript) <span className="bp-editor-required">*</span><textarea required rows={9} spellCheck={false} className="bp-editor-code" value={form.scriptCode} placeholder="Cole o código fornecido pelo veículo ou pela agência" disabled={busy} onChange={e=>update("scriptCode",e.target.value)}/></label>:form.type==="image"?<>
      <label className="bp-editor-upload"><UploadCloud size={24} aria-hidden="true"/><span><strong>{form.imageUrl?"Alterar imagem":"Selecionar imagem"}</strong><small>JPG, PNG, WebP, AVIF ou GIF · até 10 MB</small></span><input type="file" aria-label="Enviar imagem do banner" accept=".jpg,.jpeg,.png,.webp,.avif,.gif,image/jpeg,image/png,image/webp,image/avif,image/gif" disabled={busy} onChange={e=>onUpload(e.target.files?.[0])}/></label>
      {form.imageUrl&&<div className="bp-editor-upload-meta"><span>Imagem enviada · {form.width} × {form.height} px</span><button type="button" className="bp-editor-text-button" disabled={busy} onClick={()=>onChange({...form,imageUrl:"",width:0,height:0})}>Remover imagem</button></div>}
      {form.mobileImageUrl&&<details className="bp-editor-legacy"><summary>Imagem mobile existente</summary><p>O criativo mobile atual está preservado.</p><button type="button" className="soft-button" disabled={busy} onClick={()=>onChange({...form,mobileImageUrl:"",mobileWidth:0,mobileHeight:0})}>Usar a imagem principal também no celular</button></details>}
      <label className="bp-editor-field">Link de destino (opcional)<input type="url" placeholder="https://..." value={form.targetUrl} disabled={busy} onChange={e=>update("targetUrl",e.target.value)}/></label>
     </>:<>
      <label className="bp-editor-field">Código fornecido pelo Google AdSense<textarea rows={6} className="bp-editor-code" value={form.scriptCode} spellCheck={false} disabled={busy} placeholder="Cole o código da unidade do Google AdSense" onChange={e=>{const code=e.target.value,ids=parseAdSense(code);onChange({...form,scriptCode:code,adsenseClient:ids.client||form.adsenseClient,adsenseSlot:ids.slot||form.adsenseSlot});}}/></label>
      <div className="bp-editor-grid"><label className="bp-editor-field">Identificador da conta <span className="bp-editor-required">*</span><input required value={form.adsenseClient} placeholder="ca-pub-0000000000000000" disabled={busy} onChange={e=>update("adsenseClient",e.target.value)}/></label><label className="bp-editor-field">Identificador da unidade <span className="bp-editor-required">*</span><input required value={form.adsenseSlot} placeholder="1234567890" disabled={busy} onChange={e=>update("adsenseSlot",e.target.value)}/></label></div>
      <p className="bp-editor-hint">Os identificadores são extraídos do código. A veiculação depende da aprovação do domínio e das regras do Google.</p>
     </>}
    </section>
    <section className="bp-editor-card">
     <header><h2>Período de publicação</h2><p>As datas seguem o horário de Brasília.</p></header>
     <div className="bp-editor-grid"><label className="bp-editor-field">Data de início <span className="bp-editor-required">*</span><input type="datetime-local" required value={form.startAt} disabled={busy} onChange={e=>update("startAt",e.target.value)}/></label><label className="bp-editor-field">Data de término<input type="datetime-local" value={form.endAt} min={form.startAt||undefined} disabled={busy} onChange={e=>update("endAt",e.target.value)}/></label></div>
     <p className="bp-editor-hint">Deixe o término em branco para manter a veiculação sem data final.</p>
    </section>
   </div>
   <aside className="bp-editor-aside">
    <section className="bp-editor-card">
     <header><h2>Prévia do banner</h2><p>Veja a peça centralizada no espaço selecionado.</p></header>
     <div className="bp-editor-device" role="group" aria-label="Dispositivo da prévia"><button type="button" aria-pressed={device==="desktop"} onClick={()=>setDevice("desktop")}><Monitor size={16} aria-hidden="true"/> Desktop</button><button type="button" aria-pressed={device==="mobile"} onClick={()=>setDevice("mobile")}><Smartphone size={16} aria-hidden="true"/> Celular</button></div>
     <div className={`bp-editor-preview bp-editor-preview-${device}`}>
      {form.type==="image"?(creative.url?<img src={creative.url} width={creative.width||undefined} height={creative.height||undefined} alt={form.name||"Prévia da imagem"}/>:<div className="bp-editor-placeholder"><ImageIcon size={26} aria-hidden="true"/><p>Envie uma imagem para visualizar o banner.</p></div>):<div className="bp-editor-placeholder"><Code size={26} aria-hidden="true"/><p>{form.scriptCode||form.adsenseSlot?"Código configurado":"Aguardando o código publicitário"}</p><small>O script não é executado na prévia para evitar impressões ou cobranças indevidas.</small></div>}
     </div>
     {form.type==="image"&&creative.url&&<p className="bp-editor-hint">{creative.width} × {creative.height} px · proporção original preservada</p>}
    </section>
    <section className="bp-editor-card bp-editor-summary">
     <header><h2>Resumo da veiculação</h2></header>
     <dl><div><dt>Tipo</dt><dd>{form.type==="image"?"Imagem":form.type==="script"?"Script publicitário":"Google AdSense"}</dd></div><div><dt>Locais</dt><dd>{selected.length} selecionado(s)</dd></div><div><dt>Início</dt><dd>{form.startAt?form.startAt.replace("T"," às "):"A definir"}</dd></div><div><dt>Término</dt><dd>{form.endAt?form.endAt.replace("T"," às "):"Sem data final"}</dd></div></dl>
     <ul>{selected.map(code=><li key={code}>{locationLabel(code)}</li>)}</ul>
    </section>
   </aside>
   <footer className="bp-editor-footer"><button type="button" className="soft-button" disabled={busy} onClick={onCancel}>Cancelar</button><button className="primary-button bp-editor-save" type="submit" disabled={busy}>{busy?"Salvando…":"Salvar banner"}</button></footer>
  </form>
 </section>;
}
