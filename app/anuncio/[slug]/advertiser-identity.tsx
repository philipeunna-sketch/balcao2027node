import { useState } from "react";
import { BadgeCheck, CalendarDays, Check, ChevronRight, Clock, MapPin, ShieldCheck, MailCheck, Phone, MessageCircle, CircleMinus } from "lucide-react";
import { OptimizedImage } from "../../shared";
import { DEFAULT_AVATAR,isSelectableAvatar } from "../../../lib/avatar-defaults";
import type {AdvertiserCardData} from "../../../lib/advertiser-card";

export type AdvertiserVerification = {
  profileVerified?: boolean;
  emailVerified?: boolean;
  whatsappVerified?: boolean;
};

function AdvertiserAvatar({ avatar }: { avatar: string }) {
  const [failed, setFailed] = useState(false);
  const source=failed?DEFAULT_AVATAR:avatar||DEFAULT_AVATAR;
  return <span className="bx-ad-identity-photo" title={isSelectableAvatar(source)?"Avatar padrão ilustrativo":undefined}><OptimizedImage src={source} alt={isSelectableAvatar(source)?"Avatar padrão ilustrativo":""} width={64} height={64} decoding="async" onError={() => setFailed(true)} /></span>;
}
function VerificationRow({label,confirmed,registered}:{label:string;confirmed:boolean;registered:boolean}){
 const Icon=confirmed?BadgeCheck:registered?Check:CircleMinus;
 return <li className={confirmed?"is-confirmed":registered?"is-registered":"is-pending"}><Icon aria-hidden="true"/><span>{label}</span><small>{confirmed?"Verificado":registered?"Cadastrado":"Pendente"}</small></li>;
}
export function AdvertiserIdentity({ name, avatar, slug, verification, description, account, locality }: {
  name: string;
  avatar: string;
  slug: string;
  verification: AdvertiserVerification | null;
  description?: string;
  account?:AdvertiserCardData|null;
  locality?:string;
}) {
  const emailVerified=verification?.emailVerified===true;
  const whatsappVerified=verification?.whatsappVerified===true;
  const profileVerified=verification?.profileVerified===true;
  const fullVerified=emailVerified&&whatsappVerified&&profileVerified;
  return <section className="bx-ad-identity" aria-label="Dados do anunciante">
    <h2 className="bx-ad-seller-heading">Dados do anunciante</h2>
    <div className="bx-ad-seller bx-ad-identity-row">
      <AdvertiserAvatar key={avatar} avatar={avatar} />
      <div className="bx-ad-identity-name">
        <small>Anunciante</small>
        <strong>{name}{fullVerified&&<BadgeCheck className="bx-ad-name-badge" aria-label="Conta verificada" />}</strong>
        {account&&<small className="bx-ad-last-access"><Clock aria-hidden="true"/> {account.lastAccess?"Último acesso "+account.lastAccess.toLowerCase():"Último acesso não registrado"}</small>}
      </div>
    </div>
    {account&&<div className="bx-ad-member-meta"><p><CalendarDays aria-hidden="true"/><span>{account.registeredSince?<>No Balcão desde {account.registeredSince}{account.memberDuration&&<small>{account.memberDuration} de cadastro</small>}</>:"Data de cadastro não informada"}</span></p>
      {locality&&<p><MapPin aria-hidden="true"/><span>{locality}<small>Localização do anúncio</small></span></p>}
    </div>}
    {slug?<a className="bx-ad-profile-button" href={`/anunciante/${encodeURIComponent(slug)}`} aria-label={`Acessar perfil de ${name}`}>Acessar perfil do anunciante <ChevronRight aria-hidden="true"/></a>:null}
    {(account||emailVerified||whatsappVerified||profileVerified)&&<div className="bx-ad-verification-section">
      <h3>Informações do cadastro</h3>
      {profileVerified&&<p className="bx-ad-identity-confirmed"><ShieldCheck aria-hidden="true"/> Perfil verificado pelo Balcão</p>}
      <ul className="bx-ad-verification-badges" aria-label="Situação dos dados e verificações">
        <VerificationRow label="E-mail" confirmed={emailVerified} registered={account?.registeredFields.email===true}/>
        <VerificationRow label="Telefone" confirmed={false} registered={account?.registeredFields.phone===true}/>
        <VerificationRow label="WhatsApp" confirmed={whatsappVerified} registered={account?.registeredFields.phone===true}/>
        <VerificationRow label="Identidade / perfil" confirmed={profileVerified} registered={account?.registeredFields.identity===true}/>
      </ul>
      <p className="bx-ad-verification-note">Cadastrado significa que o dado consta no cadastro. Verificado indica confirmação registrada pelo Balcão.</p>
    </div>}
    {description ? <p className="bx-ad-seller-bio">{description}</p> : null}
  </section>;
}
