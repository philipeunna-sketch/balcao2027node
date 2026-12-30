"use client";

import { useEffect, useMemo, useState } from "react";
import { ContentEditorCard, ContentEditorFooter, ContentEditorHeader, scrollAdminTop } from "./content-editor-workspace";

type CallUser = { id: string; name: string; email: string; whatsapp?: string };
type CallItem = { id: string; userId: number; customerName: string; customerEmail: string; customerPhone: string; offerType: string; prompt: string; script: string; audioMimeType: string; createdAt: string };

function phoneHref(value: string) { const digits = value.replace(/\D/g, ""); return digits ? `tel:+${digits.startsWith("55") ? digits : `55${digits}`}` : "#"; }

export default function CallCampaignsManager({ users }: { users: CallUser[] }) {
  const [apiKey, setApiKey] = useState("");
  const [configured, setConfigured] = useState(false);
  const [textConfigured,setTextConfigured]=useState(false);
  const [legacyScript,setLegacyScript]=useState(false);
  const [keyHint, setKeyHint] = useState("");
  const [userId, setUserId] = useState("");
  const [query, setQuery] = useState("");
  const [offerType, setOfferType] = useState<"new_listing" | "featured">("new_listing");
  const [notes, setNotes] = useState("");
  const [history, setHistory] = useState<CallItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { fetch("/api/admin/call-campaigns", { cache: "no-store" }).then((response) => response.json()).then((data) => { setConfigured(data.configured === true); setTextConfigured(data.textConfigured===true); setLegacyScript(data.legacyScript===true); setKeyHint(typeof data.keyHint === "string" ? data.keyHint : ""); setHistory(Array.isArray(data.history) ? data.history : []); }).catch(() => setMessage("Não foi possível carregar o histórico.")); }, []);
  const availableUsers = useMemo(() => users.filter((user) => `${user.name} ${user.email} ${user.whatsapp || ""}`.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"))).slice(0, 100), [query, users]);
  async function saveKey() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
    const response = await fetch("/api/admin/call-campaigns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "settings", apiKey }) });
    const data = await response.json().catch(() => ({}));
    if (response.ok) { setConfigured(data.configured===true); setTextConfigured(data.textConfigured===true); setLegacyScript(data.legacyScript===true); setKeyHint(apiKey ? `••••${apiKey.slice(-4)}` : keyHint); setApiKey(""); setMessage("Chave do Gemini TTS salva."); } else setMessage(data.error || "Não foi possível salvar a API.");
    } catch { setMessage("Não foi possível salvar a API."); } finally { setBusy(false); }
  }
  async function generate() {
    if (!userId || busy || !configured || !textConfigured) return setMessage("Escolha o cliente e configure a IA principal e o Gemini TTS antes de gerar.");
    setBusy(true); setMessage("Gerando roteiro e áudio…");
    try {
    const response = await fetch("/api/admin/call-campaigns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "generate", userId, offerType, notes }) });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.item) { setHistory((current) => [data.item, ...current]); setMessage("Roteiro e áudio gerados com sucesso."); setEditing(false); scrollAdminTop(); } else setMessage(data.error || "Não foi possível gerar o áudio.");
    } catch { setMessage("Não foi possível gerar o áudio."); } finally { setBusy(false); }
  }
  function openBuilder(item?: CallItem) { setQuery(""); setUserId(item ? `customer-${item.userId}` : ""); setOfferType(item?.offerType === "featured" ? "featured" : "new_listing"); setNotes(""); setMessage(""); setEditing(true); scrollAdminTop(); }
  function closeBuilder() { setEditing(false); setMessage(""); scrollAdminTop(); }
  const selected = users.find(user => user.id === userId);
  const choices = selected && !availableUsers.some(user => user.id === selected.id) ? [selected, ...availableUsers] : availableUsers;
  if (editing) return <section className="admin-section cew-page" aria-label="Preparação de ligação">
    <ContentEditorHeader title="Preparar ligação" description="Escolha o cliente e a oferta para gerar roteiro e áudio comercial." backLabel="Ligações com Gemini" onBack={closeBuilder} form="call-builder-form" busy={busy} saveLabel="Gerar roteiro e áudio" disabled={!configured || !textConfigured || !userId} />
    {message && <p className="cew-status" role="status">{message}</p>}
    <form id="call-builder-form" className="cew-layout" onSubmit={event => { event.preventDefault(); void generate(); }}>
      <div className="cew-column">
        <ContentEditorCard title="Cliente" description="Localize o cliente pelo nome, e-mail ou WhatsApp.">
          <label className="cew-field">Pesquisar cliente<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, e-mail ou WhatsApp" disabled={busy} /></label>
          <label className="cew-field">Cliente<select required value={userId} onChange={event => setUserId(event.target.value)} disabled={busy}><option value="">Escolha um cliente</option>{choices.map(user => <option value={user.id} key={user.id}>{user.name} — {user.email}</option>)}</select></label>
        </ContentEditorCard>
        <ContentEditorCard title="Oferta e roteiro" description="Informe o objetivo da ligação e as orientações para a locução.">
          <label className="cew-field">Objetivo da ligação<select value={offerType} onChange={event => setOfferType(event.target.value as "new_listing" | "featured")} disabled={busy}><option value="new_listing">Ofertar criação de anúncio</option><option value="featured">Ofertar plano de destaque</option></select></label>
          <label className="cew-field">Observações opcionais<textarea rows={4} value={notes} onChange={event => setNotes(event.target.value)} disabled={busy} placeholder="Ex.: cliente possui uma imobiliária; enfatizar divulgação local." /></label>
        </ContentEditorCard>
      </div>
      <aside className="cew-card-stack"><ContentEditorCard className="cew-summary" title="Resumo da ligação"><dl><div><dt>Cliente</dt><dd>{selected?.name || "A definir"}</dd></div><div><dt>Objetivo</dt><dd>{offerType === "featured" ? "Plano de destaque" : "Novo anúncio"}</dd></div><div><dt>IA principal (roteiro)</dt><dd>{textConfigured?"Configurada":"Não configurada"}</dd></div><div><dt>Gemini TTS (locução)</dt><dd>{configured ? "Configurada" : "Não configurada"}</dd></div></dl><p className="cew-call-note">O áudio é salvo no histórico após geração. A ligação não é realizada automaticamente.</p></ContentEditorCard></aside>
      <ContentEditorFooter onCancel={closeBuilder} busy={busy} saveLabel="Gerar roteiro e áudio" disabled={!configured || !textConfigured || !userId} />
    </form>
  </section>;
  return <section className="admin-section cew-list cew-call-list" aria-label="Ligações com Gemini">
    <header className="cew-header"><div><span className="hero-kicker">Prospecção</span><h1>Ligações com Gemini</h1><p>Gere o roteiro com a IA principal e a locução com Gemini TTS, escute antes de ligar e consulte o histórico.</p></div><button type="button" className="primary-button" disabled={busy || !configured || !textConfigured} onClick={() => openBuilder()}>+ Preparar ligação</button></header>
    {message && <p className="cew-status" role="status">{message}</p>}
    {legacyScript?<p role="status" className="cew-status">O roteiro usa o Gemini legado até que uma IA principal seja definida no Integrador de IA.</p>:null}
    {!textConfigured&&<p role="status" className="cew-status">Configure a IA principal no Integrador de IA para gerar o roteiro.</p>}
    <ContentEditorCard title="Gemini TTS (locução)" description={configured ? `Integração configurada (${keyHint}).` : "Cadastre uma chave do Gemini (Google AI Studio) para a locução. O roteiro utiliza o Integrador de IA."}>
      <form className="cew-pixel-controls" onSubmit={event => { event.preventDefault(); void saveKey(); }}><label className="cew-field">Chave da API<input type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder={configured ? "Deixe vazio para manter a chave atual" : "Cole a chave da API"} /></label><button className="soft-button" type="submit" disabled={busy || (!apiKey && !configured)}>Salvar API</button></form>
    </ContentEditorCard>
    <div className="ai-call-history"><header><div><span className="hero-kicker">Histórico</span><h2>Áudios gerados</h2></div><strong>{history.length} registro{history.length === 1 ? "" : "s"}</strong></header>{history.length ? <div>{history.map((item) => <article className="panel-card" key={item.id}><header><div><h3>{item.customerName}</h3><small>{item.customerEmail} · {item.customerPhone || "Sem telefone"}</small></div><time>{new Date(item.createdAt).toLocaleString("pt-BR")}</time></header><span className="ai-call-offer">{item.offerType === "featured" ? "Plano de destaque" : "Novo anúncio"}</span><p>{item.script}</p><audio controls preload="none" src={`/api/admin/call-campaigns/audio?id=${encodeURIComponent(item.id)}`}><track kind="captions" /></audio><div className="ai-call-actions"><a className="primary-button" href={phoneHref(item.customerPhone)}>Ligar agora</a><a className="soft-button" href={`/api/admin/call-campaigns/audio?id=${encodeURIComponent(item.id)}&download=1`}>Baixar áudio</a><button className="soft-button" type="button" onClick={() => openBuilder(item)} disabled={busy || !configured || !textConfigured}>Gerar novo</button></div></article>)}</div> : <p className="empty-rail">Nenhum áudio gerado até o momento.</p>}</div>
    <aside className="ai-call-note"><strong>Como funciona</strong><p>A IA principal prepara o roteiro e o Gemini TTS gera a locução. O botão “Ligar agora” abre o discador do dispositivo; a chamada não é realizada automaticamente pela API.</p></aside>
  </section>;
}
