import {BriefcaseBusiness,Camera,Globe,MessageCircle,Phone,Users} from "lucide-react";
import {publicAdvertiserContacts,type PublicProfile} from '../lib/public-profile';
const links=[['website',Globe,'Site oficial'],['instagram',Camera,'Instagram'],['facebook',Users,'Facebook'],['linkedin',BriefcaseBusiness,'LinkedIn']] as const;
export default function PublicProfileLinks({profile}:{profile:PublicProfile|null}){
 if(!profile)return null;
 return links.some(([key])=>profile.visible[key]&&profile[key])?<nav className="public-profile-links" aria-label="Redes sociais e site">{links.map(([key,Icon,label])=>profile.visible[key]&&profile[key]?<a key={key} href={profile[key]} target="_blank" rel="noopener noreferrer nofollow"><Icon aria-hidden="true" size={16}/>{label}</a>:null)}</nav>:null;
}
export function PublicContactLinks({profile,onPhone,onWhatsApp,phoneText,phoneRevealed,whatsappDisabled,contactBusy}:{profile:PublicProfile;onPhone:()=>void;onWhatsApp:()=>void;phoneText?:string;phoneRevealed?:boolean;whatsappDisabled?:boolean;contactBusy?:boolean}){
 return <div className="bx-public-contact-links">
 {profile.visible.phone&&profile.phone&&(phoneRevealed?<a className="bx-public-contact phone" href={'tel:'+profile.phone}><Phone aria-hidden="true"/><span><strong>Telefone</strong><small>{phoneText||profile.phone}</small></span></a>:<button type="button" className="bx-public-contact phone" onClick={onPhone} disabled={contactBusy}><Phone aria-hidden="true"/><span><strong>Telefone</strong><small>Ver telefone</small></span></button>)}
 {profile.visible.whatsapp&&profile.whatsapp&&<button type="button" className="bx-public-contact whatsapp" onClick={onWhatsApp} disabled={whatsappDisabled||contactBusy}><MessageCircle aria-hidden="true"/><span><strong>WhatsApp</strong><small>{whatsappDisabled?'Contato já iniciado ou indisponível':'Iniciar conversa'}</small></span></button>}
 {links.map(([key,Icon,label])=>profile.visible[key]&&profile[key]?<a className={'bx-public-contact '+key} key={key} href={profile[key]} target="_blank" rel="noopener noreferrer nofollow"><Icon aria-hidden="true"/><span><strong>{label}</strong><small>Acessar {key==='website'?'site':'perfil'}</small></span></a>:null)}
 </div>;
}

export function PublicContactDirectLinks({profile}:{profile:PublicProfile}){
 const whatsapp=profile.whatsapp.replace(/\D/g,'');
 const whatsappNumber=whatsapp.length===10||whatsapp.length===11?'55'+whatsapp:whatsapp;
 return <div className="bx-public-contact-links">
 {profile.visible.phone&&profile.phone&&<a className="bx-public-contact phone" href={'tel:'+profile.phone}><Phone aria-hidden="true"/><span><strong>Telefone</strong><small>Ligar</small></span></a>}
 {profile.visible.whatsapp&&whatsappNumber&&<a className="bx-public-contact whatsapp" href={'https://wa.me/'+whatsappNumber} target="_blank" rel="noopener noreferrer nofollow"><MessageCircle aria-hidden="true"/><span><strong>WhatsApp</strong><small>Iniciar conversa</small></span></a>}
 {links.map(([key,Icon,label])=>profile.visible[key]&&profile[key]?<a className={'bx-public-contact '+key} key={key} href={profile[key]} target="_blank" rel="noopener noreferrer nofollow"><Icon aria-hidden="true"/><span><strong>{label}</strong><small>Acessar {key==='website'?'site':'perfil'}</small></span></a>:null)}
 </div>;
}

// Recognizable compact social symbols alongside their accessible text labels.
function FacebookContactIcon({size=19}:{size?:number}){return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="currentColor"><path d="M14 21v-8h2.7l.4-3H14V8.2c0-.9.3-1.5 1.6-1.5h1.7V4a18 18 0 0 0-2.5-.2c-2.5 0-4.2 1.5-4.2 4.4V10H8v3h2.6v8z"/></svg>;}
function InstagramContactIcon({size=19}:{size?:number}){return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>;}
const advertiserContactIcons={phone:Phone,whatsapp:MessageCircle,website:Globe,instagram:InstagramContactIcon,facebook:FacebookContactIcon,linkedin:BriefcaseBusiness};
export function AdvertiserContactLinks({profile}:{profile:PublicProfile|null}){
 const contacts=publicAdvertiserContacts(profile);if(!contacts.length)return null;
 return <nav className="advertiser-contact-links" aria-label="Contatos e redes sociais do anunciante">{contacts.map(contact=>{
  const Icon=advertiserContactIcons[contact.field];
  return <a key={contact.field} className={"advertiser-contact-link "+contact.field} href={contact.href} target={contact.external?"_blank":undefined} rel={contact.external?"noopener noreferrer nofollow":undefined} title={contact.label}><Icon aria-hidden="true" size={19}/><span>{contact.label}</span></a>;
 })}</nav>;
}
