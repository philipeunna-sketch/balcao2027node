import { readPortalSettings, writePortalSettings } from '../db/settings';
import { getAdminFromRequest } from '../db/admin-auth';
import { SITE_URL } from './site-url';
import { validateAdsTxt } from './ads-text';
export const PRIVATE_SEO = '_private_seo';
export const defaultRobots = `User-agent: *\nAllow: /\nAllow: /api/media/\nAllow: /api/image\nDisallow: /admin/\nDisallow: /comercial/\nDisallow: /minha-conta/\nDisallow: /api/\nDisallow: /entrar\nDisallow: /cadastro\nDisallow: /anunciar\nDisallow: /editar-anuncio/\nDisallow: /favoritos\nSitemap: ${SITE_URL}/sitemap.xml\n`;
export async function adminAccess(request: Request) {
 const admin = await getAdminFromRequest(request);
 if (!admin) throw new Error('Acesso não autorizado.');
 if (!['GET','HEAD'].includes(request.method) && request.headers.get('origin') !== new URL(request.url).origin) throw new Error('Origem da solicitação inválida.');
 return admin;
}
export function verificationToken(input: string) {
 const value = input.trim(); if (!value) return '';
 let token = value;
 if (value.startsWith('<')) {
  if (!/^<meta\s+[^<>]+\/?\s*>$/i.test(value) || !/name\s*=\s*["']google-site-verification["']/i.test(value)) throw new Error('Metatag de verificação inválida.');
  token = value.match(/content\s*=\s*["']([A-Za-z0-9_-]+)["']/i)?.[1] || '';
 }
 if (!/^[A-Za-z0-9_-]{6,200}$/.test(token)) throw new Error('Token de verificação inválido.');
 return token;
}
export function verificationFile(name: string, content: string) {
 if (!/^google[a-zA-Z0-9_-]{4,100}\.html$/.test(name) || content.length > 2048 || content.trim() !== `google-site-verification: ${name}`) throw new Error('Envie o arquivo original de verificação do Google.');
 return {name, content};
}
export function validateText(kind: string, content: string, allowBlock = false) {
 if(kind==='ads')return validateAdsTxt(content,false).warnings;
 if (content.length > 128000 || /[\x00<>]/.test(content)) throw new Error('Conteúdo inválido ou superior a 128 KB.');
 const warnings: string[] = [], seen = new Set<string>();
 content.split(/\r?\n/).forEach((raw,index) => {
  const line=raw.replace(/#.*/, '').trim(); if (!line) return;
  if (seen.has(line.toLowerCase())) warnings.push(`Linha ${index+1}: duplicada.`); seen.add(line.toLowerCase());
  if (!/^(User-agent|Allow|Disallow|Sitemap|Crawl-delay|Host):/i.test(line)) warnings.push(`Linha ${index+1}: diretiva desconhecida.`);
 });
 if (kind==='robots' && /^\s*Disallow:\s*\/(?:\*\$?|\$)?\s*(?:#.*)?$/im.test(content) && !allowBlock) throw new Error('Confirme explicitamente o bloqueio global antes de salvar.');
 return warnings;
}
export async function seoState() {
 const settings=await readPortalSettings();
 return {settings, privateState:(settings[PRIVATE_SEO] || {}) as Record<string, any>};
}
export async function saveSeoValue(key: string,value: unknown,actor: string) {
 const settings=await readPortalSettings();
 const history=(Array.isArray(settings._private_seo_history)?settings._private_seo_history:[]) as any[];
 await writePortalSettings({[key]:value,_private_seo_history:[{id:crypto.randomUUID(),key,before:settings[key]??null,after:value,actor,at:new Date().toISOString()},...history].slice(0,100)});
}
function secretKey() { const key=process.env.SEO_ENCRYPTION_KEY; if (!key || key.length<32) throw new Error('Configure SEO_ENCRYPTION_KEY no servidor.'); return key; }
export async function crypt(value: string, decrypt=false) {
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secretKey())),'AES-GCM',false,['encrypt','decrypt']);
 if(decrypt){const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12)));}
 const iv=crypto.getRandomValues(new Uint8Array(12)), data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
 return btoa(String.fromCharCode(...iv,...data));
}
export const oauthCallback = `${SITE_URL}/api/admin/google-seo/callback`;
export async function googleToken() {
 const {privateState:p}=await seoState();
 if(!p.tokens) throw new Error('Conecte uma conta Google autorizada.');
 const tokens=JSON.parse(await crypt(p.tokens,true));
 if(tokens.expiresAt>Date.now()+60000)return tokens.access_token;
 if(!tokens.refresh_token)throw new Error('Autorização expirada. Reconecte a conta Google.');
 const secret=await crypt(p.clientSecret,true);
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:p.clientId,client_secret:secret,refresh_token:tokens.refresh_token,grant_type:'refresh_token'})});
 const fresh=await response.json() as any;
 if(!response.ok)throw new Error('O Google recusou a renovação da autorização. Reconecte a conta.');
 await writePortalSettings({[PRIVATE_SEO]:{...p,tokens:await crypt(JSON.stringify({...tokens,...fresh,expiresAt:Date.now()+fresh.expires_in*1000}))}});
 return fresh.access_token;
}
export async function googleApi(path:string,body?:unknown,method=body?'POST':'GET') {
 const token=await googleToken();
 const base=path.startsWith('/urlInspection/')?'https://searchconsole.googleapis.com/v1':'https://www.googleapis.com/webmasters/v3';
 const response=await fetch(base+path,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.text();
 if(!response.ok)throw new Error(`Google API HTTP ${response.status}. Verifique a propriedade, as permissões e a quota.`);
 return data?JSON.parse(data):{ok:true};
}
export function publicLocalUrl(input:string) {
 const url=new URL(input,SITE_URL);
 if(url.origin!==new URL(SITE_URL).origin || /^\/(api|admin|comercial|minha-conta)(\/|$)/.test(url.pathname) || url.username || url.password)throw new Error('Informe uma URL pública deste site.');
 return url.href;
}
