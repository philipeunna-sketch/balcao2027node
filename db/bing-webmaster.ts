import { readPrivateSetting,writePortalSettings } from "./settings";
import { aiEncryptionReady,encryptAiKey,decryptAiKey } from "../lib/ai-key-crypto";
import { validateBingXml,verifiedBingSite,bingApi,bingTraffic,type BingTrafficRow } from "../lib/bing-webmaster";
const XML="_private_bing_verification_xml",KEY="_private_bing_webmaster_key",STATE="_private_bing_webmaster_snapshot",CONTEXT="bing-webmaster:v1";
type Snapshot={verified:boolean|null;lastCheckedAt:string;lastSyncAt:string;traffic:BingTrafficRow[];submitted:Record<string,string>};
const empty=():Snapshot=>({verified:null,lastCheckedAt:"",lastSyncAt:"",traffic:[],submitted:{}});
async function snapshot():Promise<Snapshot>{try{const raw=await readPrivateSetting(STATE);const value=JSON.parse(raw);return value&&Array.isArray(value.traffic)?value:empty();}catch{return empty();}}
export async function bingXml(){const xml=await readPrivateSetting(XML);return xml?validateBingXml(xml):null;}
export async function saveBingXml(value:unknown){await writePortalSettings({[XML]:validateBingXml(value)});}
export async function removeBingXml(){await writePortalSettings({[XML]:""});}
export async function bingAdminState(){
 const [xml,encrypted,state]=await Promise.all([bingXml().catch(()=>null),readPrivateSetting(KEY),snapshot()]);
 return {xmlConfigured:!!xml,keyConfigured:!!encrypted,encryptionReady:aiEncryptionReady(),...state};
}
export async function saveBingKey(value:unknown){
 if(typeof value!=="string"||!/^[A-Za-z0-9_-]{8,256}$/.test(value.trim()))throw Error("Informe uma chave de API válida do Bing.");
 if(!aiEncryptionReady())throw Error("Proteção de credenciais indisponível.");
 await writePortalSettings({[KEY]:await encryptAiKey(value.trim(),CONTEXT),[STATE]:JSON.stringify(empty())});
}
export async function removeBingKey(){await writePortalSettings({[KEY]:"",[STATE]:JSON.stringify(empty())});}
export async function bingAction(action:"test"|"sync"|"submit",feedUrl?:string){
 const raw=await readPrivateSetting(KEY);
 if(!raw)throw Error("Cadastre a chave da API do Bing.");
 const key=await decryptAiKey(raw,CONTEXT);
 const now=new Date().toISOString(),state=await snapshot();
 const verified=verifiedBingSite(await bingApi("GetUserSites",key));
 const result={...state,verified,lastCheckedAt:now};
 // Never overwrite a newly rotated key's status with an older request.
 const stillSame=async()=>await readPrivateSetting(KEY)===raw;
 if(!verified){
  if(await stillSame())await writePortalSettings({[STATE]:JSON.stringify(result)});
  if(action!=="test")throw Error("O Bing ainda não confirmou a propriedade https://jornalbalcao.com.br/. Valide primeiro no Webmaster Tools.");
  return bingAdminState();
 }
 if(action==="sync"){result.traffic=bingTraffic(await bingApi("GetRankAndTrafficStats",key));result.lastSyncAt=now;}
 if(action==="submit"){await bingApi("SubmitFeed",key,{feedUrl});result.submitted={...state.submitted,[feedUrl!]:now};}
 if(!(await stillSame()))throw Error("A credencial foi alterada. Tente novamente.");
 await writePortalSettings({[STATE]:JSON.stringify(result)});
 return bingAdminState();
}
