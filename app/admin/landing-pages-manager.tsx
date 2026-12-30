"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CampaignLanding } from "../campanha/landing-data";
import { ContentEditorCard, ContentEditorFooter, ContentEditorHeader, scrollAdminTop } from "./content-editor-workspace";

const themes = { property: "Imóveis", vehicle: "Veículos", featured: "Destaque" };

export default function LandingPagesManager() {
  const [pages, setPages] = useState<CampaignLanding[]>([]);
  const [draft, setDraft] = useState<CampaignLanding | null>(null);
  const [pixelId, setPixelId] = useState("");
  const [savedPixel, setSavedPixel] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const listScroll = useRef(0);
  useEffect(() => {
    fetch("/api/admin/landing-pages", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!Array.isArray(data.pages)) throw Error();
      const loadedPixel = typeof data.facebookPixelId === "string" ? data.facebookPixelId : "";
      setPages(data.pages.filter(Boolean)); setPixelId(loadedPixel); setSavedPixel(loadedPixel);
    }).catch(() => setMessage("Não foi possível carregar as páginas de campanha.")).finally(() => setLoading(false));
  }, []);
  const update = (field: "eyebrow" | "title" | "description" | "ctaLabel", value: string) => setDraft(current => current ? { ...current, [field]: value } : current);
  function open(page: CampaignLanding) { listScroll.current = window.scrollY; setDraft({ ...page }); setMessage(""); scrollAdminTop(); }
  function back() { setDraft(null); setMessage(""); requestAnimationFrame(() => window.scrollTo({ top: listScroll.current, behavior: "instant" })); }
  async function persist(next: CampaignLanding[], nextPixel: string, leaveEditor: boolean) {
    if (busy || loading) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/landing-pages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pages: next, facebookPixelId: nextPixel }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(data.error || "Não foi possível salvar."); return; }
      setPages(next); setSavedPixel(nextPixel);
      setMessage(leaveEditor ? "Página de campanha salva." : "Meta Pixel salvo.");
      if (leaveEditor) { setDraft(null); scrollAdminTop(); }
    } catch { setMessage("Não foi possível salvar."); } finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    void persist(pages.map(page => page.slug === draft.slug ? draft : page), savedPixel, true);
  }
  if (draft) return <section className="admin-section cew-page" aria-label="Editor de landing page">
    <ContentEditorHeader title="Editar landing page" description="Organize os textos e a chamada de conversão da campanha." backLabel="Landing pages" onBack={back} form="landing-page-editor" busy={busy} saveLabel="Salvar página" />
    {message && <p className="cew-status" role="status">{message}</p>}
    <form id="landing-page-editor" className="cew-layout" onSubmit={save}>
      <div className="cew-column"><ContentEditorCard title="Conteúdo da campanha" description="Personalize os textos que serão exibidos na página pública.">
        <label className="cew-field">Chamada superior<input required maxLength={100} value={draft.eyebrow} disabled={busy} onChange={event => update("eyebrow", event.target.value)} /></label>
        <label className="cew-field">Título principal<textarea required rows={2} maxLength={180} value={draft.title} disabled={busy} onChange={event => update("title", event.target.value)} /></label>
        <label className="cew-field">Texto de apresentação<textarea required rows={5} maxLength={520} value={draft.description} disabled={busy} onChange={event => update("description", event.target.value)} /></label>
        <label className="cew-field">Texto do botão<input required maxLength={80} value={draft.ctaLabel} disabled={busy} onChange={event => update("ctaLabel", event.target.value)} /></label>
      </ContentEditorCard></div>
      <aside className="cew-card-stack"><ContentEditorCard className="cew-summary" title="Resumo da campanha">
        <dl><div><dt>Categoria</dt><dd>{themes[draft.theme]}</dd></div><div><dt>URL pública</dt><dd>/campanha/{draft.slug}</dd></div><div><dt>Botão de conversão</dt><dd>{draft.ctaLabel}</dd></div></dl>
        <a className="soft-button" href={`/campanha/${draft.slug}`} target="_blank" rel="noreferrer">Abrir versão publicada ↗</a>
        <p className="cew-hint">O link da campanha e seus parâmetros UTM permanecem inalterados.</p>
      </ContentEditorCard></aside>
      <ContentEditorFooter onCancel={back} busy={busy} saveLabel="Salvar página" />
    </form>
  </section>;
  return <section className="admin-section cew-list" aria-label="Landing pages">
    <header className="cew-header"><div><span className="hero-kicker">Campanhas</span><h1>Landing pages</h1><p>Gerencie páginas de conversão e seus links com UTM.</p></div></header>
    {message && <p className="cew-status" role="status">{message}</p>}
    <div className="cew-pixel"><ContentEditorCard title="Meta Pixel" description="Informe o ID numérico para registrar visualizações e leads nas páginas.">
      <form className="cew-pixel-controls" onSubmit={event => { event.preventDefault(); void persist(pages, pixelId, false); }}><label className="cew-field">ID do Pixel<input inputMode="numeric" maxLength={30} value={pixelId} onChange={event => setPixelId(event.target.value.replace(/\D/g, ""))} placeholder="Ex.: 123456789012345" /></label><button type="submit" className="primary-button" disabled={busy || loading || !pages.length}>Salvar Pixel</button></form>
    </ContentEditorCard></div>
    <div className="cew-rows">{loading ? <p className="cew-status">Carregando páginas…</p> : pages.length ? pages.map(page => <article className="cew-row" key={page.slug}>
      <div><strong>{page.title}</strong><small>/campanha/{page.slug}</small></div><span className="cew-pill">{themes[page.theme]}</span><div className="cew-row-actions"><a className="soft-button" href={`/campanha/${page.slug}`} target="_blank" rel="noreferrer">Abrir ↗</a><button type="button" className="soft-button" disabled={busy} onClick={() => open(page)}>Editar</button></div>
    </article>) : <p className="cew-status">Nenhuma página de campanha disponível.</p>}</div>
  </section>;
}
