import {Phone,MessageCircle,Globe,Camera,Users,Send} from "lucide-react";
import {recordVideoClick} from "../../video-click-client";
import {videoContactLinks} from "../../../lib/video-contacts";
const icons={phone:Phone,whatsapp:MessageCircle,website:Globe,facebook:Users,instagram:Camera,telegram:Send};
export default function VideoContactLinks({attributes,listingId}:{attributes:Record<string,unknown>|undefined;listingId?:string}){
 const links=videoContactLinks(attributes);if(!links.length)return null;
 return <section className="bx-video-direct-contacts" aria-labelledby="video-direct-contacts-title"><h2 id="video-direct-contacts-title">Dados de contato</h2><nav aria-label="Contatos específicos deste vídeo">{links.map(link=>{const Icon=icons[link.field];return <a className={"bx-video-direct-contact "+link.field} key={link.field} href={link.href} onClick={()=>{if(listingId)recordVideoClick(listingId,"custom-contact",link.field)}} onAuxClick={event=>{if(event.button===1&&listingId)recordVideoClick(listingId,"custom-contact",link.field)}} target={link.external?"_blank":undefined} rel={link.external?"noopener noreferrer nofollow":undefined}><Icon aria-hidden="true" size={18}/><span>{link.label}</span></a>;})}</nav></section>;
}
