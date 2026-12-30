"use client";

import type {FormEvent} from "react";
import {formatLeadPhone} from "../../lib/lead-phone";
import type {LeadRecord,LeadStage} from "./lead-details";

export const leadStageLabels:Record<LeadStage,string>={novo:"Novo",contatado:"Contatado",negociacao:"Em negociação",convertido:"Convertido",perdido:"Perdido"};
export type LeadDraft=Pick<LeadRecord,"name"|"email"|"whatsapp"|"notes"|"status">;
export const emptyLeadDraft:LeadDraft={name:"",email:"",whatsapp:"",notes:"",status:"novo"};

function date(value?:string){return value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString("pt-BR"):"—";}

export default function LeadEditorPage({draft,editing,busy,notice,onChange,onSave,onCancel}:{
 draft:LeadDraft;editing:LeadRecord|null;busy:boolean;notice:string;
 onChange:(draft:LeadDraft)=>void;onSave:(event:FormEvent)=>void;onCancel:()=>void;
}){
 const update=<K extends keyof LeadDraft>(key:K,value:LeadDraft[K])=>onChange({...draft,[key]:value});
 return <section className="admin-section lead-editor-page" aria-labelledby="lead-editor-title">
  <header className="lead-editor-header">
   <div><button type="button" className="lead-back" onClick={onCancel} disabled={busy}>‹ Voltar para leads</button><h1 id="lead-editor-title">{editing?"Editar lead":"Cadastrar lead"}</h1><p>{editing?"Atualize os dados de contato e o acompanhamento deste lead.":"Registre um novo contato e acompanhe sua oportunidade de negócio."}</p></div>
   <div className="lead-editor-top-actions"><button type="button" className="soft-button" disabled={busy} onClick={onCancel}>Cancelar</button><button type="submit" form="lead-editor-form" className="primary-button lead-editor-save" disabled={busy}>{busy?"Salvando…":"Salvar lead"}</button></div>
  </header>
  {notice&&<p role="status" className="integration-status lead-editor-notice">{notice}</p>}
  <form id="lead-editor-form" className="lead-editor-layout" onSubmit={onSave}>
   <div className="lead-editor-fields">
    <section className="lead-editor-card">
     <header><h2>Dados do contato</h2><p>Informe o nome e pelo menos um meio de contato.</p></header>
     <label className="lead-editor-field">Nome <span className="lead-required">*</span><input required maxLength={200} placeholder="Nome completo" autoComplete="name" value={draft.name} disabled={busy} onChange={event=>update("name",event.target.value)}/></label>
     <div className="lead-editor-grid">
      <label className="lead-editor-field">E-mail<input type="email" maxLength={254} autoComplete="email" placeholder="nome@email.com.br" value={draft.email} disabled={busy} onChange={event=>update("email",event.target.value)}/></label>
      <label className="lead-editor-field">WhatsApp<input type="tel" inputMode="tel" autoComplete="tel" placeholder="(31) 99999-9999" maxLength={20} value={draft.whatsapp} disabled={busy} onChange={event=>update("whatsapp",formatLeadPhone(event.target.value))}/><small className="lead-editor-hint">Inclua o DDD brasileiro.</small></label>
     </div>
    </section>
    <section className="lead-editor-card">
     <header><h2>Acompanhamento</h2><p>Organize a etapa de relacionamento e deixe informações para os próximos atendimentos.</p></header>
     <label className="lead-editor-field">Situação <span className="lead-required">*</span><select required value={draft.status} disabled={busy||Boolean(editing?.customerId)} onChange={event=>update("status",event.target.value as LeadStage)}>{Object.entries(leadStageLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>{editing?.customerId&&<small className="lead-editor-hint">Este lead já está vinculado a um anunciante, por isso sua situação é Convertido.</small>}</label>
     <label className="lead-editor-field">Observações<textarea rows={6} maxLength={10000} placeholder="Ex.: interesse em anunciar, próximos passos e lembretes do contato." value={draft.notes} disabled={busy} onChange={event=>update("notes",event.target.value)}/></label>
     <p className="lead-editor-hint">Os dados do cadastro ficam disponíveis na ficha do lead.</p>
    </section>
   </div>
   <aside className="lead-editor-aside">
    <section className="lead-editor-card lead-editor-summary">
     <header><h2>Resumo do lead</h2><p>Confira as informações antes de salvar.</p></header>
     <div className="lead-editor-identity"><span className="lead-avatar" aria-hidden="true">{draft.name.trim().slice(0,2).toUpperCase()||"L"}</span><div><strong>{draft.name.trim()||"Novo contato"}</strong><span className={"lead-stage lead-stage-"+draft.status}>{leadStageLabels[draft.status]}</span></div></div>
     <dl><div><dt>E-mail</dt><dd>{draft.email||"Não informado"}</dd></div><div><dt>WhatsApp</dt><dd>{draft.whatsapp||"Não informado"}</dd></div>{editing&&<><div><dt>Cadastro</dt><dd>{date(editing.createdAt)}</dd></div><div><dt>Cadastrado por</dt><dd>{editing.createdBy||"Não registrado"}</dd></div></>}</dl>
    </section>
    <section className="lead-editor-card"><header><h2>Histórico de relacionamento</h2></header><p className="lead-editor-hint">Após salvar, abra a ficha do lead para registrar atendimentos, preparar e-mails e converter o contato em anunciante. O cadastro não envia e-mails automaticamente.</p></section>
   </aside>
   <footer className="lead-editor-footer"><button type="button" className="soft-button" disabled={busy} onClick={onCancel}>Cancelar</button><button type="submit" className="primary-button lead-editor-save" disabled={busy}>{busy?"Salvando…":"Salvar lead"}</button></footer>
  </form>
 </section>;
}
