"use client";

import {useEffect, useState, type FormEvent} from "react";

const endpoint = "/api/admin/head-tags";

export default function HeadTagsSettings() {
  const [markup, setMarkup] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setMessage("");
    async function load() {
      try {
        const response = await fetch(endpoint, {cache:"no-store", signal:controller.signal});
        const result = await response.json();
        if (!response.ok || typeof result.markup !== "string") throw new Error(result.error || "Falha ao carregar as tags.");
        if (!controller.signal.aborted) { setSaved(result.markup); setMarkup(result.markup); }
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Falha ao carregar as tags.");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saved === null || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({markup})});
      const result = await response.json();
      if (!response.ok || typeof result.markup !== "string") throw new Error(result.error || "Falha ao salvar as tags.");
      setSaved(result.markup);
      setMarkup(result.markup);
      setMessage(result.markup ? "Tags salvas. Elas serão incluídas no próximo carregamento das páginas públicas." : "Tags removidas do cabeçalho.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao salvar as tags.");
    } finally { setSaving(false); }
  }

  return <form className="panel-card admin-form" onSubmit={save}>
    <h2>Tags do cabeçalho HTML</h2>
    <label htmlFor="public-head-tags">Código do cabeçalho</label>
    <textarea id="public-head-tags" aria-describedby="head-tags-help" rows={8} maxLength={65536} spellCheck={false}
      disabled={saved === null || saving} value={markup} onChange={event=>{setMarkup(event.target.value); setMessage("");}}
      placeholder={'<meta name="exemplo" content="valor">'} style={{fontFamily:"monospace"}} />
    <p id="head-tags-help" className="settings-help">Cole tags meta, link, script ou style na ordem desejada. Elas entram no HTML das páginas públicas, antes de <code>&lt;/head&gt;</code>. Para remover todas, esvazie o campo e salve.</p>
    <button type="submit" className="primary-button" disabled={saved === null || saving || markup === saved}>{saving ? "Salvando…" : "Salvar tags do cabeçalho"}</button>
    {message && <p role="status" className="integration-status">{message}</p>}
    {saved === null && message && <button type="button" className="soft-button" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button>}
  </form>;
}
