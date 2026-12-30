export const DEFAULT_AVATAR="/assets/avatars/neutral-user-v3.svg";
export const BALCAO_AVATAR="/assets/avatars/balcao.svg";
export const BALCAO_INSTITUTIONAL_AVATAR="/assets/avatars/female-polo-v2.webp";
export const ACHADINHOS_AVATAR="/assets/achadinhos-avatar.svg";
export const AVATAR_OPTIONS=[
 {id:"neutral",label:"Neutro",url:DEFAULT_AVATAR},
 {id:"male",label:"Masculino",url:"/assets/avatars/male-polo-v2.webp"},
 {id:"female",label:"Feminino",url:"/assets/avatars/female-polo-v2.webp"},
] as const;
const LEGACY_SELECTABLE_AVATARS={
 "/assets/avatars/neutral.svg":DEFAULT_AVATAR,
 "/assets/avatars/neutral-polo-v2.webp":DEFAULT_AVATAR,
 "/assets/avatars/male.svg":AVATAR_OPTIONS[1].url,
 "/assets/avatars/female.svg":AVATAR_OPTIONS[2].url,
} as const;
type LegacyAvatar=keyof typeof LEGACY_SELECTABLE_AVATARS;
type SelectableAvatar=typeof AVATAR_OPTIONS[number]["url"]|LegacyAvatar;
export function canonicalAvatarUrl(value:string):string{
 return Object.hasOwn(LEGACY_SELECTABLE_AVATARS,value)?LEGACY_SELECTABLE_AVATARS[value as LegacyAvatar]:value;
}
// Existing verification fingerprints bind a selected preset style to its former
// exact asset path. Keep that stable across the artwork migration, not photo edits.
export function stableAvatarFingerprint(value:string):string{
 const canonical=canonicalAvatarUrl(value);
 return Object.entries(LEGACY_SELECTABLE_AVATARS).find(([,url])=>url===canonical)?.[0]||value;
}
export function isSelectableAvatar(value:unknown):value is SelectableAvatar{
 return typeof value==="string"&&AVATAR_OPTIONS.some(item=>item.url===canonicalAvatarUrl(value));
}
export function isDefaultAvatar(value:unknown):boolean{
 return isSelectableAvatar(value)||value===BALCAO_AVATAR||value===ACHADINHOS_AVATAR;
}
export function publicAvatarFallback(value?:string|null):string{
 return typeof value==="string"&&isDefaultAvatar(value)?canonicalAvatarUrl(value):DEFAULT_AVATAR;
}
export function isUploadedAvatar(value:unknown):value is string{
 if(typeof value!=="string")return false;
 // The existing profile upload path uses an encoded R2 key; permit only images under its namespace.
 if(!/^\/api\/media\/(?:profile-images%2F|profile-images\/)[\w%./-]+\.(?:png|jpg|jpeg|webp)$/i.test(value))return false;
 try{const key=decodeURIComponent(value.slice("/api/media/".length));return key.startsWith("profile-images/")&&!key.split("/").some(part=>part===".."||part==="."||!part)&&!/[?#\\\u0000-\u001f]/.test(key);}catch{return false;}
}
export function normalizeAccountAvatar(value:unknown,isAdmin=false):string|null{
 const image=typeof value==="string"?value.trim():"";
 return canonicalAvatarUrl(image)||(!isAdmin?DEFAULT_AVATAR:null);
}

export function validatedAccountAvatar(value:unknown,previous:string|null|undefined,isAdmin=false):string|null{
 if(value===undefined)return normalizeAccountAvatar(previous,isAdmin);
 const image=typeof value==="string"?value.trim():"";
 if(image&&image!==previous&&!isSelectableAvatar(image)&&!isUploadedAvatar(image))throw new Error("A foto do perfil é inválida.");
 return normalizeAccountAvatar(image,isAdmin);
}

/** Signup accepts only the three approved presets; an older client can omit the field. */
export function validatedRegistrationAvatar(value:unknown):string{
 if(value===undefined)return DEFAULT_AVATAR;
 if(!isSelectableAvatar(value))throw new Error("Selecione um dos avatares disponíveis.");
 return canonicalAvatarUrl(value);
}
