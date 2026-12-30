"use client";
import { useEffect,useState } from "react";

// Search statistics are opt-in, even when older portal installations have no
// stored preference. Do not rewrite the visitor's marketing preference.
const key="balcao-cookie-consent-v1";
function readChoice():boolean|null{
 try{const t=JSON.parse(localStorage.getItem(key)||"null");return typeof t?.analytics==="boolean"?t.analytics:null;}catch{return null;}
}
export default function AnalyticsPreference({compact=false}:{compact?:boolean}){
 const [ready,setReady]=useState(false),[choice,setChoice]=useState<boolean|null>(null),[open,setOpen]=useState(false);
 useEffect(()=>{setChoice(readChoice());setReady(true);const sync=()=>setChoice(readChoice());window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync)},[]);
 function save(analytics:boolean){
  try{const prior=JSON.parse(localStorage.getItem(key)||"{}")||{};localStorage.setItem(key,JSON.stringify({...prior,analytics}));setChoice(analytics);window.dispatchEvent(new Event("storage"));setOpen(false);}catch{}
 }
 if(!ready)return null;
 if(compact&&!open)return <button type="button" className="analytics-preference-link" onClick={()=>setOpen(true)}>Preferências de análise</button>;
 if(!compact&&choice!==null)return null;
 return <div className="analytics-preference-box">
  <p>Permitir métricas de uso e estatísticas agregadas das buscas? Você pode alterar a escolha no rodapé. <a href="/politica-de-privacidade">Privacidade</a></p>
  <div><button type="button" onClick={()=>save(true)}>Permitir</button><button type="button" onClick={()=>save(false)}>Não permitir</button>{compact?<button type="button" onClick={()=>setOpen(false)}>Fechar</button>:null}</div>
 </div>;
}
