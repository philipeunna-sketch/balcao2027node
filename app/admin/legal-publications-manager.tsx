"use client";
/* eslint-disable @next/next/no-img-element */

import { FormEvent, useCallback, useEffect, useState } from "react";
import { ContentEditorHeader, ContentEditorFooter, scrollContentTop } from "./content-editor-page";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

type LegalPublication = {
  id: string;
  source: "manual" | "wordpress";
  title: string;
  body: string;
  filename: string;
  pdfUrl: string;
  pdfKey: string | null;
  originalPdfUrl: string | null;
  images: string[];
  sourcePostUrl: string | null;
  publishedAt: string;
};

type ApiPayload = {
  error?: string;
  publication?: LegalPublication | null;
  publications?: LegalPublication[];
  sourceUrl?: string;
  detected?: number;
  imported?: number;
  updated?: number;
};

function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Não foi possível gerar a imagem da página.")), "image/webp", 0.84);
  });
}

function publicationDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Data não informada" : date.toLocaleDateString("pt-BR");
}

function PublicationPdfField({ editing, busy }: { editing: LegalPublication | null; busy: boolean }) {
  const [filename, setFilename] = useState("");
  return (
    <div className="legal-pdf-field">
      <label htmlFor="legal-publication-pdf">{editing ? "Substituir PDF (opcional)" : "Arquivo PDF"}</label>
      <div className="legal-pdf-picker">
        <span aria-hidden="true">Selecionar PDF</span>
        <input id="legal-publication-pdf" name="file" type="file" accept=".pdf,application/pdf"
          required={!editing} disabled={busy} aria-describedby="legal-pdf-hint"
          onChange={event => setFilename(event.currentTarget.files?.[0]?.name || "")} />
      </div>
      <small id="legal-pdf-hint">{filename || (editing ? `Arquivo atual: ${editing.filename}` : "Selecione um PDF de até 25 MB.")}</small>
    </div>
  );
}

