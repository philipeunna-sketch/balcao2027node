"use client";
import {useEffect,useState} from "react";
export default function AdvertiserOwnerEditLink({slug}:{slug:string}){
 const [isOwner,setIsOwner]=useState(false);
 useEffect(()=>{
  let active=true;setIsOwner(false);
  fetch("/api/customer/me",{cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json():null).then(data=>{if(active)setIsOwner(data?.customer?.publicSlug===slug);}).catch(()=>{});
  return()=>{active=false;};
 },[slug]);
 return isOwner?<a className="advertiser-edit-contacts" href="/minha-conta/configuracoes#public-profile-editor">Editar contatos do perfil</a>:null;
}
