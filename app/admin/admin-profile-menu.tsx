"use client";
import {useEffect,useRef,useState,useId} from 'react';
import {User,UserRoundPen} from 'lucide-react';
import {DEFAULT_AVATAR} from '../../lib/avatar-defaults';
import type {AdminOwnProfile} from '../../db/admin-profile';
import './admin-own-profile.css';
export default function AdminProfileMenu(){
 const [profile,setProfile]=useState<AdminOwnProfile|null>(null),[pinned,setPinned]=useState(false),[hovered,setHovered]=useState(false),[failed,setFailed]=useState(false);
 const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),popupId=useId(),open=pinned||hovered;
 useEffect(()=>{const controller=new AbortController();let serial=0;const load=()=>{const request=++serial;void fetch('/api/admin/me',{cache:'no-store',signal:controller.signal}).then(async response=>{const data=await response.json();if(response.ok&&!controller.signal.aborted&&request===serial){setProfile(data.profile||null);setFailed(false);}}).catch(()=>undefined);};load();const visible=()=>{if(document.visibilityState==='visible')load()};window.addEventListener('pageshow',load);document.addEventListener('visibilitychange',visible);return()=>{controller.abort();window.removeEventListener('pageshow',load);document.removeEventListener('visibilitychange',visible);}},[]);
 useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)){setPinned(false);setHovered(false);}};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setPinned(false);setHovered(false);trigger.current?.focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[open]);
 return <div ref={root} className="admin-own-menu" onPointerEnter={e=>{if(e.pointerType==='mouse')setHovered(true)}} onPointerLeave={()=>setHovered(false)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){setPinned(false);setHovered(false)}}}>
  <button ref={trigger} type="button" className="admin-own-trigger" aria-label="Meu perfil administrativo" title="Meu perfil" aria-expanded={open} aria-controls={popupId} onClick={()=>{if(pinned){setPinned(false);setHovered(false);}else setPinned(true);}}><img src={!failed&&profile?.photoUrl?profile.photoUrl:DEFAULT_AVATAR} alt="" width={40} height={40} onError={()=>setFailed(true)}/></button>
  {open&&<div id={popupId} className="admin-own-dropdown"><div className="admin-own-summary"><strong>{profile?.name||'Administrador'}</strong>{profile?.email&&<small>{profile.email}</small>}</div><a href="/admin/me"><User size={16} aria-hidden="true"/>Ver meu perfil</a><a href="/admin/me?edit=1"><UserRoundPen size={16} aria-hidden="true"/>Editar meu perfil</a></div>}
 </div>;
}