export default function LegalPublicationsManager() {
  const [editorOpen,setEditorOpen]=useState(false);
  const [editing,setEditing]=useState<LegalPublication|null>(null);
  const [publications, setPublications] = useState<LegalPublication[]>([]);
  const [sourceUrl, setSourceUrl] = useState("https://jornalbalcao.com.br/publicidadelegal");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState({ current: 0, total: 0 });

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/legal-publications", { cache: "no-store" });
    const data = await response.json().catch(() => ({})) as ApiPayload;
    if (!response.ok) throw new Error(data.error || "Não foi possível carregar as publicações legais.");
    setPublications(Array.isArray(data.publications) ? data.publications : []);
    if (data.sourceUrl) setSourceUrl(data.sourceUrl);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void load().catch((error) => setStatus(error instanceof Error ? error.message : "Não foi possível carregar as publicações legais."));
    });
  }, [load]);

  async function uploadPreview(id: string, pageIndex: number, blob: Blob) {
    const form = new FormData();
    form.set("id", id);
    form.set("pageIndex", String(pageIndex));
    form.set("file", new File([blob], `pagina-${pageIndex + 1}.webp`, { type: blob.type || "image/webp" }));
    const response = await fetch("/api/admin/legal-publications/preview", { method: "POST", body: form });
    const data = await response.json().catch(() => ({})) as ApiPayload;
    if (!response.ok || !data.publication) throw new Error(data.error || "Não foi possível salvar uma imagem do PDF.");
    setPublications((current) => current.map((item) => item.id === id ? data.publication as LegalPublication : item));
    return data.publication;
  }

  async function renderPdfImages(publication: LegalPublication, selectedFile?: File) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const source = selectedFile ?? await fetch(publication.pdfUrl, { cache: "no-store" });
    if (source instanceof Response && !source.ok) throw new Error("Não foi possível abrir o PDF armazenado.");
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await source.arrayBuffer()) });
    const pdfDocument = await loadingTask.promise;
    try {
      const pageCount = Math.min(pdfDocument.numPages, 12);
      for (let index = 0; index < pageCount; index += 1) {
        setStatus(`Gerando imagem ${index + 1} de ${pageCount}: ${publication.title}`);
        const page = await pdfDocument.getPage(index + 1);
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2, Math.max(1.2, 1400 / Math.max(baseViewport.width, 1)));
        const viewport = page.getViewport({ scale });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport, background: "#ffffff" }).promise;
        await uploadPreview(publication.id, index, await canvasBlob(canvas));
        canvas.width = 1;
        canvas.height = 1;
        page.cleanup();
      }
    } finally {
      await pdfDocument.cleanup();
      await loadingTask.destroy();
    }
  }

  async function archivePublication(publication: LegalPublication) {
    if (publication.pdfKey) return publication;
    setStatus(`Importando o PDF: ${publication.title}`);
    const response = await fetch("/api/admin/legal-publications/archive", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: publication.id }),
    });
    const data = await response.json().catch(() => ({})) as ApiPayload;
    if (!response.ok || !data.publication) throw new Error(data.error || "Não foi possível importar o PDF.");
    setPublications((current) => current.map((item) => item.id === publication.id ? data.publication as LegalPublication : item));
    return data.publication;
  }

  async function preparePublication(publication: LegalPublication) {
    const archived = await archivePublication(publication);
    await renderPdfImages(archived);
  }

  async function importWordpress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("Lendo o JSON do WordPress e identificando os editais…");
    setProgress({ current: 0, total: 0 });
    try {
      const response = await fetch("/api/admin/legal-publications/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceUrl }),
      });
      const data = await response.json().catch(() => ({})) as ApiPayload;
      if (!response.ok) throw new Error(data.error || "Não foi possível importar o JSON do WordPress.");
      const importedPublications = Array.isArray(data.publications) ? data.publications : [];
      setPublications(importedPublications);
      await load();
      const summary = `${data.detected || importedPublications.length} editais localizados; ${data.imported || 0} novos e ${data.updated || 0} atualizados.`;
      setStatus(`${summary} Use “Gerar imagens” somente nos PDFs desejados.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Não foi possível concluir a importação.");
    } finally {
      setBusy(false);
      setBusyId("");
    }
  }

  async function addManualPublication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > 25 * 1024 * 1024) {
      setStatus("Selecione um PDF de até 25 MB.");
      return;
    }
    setBusy(true);
    setStatus("Enviando o PDF e criando a publicação…");
    try {
      const response = await fetch("/api/admin/legal-publications", { method: "POST", body: form });
      const data = await response.json().catch(() => ({})) as ApiPayload;
      if (response.status === 413) throw new Error(data.error || "O servidor recusou o tamanho do envio. O limite do PDF é de 25 MB.");
      if (!response.ok || !data.publication) throw new Error(data.error || "Não foi possível criar a publicação legal.");
      setBusyId(data.publication.id);
      setPublications((current) => [data.publication as LegalPublication, ...current]);

      try {
        await renderPdfImages(data.publication, file);
        setStatus("Publicação criada. O PDF e as imagens das páginas já estão disponíveis na lista pública.");
      } catch {
        setStatus("Publicação criada e PDF salvo. Use “Gerar imagens” na lista para concluir as prévias.");
      }
      setEditorOpen(false);scrollContentTop();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Não foi possível criar a publicação legal.");
    } finally {
      setBusy(false);
      setBusyId("");
    }
  }

  async function retryPublication(publication: LegalPublication) {
    if (busy) return;
    setBusy(true);
    setBusyId(publication.id);
    try {
      await preparePublication(publication);
      await load();
      setStatus("PDF arquivado e imagens das páginas geradas corretamente.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Não foi possível processar este PDF.");
    } finally {
      setBusy(false);
      setBusyId("");
    }
  }

  function startEditing(publication?: LegalPublication) {
    if(busy)return;
    setEditing(publication||null);setStatus("");setEditorOpen(true);scrollContentTop();
  }
  function closeEditor(){
    if(busy)return;
    setEditing(null);setStatus("");setEditorOpen(false);scrollContentTop();
  }

  async function saveEditing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy||!editing)return;
    const form=new FormData(event.currentTarget);form.set("id",editing.id);
    const file=form.get("file"),replacePdf=file instanceof File&&file.size>0;
    setBusy(true);setBusyId(editing.id);setStatus("Salvando alterações…");
    try {
      const response=await fetch("/api/admin/legal-publications",{method:"PUT",body:form});
      const data=await response.json().catch(()=>({})) as ApiPayload;
      if(!response.ok||!data.publication)throw new Error(data.error||"Não foi possível salvar as alterações.");
      setPublications(current=>current.map(item=>item.id===editing.id?data.publication!:item));
      if(replacePdf){
        try{await renderPdfImages(data.publication);setStatus("Publicação atualizada e imagens do novo PDF geradas.");}
        catch{setStatus("Publicação salva. Use Gerar imagens para processar a prévia do novo PDF.");}
      }else setStatus("Publicação atualizada com sucesso.");
      setEditing(null);setEditorOpen(false);scrollContentTop();
    }catch(error){setStatus(error instanceof Error?error.message:"Não foi possível salvar as alterações.");}
    finally{setBusy(false);setBusyId("");}
  }

  async function removePublication(publication: LegalPublication) {
    if(busy||!window.confirm(`Excluir “${publication.title}”? A publicação será retirada do painel e da página pública.`))return;
    setBusy(true);setBusyId(publication.id);setStatus("Excluindo publicação…");
    try{
      const response=await fetch(`/api/admin/legal-publications?id=${encodeURIComponent(publication.id)}`,{method:"DELETE"});
      const data=await response.json().catch(()=>({})) as ApiPayload;
      if(!response.ok)throw new Error(data.error||"Não foi possível excluir a publicação.");
      setPublications(current=>current.filter(item=>item.id!==publication.id));
      if(editing?.id===publication.id)setEditing(null);
      setStatus("Publicação excluída com sucesso.");
    }catch(error){setStatus(error instanceof Error?error.message:"Não foi possível excluir a publicação.");}
    finally{setBusy(false);setBusyId("");}
  }

  const editorActions={formId:"legal-editor-form",saveLabel:busy?"Processando…":editing?"Salvar alterações":"Adicionar e gerar imagens",onCancel:closeEditor,busy};
  if(editorOpen)return <section className="admin-section legal-admin content-editor-page" aria-labelledby="legal-editor-form-title">
    <ContentEditorHeader {...editorActions} title={editing?"Editar publicidade legal":"Adicionar publicidade legal"} description="Configure os dados do documento, envie o PDF e gere a prévia." backLabel="Publicidade Legal"/>
    {status?<p className="integration-status legal-admin-status" role="status">{status}</p>:null}
    <form id="legal-editor-form" key={editing?.id||"new"} className="admin-form legal-create-form content-editor-form" onSubmit={editing?saveEditing:addManualPublication}>
      <fieldset disabled={busy}>
      <section className="content-editor-card"><header><h2>Informações da publicação</h2><p>Informe os dados que serão apresentados ao leitor.</p></header>
          <label>Nome da publicação<input name="title" defaultValue={editing?.title||""} minLength={3} maxLength={220} placeholder="Ex.: Editais 25/08/2026" required /></label>
          <label>Texto e informações<textarea name="body" defaultValue={editing?.body||""} rows={5} maxLength={20000} placeholder="Órgão, objeto, número do processo e outras informações do edital" /></label>
          <div className="legal-create-row"><label>Data da publicação<input name="publishedAt" type="date" defaultValue={editing?.publishedAt.slice(0,10)||new Date().toISOString().slice(0,10)} required /></label></div>

      </section>
      <section className="content-editor-card"><header><h2>Documento PDF</h2><p>O arquivo será armazenado e as imagens das páginas serão geradas.</p></header>
          <PublicationPdfField editing={editing} busy={busy} />

      {editing&&<div className="content-editor-preview"><small>Arquivo atual</small>{editing.images[0]&&<img src={editing.images[0]} alt="Prévia da publicação atual"/>}<a href={editing.pdfUrl} target="_blank" rel="noreferrer">Abrir PDF atual ↗</a></div>}
      </section></fieldset><ContentEditorFooter {...editorActions}/>
    </form></section>;
  return (
    <section className="admin-section legal-admin">
      <div className="admin-section-head">
        <div><span className="hero-kicker">Documentos oficiais</span><h1>Publicidade Legal</h1><p>Importe rapidamente os registros do WordPress. Gere imagens de um PDF individualmente apenas quando necessário.</p></div>
        <div className="content-editor-actions"><a className="soft-button" href="/publicidadelegal" target="_blank" rel="noreferrer">Ver página pública ↗</a><button className="primary-button" disabled={busy} onClick={()=>startEditing()}>＋ Adicionar publicidade legal</button></div>
      </div>

      <div className="legal-admin-actions">
        <form className="panel-card admin-form legal-import-form" onSubmit={importWordpress}>
          <span className="legal-admin-icon" aria-hidden="true">↻</span>
          <h2>Importar do WordPress</h2>
          <p>O sistema lê somente os dados necessários, identifica os PDFs e mantém a imagem destacada como prévia, sem processar todas as páginas.</p>
          <label>URL do site ou endpoint JSON<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://jornalbalcao.com.br/publicidadelegal" required /></label>
          <button className="primary-button" disabled={busy}>{busy && progress.total ? `Processando ${progress.current}/${progress.total}` : "Importar publicações existentes"}</button>
          {progress.total ? <div className="legal-import-progress"><span style={{ width: `${Math.round((progress.current / progress.total) * 100)}%` }} /></div> : null}
        </form>


      </div>

      {status ? <p className="integration-status legal-admin-status" role="status">{status}</p> : null}

      <section className="panel-card legal-admin-list">
        <header><div><h2>Publicações cadastradas</h2><small>{publications.length} documentos disponíveis no painel</small></div><button type="button" className="soft-button" onClick={() => void load().catch(error=>setStatus(error instanceof Error?error.message:"Não foi possível atualizar a lista."))} disabled={busy}>Atualizar lista</button></header>
        <div>
          {publications.map((item) => (
            <article key={item.id}>
              <a href={item.pdfUrl} target="_blank" rel="noreferrer" className="legal-admin-preview">
                {item.images[0] ? <img src={item.images[0]} alt="" /> : <span>PDF</span>}
              </a>
              <div><b>{item.title}</b><span>{publicationDate(item.publishedAt)} · {item.source === "wordpress" ? "WordPress" : "Cadastro manual"}</span><small>{item.filename}</small></div>
              <em className={item.pdfKey && item.images.length ? "ready" : "pending"}>{item.pdfKey && item.images.length ? `${item.images.length} imagem${item.images.length === 1 ? "" : "s"}` : "Processamento pendente"}</em>
              <a href={item.pdfUrl} target="_blank" rel="noreferrer">Abrir PDF ↗</a>
              <div className="legal-publication-edit-actions"><button type="button" disabled={busy} onClick={()=>startEditing(item)} aria-label={`Editar ${item.title}`}>Editar</button><button type="button" className="danger" disabled={busy} onClick={()=>void removePublication(item)} aria-label={`Excluir ${item.title}`}>{busyId===item.id&&busy?"Aguarde…":"Excluir"}</button></div>
              <button type="button" onClick={() => void retryPublication(item)} disabled={busy}>{busyId === item.id ? "Processando…" : "Gerar imagens"}</button>
            </article>
          ))}
          {!publications.length ? <p>Nenhuma publicação legal cadastrada.</p> : null}
        </div>
      </section>
    </section>
  );
}
