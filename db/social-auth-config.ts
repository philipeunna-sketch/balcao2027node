import { aiEncryptionReady, decryptAiKey, encryptAiKey } from "../lib/ai-key-crypto";
import { readPrivateSetting, writePortalSettings } from "./settings";

export type SocialProvider = "google" | "facebook";
export type SocialProviderCredentials = { enabled:boolean; clientId:string; clientSecret:string };
export type SocialAuthConfig = Record<SocialProvider, SocialProviderCredentials>;
const providers = ["google","facebook"] as const;
const setting = (provider:SocialProvider) => "_private_social_auth_"+provider;
const empty = ():SocialProviderCredentials => ({enabled:false,clientId:"",clientSecret:""});
export const socialAuthEncryptionReady = aiEncryptionReady;
export const socialCallbackUrl = (provider:SocialProvider) => "https://jornalbalcao.com.br/api/customer/social/"+provider+"/callback";
const validId=(provider:SocialProvider,value:string)=>provider==="google"?/^[A-Za-z0-9_-]{5,180}\.apps\.googleusercontent\.com$/.test(value):/^\d{5,32}$/.test(value);
const validSecret=(value:string)=>/^[A-Za-z0-9_.~+/-]{8,512}$/.test(value);
const cryptoContext=(provider:SocialProvider)=>"social-oauth:"+provider+":v1";

async function readProvider(provider:SocialProvider):Promise<SocialProviderCredentials>{
 const raw=await readPrivateSetting(setting(provider));
 if(!raw)return empty();
 if(typeof raw!=="string" || raw.length>8192)throw Error("Configuração indisponível.");
 const v=JSON.parse(await decryptAiKey(raw,cryptoContext(provider))) as SocialProviderCredentials;
 if(typeof v.enabled!=="boolean" || !validId(provider,v.clientId) || !validSecret(v.clientSecret))throw Error("Configuração indisponível.");
 return v;
}
export async function readSocialAuthConfig():Promise<SocialAuthConfig>{
 // A broken credential in one provider must not disable the other or ordinary login.
 const results=await Promise.allSettled(providers.map(readProvider));
 return Object.fromEntries(providers.map((provider,i)=>[provider,results[i].status==="fulfilled"?results[i].value:empty()])) as SocialAuthConfig;
}
export async function readSocialAuthAdminState(){
 const results=await Promise.allSettled(providers.map(readProvider));
 return {encryptionReady:aiEncryptionReady(),providers:Object.fromEntries(providers.map((provider,i)=>{
  const result=results[i];
  const config=result.status==="fulfilled"?result.value:empty();
  return [provider,{enabled:config.enabled,clientId:config.clientId,configured:Boolean(config.clientId&&config.clientSecret),unavailable:result.status==="rejected",callbackUrl:socialCallbackUrl(provider)}];
 }))};
}
export async function saveSocialAuthProvider(provider:SocialProvider,body:Record<string,unknown>){
 if(!providers.includes(provider))throw Error("Provedor inválido.");
 if(typeof body.enabled!=="boolean"||typeof body.clientId!=="string"||typeof body.clientSecret!=="string")throw Error("Preencha os dados da integração.");
 const clientId=body.clientId.trim(), supplied=body.clientSecret.trim();
 let old:SocialProviderCredentials;
 try{old=await readProvider(provider);}catch{if(!supplied)throw Error("Substitua a credencial para recuperar esta integração.");old=empty();}
 if(!validId(provider,clientId))throw Error(provider==="google"?"Informe o ID de cliente OAuth do Google.":"Informe o ID numérico do aplicativo Meta.");
 const clientSecret=supplied|| (clientId===old.clientId?old.clientSecret:"");
 if(!validSecret(clientSecret))throw Error("Informe um segredo de cliente válido. Ao trocar o ID, informe também o novo segredo.");
 if(!aiEncryptionReady())throw Error("Proteção de credenciais indisponível no servidor.");
 const config={enabled:body.enabled,clientId,clientSecret};
 await writePortalSettings({[setting(provider)]:await encryptAiKey(JSON.stringify(config),cryptoContext(provider))});
 return readSocialAuthAdminState();
}
export async function removeSocialAuthProvider(provider:SocialProvider){
 if(!providers.includes(provider))throw Error("Provedor inválido.");
 await writePortalSettings({[setting(provider)]:""});
 return readSocialAuthAdminState();
}
