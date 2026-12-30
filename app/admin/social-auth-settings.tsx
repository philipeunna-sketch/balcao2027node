"use client";
import {useEffect,useState,type FormEvent} from "react";
import {KeyRound,ShieldCheck,Copy,ExternalLink} from "lucide-react";
type Provider="google"|"facebook";
type ProviderState={enabled:boolean;configured:boolean;unavailable:boolean;clientId:string;callbackUrl:string};
type Settings={encryptionReady:boolean;providers:Record<Provider,ProviderState>};
const endpoint="/api/admin/social-auth-settings";
const labels={google:"Google",facebook:"Facebook"} as const;
const links={google:"https://console.cloud.google.com/auth/clients",facebook:"https://developers.facebook.com/apps/"} as const;
async function request(body?:Record<string,unknown>){
 const res=await fetch(endpoint,{cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const data=await res.json().catch(()=>({}));
 if(!res.ok||!data.providers)throw Error(typeof data.error==="string"?data.error:"Não foi possível consultar a integração.");
 return data as Settings;
}
function SocialProviderForm({provider,config,encryptionReady,onChange}:{provider:Provider;config:ProviderState;encryptionReady:boolean;onChange:(s:Settings)=>void}){
 const [id,setId]=useState(config.clientId),[secret,setSecret]=useState(""),[enabled,setEnabled]=useState(config.enabled),[busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState("");
 useEffect(()=>{setId(config.clientId);setEnabled(config.enabled);setSecret("");},[config.clientId,config.enabled,config.configured]);
 async function run(action:"save"|"remove"){
  if(busy)return;
  if(action==="remove"&&!window.confirm("Remover a credencial de "+labels[provider]+"? O login por e-mail e senha permanece disponível."))return;
  setBusy(true);setError("");setStatus("");
  try{const next=await request(action==="save"?{action,provider,clientId:id,clientSecret:secret,enabled}:{action,provider,confirmation:"REMOVER"});onChange(next);setSecret("");setStatus(action==="save"?"Configuração salva. Confirme o login real após configurar o aplicativo no provedor.":"Integração removida.");}catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.");}finally{setBusy(false);}
 }
 return <form className="panel-card admin-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void run("save");}}>
  <h3>{labels[provider]} <small style={{fontWeight:500,color:config.enabled&&config.configured?"#15803d":"#64748b"}}>{config.unavailable?" • Configuração indisponível":config.enabled&&config.configured?" • Habilitado":config.configured?" • Desativado":" • Aguardando credenciais"}</small></h3>
  <label>{provider==="google"?"ID do cliente OAuth (aplicativo da Web)":"ID do aplicativo Meta"}<input value={id} onChange={e=>setId(e.target.value)} maxLength={220} required spellCheck={false} disabled={busy}/></label>
  <label>{provider==="google"?"Segredo do cliente":"Segredo do aplicativo"}<input value={secret} onChange={e=>setSecret(e.target.value)} type="password" autoComplete="new-password" placeholder={config.configured?"•••••••• (vazio mantém o atual)":"Cole o segredo"} maxLength={512} required={!config.configured||id!==config.clientId} disabled={busy}/></label>
  <label className="bx-check"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)} disabled={busy}/> Habilitar login e cadastro com {labels[provider]}</label>
  <label>URI de redirecionamento autorizada<input value={config.callbackUrl} readOnly onFocus={e=>e.target.select()}/></label>
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="soft-button" type="button" onClick={()=>{void navigator.clipboard.writeText(config.callbackUrl).then(()=>setStatus("URI copiada.")).catch(()=>setStatus("Selecione e copie a URI acima."));}}><Copy size={15}/> Copiar URI</button><a className="soft-button" target="_blank" rel="noopener noreferrer" href={links[provider]}>Abrir {provider==="google"?"Google Cloud":"Meta for Developers"} <ExternalLink size={15}/></a></div>
  <p className="settings-help">{provider==="google"?"Configure o consentimento OAuth e um cliente do tipo aplicativo da Web.":"Configure o recurso Facebook Login, as permissões public_profile e email e o modo público do aplicativo."} Cadastre exatamente a URI acima. O portal não solicita permissões de publicar nem de ler mensagens.</p>
  {!encryptionReady&&<p role="alert">Proteção de credenciais indisponível. Não é possível salvar segredos sem criptografia.</p>}
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary-button" type="submit" disabled={busy||!encryptionReady}><KeyRound size={16}/> {busy?"Salvando…":"Salvar integração"}</button>{(config.configured||config.unavailable)&&<button className="soft-button" type="button" onClick={()=>void run("remove")} disabled={busy}>Remover integração</button>}</div>
  {status&&<p role="status">{status}</p>}{error&&<p className="bx-auth-error" role="alert">{error}</p>}
 </form>;
}
export default function SocialAuthSettings(){
 const [state,setState]=useState<Settings|null>(null),[error,setError]=useState("");
 const load=()=>{setError("");request().then(setState).catch(()=>setError("Não foi possível carregar as integrações de login."));};
 useEffect(load,[]);
 return <section className="panel-card" aria-labelledby="social-auth-title">
  <span className="hero-kicker"><ShieldCheck size={16}/> Acesso do anunciante</span><h2 id="social-auth-title">Login com Google e Facebook</h2><p className="settings-help">Credenciais protegidas no servidor. Contas existentes precisam confirmar o próprio acesso antes de vincular uma rede social. O cadastro continua exigindo os dados obrigatórios do Jornal Balcão. Nunca compartilhe os segredos por chat.</p>
  {state?<div className="admin-two-columns">{(["google","facebook"] as const).map(provider=><SocialProviderForm key={provider} provider={provider} config={state.providers[provider]} encryptionReady={state.encryptionReady} onChange={setState}/>)}</div>:error?<p role="alert">{error} <button className="soft-button" type="button" onClick={load}>Tentar novamente</button></p>:<p role="status">Carregando integrações…</p>}
 </section>;
}
