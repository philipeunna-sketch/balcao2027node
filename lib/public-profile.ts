import { canonicalAvatarUrl,isDefaultAvatar,isUploadedAvatar } from "./avatar-defaults.ts";
export { canonicalAvatarUrl,stableAvatarFingerprint,isDefaultAvatar,isSelectableAvatar,publicAvatarFallback } from "./avatar-defaults.ts";
export const profileFields=['avatar','name','description','phone','whatsapp','website','instagram','facebook','linkedin'] as const;
export const publicContactFields=['phone','whatsapp','website','instagram','facebook','linkedin'] as const;
export type ProfileField=typeof profileFields[number];
export type PublicProfile=Record<ProfileField,string>&{visible:Record<ProfileField,boolean>};
export const publicProfileLabels:Record<ProfileField,string>={avatar:'Foto pública',name:'Nome público',description:'Apresentação',phone:'Telefone público',whatsapp:'WhatsApp público',website:'Site',instagram:'Instagram',facebook:'Facebook',linkedin:'LinkedIn'};
export function emptyPublicProfile():PublicProfile{return {avatar:'',name:'',description:'',phone:'',whatsapp:'',website:'',instagram:'',facebook:'',linkedin:'',visible:Object.fromEntries(profileFields.map(k=>[k,false])) as Record<ProfileField,boolean>};}
export function normalizePublicProfile(raw:Record<string,unknown>):PublicProfile{
 const out=emptyPublicProfile(),visible=raw.visible&&typeof raw.visible==='object'?raw.visible as Record<string,unknown>:{};
 for(const key of profileFields){let value=String(raw[key]??'').trim();if(value.length>(key==='description'?2000:500))throw new Error('Campo muito longo: '+key);
 if(key==='phone'||key==='whatsapp'){value=value.replace(/\D/g,'');if(value&&!/^(?:55)?\d{10,11}$/.test(value))throw new Error('Informe telefone com DDD válido.');}
 if(['website','instagram','facebook','linkedin'].includes(key)&&value){let u:URL;try{u=new URL(value);}catch{throw new Error('Informe URL HTTPS completa para '+key);}if(u.protocol!=='https:'||u.username||u.password)throw new Error('URL inválida: '+key);const host=u.hostname.replace(/^www\./,'');if(key==='instagram'&&host!=='instagram.com'||key==='facebook'&&!['facebook.com','m.facebook.com','fb.com'].includes(host)||key==='linkedin'&&host!=='linkedin.com'&&!host.endsWith('.linkedin.com'))throw new Error('Use o domínio oficial da rede social.');value=u.href;}
 if(key==='avatar'&&value&&!isDefaultAvatar(value)&&!isUploadedAvatar(value))throw new Error('Envie a foto pelo campo de upload.');
 out[key]=key==='avatar'?canonicalAvatarUrl(value):value;out.visible[key]=visible[key]===true;
 }return out;
}
export function visiblePublicProfile(p:PublicProfile){const visible=emptyPublicProfile();for(const k of profileFields)if(p.visible[k]&&p[k]){visible[k]=p[k];visible.visible[k]=true;}return visible;}
export function hasPublicContacts(profile:PublicProfile|null|undefined){return !!profile&&publicContactFields.some(k=>profile.visible[k]&&!!profile[k]);}

/** Direct public-profile contact links. A hidden or blank field never produces a link. */
export type AdvertiserContact={field:typeof publicContactFields[number];label:string;href:string;external:boolean};
export function publicAdvertiserContacts(profile:PublicProfile|null):AdvertiserContact[]{
 if(!profile)return [];
 const fields=publicContactFields;
 const labels:Record<typeof fields[number],string>={phone:"Telefone",whatsapp:"WhatsApp",website:"Site",instagram:"Instagram",facebook:"Facebook",linkedin:"LinkedIn"};
 return fields.flatMap<AdvertiserContact>(field=>{
  const value=profile[field];if(!value||!profile.visible[field])return [];
  if(field==="phone"||field==="whatsapp"){
   const digits=value.replace(/\D/g,"");if(!digits)return [];
   const international=digits.length===10||digits.length===11?"55"+digits:digits;
   return [{field,label:labels[field],href:field==="phone"?"tel:+"+international:"https://wa.me/"+international,external:field!=="phone"}];
  }
  return [{field,label:labels[field],href:value,external:true}];
 });
}
