import {emptyHealth,type HealthSnapshot,type HealthDevice,runPageSpeed} from "../lib/portal-health";
import {aiEncryptionReady,encryptAiKey,decryptAiKey} from "../lib/ai-key-crypto";
import {readPrivateSetting,writePortalSettings,ensureSettingsTable} from "./settings";
import {SITE_URL} from "../lib/site-url";

const keySetting="_private_pagespeed_api_key",snapshotSetting="_private_pagespeed_snapshot",lockSetting="_private_pagespeed_lock";
const provider="google-pagespeed-v5";
const target=new URL("/",SITE_URL).href;
const envKey=()=>process.env.GOOGLE_PAGESPEED_API_KEY?.trim()||"";
export const pageSpeedTarget=target;

export async function pageSpeedHealthState(){
 const [stored,snapshot]=await Promise.all([readPrivateSetting(keySetting),readPrivateSetting(snapshotSetting)]);
 const current=snapshot as unknown as HealthSnapshot;
 const results=current&&typeof current==="object"&&"errors" in current?current:emptyHealth;
 return {target,configured:!!(envKey()||typeof stored==="string"&&stored.startsWith("enc:ai:v1:")),environmentKey:!!envKey(),canSaveKey:aiEncryptionReady(),snapshot:results};
}
export async function savePageSpeedKey(value:unknown){
 const key=typeof value==="string"?value.trim():"";
 if(!/^[A-Za-z0-9_-]{20,160}$/.test(key))throw new Error("Informe uma chave válida da API PageSpeed Insights.");
 if(!aiEncryptionReady())throw new Error("A proteção de credenciais precisa estar habilitada no servidor.");
 await writePortalSettings({[keySetting]:await encryptAiKey(key,provider)});
}
async function secret(){
 if(envKey())return envKey();
 const stored=await readPrivateSetting(keySetting);
 if(!stored)return "";
 if(typeof stored!=="string"||!stored.startsWith("enc:ai:v1:"))throw new Error("A chave armazenada não está protegida. Cadastre-a novamente.");
 try{return await decryptAiKey(stored,provider);}catch{throw new Error("Não foi possível ler a chave protegida. Cadastre-a novamente.");}
}
async function acquireTestLock(){
 const {env}=await import("cloudflare:workers");await ensureSettingsTable();
 const now=new Date().toISOString(),cutoff=new Date(Date.now()-120_000).toISOString(),id=crypto.randomUUID();
 const result=await env.DB.prepare("INSERT INTO portal_settings(setting_key,setting_value,updated_at) VALUES(?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at WHERE portal_settings.updated_at<?").bind(lockSetting,JSON.stringify(id),now,cutoff).run();
 return result.meta.changes?id:null;
}
async function releaseTestLock(id:string){
 const {env}=await import("cloudflare:workers");
 // Retain the timestamp for a short cooldown, preventing repeated quota burn.
 const cooldown=new Date(Date.now()-105_000).toISOString();
 await env.DB.prepare("UPDATE portal_settings SET updated_at=? WHERE setting_key=? AND setting_value=?").bind(cooldown,lockSetting,JSON.stringify(id)).run();
}
export class HealthBusy extends Error{}
export async function testPageSpeedHealth(){
 const id=await acquireTestLock();
 if(!id)throw new HealthBusy("Já existe um teste em execução ou recém-concluído. Aguarde alguns segundos.");
 try{
  const {snapshot}=await pageSpeedHealthState(),key=await secret(),lastAttemptAt=new Date().toISOString();
  const next:HealthSnapshot={...snapshot,lastAttemptAt,errors:{}};
  const devices:HealthDevice[]=["desktop","mobile"];
  const results=await Promise.allSettled(devices.map(device=>runPageSpeed(target,device,key)));
  results.forEach((result,i)=>{const device=devices[i];if(result.status==="fulfilled")next[device]=result.value;else next.errors[device]=result.reason instanceof Error?result.reason.message:"Não foi possível concluir o teste.";});
  await writePortalSettings({[snapshotSetting]:next});
  return await pageSpeedHealthState();
 }finally{await releaseTestLock(id).catch(()=>undefined);}
}
