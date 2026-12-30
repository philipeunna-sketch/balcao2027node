"use client";

import type { ReactNode } from "react";
import "./content-editor-workspace.css";

export function ContentEditorHeader({ title, description, backLabel, onBack, form, busy, saveLabel = "Salvar alterações", disabled = false }: {
  title: string; description: string; backLabel: string; onBack: () => void; form: string; busy: boolean; saveLabel?: string; disabled?: boolean;
}) {
  return <header className="cew-header"><div>
    <button type="button" className="cew-back" onClick={onBack} disabled={busy}>‹ {backLabel}</button>
    <h1>{title}</h1><p>{description}</p>
  </div><div className="cew-actions">
    <button type="button" className="soft-button" onClick={onBack} disabled={busy}>Cancelar</button>
    <button type="submit" form={form} className="primary-button" disabled={busy || disabled}>{busy ? "Processando…" : saveLabel}</button>
  </div></header>;
}

export function ContentEditorCard({ title, description, children, className = "" }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return <section className={`cew-card ${className}`}><header><h2>{title}</h2>{description && <p>{description}</p>}</header>{children}</section>;
}

export function ContentEditorFooter({ onCancel, busy, saveLabel = "Salvar alterações", disabled = false, children }: { onCancel: () => void; busy: boolean; saveLabel?: string; disabled?: boolean; children?: ReactNode }) {
  return <footer className="cew-footer">{children}<div className="cew-actions"><button type="button" className="soft-button" onClick={onCancel} disabled={busy}>Cancelar</button><button type="submit" className="primary-button" disabled={busy || disabled}>{busy ? "Processando…" : saveLabel}</button></div></footer>;
}

export function scrollAdminTop() { window.scrollTo({ top: 0, behavior: "instant" }); }
