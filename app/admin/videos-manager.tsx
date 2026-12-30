"use client";

/* eslint-disable @next/next/no-img-element */
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ContentEditorHeader, ContentEditorFooter, scrollContentTop } from "./content-editor-page";
import OwnerSelect from "./owner-select";
import { videoUploadMetadata } from "../../lib/admin-video-upload";
import { listingPath } from "../../lib/listing-url";
import VideoDescriptionEditor from "./video-description-editor";
import {plainListingDescription} from "../../lib/listing-description";
import "./video-manager.css";
import {emptyVideoContacts,maskVideoPhone,videoContactFields,videoContactLabels,type VideoContacts} from "../../lib/video-contacts";

type Category = { name: string; subs: string[] };
type Video = {
  id: string;
  userId?: number;
  slug?: string;
  title: string;
  description: string;
  category: string;
  subcategory: string;
  videoUrl: string;
  videoType: string;
  thumbnailUrl: string;
  status: string;
  createdAt: string;
  static?: boolean;
  contractAmountCents?:number|null;
  contractStartsAt?:string|null;
  contractEndsAt?:string|null;
  contractPaid?:boolean;
  videoContacts?:VideoContacts;
  analytics?:{sessions:number|null;pageviews:number|null;clicks:number|null;contactClicks?:number|null;videoClicks?:number|null};
};
type Draft = Omit<Video, "id" | "createdAt" | "static" | "analytics">;
export function formatVideoMetric(value:number|null|undefined){return typeof value==="number"&&Number.isFinite(value)&&value>=0?value.toLocaleString("pt-BR"):"—";}
type UploadState = { label: string; progress: number } | null;

const empty: Draft = {
  title: "",
  description: "",
  category: "",
  subcategory: "",
  videoUrl: "",
  videoType: "upload",
  thumbnailUrl: "",
  status: "active",
  videoContacts:emptyVideoContacts(),
  contractAmountCents:null, contractStartsAt:new Date().toISOString().slice(0,10),contractEndsAt:null,contractPaid:false,
};

function uploadFile(file: File, onProgress: (progress: number) => void) {
  return new Promise<{ url: string; kind: "video" | "image" }>((resolve, reject) => {
    const request = new XMLHttpRequest();

    request.open("POST", "/api/admin/video-upload");
    request.setRequestHeader("content-type",file.type||"application/octet-stream");
    request.setRequestHeader("x-video-file-name",encodeURIComponent(file.name));
    request.setRequestHeader("x-video-file-size",String(file.size));
    request.responseType = "json";
    request.timeout=10*60*1000;
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener("load", () => {
      const response = request.response as { url?: string; kind?: "video" | "image"; error?: string } | null;
      if (request.status >= 200 && request.status < 300 && response?.url && response.kind) {
        resolve({ url: response.url, kind: response.kind });
        return;
      }
      reject(new Error(response?.error || "Não foi possível enviar o arquivo."));
    });
    request.addEventListener("error", () => reject(new Error("Falha de conexão durante o envio.")));
    request.addEventListener("timeout",()=>reject(new Error("O envio excedeu o tempo limite. Tente novamente.")));
    request.addEventListener("abort",()=>reject(new Error("Envio cancelado.")));
    request.send(file);
  });
}

function waitForMedia(target:HTMLVideoElement,eventName:"loadedmetadata"|"seeked",start:()=>void){
 return new Promise<void>((resolve,reject)=>{
  let timeout:number;
  const cleanup=()=>{window.clearTimeout(timeout);target.removeEventListener(eventName,finish);target.removeEventListener("error",fail);};
  const finish=()=>{cleanup();resolve();};
  const fail=()=>{cleanup();reject(new Error("Não foi possível gerar a capa deste vídeo. Escolha uma imagem manualmente."));};
  timeout=window.setTimeout(fail,12000);
  target.addEventListener(eventName,finish,{once:true});target.addEventListener("error",fail,{once:true});
  try{start();}catch{fail();}
 });
}

