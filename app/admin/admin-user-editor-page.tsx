"use client";
import { type FormEvent, type ReactNode, type RefObject } from "react";
import { Check, ChevronLeft } from "lucide-react";
import "./admin-users.css";

type Props={
 pageRef:RefObject<HTMLElement|null>;
 editing:boolean;busy:boolean;error:string;pendingFields?:string[];
 identity:ReactNode;credentials:ReactNode;access:ReactNode;photo:ReactNode;summary:ReactNode;
 newPublicProfile?:ReactNode;existingPublicProfile?:ReactNode;
 onSave:(event:FormEvent<HTMLFormElement>)=>void;onCancel:()=>void;
};

export default function AdminUserEditorPage({pageRef,editing,busy,error,pendingFields,identity,credentials,access,photo,summary,newPublicProfile,existingPublicProfile,onSave,onCancel}:Props){
 const title=editing?"Editar usuário":"Cadastrar anunciante";
 const saveLabel=busy?"Salvando…":editing?"Salvar alterações":"Cadastrar anunciante";
 return <section ref={pageRef} className="au-editor-page" aria-labelledby="user-form-title">
  <header className="au-page-header">
   <div><button type="button" className="au-back" disabled={busy} onClick={onCancel}><ChevronLeft size={17} aria-hidden="true"/> Central de Usuários</button><h1 id="user-form-title" tabIndex={-1}>{title}</h1><p>Preencha os dados da conta, gerencie o perfil e defina as permissões de acesso.</p></div>
   <div className="au-top-actions"><button className="soft-button" type="button" disabled={busy} onClick={onCancel}>Cancelar</button><button className="primary-button au-save" type="submit" form="admin-user-editor-form" disabled={busy}><Check size={16} aria-hidden="true"/>{saveLabel}</button></div>
  </header>
  {!!pendingFields?.length&&<p className="au-notice" role="status">Dados pendentes: {pendingFields.join(", ")}. Salve as correções disponíveis; os demais dados continuarão pendentes.</p>}
  {error&&<p className="au-error" role="alert">{error}</p>}
  <form id="admin-user-editor-form" onSubmit={onSave}>
   <fieldset className="au-editor-fieldset" disabled={busy}>
    <div className="au-editor-layout">
     <div className="au-editor-column">
      <section className="au-card"><header><h2>Dados da conta</h2><p>Identificação, contato e endereço público do anunciante.</p></header><div className="au-form-grid">{identity}</div></section>
      <section className="au-card"><header><h2>Credenciais de acesso</h2><p>Defina a senha para entrar na conta.</p></header>{credentials}</section>
      <section className="au-card"><header><h2>Permissões e comunicação</h2><p>Controle a autorização administrativa e os avisos de cadastro.</p></header><div className="au-access-grid">{access}</div></section>
      {newPublicProfile&&<section className="au-card"><header><h2>Informações públicas</h2><p>Marque quais contatos serão exibidos automaticamente nos anúncios. Os dados de acesso permanecem privados.</p></header>{newPublicProfile}</section>}
     </div>
     <aside className="au-editor-column">
      <section className="au-card"><header><h2>Avatar e foto do perfil</h2><p>Escolha uma das três miniaturas ou envie uma foto própria. A escolha será salva no cadastro.</p></header>{photo}</section>
      <section className="au-card au-summary"><header><h2>Resumo da conta</h2><p>Confira os dados antes de salvar.</p></header>{summary}</section>
     </aside>
    </div>
   </fieldset>
   <footer className="au-editor-footer"><button className="soft-button" type="button" onClick={onCancel} disabled={busy}>Cancelar</button><button className="primary-button au-save" type="submit" disabled={busy}><Check size={16} aria-hidden="true"/>{saveLabel}</button></footer>
  </form>
  {existingPublicProfile&&<div className="au-profile-existing">{existingPublicProfile}</div>}
 </section>;
}
