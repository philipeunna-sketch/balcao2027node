"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ContentEditorCard, ContentEditorFooter, ContentEditorHeader, scrollAdminTop } from "./content-editor-workspace";

type SitePage = { id: string; title: string; slug: string; content: string; active: boolean; contact?: boolean };

export default function PagesManager() {
  const [pages, setPages] = useState<SitePage[]>([]);
  const [draft, setDraft] = useState<SitePage | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState("");
  const editor = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  useEffect(() => {
    fetch("/api/admin/site-pages", { cache: "no-store" }).then(async r => {
      if (!r.ok) throw Error();
      const data = await r.json();
      if (!Array.isArray(data.pages)) throw Error();
      setPages(data.pages); setLoaded(true);
    }).catch(() => setStatus("Não foi possível carregar as páginas.")).finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (editor.current && draft) editor.current.innerHTML = draft.content; }, [draft?.id]);
  const patch = (values: Partial<SitePage>) => setDraft(current => current ? { ...current, ...values } : current);
  function open(page?: SitePage) {
    listScroll.current = window.scrollY;
    setStatus("");
    setDraft(page ? { ...page } : { id: crypto.randomUUID(), title: "Nova página", slug: `nova-pagina-${pages.length + 1}`, content: "<h2>Nova página</h2><p>Edite este conteúdo.</p>", active: true });
    scrollAdminTop();
  }
  function back() {
    setDraft(null); setStatus("");
    requestAnimationFrame(() => window.scrollTo({ top: listScroll.current, behavior: "instant" }));
  }
  async function persist(next: SitePage[]) {
    setBusy(true); setStatus("");
    try {
      const response = await fetch("/api/admin/site-pages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pages: next }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.pages)) { setStatus(data.error || "Não foi possível salvar."); return; }
      setPages(data.pages); setDraft(null); setStatus("Páginas salvas e publicadas.");
      scrollAdminTop();
    } catch { setStatus("Não foi possível salvar."); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    const value = { ...draft, content: editor.current?.innerHTML ?? draft.content };
    if (!value.slug.trim()) { setStatus("Informe o link da página."); return; }
    const existing = pages.some(item => item.id === value.id);
    void persist(existing ? pages.map(item => item.id === value.id ? value : item) : [...pages, value]);
  }
  async function generate() {
    if (!draft || busy) return;
    setBusy(true); setStatus("Gerando conteúdo…");
    try {
      const response = await fetch("/api/admin/site-pages", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: draft.title, instructions: `Crie conteúdo institucional completo para a página ${draft.title}.` }) });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.content === "string") { patch({ content: data.content }); if (editor.current) editor.current.innerHTML = data.content; setStatus("Rascunho gerado. Revise e salve."); }
      else setStatus(data.error || "Falha ao gerar.");
    } catch { setStatus("Falha ao gerar."); } finally { setBusy(false); }
  }
  function command(name: string, value?: string) {
    document.execCommand(name, false, value);
    editor.current?.focus();
    if (editor.current) patch({ content: editor.current.innerHTML });
  }
  if (draft) {
    const existing = pages.some(item => item.id === draft.id);
    const saveLabel = existing ? "Salvar página" : "Cadastrar página";
    return <section className="admin-section cew-page" aria-label="Editor de página institucional">
      <ContentEditorHeader title={existing ? "Editar página" : "Nova página"} description="Organize os dados e o conteúdo da página institucional." backLabel="Páginas do portal" onBack={back} form="site-page-editor" busy={busy} saveLabel={saveLabel} />
      {status && <p className="cew-status" role="status">{status}</p>}
      <form id="site-page-editor" className="cew-layout" onSubmit={save}>
        <div className="cew-column">
          <ContentEditorCard title="Identificação da página" description="Defina o título, a URL e a publicação no rodapé.">
            <div className="cew-grid">
              <label className="cew-field">Nome da página<input required maxLength={100} value={draft.title} disabled={busy} onChange={event => patch({ title: event.target.value })} /></label>
              <label className="cew-field">Link<input required maxLength={80} value={draft.slug} disabled={busy} onChange={event => patch({ slug: event.target.value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9-]/g, "-") })} /></label>
            </div>
            <label className="cew-check"><input type="checkbox" checked={draft.active} disabled={busy} onChange={event => patch({ active: event.target.checked })} />Exibir a página no rodapé</label>
          </ContentEditorCard>
          <ContentEditorCard title="Conteúdo da página" description="Use as ferramentas de formatação ou gere um rascunho para revisar.">
            <div className="html-toolbar" role="toolbar" aria-label="Formatação do conteúdo">
              {([["formatBlock", "h2", "Título"], ["formatBlock", "h3", "Subtítulo"], ["bold", "", "Negrito"], ["italic", "", "Itálico"], ["insertUnorderedList", "", "Lista"]] as const).map(([action, value, label]) => <button key={label} type="button" disabled={busy} onMouseDown={event => event.preventDefault()} onClick={() => command(action, value || undefined)}>{label}</button>)}
              <button type="button" disabled={busy} onMouseDown={event => event.preventDefault()} onClick={() => { const url = prompt("URL do link:"); if (url) command("createLink", url); }}>Link</button>
            </div>
            <div ref={editor} className="html-rich-editor" role="textbox" aria-label="Conteúdo da página" aria-multiline="true" contentEditable={!busy} suppressContentEditableWarning onInput={() => { if (editor.current) patch({ content: editor.current.innerHTML }); }} />
            <div><button type="button" className="soft-button" disabled={busy} onClick={generate}>✦ Gerar conteúdo com IA</button></div>
          </ContentEditorCard>
        </div>
        <aside className="cew-card-stack"><ContentEditorCard title="Resumo da publicação" className="cew-summary">
          <dl><div><dt>Nome</dt><dd>{draft.title || "A definir"}</dd></div><div><dt>Link</dt><dd>/{draft.slug}</dd></div><div><dt>Visibilidade</dt><dd>{draft.active ? "Exibir no rodapé" : "Oculta do rodapé"}</dd></div></dl>
          <p className="cew-hint">As alterações só serão publicadas após salvar.</p>
        </ContentEditorCard></aside>
        <ContentEditorFooter onCancel={back} busy={busy} saveLabel={saveLabel}>{existing && !draft.contact && pages.length > 4 && <button type="button" className="commercial-reject" disabled={busy} onClick={() => { if (window.confirm("Excluir esta página e publicar a alteração?")) void persist(pages.filter(item => item.id !== draft.id)); }}>Excluir página</button>}</ContentEditorFooter>
      </form>
    </section>;
  }
  return <section className="admin-section cew-list" aria-label="Páginas do portal">
    <header className="cew-header"><div><span className="hero-kicker">Conteúdo institucional</span><h1>Páginas do portal</h1><p>Gerencie páginas existentes e adicione novas páginas ao rodapé.</p></div><button type="button" className="primary-button" disabled={loading || !loaded || pages.length >= 30} onClick={() => open()}>+ Adicionar página</button></header>
    {status && <p className="cew-status" role="status">{status}</p>}
    <div className="cew-rows">{loading ? <p className="cew-status">Carregando páginas…</p> : pages.length ? pages.map(page => <article className="cew-row" key={page.id}>
      <div><strong>{page.title}</strong><small>/{page.slug}</small></div><span className={`cew-pill ${page.active ? "cew-pill--active" : ""}`}>{page.active ? "Visível no rodapé" : "Oculta"}</span><div className="cew-row-actions"><button type="button" className="soft-button" onClick={() => open(page)}>Editar</button></div>
    </article>) : <p className="cew-status">Nenhuma página cadastrada.</p>}</div>
  </section>;
}
