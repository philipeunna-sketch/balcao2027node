"use client";
import {useEffect,useState,type FormEvent} from "react";
import {Check} from "lucide-react";
import {emptyPublicProfile,publicContactFields,type PublicProfile} from "../../lib/public-profile";
import type {AdvertiserVerification} from "../../db/advertiser-verifications";
import {PublicProfileFields} from "../public-profile-editor";
import CustomerWelcomeEmail from "./customer-welcome-email";
import DefaultAvatarPicker from "../default-avatar-picker";
import {AdminStoreSummary} from "./store-manager";
import type {AdminStore} from "../../lib/admin-store-view";
import {DEFAULT_AVATAR} from "../../lib/avatar-defaults";
import {createProfilePreview,uploadProfileImage,validateProfileImage} from "../profile-image-client";
import "./admin-advertiser-profile.css";

type User={id:string;name:string;email:string;status:string;profileImageUrl?:string|null;createdAt?:string;whatsapp?:string;accountType?:string;taxId?:string;planName?:string;adLimit?:number;activeAds?:number};
const emptyVerification=():AdvertiserVerification=>({emailVerified:false,whatsappVerified:false,profileVerified:false});
const flags=[
 {key:"emailVerified",label:"E-mail verificado",description:"Confirme o e-mail de cadastro; o endereço não será exibido publicamente."},
 {key:"whatsappVerified",label:"WhatsApp verificado",description:"Confirme o WhatsApp público ou cadastral, quando não houver número público."},
 {key:"profileVerified",label:"Perfil verificado",description:"Confirme a identidade, o nome e a imagem do anunciante."}
] as const;
async function api(url:string,body?:unknown){
 const response=await fetch(url,body?{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify(body),cache:"no-store"}:{cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Não foi possível concluir a operação.");return data;
}
export default function AdminAdvertiserProfile({user,onEdit,onCancel,onBusyChange,store,storeAvailable=true,onManageStore,onCreateStore,onOpenHistory,onOpenStoreFinance}: {user:User;onOpenHistory?:()=>void;onOpenStoreFinance?:(id:string)=>void;store?:AdminStore|null;storeAvailable?:boolean;onManageStore?:(id:string)=>void;onCreateStore?:()=>void;onEdit:()=>void;onCancel:()=>void;onBusyChange?:(busy:boolean)=>void}){
 const id=Number(user.id.replace("customer-","")),formId="admin-advertiser-profile-"+id;
 const profileEndpoint="/api/public-profile?userId="+id,verificationEndpoint="/api/admin/user-verification?userId="+id;
 const [profile,setProfile]=useState<PublicProfile>(emptyPublicProfile),[savedProfile,setSavedProfile]=useState<PublicProfile>(emptyPublicProfile);
 const [verification,setVerification]=useState<AdvertiserVerification>(emptyVerification),[changes,setChanges]=useState<Partial<AdvertiserVerification>>({});
 const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [photoFile,setPhotoFile]=useState<File|null>(null),[photoPreview,setPhotoPreview]=useState("");
 useEffect(()=>{let active=true;setLoaded(false);setError("");setNotice("");setChanges({});setPhotoFile(null);setPhotoPreview("");
  Promise.all([api(profileEndpoint),api(verificationEndpoint)]).then(([p,v])=>{if(!active)return;setProfile(p.profile);setSavedProfile(p.profile);setVerification(v.verification||emptyVerification());setLoaded(true);}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Não foi possível carregar o perfil.");});
  return()=>{active=false;};
 },[profileEndpoint,verificationEndpoint]);
 useEffect(()=>()=>{if(photoPreview.startsWith("blob:"))URL.revokeObjectURL(photoPreview);},[photoPreview]);
 const updateFlag=(key:keyof AdvertiserVerification,value:boolean)=>{
  setVerification(current=>({...current,[key]:value}));setChanges(current=>({...current,[key]:value}));
 };
 function selectPhoto(file?:File){
  if(!file)return;const validation=validateProfileImage(file);if(validation){setError(validation);return;}
  setError("");setPhotoFile(file);setPhotoPreview(createProfilePreview(file));setProfile(current=>({...current,visible:{...current.visible,avatar:true}}));
 }
 function removePhoto(){setPhotoFile(null);setPhotoPreview("");setProfile(current=>({...current,avatar:DEFAULT_AVATAR,visible:{...current.visible,avatar:false}}));}
 function selectAvatar(url:string){setPhotoFile(null);setPhotoPreview("");setProfile(current=>({...current,avatar:url,visible:{...current.visible,avatar:true}}));}
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!loaded||busy)return;setBusy(true);onBusyChange?.(true);setNotice("");setError("");
  let profileSaved=false;
  try{
   let next=profile;if(photoFile)next={...profile,avatar:await uploadProfileImage(photoFile)};
   if(JSON.stringify(next)!==JSON.stringify(savedProfile)){
    const data=await api(profileEndpoint,next);setProfile(data.profile);setSavedProfile(data.profile);setPhotoFile(null);setPhotoPreview("");profileSaved=true;
   }
   // Send only switches deliberately changed by the administrator. Unchanged flags are not
   // re-certified after a profile/contact change; fingerprints enforce this server-side as well.
   const changed=Object.keys(changes).length>0;
   const data=await api(verificationEndpoint,changed?changes:undefined);
   setVerification(data.verification||emptyVerification());setChanges({});
   setNotice("Perfil público e verificações salvos.");
  }catch(e){setError((profileSaved?"Perfil salvo, mas as verificações não foram atualizadas. ":"")+(e instanceof Error?e.message:"Não foi possível salvar."));
   if(profileSaved)try{const data=await api(verificationEndpoint);setVerification({...data.verification,...changes});}catch{/* keep pending switches for retry */}
  }finally{setBusy(false);onBusyChange?.(false);}
 }
 const buttons=(top=false)=><div className="au-profile-actions"><button className="soft-button" type="button" disabled={busy} onClick={onCancel}>Cancelar</button><button className="primary-button au-save" type="submit" form={top?formId:undefined} disabled={!loaded||busy}><Check size={16} aria-hidden="true"/>{busy?"Salvando…":"Salvar perfil"}</button></div>;
 const shownPhoto=photoPreview||profile.avatar||DEFAULT_AVATAR;
 return <section className="au-profile-editor" aria-labelledby="au-profile-title">
  <header className="au-profile-toolbar"><div><h2 id="au-profile-title">Editar perfil público</h2><p>Organize a apresentação e os contatos visíveis do anunciante.</p></div>{buttons(true)}</header>
  {notice&&<p className="au-profile-success" role="status">{notice}</p>}{error&&<p className="au-error" role="alert">{error}</p>}
  {!loaded&&!error&&<p role="status">Carregando perfil...</p>}
  <form id={formId} onSubmit={save}>
   <fieldset className="au-editor-fieldset" disabled={!loaded||busy}>
    <div className="au-editor-layout">
     <div className="au-editor-column">
      <section className="au-card"><header><h2>Dados públicos do anunciante</h2><p>Somente campos marcados para exibição serão publicados.</p></header><PublicProfileFields profile={profile} onChange={setProfile} fields={["name","description"]} disabled={!loaded||busy}/></section>
      <section className="au-card"><header><h2>Contatos e redes sociais</h2><p>Preencha o telefone, WhatsApp, site e redes sociais e defina a visibilidade de cada contato.</p></header><PublicProfileFields profile={profile} onChange={setProfile} fields={publicContactFields} disabled={!loaded||busy}/></section>
      <section className="au-card"><header><h2>Verificações administrativas</h2><p>Marque apenas os dados que você realmente verificou. A alteração de um dado pode exigir nova verificação.</p></header><div className="au-verification-grid">{flags.map(flag=><label className="au-verification-switch" key={flag.key}><input type="checkbox" checked={verification[flag.key]} onChange={e=>updateFlag(flag.key,e.target.checked)}/><span><strong>{flag.label}</strong><small>{flag.description}</small></span></label>)}</div></section>
      <CustomerWelcomeEmail user={user} disabled={!loaded||busy} onBusyChange={onBusyChange}/>
     </div>
     <aside className="au-editor-column">
      <section className="au-card"><header><h2>Foto pública do perfil</h2><p>Envie a imagem que aparecerá no perfil e nos anúncios.</p></header><label className="au-photo"><img src={shownPhoto} alt="Prévia da foto pública"/><b>{photoFile?"Imagem selecionada":"Selecionar foto pública"}</b><input type="file" aria-label="Selecionar foto pública" accept="image/jpeg,image/png,image/webp" onChange={e=>selectPhoto(e.target.files?.[0])}/></label>{shownPhoto!==DEFAULT_AVATAR&&<button className="soft-button" type="button" onClick={removePhoto}>Remover foto pública</button>}<DefaultAvatarPicker value={photoPreview||profile.avatar} onChange={selectAvatar} disabled={!loaded||busy}/><label className="au-verification-switch"><input type="checkbox" checked={profile.visible.avatar} onChange={e=>setProfile(current=>({...current,visible:{...current.visible,avatar:e.target.checked}}))}/><span><strong>Exibir foto publicamente</strong><small>A foto cadastral e a foto pública são separadas. Ocultar esta imagem exibe apenas o avatar neutro.</small></span></label></section>
      <section className="au-card au-summary"><header><h2>Histórico privado</h2><p>Consulte ocorrências e registre observações administrativas.</p></header>{onOpenHistory&&<button type="button" className="soft-button" onClick={onOpenHistory} disabled={busy}>Abrir histórico do anunciante</button>}</section><section className="au-card au-summary"><header><h2>Dados da conta</h2><p>Informações cadastrais privadas.</p></header><dl><div><dt>Nome</dt><dd>{user.name||"Pendente"}</dd></div><div><dt>E-mail</dt><dd>{user.email||"Pendente"}</dd></div><div><dt>WhatsApp</dt><dd>{user.whatsapp||"Pendente"}</dd></div><div><dt>CPF/CNPJ</dt><dd>{user.taxId||"Pendente"}</dd></div><div><dt>Situação</dt><dd>{user.status}</dd></div></dl><button className="soft-button" type="button" onClick={onEdit}>Editar dados da conta</button></section>
      {storeAvailable?<AdminStoreSummary store={store} onManage={onManageStore} onCreate={onCreateStore}/>:<section className="au-card au-summary"><h2>Loja virtual</h2><p>Dados da loja indisponíveis no momento.</p></section>}{storeAvailable&&store&&!store.isDemo&&onOpenStoreFinance&&<button type="button" className="soft-button" disabled={busy} onClick={()=>onOpenStoreFinance(store.id)}>Financeiro da loja</button>}<section className="au-card au-summary"><header><h2>Plano e anúncios</h2><p>Limites atuais do anunciante.</p></header><dl><div><dt>Plano</dt><dd>{user.planName||"Plano Gratuito"}</dd></div><div><dt>Limite</dt><dd>{user.adLimit??10} anúncios</dd></div><div><dt>Anúncios ativos</dt><dd>{user.activeAds??0}</dd></div></dl></section>
     </aside>
    </div>
   </fieldset>
   <footer className="au-profile-footer">{buttons()}</footer>
  </form>
 </section>;
}
