import { exportManifest, type ExportTable } from './database-json-export';
export type CopyPermission = 'read'|'read_write';
export type CopyConfig = {mode?:'cloud'|'vps';supabaseUrl:string; bridgeUrl:string; token:string; permission:CopyPermission};
export const CONFIG='_private_supabase_copy_credentials';
export const JOB='_private_supabase_copy_job';
export function validateOrigin(raw:string){const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.port&&u.port!=='443'||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)||/\.(localhost|local|internal|test|invalid)$/.test(u.hostname))throw new Error('Informe apenas uma origem HTTPS pública, sem caminho, porta ou credenciais.');return u.origin;}
export function cloudOrigin(raw:string){const origin=validateOrigin(raw);if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(origin))throw new Error('Informe a URL oficial do projeto https://<referência>.supabase.co.');return origin;}
export function destination(c:CopyConfig){return c.mode==='cloud'?c.supabaseUrl:c.bridgeUrl;}
function cloudKey(token:string){if(/^sb_secret_[A-Za-z0-9_-]{20,}$/.test(token))return true;try{const p=token.split('.');if(p.length!==3)return false;const data=JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/')));return data.role==='service_role';}catch{return false;}}
export function validatedConfig(raw:Partial<CopyConfig>,old?:CopyConfig):CopyConfig{
 const mode=raw.mode==='cloud'?'cloud':'vps';const oldMode=old?.mode||'vps';
 const supabaseUrl=mode==='cloud'?cloudOrigin(String(raw.supabaseUrl||'')):validateOrigin(String(raw.supabaseUrl||''));
 const bridgeUrl=mode==='cloud'?'':validateOrigin(String(raw.bridgeUrl||''));
 const submitted=typeof raw.token==='string'?raw.token.trim():'';
 if(old&&(mode!==oldMode||destination({mode,supabaseUrl,bridgeUrl,token:'',permission:'read'})!==destination(old))&&!submitted)throw new Error('Informe a chave novamente ao alterar o destino.');
 const token=submitted||old?.token||'';
 if(token.length<32||token.length>4096||/[\r\n]/.test(token))throw new Error(mode==='cloud'?'Informe uma API Secret Key do Supabase.':'Informe o token exclusivo do conector da VPS (mínimo 32 caracteres).');
 if(mode==='cloud'&&!cloudKey(token))throw new Error('Use uma API Secret Key (sb_secret_) ou chave service_role legada, nunca a chave publicável.');
 if(raw.permission!=='read'&&raw.permission!=='read_write')throw new Error('Selecione a permissão.');
 return {...(mode==='cloud'?{mode}:{}),supabaseUrl,bridgeUrl,token,permission:raw.permission};
}
export function encryptionReady(){return (process.env.BALCAO_MIGRATION_ENCRYPTION_KEY||process.env.SEO_ENCRYPTION_KEY||'').length>=32;}
async function storageKey(){const s=process.env.BALCAO_MIGRATION_ENCRYPTION_KEY||process.env.SEO_ENCRYPTION_KEY||'';if(s.length<32)throw new Error('A chave de criptografia BALCAO_MIGRATION_ENCRYPTION_KEY deve ser configurada no ambiente do servidor.');return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode('balcao-copy-v1:'+s)),'AES-GCM',false,['encrypt','decrypt']);}
export async function encryptConfig(value:CopyConfig){const iv=crypto.getRandomValues(new Uint8Array(12));const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await storageKey(),new TextEncoder().encode(JSON.stringify(value))));return 'v1:'+btoa(String.fromCharCode(...iv,...bytes));}
export async function decryptConfig(value:string):Promise<CopyConfig>{if(!value.startsWith('v1:'))throw new Error('Credencial armazenada inválida.');const b=Uint8Array.from(atob(value.slice(3)),c=>c.charCodeAt(0));return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},await storageKey(),b.slice(12))));}
export async function bridge(config:CopyConfig,action:string,payload:Record<string,unknown>={}){
 if(config.mode==='cloud'){
  const origin=cloudOrigin(config.supabaseUrl);if(!cloudKey(config.token))throw new Error('Chave do Supabase inválida.');
  const headers:Record<string,string>={'Content-Type':'application/json','apikey':config.token};if(!config.token.startsWith('sb_secret_'))headers.Authorization='Bearer '+config.token;
  const response=await fetch(origin+'/rest/v1/rpc/balcao_migration_v1',{method:'POST',redirect:'error',headers,body:JSON.stringify({action,payload}),signal:AbortSignal.timeout(20000)});
  if(response.status===404&&action==='test')return {ok:true,read:false,write:false,create:false,setupRequired:true};
  if(!response.ok)throw new Error('Supabase Cloud retornou HTTP '+response.status+'. Verifique a chave, o script SQL e os logs do projeto.');
  const data=await response.json();if(!data||data.ok!==true)throw new Error('Resposta inválida do Supabase Cloud.');return data;
 }
 const allowed=(process.env.BALCAO_MIGRATION_ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(!allowed.includes(config.bridgeUrl))throw new Error('A origem do conector deve ser autorizada em BALCAO_MIGRATION_ALLOWED_ORIGINS no servidor.');
 const response=await fetch(config.bridgeUrl+'/balcao-migration/'+action,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.token},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('O conector da VPS retornou HTTP '+response.status+'. Consulte o log privado do conector.');
 const data=await response.json();if(!data||data.ok!==true)throw new Error('Resposta inválida do conector.');return data;
}
const privateTable=(name:string)=>/session|password|verification|login_attempt|saved_cards|admin(s)?$|backup_history|payment_method/i.test(name);
export async function copyInventory(db:D1Database){const source=await exportManifest(db);const tables=source.tables.filter(t=>!privateTable(t.name)&&t.columns.length>0);const excluded=source.tables.filter(t=>!tables.includes(t)).map(t=>t.name);return {format:source.format,generatedAt:source.startedAt,tables,excluded,total:tables.reduce((n,t)=>n+t.count,0)};}
export type CopyInventory=Awaited<ReturnType<typeof copyInventory>>;
export type CopyJob={id:string;status:'preparing'|'copying'|'complete';inventory:CopyInventory;tableIndex:number;offset:number;processed:number;copied:number;schema?:string;warnings?:string[];connectionOrigin:string;};
export function publicConnection(c:CopyConfig|null){return {mode:c?.mode|| (c?'vps':'cloud'),configured:!!c,supabaseUrl:c?.supabaseUrl||'',bridgeUrl:c?.bridgeUrl||'',permission:c?.permission||'read',encryptionReady:encryptionReady()};}
