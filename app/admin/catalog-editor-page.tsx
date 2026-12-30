"use client";

import { useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import { Check, ChevronLeft } from "lucide-react";
import "./banner-editor.css";
import "./catalog-editor-page.css";

type Props={title:string;backLabel:string;description:string;submitLabel:string;onSave:(e:FormEvent<HTMLFormElement>)=>void;onCancel:()=>void;children:ReactNode;aside?:ReactNode;busy?:boolean;notice?:string};
export default function CatalogEditorPage({title,backLabel,description,submitLabel,onSave,onCancel,children,aside,busy=false,notice}:Props){
 const formId=useId(),headingId=useId(),ref=useRef<HTMLElement>(null);
 useEffect(()=>{const element=ref.current;if(!element)return;const frame=requestAnimationFrame(()=>{window.scrollTo({top:0,behavior:"instant"});element.scrollIntoView({block:"start",behavior:"instant"});});return()=>cancelAnimationFrame(frame);},[]);
 const saveText=busy?"Salvando…":submitLabel;
 const saveButton=<button className="primary-button bp-editor-save" form={formId} type="submit" disabled={busy}><Check size={16} aria-hidden="true"/>{saveText}</button>;
 return <section ref={ref} className="admin-section bp-editor-page catalog-editor-page" aria-labelledby={headingId}>
  <header className="bp-editor-header"><div><button type="button" className="bp-editor-back" onClick={onCancel} disabled={busy}><ChevronLeft size={17} aria-hidden="true"/>{backLabel}</button><h1 id={headingId}>{title}</h1><p>{description}</p></div><div className="catalog-editor-actions"><button className="soft-button" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>{saveButton}</div></header>
  {notice&&<p className="integration-status bp-editor-notice" role="status">{notice}</p>}
  <form id={formId} onSubmit={onSave} className={`bp-editor-layout ${aside?"":"catalog-editor-single"}`}><div className="bp-editor-fields">{children}</div>{aside&&<aside className="bp-editor-aside">{aside}</aside>}
   <footer className="bp-editor-footer"><button className="soft-button" type="button" disabled={busy} onClick={onCancel}>Cancelar</button><button className="primary-button bp-editor-save" type="submit" disabled={busy}>{saveText}</button></footer>
  </form>
 </section>
}

export function CatalogEditorCard({title,description,children}:{title:string;description?:string;children:ReactNode}){return <section className="bp-editor-card"><header><h2>{title}</h2>{description&&<p>{description}</p>}</header>{children}</section>}