async function makeThumbnail(file: File) {
  const source = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "metadata";
  video.playsInline = true;
  try {
    await waitForMedia(video,"loadedmetadata",()=>{video.src=source;video.load();});
    if(!Number.isFinite(video.duration)||video.duration<=0)throw new Error("Duração indisponível.");
    const time=Math.min(video.duration*0.15,2);
    if(time>0)await waitForMedia(video,"seeked",()=>{video.currentTime=time;});
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    if (!context || !video.videoWidth || !video.videoHeight) throw new Error("Não foi possível gerar a capa.");
    const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("Não foi possível gerar a capa.");
    return new File([blob], `capa-${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(source);
    video.removeAttribute("src");
    video.load();
  }
}

async function shareableCover(file:File){
  if(file.type==='image/jpeg'||file.type==='image/png')return file;
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext("2d");if(!context)throw new Error("Não foi possível preparar a capa.");
    context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.9));
    if(!blob)throw new Error("Não foi possível preparar a capa.");
    return new File([blob],file.name.replace(/\.[^.]+$/,"")+".jpg",{type:"image/jpeg"});
  }finally{bitmap.close();}
}

export default function VideosManager({userId}:{userId?:number}={}) {
  const [page,setPage]=useState(0);
  const [videos, setVideos] = useState<Video[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [draft, setDraft] = useState<Draft>({...empty,userId});
  const [editing, setEditing] = useState("");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<UploadState>(null);
  const [notice, setNotice] = useState("");
  const [videoFileName, setVideoFileName] = useState("");
  const [thumbnailFileName, setThumbnailFileName] = useState("");
  const [localCover,setLocalCover]=useState("");
  useEffect(()=>()=>{if(localCover)URL.revokeObjectURL(localCover);},[localCover]);


  async function load() {
    const response = await fetch("/api/admin/videos", { cache: "no-store" });
    const data = await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Não foi possível carregar os vídeos.");
    if (response.ok) {
      setVideos(data.videos || []);
      setCategories(data.categories || []);
    }
  }

  useEffect(() => { queueMicrotask(() => void load().catch(error=>setNotice(error instanceof Error?error.message:"Falha ao carregar vídeos."))); }, []);

  const subs = categories.find((category) => category.name === draft.category)?.subs || [];
  const shown = useMemo(() => videos.filter((video) =>
    (!userId || video.userId===userId) &&
    (!query || `${video.title} ${plainListingDescription(video.description)}`.toLowerCase().includes(query.toLowerCase())) &&
    (!filter || video.category === filter) &&
    (!status || video.status === status)
  ), [videos, query, filter, status,userId]);

  useEffect(()=>setPage(0),[query,filter,status,userId]);
  const currentPage=Math.min(page,Math.max(0,Math.ceil(shown.length/20)-1));
  function resetForm() {
    setDraft({...empty,userId});
    setLocalCover("");
    setEditing("");
    setVideoFileName("");
    setThumbnailFileName("");
    setUploading(null);
  }

  function startCreate() {
    resetForm();
    setNotice("");
    setOpen(true);
    scrollContentTop();
  }

  function closeEditor(){if(saving||uploading)return;setOpen(false);resetForm();setNotice("");scrollContentTop();}

  async function onVideoSelected(file?: File) {
    if (!file||saving||uploading) return;
    setNotice("");
    try {
      if(videoUploadMetadata(file.name,file.type,file.size).kind!=="video")throw new Error("Selecione um arquivo MP4 ou WebM.");
      setUploading({label:"Gerando capa automática",progress:0});
      setLocalCover("");
      const generatedThumbnail=await makeThumbnail(file).then(cover=>{setLocalCover(URL.createObjectURL(cover));return cover;}).catch(()=>null);
      setUploading({label:"Enviando vídeo",progress:0});
      const uploadedVideo=await uploadFile(file,progress=>setUploading({label:"Enviando vídeo",progress}));
      if(uploadedVideo.kind!=="video")throw new Error("O arquivo recebido não é um vídeo.");
      setVideoFileName(file.name);
      // Preserve the completed upload even if optional cover generation fails.
      setDraft(current=>({...current,videoUrl:uploadedVideo.url,videoType:"upload",thumbnailUrl:""}));
      setThumbnailFileName("");
      setUploading({label:"Gerando capa automática",progress:100});
      try{
        if(!generatedThumbnail)throw new Error("Capa indisponível.");
        setUploading({label:"Enviando capa automática",progress:0});
        const uploadedThumbnail=await uploadFile(generatedThumbnail,progress=>setUploading({label:"Enviando capa automática",progress}));
        setDraft(current=>({...current,thumbnailUrl:uploadedThumbnail.url}));setThumbnailFileName("Capa gerada automaticamente");
        setNotice("Vídeo e capa enviados. Clique em Publicar vídeo para concluir o cadastro.");
      }catch{setNotice("Vídeo enviado. A capa automática não pôde ser gerada; você pode escolher uma capa ou publicar o vídeo.");}
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível enviar o vídeo.");
    } finally {
      setUploading(null);
    }
  }

  async function onThumbnailSelected(file?: File) {
    if (!file||saving||uploading) return;
    setNotice("");
    try {
      if(videoUploadMetadata(file.name,file.type,file.size).kind!=="image")throw new Error("Selecione uma imagem JPG, PNG ou WebP.");
      setUploading({ label: "Enviando capa", progress: 0 });
      const uploaded = await uploadFile(await shareableCover(file), (progress) => setUploading({ label: "Enviando capa", progress }));
      if(uploaded.kind!=="image")throw new Error("O arquivo recebido não é uma imagem.");
      setLocalCover("");
      setThumbnailFileName(file.name);
      setDraft((current) => ({ ...current, thumbnailUrl: uploaded.url }));
      setNotice("Capa enviada corretamente.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível enviar a capa.");
    } finally {
      setUploading(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.videoUrl) {
      setNotice("Selecione um arquivo de vídeo ou informe uma URL válida.");
      return;
    }
    if(saving||uploading)return;
    setSaving(true);
    try{
      const url=editing?`/api/admin/videos/${encodeURIComponent(editing)}`:"/api/admin/videos";
      const response=await fetch(url,{method:editing?"PUT":"POST",headers:{"content-type":"application/json"},body:JSON.stringify(draft)});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Não foi possível salvar o vídeo.");
      setOpen(false);resetForm();scrollContentTop();setNotice(data.video?.invoiceWarning||"Vídeo salvo corretamente. Fatura registrada.");
      try{await load();}catch{setNotice("Vídeo salvo. Atualize a lista para conferir o cadastro.");}
    }catch(error){setNotice(error instanceof Error?error.message:"Não foi possível salvar o vídeo.");}
    finally{setSaving(false);}
  }

  function edit(video: Video) {
    setEditing(video.id);
    setLocalCover("");
    setDraft({ userId:video.userId, title: video.title, description: video.description, category: video.category, subcategory: video.subcategory, videoUrl: video.videoUrl, videoType: video.videoType, thumbnailUrl: video.thumbnailUrl, status: video.status,contractAmountCents:video.contractAmountCents,contractStartsAt:video.contractStartsAt?.slice(0,10),contractEndsAt:video.contractEndsAt?.slice(0,10),contractPaid:video.contractPaid,videoContacts:{...emptyVideoContacts(),...video.videoContacts,phone:maskVideoPhone(video.videoContacts?.phone||""),whatsapp:maskVideoPhone(video.videoContacts?.whatsapp||"")} });
    setVideoFileName("");
    setThumbnailFileName("");
    setNotice("");
    setOpen(true);
    scrollContentTop();
  }

  async function toggle(video: Video) {
    setNotice("");
    const response = await fetch(`/api/admin/videos/${video.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...video, status: video.status === "active" ? "inactive" : "active" }) });
    const data = await response.json();
    setNotice(response.ok ? `Vídeo ${video.status === "active" ? "desativado" : "ativado"}.` : data.error || "Não foi possível alterar o status.");
    if (response.ok) await load();
  }

  async function remove(video: Video) {
    if (!confirm(`Excluir o vídeo “${video.title}”?`)) return;
    setNotice("");
    const response = await fetch(`/api/admin/videos/${video.id}`, { method: "DELETE" });
    const data = await response.json();
    setNotice(response.ok ? "Vídeo excluído corretamente." : data.error || "Não foi possível excluir.");
    if (response.ok) await load();
  }

  const locked = saving || Boolean(uploading);

  const editorActions={formId:"video-editor-form",saveLabel:saving?"Salvando…":editing?"Salvar alterações":"Publicar vídeo",onCancel:closeEditor,busy:locked,saveDisabled:!draft.userId};

  if(open)return <section className="admin-section video-admin-manager content-editor-page" aria-labelledby="video-editor-form-title">
        <ContentEditorHeader {...editorActions} title={editing?"Editar vídeo":"Adicionar novo vídeo"} description="Cadastre o conteúdo, o arquivo e os dados do contrato." backLabel="Vídeos"/>
        <form id="video-editor-form" className="admin-form video-admin-form content-editor-form" onSubmit={save}>
          {notice?<p className="integration-status" role="status">{notice}</p>:null}
          <section className="content-editor-card"><header><h2>Responsável</h2><p>Selecione o usuário que será vinculado ao vídeo.</p></header><OwnerSelect value={draft.userId} onChange={id=>setDraft({...draft,userId:id})} disabled={saving||!!uploading}/></section><fieldset disabled={!draft.userId||locked}><section className="content-editor-card"><header><h2>Informações do vídeo</h2></header><label>Título<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required minLength={3} maxLength={220} /></label>
          <VideoDescriptionEditor value={draft.description} onChange={description=>setDraft(current=>({...current,description}))} disabled={!draft.userId||locked}/>
          <div className="field-pair"><label>Categoria<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value, subcategory: "" })}><option value="">Sem categoria</option>{categories.map((category) => <option key={category.name}>{category.name}</option>)}</select></label><label>Subcategoria<select value={draft.subcategory} onChange={(event) => setDraft({ ...draft, subcategory: event.target.value })} disabled={!draft.category}><option value="">Sem subcategoria</option>{subs.map((sub) => <option key={sub}>{sub}</option>)}</select></label></div>
