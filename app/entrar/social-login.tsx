"use client";

import {useEffect,useState} from "react";

type Provider="google"|"facebook";
export type SocialStatus={google:boolean;facebook:boolean};
const PROVIDERS:Provider[]=["google","facebook"];
const LABELS:Record<Provider,string>={google:"Google",facebook:"Facebook"};
export function useSocialLoginStatus(){
 const [status,setStatus]=useState<SocialStatus|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch("/api/customer/social/status",{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error("status");
   const data=await response.json();if(!controller.signal.aborted)setStatus({google:data.google===true,facebook:data.facebook===true});
  }).catch(()=>{if(!controller.signal.aborted)setStatus({google:false,facebook:false});});
  return()=>controller.abort();
 },[]);
 return status;
}
export function safeCustomerReturnTo(value:unknown){
 const fallback="/minha-conta";
 if(typeof value!=="string"||!value.startsWith("/")||value.startsWith("//")||/[\\\u0000-\u001f\u007f]/.test(value))return fallback;
 try{
  const url=new URL(value,"https://jornalbalcao.invalid"),decoded=decodeURIComponent(url.pathname);
  if(url.origin!=="https://jornalbalcao.invalid"||decoded.startsWith("//")||/[\\\u0000-\u001f\u007f]/.test(decoded))return fallback;
  return url.pathname+url.search+url.hash;
 }catch{return fallback;}
}
export function socialLoginMessage(code:unknown):string{
 if(typeof code!=="string"||!code)return "";
 const messages:Record<string,string>={
  cancelled:"A entrada pela conta social foi cancelada. Você pode tentar novamente.",
  denied:"A autorização do provedor foi cancelada. Você pode tentar novamente.",
  unavailable:"A entrada pela conta social está indisponível no momento. Entre com e-mail e senha.",
  not_configured:"A entrada pela conta social ainda não está configurada.",
  invalid_state:"A solicitação de entrada expirou ou não é mais válida. Tente novamente.",
  expired:"A solicitação de entrada expirou. Tente novamente.",
  account_blocked:"Não foi possível acessar esta conta. Entre em contato com o suporte.",
  blocked:"Não foi possível acessar esta conta. Entre em contato com o suporte.",
  email_required:"O provedor não confirmou um e-mail válido. Entre com seu e-mail e senha.",
  link_required:"Para vincular sua conta social, confirme sua conta com a senha.",
 };
 return Object.hasOwn(messages,code)?messages[code]:"Não foi possível entrar pela conta social. Tente novamente ou use seu e-mail e senha.";
}
function GoogleLogo(){return <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.67-.35-3.92H24v7.43h11c-.47 2.52-1.9 4.65-4.06 6.08v5.06h6.56c3.84-3.54 6.11-8.77 6.11-14.65z"/><path fill="#34A853" d="M24 44c5.49 0 10.1-1.82 13.47-4.89l-6.56-5.06c-1.82 1.22-4.14 1.95-6.91 1.95-5.3 0-9.8-3.58-11.4-8.4H5.83v5.22C9.18 39.49 16.06 44 24 44z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 010-7.2v-5.22H5.83a20 20 0 000 17.64l6.77-5.22z"/><path fill="#EA4335" d="M24 12c2.99 0 5.67 1.03 7.79 3.04l5.84-5.84C34.1 5.9 29.49 4 24 4 16.06 4 9.18 8.51 5.83 15.18l6.77 5.22C14.2 15.58 18.7 12 24 12z"/></svg>}
function FacebookLogo(){return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="12" fill="#0866FF"/><path fill="#fff" d="M13.6 24v-9.29h3.12l.46-3.61H13.6V8.79c0-1.05.29-1.76 1.8-1.76h1.92V3.8c-.33-.04-1.47-.14-2.8-.14-2.77 0-4.67 1.69-4.67 4.79v2.65H6.72v3.61h3.13V24z"/></svg>}
export default function SocialLoginChoices({status,returnTo,disabled=false,mode="login"}:{status:SocialStatus|null;returnTo:string;disabled?:boolean;mode?:"login"|"register"}){
 const action=mode==="register"?"Cadastrar com":"Entrar com";
 return <div className="bx-social-login" aria-label="Opções de acesso com conta social"><div className="bx-social-caption"><span>{mode==="register"?"Ou cadastre-se com":"Ou entre com"}</span></div><div className="bx-social-options">{PROVIDERS.map(provider=>{
  const Label=LABELS[provider],Logo=provider==="google"?GoogleLogo:FacebookLogo;
  const enabled=status?.[provider]===true&&!disabled;
  const contents=<><Logo/><span>{action} {Label}{status&&status[provider]!==true&&<small>Indisponível</small>}</span></>;
  return enabled?<a key={provider} href={`https://jornalbalcao.com.br/api/customer/social/${provider}/start?returnTo=${encodeURIComponent(safeCustomerReturnTo(returnTo))}`} className={`bx-social-button bx-social-${provider}`} aria-label={`${action} ${Label}`}>{contents}</a>:<button key={provider} type="button" disabled className={`bx-social-button bx-social-${provider}`} aria-label={`${action} ${Label} — ${status===null?"verificando disponibilidade":disabled?"aguarde":"indisponível"}`}>{contents}</button>;
 })}</div>{status===null&&<p role="status" className="bx-social-status">Verificando opções de entrada…</p>}</div>;
}
