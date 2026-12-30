"use client";

import { Check, ChevronLeft } from "lucide-react";
import "./content-editor-page.css";

type EditorActions = {
  formId: string;
  saveLabel: string;
  onCancel: () => void;
  busy?: boolean;
  saveDisabled?: boolean;
};

export function scrollContentTop() {
  window.scrollTo({top:0,behavior:"auto"});
}

export function ContentEditorHeader({title,description,backLabel,formId,saveLabel,onCancel,busy,saveDisabled}:EditorActions&{title:string;description:string;backLabel:string}) {
  return <header className="content-editor-header">
    <div><button type="button" className="content-editor-back" disabled={busy} onClick={onCancel}><ChevronLeft size={17} aria-hidden="true"/> {backLabel}</button>
      <h1 id={formId+"-title"}>{title}</h1><p>{description}</p>
    </div>
    <div className="content-editor-actions">
      <button type="button" className="soft-button" disabled={busy} onClick={onCancel}>Cancelar</button>
      <button className="primary-button" type="submit" form={formId} disabled={busy||saveDisabled}><Check size={16} aria-hidden="true"/>{saveLabel}</button>
    </div>
  </header>;
}
export function ContentEditorFooter({formId,saveLabel,onCancel,busy,saveDisabled}:EditorActions) {
  return <footer className="content-editor-footer content-editor-actions">
    <button type="button" className="soft-button" disabled={busy} onClick={onCancel}>Cancelar</button>
    <button className="primary-button" type="submit" form={formId} disabled={busy||saveDisabled}><Check size={16} aria-hidden="true"/>{saveLabel}</button>
  </footer>;
}
