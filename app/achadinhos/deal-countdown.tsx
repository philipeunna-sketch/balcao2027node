"use client";

import {useEffect,useState} from "react";

export function formatEditorialTime(milliseconds:number){
 const seconds=Math.max(0,Math.ceil(milliseconds/1000));
 const days=Math.floor(seconds/86400),hours=Math.floor(seconds/3600)%24,minutes=Math.floor(seconds/60)%60;
 const pad=(n:number)=>String(n).padStart(2,"0");
 return (days?`${days}d `:"")+[hours,minutes,seconds%60].map(pad).join(":");
}

/** A countdown concerns the editorial highlight, never the partner price. */
export default function DealCountdown({until,enabled=true,demo=false,compact=false}:{until?:string|null;enabled?:boolean;demo?:boolean;compact?:boolean}){
 const deadline=Date.parse(until||"");
 const [clock,setClock]=useState<{deadline:number;remaining:number}|null>(null);
 const show=enabled&&!demo&&Number.isFinite(deadline);
 useEffect(()=>{
  if(!show)return;
  const update=()=>{const remaining=Math.max(0,deadline-Date.now());setClock({deadline,remaining});return remaining;};
  if(update()===0)return;
  const timer=window.setInterval(()=>{if(update()===0)window.clearInterval(timer);},1000);
  return()=>window.clearInterval(timer);
 },[show,deadline]);
 if(!show)return null;
 const remaining=clock?.deadline===deadline?clock.remaining:null;
 if(remaining===0)return <span className={"deal-editorial-countdown ended"+(compact?" compact":"")}>Destaque encerrado</span>;
 // Initial server/client render is deterministic; tick only after mounting.
 const staticDate=new Date(deadline).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
 return <span className={"deal-editorial-countdown"+(compact?" compact":"")} role="timer" aria-live="off" title="Prazo editorial no Balcão, não validade do preço na loja">
  {remaining===null?<span>Destaque até {staticDate}</span>:<><span>Destaque termina em</span> <strong>{formatEditorialTime(remaining)}</strong></>}
  {!compact&&<small>Prazo editorial; não indica a validade do preço na loja.</small>}
 </span>;
}
