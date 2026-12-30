"use client";
import {useEffect,useState,useRef,type ChangeEvent} from "react";
import {useRouter} from "next/navigation";
import {SITE_ICON_SIZES,type SiteIconSize,type SiteIconSet} from "../../db/site-icon";

async function prepareIcons(file:File){
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5*1024*1024)throw new Error("Selecione uma imagem PNG, JPG ou WebP de até 5 MB.");
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40_000_000)throw new Error("A imagem é inválida ou tem resolução muito alta.");
  const files={} as Record<SiteIconSize,Blob>;
  for(const size of SITE_ICON_SIZES){
   const canvas=document.createElement("canvas");canvas.width=size;canvas.height=size;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Não foi possível preparar a imagem.");
   const scale=Math.min(size/image.naturalWidth,size/image.naturalHeight),width=image.naturalWidth*scale,height=image.naturalHeight*scale;
   ctx.drawImage(image,(size-width)/2,(size-height)/2,width,height);
   files[size]=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Não foi possível converter a imagem.")),"image/png"));
  }
  if(Object.values(files).reduce((sum,blob)=>sum+blob.size,0)>5*1024*1024)throw new Error("Os ícones gerados excedem 5 MB.");
  return files;
 }finally{URL.revokeObjectURL(url);}
}

export default function SiteIconSettings(){
 const router=useRouter();const [icon,setIcon]=useState<SiteIconSet|null>(null),[files,setFiles]=useState<Record<SiteIconSize,Blob>|null>(null),[preview,setPreview]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);const sequence=useRef(0);
 useEffect(()=>{const controller=new AbortController();fetch("/api/admin/site-icon",{cache:"no-store",signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error);setIcon(data.icon||null);}).catch(error=>{if(!controller.signal.aborted)setMessage(error.message||"Não foi possível consultar o ícone.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[]);
 useEffect(()=>{if(!files){setPreview("");return;}const url=URL.createObjectURL(files[192]);setPreview(url);return()=>URL.revokeObjectURL(url);},[files]);
 async function choose(event:ChangeEvent<HTMLInputElement>){const file=event.currentTarget.files?.[0];const id=++sequence.current;setFiles(null);setMessage("");if(!file)return;setBusy(true);try{const prepared=await prepareIcons(file);if(sequence.current===id)setFiles(prepared);}catch(error){if(sequence.current===id)setMessage(error instanceof Error?error.message:"Imagem inválida.");}finally{if(sequence.current===id)setBusy(false);}}
 async function save(){if(!files||busy)return;setBusy(true);setMessage("");try{const form=new FormData();for(const size of SITE_ICON_SIZES)form.append(`icon${size}`,files[size],`icon-${size}.png`);const response=await fetch("/api/admin/site-icon",{method:"POST",body:form});const data=await response.json();if(!response.ok)throw new Error(data.error);setIcon(data.icon);setFiles(null);setMessage("Ícone salvo. A atualização pode levar até alguns minutos nos navegadores.");router.refresh();}catch(error){setMessage(error instanceof Error?error.message:"Não foi possível salvar o ícone.");}finally{setBusy(false);}}
 const current=preview||icon?.icons[192]||"/icon-192.png";
 return <section aria-label="Ícone do site" className="admin-card" style={{border:"1px solid #e2e8f0",borderRadius:12,padding:18,marginTop:16}}>
  <h3 style={{marginTop:0}}>Ícone do site (favicon)</h3>
  <p>Personalize o ícone da aba do navegador, atalhos e aplicativo instalado. A logo do portal não será alterada.</p>
  <div style={{display:"flex",alignItems:"center",gap:20,flexWrap:"wrap"}}><div style={{display:"grid",placeItems:"center",background:"#f8fafc",border:"1px solid #e2e8f0",borderRadius:12,padding:12}}><img src={current} width={72} height={72} style={{objectFit:"contain"}} alt="Prévia do ícone do portal"/></div>
   <label style={{display:"grid",gap:8,flex:"1 1 240px"}}><strong>Escolher imagem</strong><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy||loading} onChange={choose}/><small>PNG, JPG ou WebP até 5 MB. Recomendado: imagem quadrada de 512 × 512.</small></label></div>
  <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",marginTop:14}}><button type="button" disabled={!files||busy||loading} onClick={save} style={{border:0,borderRadius:8,padding:"10px 16px",color:"white",background:!files||busy||loading?"#94a3b8":"#d71920",fontWeight:600,cursor:!files||busy||loading?"default":"pointer"}}>{busy?"Processando…":"Salvar ícone"}</button>{files&&<button type="button" disabled={busy} onClick={()=>{setFiles(null);setMessage("");}}>Cancelar</button>}{icon&&!files&&<small>Ícone personalizado ativo</small>}</div>
  {message&&<p role="status">{message}</p>}
 </section>;
}
