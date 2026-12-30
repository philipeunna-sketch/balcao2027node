"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, ExternalLink, FileKey, RefreshCw, Camera, Trash2 } from "lucide-react";
import "./instagram-feed-settings.css";

const endpoint="/api/admin/instagram-feed";
const handle="balcao.ofertas";
const officialDocs="https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/";
type Action="save"|"test"|"sync"|"remove";
export type InstagramFeedConfig={
 configured:boolean;enabled:boolean;username:string;accountId:string;encryptionReady:boolean;
 lastTestAt:string|null;lastSyncAt:string|null;lastError:string;postCount:number|null;
};
type ApiResult={ok?:boolean;config?:unknown;error?:unknown};
const textOf=(value:unknown,max=200)=>typeof value==="string"?value.slice(0,max):"";
// Even if an upstream error unexpectedly echoes credentials, never render
// access-token material or request URLs containing secrets.
export function safeInstagramMessage(value:unknown,token="",fallback="Não foi possível concluir a operação."){
 let message=textOf(value,800).trim();
 if(token.trim())message=message.replaceAll(token.trim(),"[credencial protegida]");
 message=message
  .replace(/((?:access[_ -]?token|token|authorization)=)[^\s&;]+/gi,"$1[protegido]")
  .replace(/Bearer\s+[^\s,;]+/gi,"Bearer [protegido]")
  .replace(/\b(?:IGAA|IGQV|EAA)[A-Za-z0-9._~-]{12,}\b/gi,"[credencial protegida]")
  .replace(/\b[A-Za-z0-9_-]{48,}\b/g,"[credencial protegida]");
 return message||fallback;
}
export function normalizeInstagramConfig(value:unknown,token=""):InstagramFeedConfig{
 const raw=value&&typeof value==="object"?value as Record<string,unknown>:{};
 const configured=raw.configured===true;
 const date=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
 const username=textOf(raw.username,60).trim().replace(/^@/,"");
 const id=typeof raw.accountId==="number"&&Number.isSafeInteger(raw.accountId)?String(raw.accountId):textOf(raw.accountId,80);
 return {
  configured,enabled:configured&&raw.enabled===true,username:/^[A-Za-z0-9._]{1,30}$/.test(username)?username:"",
  accountId:/^\d{1,50}$/.test(id)?id:"",encryptionReady:raw.encryptionReady===true,
  lastTestAt:date(raw.lastTestAt),lastSyncAt:date(raw.lastSyncAt),lastError:typeof raw.lastError==="string"&&raw.lastError.trim()?safeInstagramMessage(raw.lastError,token):"",
  postCount:typeof raw.postCount==="number"&&Number.isSafeInteger(raw.postCount)&&raw.postCount>=0?raw.postCount:null,
 };
}
export function instagramActionBody(action:Action,token="",enabled=false):Record<string,unknown>{
 if(action==="remove")return {action,confirmation:"REMOVER"};
 if(action==="sync")return {action};
 const accessToken=token.trim();
 return {...(action==="save"?{action,enabled}:{action}),...(accessToken?{accessToken}:{})};
}
const time=(value:string|null|undefined)=>value?new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Ainda não realizado";
async function request(body?:Record<string,unknown>,signal?:AbortSignal){
 const token=typeof body?.accessToken==="string"?body.accessToken:"";
 let response:Response;
 try{response=await fetch(endpoint,{cache:"no-store",signal,...(body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{})});}
 catch{throw new Error("Não foi possível conectar ao servidor.");}
 const data=await response.json().catch(()=>({})) as ApiResult;
 if(!response.ok||body&&data.ok!==true)throw new Error(safeInstagramMessage(data.error,token));
 if(!data.config||typeof data.config!=="object")throw new Error("O servidor não retornou a configuração da integração.");
 return normalizeInstagramConfig(data.config,token);
}
export function InstagramFeedForm({config,token,enabled,busy,notice,error,onToken,onEnabled,onSave,onTest,onSync,onRemove,onReload}:{
 config:InstagramFeedConfig|null;token:string;enabled:boolean;busy:string;notice:string;error:string;
 onToken:(value:string)=>void;onEnabled:(value:boolean)=>void;onSave:()=>void;onTest:()=>void;
 onSync:()=>void;onRemove:()=>void;onReload:()=>void;
}){
 const connected=Boolean(config?.configured),correctAccount=config?.username?.toLowerCase()===handle;
 const active=Boolean(connected&&correctAccount&&config?.enabled);
 const canUse=Boolean(token.trim()||connected&&correctAccount);
 const status=config===null?"Consultando…":connected&&!correctAccount?"Conta diferente":active?"Ativa":connected?"Desativada":"Não conectada";
 return <section className="panel-card ig-feed-card" aria-labelledby="ig-feed-title">
  <header className="ig-feed-head"><div className="ig-feed-heading"><span className="ig-feed-icon"><Camera size={22} aria-hidden="true"/></span><div><span className="hero-kicker">Integração de conteúdo</span><h2 id="ig-feed-title">Instagram · Balcão Ofertas</h2><p>Leia as publicações da conta oficial e exiba as mais recentes no site, sem publicar nada no Instagram.</p></div></div><span className={`ig-feed-badge ${active?"ig-feed-on":connected&&!correctAccount?"ig-feed-warning":""}`}>{status}</span></header>
  <div className="ig-feed-account"><div><small>Conta oficial autorizada</small><strong>@{handle}</strong><a href="https://www.instagram.com/balcao.ofertas/" target="_blank" rel="noopener noreferrer">Ver perfil <ExternalLink size={12} aria-hidden="true"/></a></div><div><small>Conta conectada</small><strong>{connected&&config?.username?"@"+config.username:"Não conectada"}</strong>{config?.accountId&&<span>ID da conta: {config.accountId}</span>}</div></div>
  {connected&&!correctAccount&&<p role="alert" className="ig-feed-error">A credencial atual não está associada à conta oficial @balcao.ofertas. Informe um novo token da conta correta.</p>}
  <form className="ig-feed-form" onSubmit={(e:FormEvent)=>{e.preventDefault();onSave();}}>
   <label>Token de acesso do Instagram<input type="password" spellCheck={false} autoComplete="new-password" value={token} onChange={e=>onToken(e.target.value)} disabled={Boolean(busy)||!config} maxLength={4096} placeholder={connected?"•••••••• (deixe vazio para manter)":"Cole o token da conta profissional"}/><small>{connected?"A credencial salva permanece protegida. Preencha somente para substituir.":"O token será armazenado criptografado no servidor. Nunca é exibido novamente."}</small></label>
   <label className="ig-feed-enable"><input type="checkbox" checked={enabled} disabled={Boolean(busy)||!config} onChange={e=>onEnabled(e.target.checked)}/><span><strong>Ativar o feed automático de Instagram</strong><small>Quando ativo, o feed é atualizado sob demanda, com intervalo mínimo de 15 minutos entre sincronizações automáticas.</small></span></label>
   {config&&!config.encryptionReady&&<p role="alert" className="ig-feed-error">Configure a chave de criptografia no servidor antes de salvar a credencial. O token não será armazenado sem proteção.</p>}
   <div className="ig-feed-actions">
    <button type="submit" className="primary-button" disabled={Boolean(busy)||!config?.encryptionReady||!canUse}><FileKey size={16} aria-hidden="true"/> {busy==="save"?"Salvando…":"Salvar integração"}</button>
    <button type="button" className="soft-button" disabled={Boolean(busy)||!config||!canUse} onClick={onTest}><CheckCircle2 size={16} aria-hidden="true"/> {busy==="test"?"Testando…":"Testar conexão"}</button>
    <button type="button" className="soft-button" disabled={Boolean(busy)||!active} onClick={onSync}><RefreshCw size={16} aria-hidden="true"/> {busy==="sync"?"Sincronizando…":"Sincronizar publicações"}</button>
    {connected&&<button type="button" className="soft-button ig-feed-remove" disabled={Boolean(busy)} onClick={onRemove}><Trash2 size={15} aria-hidden="true"/> {busy==="remove"?"Removendo…":"Remover integração"}</button>}
   </div>
   <small>Testar não salva um novo token. Sincronizar usa apenas a credencial já salva.</small>
  </form>
  <div className="ig-feed-metrics"><div><small>Último teste</small><strong>{time(config?.lastTestAt)}</strong></div><div><small>Última sincronização</small><strong>{time(config?.lastSyncAt)}</strong></div><div><small>Publicações armazenadas</small><strong>{config?.postCount==null?"—":config.postCount.toLocaleString("pt-BR")}</strong></div></div>
  {config?.lastError&&<div className="ig-feed-last-error" role="status"><strong>Última falha registrada</strong><span>{config.lastError}</span></div>}
  {notice&&<p role="status" className="ig-feed-success">{notice}</p>}
  {error&&<p role="alert" className="ig-feed-error">{error}{!config&&<button type="button" className="soft-button" disabled={Boolean(busy)} onClick={onReload}>Tentar novamente</button>}</p>}
  <details className="ig-feed-guide"><summary>Como obter a credencial oficial do Instagram</summary><ol><li>Confirme que <strong>@balcao.ofertas</strong> é uma conta profissional (comercial ou criador).</li><li>Na Meta for Developers, configure a <strong>Instagram API with Instagram Login</strong> e autorize somente a permissão de leitura <code>instagram_business_basic</code> para a conta oficial.</li><li>Gere um token de acesso válido, preferencialmente de longa duração, cole-o no campo acima e use <strong>Testar conexão</strong> antes de salvar.</li><li>Ative a integração e sincronize as publicações. Renove e substitua o token quando expirar ou for revogado.</li></ol><p>Documentação oficial: <a href={officialDocs} target="_blank" rel="noopener noreferrer">Instagram API com Instagram Login <ExternalLink size={12} aria-hidden="true"/></a>. Não compartilhe credenciais por chat ou e-mail.</p><p>O portal somente lê publicações da conta autorizada; não solicita acesso a mensagens, comentários ou permissões de publicação.</p></details>
 </section>;
}
export default function InstagramFeedSettings(){
 const [config,setConfig]=useState<InstagramFeedConfig|null>(null),[token,setToken]=useState(""),[enabled,setEnabled]=useState(true),[busy,setBusy]=useState("carregar"),[notice,setNotice]=useState(""),[error,setError]=useState(""),[reload,setReload]=useState(0);
 const mounted=useRef(true);
 useEffect(()=>{
  mounted.current=true;const controller=new AbortController();
  setBusy("carregar");setError("");
  request(undefined,controller.signal).then(next=>{if(!controller.signal.aborted){setConfig(next);setEnabled(next.configured?next.enabled:true);}}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Falha ao carregar a integração.");}).finally(()=>{if(!controller.signal.aborted)setBusy("");});
  return()=>{mounted.current=false;controller.abort();};
 },[reload]);
 async function act(action:Action){
  if(busy||!config)return;
  if(action==="remove"&&!window.confirm("Remover a credencial do Instagram e desativar a integração da conta @balcao.ofertas?"))return;
  const draftToken=token.trim();setBusy(action);setNotice("");setError("");
  try{
   const result=await request(instagramActionBody(action,draftToken,enabled));
   if(!mounted.current)return;
   if(action==="test"){
    // An unsaved credential must not appear connected or overwrite saved settings.
    const persisted=await request();
    if(!mounted.current)return;
    setConfig(persisted);
    setNotice(draftToken?"Conexão do token informado validada para @balcao.ofertas. Ele ainda não foi salvo.":"Conexão com a conta oficial @balcao.ofertas validada.");
    return;
   }
   setConfig(result);
   if(action==="save"||action==="remove"){setToken("");setEnabled(result.enabled);}
   setNotice(action==="save"?"Integração salva com segurança e conta oficial validada.":action==="sync"?"Publicações da conta oficial sincronizadas.":"Credencial removida e integração desativada.");
  }catch(e){
   if(mounted.current){setError(safeInstagramMessage(e instanceof Error?e.message:undefined,draftToken));}
  }finally{if(mounted.current)setBusy("");}
 }
 return <InstagramFeedForm config={config} token={token} enabled={enabled} busy={busy} notice={notice} error={error} onToken={v=>{setToken(v);setNotice("");setError("");}} onEnabled={setEnabled} onSave={()=>void act("save")} onTest={()=>void act("test")} onSync={()=>void act("sync")} onRemove={()=>void act("remove")} onReload={()=>setReload(v=>v+1)}/>;
}
