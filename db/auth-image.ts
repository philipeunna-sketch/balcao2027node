import { readCachedPortalSettings } from "./settings";
export const DEFAULT_AUTH_IMAGE = "/banner-home-classificados.webp";
export const AUTH_IMAGE_KEYS = {login:"login_image_url",registration:"registration_image_url",admin:"admin_login_image_url",store:"store_login_image_url"} as const;
export type AuthImageKind=keyof typeof AUTH_IMAGE_KEYS;
export const authImageKinds=Object.keys(AUTH_IMAGE_KEYS) as AuthImageKind[];
export function isAuthImageKind(value:unknown):value is AuthImageKind{return typeof value==="string"&&Object.hasOwn(AUTH_IMAGE_KEYS,value);}
function validPublicImage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if(candidate===DEFAULT_AUTH_IMAGE)return candidate;
  if (/^\/api\/media\/[a-zA-Z0-9][a-zA-Z0-9._\/-]*$/.test(candidate) && !candidate.split("/").includes("..")) return candidate;
  try {
    const url = new URL(candidate);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* No configured public image. */ }
  return null;
}
export function publicAuthImage(value:unknown):string{return validPublicImage(value)??DEFAULT_AUTH_IMAGE;}
export function authImageFromSettings(settings:Record<string,unknown>,kind:AuthImageKind){
 const configured=validPublicImage(settings[AUTH_IMAGE_KEYS[kind]]);
 return {configured:configured!==null,image:configured??publicAuthImage(settings.login_image_url)};
}
export async function readAuthImage(kind:AuthImageKind){
 const settings=await readCachedPortalSettings().catch(()=>({} as Record<string,unknown>));
 return authImageFromSettings(settings,kind).image;
}
export const readPublicAuthImage=()=>readAuthImage("login");
export function managedAuthImageKey(value:unknown,kind:AuthImageKind){
 if(typeof value!=="string")return null;
 const match=value.match(/^\/api\/media\/(auth-image-(login|registration|admin|store)-[a-f0-9-]{36}\.(?:jpg|png|webp))$/);
 return match&&match[2]===kind?match[1]:null;
}
export function publicAuthImageFormat(bytes:Uint8Array){
 if(bytes.length<16)return null;
 if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return {extension:"jpg",mime:"image/jpeg"};
 if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return {extension:"png",mime:"image/png"};
 if(String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP")return {extension:"webp",mime:"image/webp"};
 return null;
}
