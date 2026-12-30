"use client";
import type {ReactNode} from "react";
export default function StoreOutboundLink({listingId,event,href,className,children}:{listingId:string;event:"purchase_click"|"whatsapp_click";href:string;className?:string;children:ReactNode}) {
  function track(){try{if(JSON.parse(localStorage.getItem("balcao-cookie-consent-v1")||"null")?.analytics!==true)return;void fetch("/api/store-events",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId,event,eventId:crypto.randomUUID(),consent:true}),keepalive:true}).catch(()=>{});}catch{}}
  return <a className={className} href={href} target="_blank" rel={event==="purchase_click"?"noopener noreferrer sponsored":"noopener noreferrer"} onClick={track}>{children}</a>;
}
