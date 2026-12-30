"use client";

import {useState} from "react";
import {Globe,MapPin,MessageCircle,Phone,Mail} from "lucide-react";

export function brazilWhatsapp(value:string){
 const digits=value.replace(/\D/g,""),local=digits.length>=12&&digits.startsWith("55")?digits.slice(2):digits;
 if(!/^\d{10,11}$/.test(local))return null;
 const number=local.slice(2);
 const formatted=`(${local.slice(0,2)}) ${number.slice(0,-4)}-${number.slice(-4)}`;
 const masked=`(${local.slice(0,2)}) ${number.slice(0,4)}${"•".repeat(number.length-4)}`;
 return {formatted,masked,href:"https://wa.me/55"+local};
}

export default function StoreProfileContacts({whatsapp,website,address,phone,email,socials=[]}:{whatsapp:string;website:string;address:string;phone?:string;email?:string;socials?:{network:string;url:string}[]}){
 const [revealed,setRevealed]=useState(false);
 const whats=brazilWhatsapp(whatsapp);
 let site:URL|null=null;try{const parsed=new URL(website);if(parsed.protocol==="https:"&&!parsed.username&&!parsed.password)site=parsed;}catch{}
 const location=address.trim(),telephone=(phone||"").replace(/\D/g,""),waDigits=whatsapp.replace(/\D/g,"");
 const showPhone=telephone.length>=8&&(!whats||telephone.replace(/^55(?=\d{10,11}$)/,"")!==waDigits.replace(/^55(?=\d{10,11}$)/,""));
 if(!whats&&!site&&!location&&!showPhone&&!email&&!socials.length)return null;
 return <div className="store-profile-contacts" aria-label="Contatos e localização da loja">
  {whats&&<div className="store-profile-contact whatsapp"><MessageCircle size={20} aria-hidden="true"/>{revealed?<a href={whats.href} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp ${whats.formatted}`}>{whats.formatted}</a>:<button type="button" onClick={()=>setRevealed(true)} aria-label="Mostrar número de WhatsApp">{whats.masked} <span>Ver número</span></button>}</div>}
  {site&&<div className="store-profile-contact"><Globe size={19} aria-hidden="true"/><a href={site.href} target="_blank" rel="noopener noreferrer">{site.hostname.replace(/^www\./,"")}</a></div>}
  {location&&<div className="store-profile-contact store-profile-location"><MapPin size={19} aria-hidden="true"/><span>{location}</span><a href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(location)} target="_blank" rel="noopener noreferrer">Ver no mapa</a></div>}
  {showPhone&&<div className="store-profile-contact"><Phone size={18} aria-hidden="true"/><a href={"tel:"+telephone}>Telefone: {phone}</a></div>}
  {email&&<div className="store-profile-contact"><Mail size={18} aria-hidden="true"/><a href={"mailto:"+email}>E-mail</a></div>}
  {socials.length>0&&<nav className="store-profile-socials" aria-label="Redes sociais">{socials.map(({network,url})=><a key={network} href={url} target="_blank" rel="noopener noreferrer">{network}</a>)}</nav>}
 </div>;
}
