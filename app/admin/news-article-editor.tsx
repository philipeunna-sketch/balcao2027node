"use client";

import { useEffect, useRef, useState, type FormEvent, type ClipboardEvent } from "react";
import { Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Quote, Undo, Redo, Pilcrow, Eraser, Sparkles, RefreshCw, UploadCloud, Image as ImageIcon } from "lucide-react";
import CatalogEditorPage, { CatalogEditorCard } from "./catalog-editor-page";
import { plainNewsText, sanitizeNewsArticleHtml } from "../../lib/news-publication";
import { validNewsImage } from "../../lib/news-editor";
import type { WordPressNewsPost } from "../../lib/wordpress-news";
import "./news-article-editor.css";

type Props = {
  post: WordPressNewsPost;
  onSaved: (posts: WordPressNewsPost[]) => void;
  onCancel: () => void;
  categories?:string[];
  openFromUrl?:boolean;
  metrics?:{sessions:number;pageviews:number};
};

const commands = [
  { label: "Negrito", icon: Bold, command: "bold" },
  { label: "Itálico", icon: Italic, command: "italic" },
  { label: "Sublinhado", icon: Underline, command: "underline" },
  { label: "Parágrafo", icon: Pilcrow, command: "formatBlock", value: "p" },
  { label: "Título H2", icon: Heading2, command: "formatBlock", value: "h2" },
  { label: "Título H3", icon: Heading3, command: "formatBlock", value: "h3" },
  { label: "Lista com marcadores", icon: List, command: "insertUnorderedList" },
  { label: "Lista numerada", icon: ListOrdered, command: "insertOrderedList" },
  { label: "Citação", icon: Quote, command: "formatBlock", value: "blockquote" },
  { label: "Desfazer", icon: Undo, command: "undo" },
  { label: "Refazer", icon: Redo, command: "redo" },
  { label: "Remover formatação", icon: Eraser, command: "removeFormat" },
] as const;

