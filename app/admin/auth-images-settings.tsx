"use client";
import {useEffect,useState,type ChangeEvent} from "react";
import {ImagePlus,Save,RotateCcw} from "lucide-react";
type Kind="login"|"registration"|"admin"|"store";
type Entry={configured:boolean;image:string};
type State=Record<Kind,Entry>;
const labels:Record<Kind,{title:string;path:string}>={login:{title:"Acesso do anunciante",path:"/entrar"},registration:{title:"Cadastro grátis",path:"/cadastro"},admin:{title:"Acesso administrativo",path:"/admin/login"},store:{title:"Acesso lojista",path:"/lojista/login"}};
const endpoint="/api/admin/auth-images";
function AuthImageCard({kind,entry,onUpdate}:{kind:Kind;entry:Entry;onUpdate:(state:State)=>void}){
 const [draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState("");
 const upload=async(e:ChangeEvent<HTMLInputElement>)=>{
  const file=e.target.files?.[0];e.target.value="";if(!file||busy)return;
  setBusy(true);setError("");setStatus("");
  try{
   if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024)throw Error("Selecione JPG, PNG ou WebP com até 5 MB.");
   const form=new FormData();form.set("kind",kind);form.set("file",file);
   const r=await fetch(endpoint,{method:"POST",body:form});const d=await r.json();
   if(!r.ok||typeof d.url!=="string")throw Error(d.error||"Falha no envio.");
   setDraft(d.url);setStatus("Prévia pronta. Clique em Salvar imagem para aplicar.");
  }catch(e){setError(e instanceof Error?e.message:"Falha no envio.");}finally{setBusy(false);}
 };
 async function save(action:"save"|"reset"){
  if(busy)return;
  if(action==="reset"&&!window.confirm("Restaurar a imagem padrão desta tela?"))return;
  setBusy(true);setError("");setStatus("");
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,action,url:draft})});const d=await r.json();
   if(!r.ok||!d.images)throw Error(d.error||"Falha ao salvar.");
   onUpdate(d.images);setDraft("");setStatus("Imagem salva e aplicada.");
  }catch(e){setError(e instanceof Error?e.message:"Falha ao salvar.");}finally{setBusy(false);}
 }
 return <article className="panel-card admin-form"><h3>{labels[kind].title}</h3><a href={labels[kind].path} target="_blank" rel="noopener noreferrer">{labels[kind].path}</a>
 <label className="logo-upload"><span style={{minHeight:135,display:"grid",position:"relative",gap:6}}><img src={draft||entry.image} alt={"Prévia de "+labels[kind].title} style={{width:"100%",height:135,maxWidth:"none",maxHeight:"none",objectFit:"contain"}}/><b><ImagePlus size={14}/>{busy?" Aguarde…":" Selecionar imagem"}</b><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={upload}/></span></label>
 <small>{entry.configured?"Imagem exclusiva desta tela":"Usando a imagem padrão ou herdada do anunciante"}</small>
 <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="primary-button" disabled={!draft||busy} onClick={()=>void save("save")}><Save size={16}/> Salvar imagem</button>{entry.configured&&<button type="button" className="soft-button" disabled={busy} onClick={()=>void save("reset")}><RotateCcw size={15}/> Restaurar padrão</button>}</div>
 {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}</article>;
}
export default function AuthImagesSettings(){
 const [state,setState]=useState<State|null>(null),[error,setError]=useState("");
 const load=()=>{setError("");fetch(endpoint,{cache:"no-store"}).then(async r=>{const d=await r.json();if(!r.ok||!d.images)throw Error();setState(d.images);}).catch(()=>setError("Não foi possível carregar as imagens de acesso."));};
 useEffect(load,[]);
 return <section className="panel-card" aria-labelledby="auth-image-config"><h2 id="auth-image-config">Imagens das telas de acesso</h2><p className="settings-help">Personalize cada tela separadamente. JPG, PNG ou WebP com até 5 MB. Selecione, confira a prévia e salve.</p>{state?<div className="admin-two-columns">{(Object.keys(labels) as Kind[]).map(kind=><AuthImageCard key={kind} kind={kind} entry={state[kind]} onUpdate={setState}/>)}</div>:error?<p role="alert">{error} <button type="button" className="soft-button" onClick={load}>Tentar novamente</button></p>:<p role="status">Carregando imagens…</p>}</section>;
}