</section><section className="content-editor-card"><header><h2>Contatos deste vídeo</h2><p>Opcional. Esses contatos são públicos e específicos deste anúncio; não alteram o perfil do anunciante. Apenas campos preenchidos serão exibidos.</p></header>
          <div className="field-pair">{videoContactFields.map(field=>{const phone=field==="phone"||field==="whatsapp";return <label key={field}>{videoContactLabels[field]}<input value={draft.videoContacts?.[field]||""} type={phone?"tel":"text"} inputMode={phone?"tel":"url"} placeholder={phone?"(31) 99999-9999":field==="telegram"?"https://t.me/usuario":field==="instagram"?"https://instagram.com/perfil":field==="facebook"?"https://facebook.com/perfil":"https://seusite.com.br"} maxLength={phone?24:500} onChange={event=>setDraft(current=>({...current,videoContacts:{...emptyVideoContacts(),...current.videoContacts,[field]:phone?maskVideoPhone(event.target.value):event.target.value}}))}/></label>;})}</div>
          </section><section className="content-editor-card"><header><h2>Arquivo e reprodução</h2><p>MP4 ou WebM, com até 100 MB. Envie uma capa ou gere automaticamente.</p></header><div className="video-upload-grid">
            <div className="video-upload-box"><span className="video-upload-icon" aria-hidden="true">▶</span><strong>Arquivo de vídeo</strong><p>Escolha o vídeo no computador ou celular.</p><label className="video-file-button">Selecionar vídeo<input type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={locked} onChange={(event) => void onVideoSelected(event.target.files?.[0])} /></label><small>{videoFileName || (draft.videoType === "upload" && draft.videoUrl ? "Vídeo já enviado" : "Nenhum arquivo selecionado")}</small></div>
            <div className="video-upload-box">{localCover||draft.thumbnailUrl ? <img src={localCover||draft.thumbnailUrl} alt="Prévia da capa do vídeo" /> : <span className="video-upload-icon" aria-hidden="true">▧</span>}<strong>Capa do vídeo</strong><p>A prévia da capa é gerada ao selecionar o vídeo. Você pode substituí-la.</p><label className="video-file-button secondary">Escolher outra capa<input type="file" accept="image/jpeg,image/png,image/webp" disabled={locked} onChange={(event) => void onThumbnailSelected(event.target.files?.[0])} /></label><small>{thumbnailFileName || (draft.thumbnailUrl ? "Capa definida" : "JPG, PNG ou WebP")}</small></div>
          </div>

          {(draft.videoType==="upload"||draft.videoUrl.startsWith("/videos/"))&&draft.videoUrl?<video key={draft.videoUrl} className="admin-uploaded-video-preview" src={draft.videoUrl} poster={localCover||draft.thumbnailUrl||undefined} controls playsInline preload="metadata" aria-label="Prévia do vídeo enviado"/>:null}
          {uploading ? <div className="video-upload-progress" role="status" aria-live="polite"><div><span>{uploading.label}</span><strong>{uploading.label.startsWith("Gerando")?"Processando…":`${uploading.progress}%`}</strong></div><div><i style={{ width: `${uploading.progress}%` }} /></div></div> : null}

          <details className="video-url-alternative"><summary>URL do Vimeo ou de outro vídeo</summary><label>URL do vídeo<input type="text" disabled={locked} value={draft.videoType === "upload" ? "" : draft.videoUrl} onChange={(event) => setDraft({ ...draft, videoUrl: event.target.value, videoType: "url" })} placeholder="https://vimeo.com/... ou https://.../video.mp4" /></label><label>URL da capa (opcional)<input type="url" disabled={locked} value={draft.thumbnailUrl.startsWith("http") ? draft.thumbnailUrl : ""} onChange={(event) => setDraft({ ...draft, thumbnailUrl: event.target.value })} placeholder="https://.../capa.webp" /></label></details>


          </section><section className="content-editor-card"><header><h2>Contrato e fatura</h2></header><div className="field-pair"><label>Valor contratado (R$)<input type="number" min="0" max="100000000" step=".01" value={draft.contractAmountCents==null?"":draft.contractAmountCents/100} onChange={e=>setDraft({...draft,contractAmountCents:e.target.value===""?null:Math.round(Number(e.target.value)*100)})} placeholder="A definir"/></label><label className="content-editor-check"><input type="checkbox" checked={!!draft.contractPaid} disabled={draft.contractAmountCents==null} onChange={e=>setDraft({...draft,contractPaid:e.target.checked})}/> Já recebido</label></div><div className="field-pair"><label>Início do contrato<input type="date" value={draft.contractStartsAt?.slice(0,10)||""} onChange={e=>setDraft({...draft,contractStartsAt:e.target.value||null})}/></label><label>Fim do contrato<input type="date" min={draft.contractStartsAt?.slice(0,10)} value={draft.contractEndsAt?.slice(0,10)||""} onChange={e=>setDraft({...draft,contractEndsAt:e.target.value||null})}/></label></div><p>Ao salvar, será registrada uma fatura sem cobrança automática. Valor em branco permanece a definir.</p>
          </section><section className="content-editor-card"><header><h2>Publicação</h2></header><label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}><option value="active">Ativo</option><option value="inactive">Inativo</option></select></label>
          </section></fieldset><ContentEditorFooter {...editorActions}/></form></section>;

  return (
    <section className="admin-section video-admin-manager">
      <div className="admin-section-head">
        <div><span className="hero-kicker">Conteúdo audiovisual</span><h1>Vídeos</h1><p>Envie vídeos, gere a capa automaticamente e gerencie os conteúdos publicados no portal.</p></div>
        <button className="primary-button" onClick={startCreate} disabled={locked}>+ Adicionar novo vídeo</button>
      </div>
      {notice&&!open ? <p className="integration-status" role="status">{notice}</p> : null}
      <div className="video-admin-filters">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar por título ou descrição" />
        <select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">Todas as categorias</option>{categories.map((category) => <option key={category.name}>{category.name}</option>)}</select>
        <select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Todos os status</option><option value="active">Ativo</option><option value="inactive">Inativo</option></select>
      </div>

      <div className="panel-card video-admin-list">
        <table className="video-metrics-table"><thead><tr><th scope="col">Vídeo</th><th scope="col" className="metric-number">Sessões</th><th scope="col" className="metric-number">Pageviews</th><th scope="col" className="metric-number">Cliques</th><th scope="col">Ações</th></tr></thead><tbody>
        {shown.slice(currentPage*20,currentPage*20+20).map(video=><tr key={video.id}><td><div className="video-table-content">{video.thumbnailUrl?<img className="video-table-thumb" src={video.thumbnailUrl} alt="" loading="lazy"/>:<span className="video-table-thumb" aria-hidden="true">▶</span>}<div><b>{video.title}</b>{!video.userId&&<small>Responsável não identificado — regularização necessária</small>}<small>{video.category||"Sem categoria"}{video.subcategory?` · ${video.subcategory}`:""}</small><em>{video.static?"Vídeo institucional da home":video.videoType==="upload"?"Arquivo enviado":"URL externa"} · {video.status==="active"?"Ativo":"Inativo"}</em></div></div></td>
        <td className="metric-number" data-label="Sessões">{formatVideoMetric(video.analytics?.sessions)}</td><td className="metric-number" data-label="Pageviews">{formatVideoMetric(video.analytics?.pageviews)}</td><td className="metric-number" data-label="Cliques">{formatVideoMetric(video.analytics?.clicks)}</td>
        <td><div className="video-table-actions"><a href={listingPath(video.slug||"")} target="_blank" rel="noreferrer">Visualizar</a><button type="button" onClick={()=>edit(video)}>Editar</button><button type="button" onClick={()=>void toggle(video)}>{video.status==="active"?"Desativar":"Ativar"}</button><button type="button" className="video-delete-button" onClick={()=>void remove(video)}>Excluir</button></div></td></tr>)}
        </tbody></table>
        {!shown.length?<p className="video-metrics-empty">Nenhum vídeo encontrado.</p>:null}<p className="video-metrics-help">Métricas acumuladas do portal desde o início da coleta. Cliques incluem ações de reprodução, abertura do vídeo e contatos registrados. — indica dados indisponíveis.</p><div className="integration-actions"><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage+1}</span><button disabled={(currentPage+1)*20>=shown.length} onClick={()=>setPage(currentPage+1)}>Próxima</button></div>
      </div>
    </section>
  );
}