type SourceDraft={title:string;subtitle:string;content:string;sourceName:string;sourceLink:string;image:string;imageAlt:string;imageReferenceOnly:boolean;summary?:string;wordCount?:number};
export default function NewsArticleEditor({ post, onSaved, onCancel, categories=[], openFromUrl=false, metrics }: Props) {
  const creating=post.id===0;
  const [category,setCategory]=useState(post.category||"");
  const [sourceName,setSourceName]=useState(post.sourceName||"");
  const [sourceLink,setSourceLink]=useState(post.sourceLink||"");
  const [showSource,setShowSource]=useState(openFromUrl);
  const [sourceUrl,setSourceUrl]=useState(post.sourceLink||"");
  const [sourceDraft,setSourceDraft]=useState<SourceDraft|null>(null);
  const [keepTitle,setKeepTitle]=useState(true);
  const [sourceBusy,setSourceBusy]=useState<"inspect"|"rewrite"|null>(null);
  const [photoPermission,setPhotoPermission]=useState(false);
  const [title, setTitle] = useState(() => plainNewsText(post.title));
  const [subtitle, setSubtitle] = useState(() => plainNewsText(post.subtitle));
  const [content, setContent] = useState(() => sanitizeNewsArticleHtml(post.content));
  const [image, setImage] = useState(post.image || "");
  const [imageAlt, setImageAlt] = useState(() => plainNewsText(post.imageAlt || ""));
  const [context, setContext] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState<"generate" | "rewrite" | null>(null);
  const [notice, setNotice] = useState("");
  const [aiApplied, setAiApplied] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [beforeAi, setBeforeAi] = useState<{ subtitle: string; content: string; aiApplied: boolean; reviewed: boolean } | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const busy = saving || uploading || generating !== null || sourceBusy!==null;
  const words = plainNewsText(content).split(/\s+/).filter(Boolean).length;
  const previewSrc = validNewsImage(image) ? image : "";

  useEffect(() => {
    if (editor.current) editor.current.innerHTML = sanitizeNewsArticleHtml(post.content);
  }, [post.id, post.content]);
  useEffect(() => { setPreviewFailed(false); }, [image]);

  function updateEditor(html: string) {
    const cleaned = sanitizeNewsArticleHtml(html);
    if (editor.current) editor.current.innerHTML = cleaned;
    setContent(cleaned);
  }

  function format(command: string, value?: string) {
    const node = editor.current;
    if (!node || busy) return;
    node.focus();
    document.execCommand(command, false, value);
    setContent(node.innerHTML);
  }

  function pastePlainText(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
    setContent(editor.current?.innerHTML || "");
  }

  async function upload(file?: File) {
    if (!file || busy) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setNotice("Envie uma imagem JPG, PNG, WebP ou AVIF de até 5 MB."); return;
    }
    setUploading(true); setNotice("");
    try {
      const data = new FormData(); data.append("file", file);
      const response = await fetch("/api/uploads", { method: "POST", body: data });
      const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok || !result.url || !validNewsImage(result.url)) throw new Error(result.error || "Não foi possível enviar a imagem.");
      setImage(result.url);
      if (!imageAlt.trim()) setImageAlt(title);
      setNotice("Imagem carregada. Salve a matéria para publicá-la.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível enviar a imagem.");
    } finally { setUploading(false); }
  }

  async function generate(mode: "generate" | "rewrite") {
    if (busy) return;
    setGenerating(mode); setNotice("");
    const current = editor.current?.innerHTML || content;
    try {
      const response = await fetch("/api/admin/news-settings/ai", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: post.id, mode, title, subtitle, content: current, context }),
      });
      const draft = await response.json().catch(() => ({})) as { subtitle?: string; content?: string; wordCount?: number; error?: string };
      if (!response.ok || typeof draft.subtitle !== "string" || typeof draft.content !== "string") throw new Error(draft.error || "A IA não retornou um rascunho.");
      setBeforeAi({ subtitle, content: current, aiApplied, reviewed });
      setSubtitle(draft.subtitle); updateEditor(draft.content);
      setAiApplied(true); setReviewed(false);
      const count = Number(draft.wordCount || plainNewsText(draft.content).split(/\s+/).filter(Boolean).length);
      setNotice(`Rascunho de IA preparado com ${count.toLocaleString("pt-BR")} palavras. ${count < 1000 ? "A matéria ficou mais curta; confira se as fontes sustentam qualquer expansão. " : ""}Revise fatos, informações e fontes antes de salvar. Nada foi publicado.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível gerar o rascunho.");
    } finally { setGenerating(null); }
  }

  async function fetchSource(mode:"inspect"|"rewrite") {
    if(busy||!sourceUrl.trim())return;
    setSourceBusy(mode);setNotice("");
    try{
      const response=await fetch("/api/admin/news-settings/from-url",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:sourceUrl.trim(),mode,keepTitle})});
      const data=await response.json().catch(()=>({})) as SourceDraft&{error?:string};
      if(!response.ok||typeof data.title!=="string"||!data.sourceLink)throw new Error(data.error||"Não foi possível ler a matéria de origem.");
      setSourceDraft(data);setSourceName(data.sourceName);setSourceLink(data.sourceLink);
      if(mode==="inspect"||sourceDraft?.image!==data.image){if(sourceDraft?.imageReferenceOnly&&image===sourceDraft.image)setImage("");setPhotoPermission(false);}
      if(data.image&&data.imageReferenceOnly===false){setImage(data.image);setImageAlt(data.imageAlt||data.title);}
      if(mode==="inspect"){setTitle(plainNewsText(data.title));setSubtitle(plainNewsText(data.subtitle||""));setNotice("Fonte encontrada. Escolha se deseja manter o título original e gere o rascunho.");}
      else{if(typeof data.content!=="string"||!plainNewsText(data.content))throw new Error("A IA não gerou um rascunho.");setBeforeAi({subtitle,content:editor.current?.innerHTML||content,aiApplied,reviewed});setTitle(plainNewsText(data.title));setSubtitle(plainNewsText(data.subtitle));updateEditor(data.content);setAiApplied(true);setReviewed(false);setNotice("Rascunho preparado com a fonte identificada. Revise os fatos e só então clique em Publicar matéria.");}
    }catch(error){setNotice(error instanceof Error?error.message:"Não foi possível ler a origem.");}finally{setSourceBusy(null);}
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const html = sanitizeNewsArticleHtml(editor.current?.innerHTML || content);
    if (!title.trim() || !plainNewsText(html)) { setNotice("Preencha o título e o conteúdo."); return; }
    if (aiApplied && !reviewed) { setNotice("Revise o rascunho da IA e marque a confirmação antes de publicar."); return; }
    if (!validNewsImage(image)) { setNotice("Informe uma URL HTTPS da imagem ou envie um arquivo."); return; }
    setSaving(true); setNotice("");
    try {
      const response = await fetch(creating?"/api/admin/news-settings/articles":"/api/admin/news-settings", { method: creating?"POST":"PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post: { id: post.id, title, subtitle, content: html, image, imageAlt, category, sourceName, sourceLink } }) });
      const result = await response.json().catch(() => ({})) as { error?: string; posts?: WordPressNewsPost[] };
      if (!response.ok || !Array.isArray(result.posts)) throw new Error(result.error || "Não foi possível salvar a matéria.");
      onSaved(result.posts);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível salvar a matéria."); }
    finally { setSaving(false); }
  }

  return <CatalogEditorPage title={creating?"Adicionar nova matéria":"Editar matéria"} backLabel="Matérias cadastradas" description={creating?"Escreva uma matéria ou prepare um rascunho a partir de uma fonte. Confira o conteúdo antes de publicar.":"Atualize a matéria sem alterar o endereço original. Confira o conteúdo antes de publicar."} submitLabel={creating?"Publicar matéria":"Salvar matéria"} notice={notice} busy={busy} onSave={save} onCancel={onCancel}
    aside={<><CatalogEditorCard title="Imagem destacada" description="Imagem principal exibida na notícia e em seu compartilhamento.">
      <div className="news-editor-cover">{previewSrc && !previewFailed ? <img src={previewSrc} alt={imageAlt || title || "Prévia da imagem destacada"} onError={() => setPreviewFailed(true)}/> : <div><ImageIcon size={32} aria-hidden="true"/><span>Prévia da imagem</span></div>}</div>
      <label className="bp-editor-upload"><UploadCloud size={24} aria-hidden="true"/><span><strong>{uploading ? "Enviando imagem…" : "Enviar imagem destacada"}</strong><small>JPG, PNG, WebP ou AVIF · até 5 MB</small></span><input type="file" aria-label="Enviar imagem destacada" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ""; }}/></label>
      <label className="bp-editor-field">URL da imagem<input type="text" inputMode="url" value={image} maxLength={2000} placeholder="https://… ou URL da imagem enviada" disabled={busy} onChange={event => setImage(event.target.value)}/></label>
      <label className="bp-editor-field">Descrição da imagem (texto alternativo)<input value={imageAlt} maxLength={300} disabled={busy} onChange={event => setImageAlt(event.target.value)}/></label>
    </CatalogEditorCard><CatalogEditorCard title="Dados da publicação"><dl className="news-editor-meta"><div><dt>Autor</dt><dd>{post.author || "Jornal Balcão"}</dd></div><div><dt>Data original</dt><dd>{post.date ? new Date(post.date).toLocaleDateString("pt-BR") : "Na publicação"}</dd></div>{post.slug&&<div><dt>Endereço</dt><dd><a href={`/noticias/${encodeURIComponent(post.slug)}`} target="_blank" rel="noreferrer">Ver matéria ↗</a></dd></div>}{sourceLink && /^https?:\/\//i.test(sourceLink) && <div><dt>Fonte</dt><dd><a href={sourceLink} target="_blank" rel="noreferrer">Matéria original ↗</a></dd></div>}{!creating&&<><div><dt>Sessões</dt><dd>{metrics?.sessions.toLocaleString("pt-BR")??"—"}</dd></div><div><dt>Pageviews</dt><dd>{metrics?.pageviews.toLocaleString("pt-BR")??"—"}</dd></div></>}</dl></CatalogEditorCard></>}>
    <CatalogEditorCard title="Gerar matéria com IA a partir de uma URL" description="Leia a origem, escolha como tratar o título e prepare um texto jornalístico original, com atribuição. Nada é publicado automaticamente.">
      {!showSource&&<button type="button" className="soft-button" disabled={busy} onClick={()=>setShowSource(true)}>Importar de uma URL</button>}
      {showSource&&<>
        <label className="bp-editor-field">URL da matéria<input type="url" value={sourceUrl} placeholder="https://site.com.br/materia" disabled={busy} onChange={e=>{setSourceUrl(e.target.value);setSourceDraft(null);setPhotoPermission(false);}}/></label>
        <button type="button" className="soft-button" disabled={busy||!sourceUrl.trim()} onClick={()=>void fetchSource("inspect")}>{sourceBusy==="inspect"?"Lendo a fonte…":"Ler matéria de origem"}</button>
        {sourceDraft&&<div className="news-source-preview"><strong>{sourceDraft.title}</strong><p>{sourceDraft.summary||sourceDraft.subtitle}</p><small>Origem: {sourceDraft.sourceName}</small>
          <label className="bp-editor-field">Título do novo conteúdo<select value={keepTitle?"original":"rewrite"} disabled={busy} onChange={e=>setKeepTitle(e.target.value==="original")}><option value="original">Manter título original</option><option value="rewrite">Reescrever o título com IA</option></select></label>
          {sourceDraft.image&&sourceDraft.imageReferenceOnly&&<><p className="bp-editor-hint">Imagem de referência da fonte. Use somente se você tiver autorização para reproduzi-la.</p><a href={sourceDraft.image} target="_blank" rel="noopener noreferrer">Consultar imagem original</a><label className="catalog-editor-check"><input type="checkbox" checked={photoPermission} disabled={busy} onChange={e=>{setPhotoPermission(e.target.checked);if(e.target.checked){setImage(sourceDraft.image);setImageAlt(sourceDraft.imageAlt||sourceDraft.title);}else if(image===sourceDraft.image)setImage("");}}/><span>Tenho autorização para exibir a imagem da fonte</span></label></>}
          <button type="button" className="primary-button" disabled={busy} onClick={()=>void fetchSource("rewrite")}><Sparkles size={16}/>{sourceBusy==="rewrite"?"Gerando rascunho…":"Gerar matéria com IA"}</button>
        </div>}
      </>}
    </CatalogEditorCard>
    <CatalogEditorCard title="Dados editoriais">
      <label className="bp-editor-field">Título <span className="bp-editor-required">*</span><input value={title} required maxLength={180} disabled={busy} onChange={e => setTitle(e.target.value)}/></label>
      <label className="bp-editor-field">Subtítulo<textarea rows={3} value={subtitle} maxLength={320} disabled={busy} onChange={e => setSubtitle(e.target.value)}/></label>
      <label className="bp-editor-field">Categoria (opcional)<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}><option value="">Sem categoria específica</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <div className="bp-editor-grid"><label className="bp-editor-field">Nome da origem<input value={sourceName} maxLength={150} placeholder="Jornal Balcão" disabled={busy} onChange={e=>setSourceName(e.target.value)}/></label><label className="bp-editor-field">Link da fonte (opcional)<input value={sourceLink} type="url" maxLength={2000} placeholder="https://..." disabled={busy} onChange={e=>setSourceLink(e.target.value)}/></label></div>
    </CatalogEditorCard>
    <CatalogEditorCard title="Conteúdo da matéria" description="Edite e formate o texto importado.">
      <div className="news-editor-rich">
        <div className="news-editor-toolbar" role="toolbar" aria-label="Formatação do conteúdo">{commands.map(({ label, icon: Icon, command, ...options }) => <button key={label} type="button" disabled={busy} aria-label={label} title={label} onMouseDown={event => event.preventDefault()} onClick={() => format(command, "value" in options ? options.value : undefined)}><Icon size={18} aria-hidden="true"/></button>)}</div>
        <div className="news-editor-body" ref={editor} contentEditable={!busy} role="textbox" aria-multiline="true" aria-label="Conteúdo da matéria" suppressContentEditableWarning onInput={() => setContent(editor.current?.innerHTML || "")} onPaste={pastePlainText} onDrop={event => event.preventDefault()}/>
        <div className="news-editor-word-count">{words.toLocaleString("pt-BR")} palavras</div>
      </div>
    </CatalogEditorCard>
    <CatalogEditorCard title="Assistente editorial de IA" description="O Integrador de IA principal prepara um rascunho. O texto permanece não publicado até ser revisado e salvo.">
      <label className="bp-editor-field">Informações adicionais verificadas (opcional)<textarea rows={4} maxLength={10000} value={context} onChange={event => setContext(event.target.value)} disabled={busy} placeholder="Inclua somente fatos confirmados e suas fontes."/></label>
      <p className="bp-editor-hint">A IA busca desenvolver de 1.000 a 1.500 palavras apenas quando as informações disponíveis sustentarem essa extensão, sem inventar fatos.</p>
      <div className="news-editor-ai-actions">
        <button className="primary-button" type="button" disabled={busy} onClick={() => void generate("generate")}><Sparkles size={16}/>{generating === "generate" ? "Gerando…" : "Gerar conteúdo com IA"}</button>
        <button className="soft-button" type="button" disabled={busy} onClick={() => void generate("rewrite")}><RefreshCw size={16}/>{generating === "rewrite" ? "Reescrevendo…" : "Reescrever conteúdo com IA"}</button>
        {beforeAi && <button className="soft-button" type="button" disabled={busy} onClick={() => { setSubtitle(beforeAi.subtitle); updateEditor(beforeAi.content); setBeforeAi(null); setAiApplied(beforeAi.aiApplied); setReviewed(beforeAi.reviewed); setNotice("Conteúdo anterior restaurado."); }}>Restaurar texto anterior</button>}
      </div>
      {aiApplied && <label className="catalog-editor-check news-editor-review"><input type="checkbox" checked={reviewed} required disabled={busy} onChange={event => setReviewed(event.target.checked)}/><span>Revisei o rascunho gerado<small>Conferi os fatos, as informações e as fontes antes de salvar a matéria.</small></span></label>}
    </CatalogEditorCard>
  </CatalogEditorPage>;
}
