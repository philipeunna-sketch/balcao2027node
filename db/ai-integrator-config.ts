import { readPortalSettings, writePortalSettings } from "./settings";
import { aiEncryptionReady, decryptAiKey, encryptAiKey, isEncryptedAiKey } from "../lib/ai-key-crypto";
import { AiConfigError, assertPublicProviderDns, normalizeTokenShopBase } from "../lib/ai-provider-network";

export type AiProviderId = "openai" | "gemini" | "tokenshop";
export type AiProviderConnection = {provider:AiProviderId;apiKey:string;model:string;baseUrl:string};
export const aiProviderIds: AiProviderId[] = ["openai","gemini","tokenshop"];
const defaults = {openai:{baseUrl:"https://api.openai.com/v1",model:"gpt-5.2"},gemini:{baseUrl:"https://generativelanguage.googleapis.com/v1beta",model:""},tokenshop:{baseUrl:"",model:""}};
const metaKey=(provider:AiProviderId)=>"_private_ai_integrator_"+provider;
const keyName=(provider:AiProviderId)=>provider==="openai"?"openai_api_key":"_private_ai_integrator_key_"+provider;
const testsKey=(provider:AiProviderId)=>"_private_ai_integrator_tests_"+provider;
const primaryKey="_private_ai_integrator_primary";
type TestRecord={model:string;fingerprint:string;testedAt:string};
type Meta={baseUrl:string;model:string;allowedModels:string[]};
type Options={apiKey?:unknown;baseUrl?:unknown;model?:unknown;allowedModels?:unknown;clearKey?:unknown};
type Settings=Record<string,unknown>;
type Primary={provider:AiProviderId;model:string};
export function aiProviderId(value: unknown): AiProviderId {
  if (!aiProviderIds.includes(value as AiProviderId)) throw new AiConfigError("Selecione um provedor válido.");
  return value as AiProviderId;
}
function modelId(value:unknown, optional=false) {
  if (optional && (value===undefined||value==="")) return "";
  if (typeof value!=="string"||!/[a-zA-Z0-9]/.test(value)||!/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,179}$/.test(value)||value.includes("..")||value.includes("//")) throw new AiConfigError("Informe um identificador de modelo válido.");
  return value;
}
function modelList(value:unknown,model:string) {
  if (value===undefined) return model?[model]:[];
  if(!Array.isArray(value)||value.length>100) throw new AiConfigError("Selecione até 100 modelos.");
  const models=[...new Set(value.map(v=>modelId(v)))];
  if(model&&!models.includes(model)) throw new AiConfigError("O modelo padrão deve estar entre os modelos permitidos.");
  return models;
}
function rawKey(settings:Settings, provider:AiProviderId):string {
  const value=Object.hasOwn(settings,keyName(provider))?settings[keyName(provider)]:(provider==="gemini"?settings.gemini_api_key:"");
  return typeof value==="string"?value:"";
}
function metadata(settings:Settings,provider:AiProviderId):Meta {
  const saved=settings[metaKey(provider)] as Partial<Meta>|undefined;
  const model=typeof saved?.model==="string"?modelId(saved.model,true):defaults[provider].model;
  const baseUrl=provider==="tokenshop"&&saved?.baseUrl?normalizeTokenShopBase(saved.baseUrl):defaults[provider].baseUrl;
  return {baseUrl,model,allowedModels:modelList(saved?.allowedModels,model)};
}
async function actualKey(raw:string,provider:AiProviderId) {
  if(!raw) return "";
  if(isEncryptedAiKey(raw)) return decryptAiKey(raw,provider);
  // Existing credentials only, read-only until an explicit authorized save.
  if(provider==="tokenshop") throw new AiConfigError("Salve a chave TokenShop com criptografia.");
  return raw;
}
function inputKey(value:unknown) {
  if(value===undefined||value==="") return "";
  if(typeof value!=="string"||value.length>4096||!value.trim()||/[^\x21-\x7e]/.test(value.trim())||isEncryptedAiKey(value)) throw new AiConfigError("Informe uma chave API válida.");
  return value.trim();
}
function explicitPrimary(settings:Settings):Primary|null {
  const raw=settings[primaryKey] as Partial<Primary>|undefined;
  if(!raw||!aiProviderIds.includes(raw.provider as AiProviderId)||!raw.model) return null;
  return {provider:raw.provider as AiProviderId,model:modelId(raw.model)};
}
async function fingerprint(provider:AiProviderId, meta:Meta, raw:string,model:string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([provider,meta.baseUrl,model,raw])))),b=>b.toString(16).padStart(2,"0")).join("");
}
async function validTests(settings:Settings,provider:AiProviderId,meta:Meta,raw:string) {
  if(!raw||!isEncryptedAiKey(raw))return [];
  const records=Array.isArray(settings[testsKey(provider)])?settings[testsKey(provider)] as TestRecord[]:[];
  const valid=await Promise.all(records.slice(0,100).map(async r=>r&&meta.allowedModels.includes(r.model)&&typeof r.testedAt==="string"&&r.fingerprint===await fingerprint(provider,meta,raw,r.model)?r:null));
  return valid.filter((r):r is TestRecord=>Boolean(r));
}
export async function getAiIntegratorState() {
  const settings=await readPortalSettings();
  const primary=explicitPrimary(settings);
  const providers=await Promise.all(aiProviderIds.map(async id=>{
    const meta=metadata(settings,id),raw=rawKey(settings,id),tested=await validTests(settings,id,meta,raw);
    return {id,...meta,configured:Boolean(raw),keyHint:raw?"••••••••":"",legacy:Boolean(raw&&!isEncryptedAiKey(raw)),testedAt:tested.find(r=>r.model===meta.model)?.testedAt??null,testedModels:tested.map(({model,testedAt})=>({model,testedAt})),nativeImageSupport:id==="openai"};
  }));
  const primaryProvider=providers.find(p=>p.id===(primary?.provider??"openai"));
  const primaryReady=Boolean(primaryProvider?.configured&&(primary?primaryProvider.testedModels.some(t=>t.model===primary.model):true)&&(!primary||aiEncryptionReady()));
  return {primary:primary?.provider??"openai",primaryModel:primary?.model??defaults.openai.model,explicitPrimary:Boolean(primary),primaryReady,encryptionReady:aiEncryptionReady(),providers,chatEnabled:settings.ai_chat_enabled!==false,chatPrompt:typeof settings.ai_chat_prompt==="string"?settings.ai_chat_prompt:""};
}
export async function getAiProviderConnection(provider?:AiProviderId):Promise<AiProviderConnection> {
  const settings=await readPortalSettings();
  const primary=explicitPrimary(settings);
  const id=provider??primary?.provider??"openai";
  const meta=metadata(settings,id),raw=rawKey(settings,id);
  const model=provider?meta.model:primary?.model??defaults.openai.model;
  if(!raw||!model||!meta.baseUrl)throw new Error("AI_PROVIDER_NOT_CONFIGURED");
  if(!provider&&primary&&!(await validTests(settings,id,meta,raw)).some(r=>r.model===model))throw new Error("AI_PROVIDER_NOT_CONFIGURED");
  return {provider:id,model,baseUrl:meta.baseUrl,apiKey:await actualKey(raw,id)};
}
export async function hasAiProvider(provider?:AiProviderId) {
  try {return Boolean((await getAiProviderConnection(provider)).apiKey);}catch{return false;}
}
function validateMeta(provider:AiProviderId,current:Meta,options:Options,forModels=false):Meta {
  const model=options.model===undefined?current.model:modelId(options.model,forModels);
  const baseUrl=provider==="tokenshop"?normalizeTokenShopBase(options.baseUrl===undefined?current.baseUrl:options.baseUrl):defaults[provider].baseUrl;
  const allowedModels=options.allowedModels===undefined?(current.allowedModels.includes(model)||!model?current.allowedModels:[...current.allowedModels,model]):modelList(options.allowedModels,model);
  return {baseUrl,model,allowedModels};
}
function mustEncrypt(){
  if(!aiEncryptionReady())throw new AiConfigError("Configure AI_INTEGRATOR_ENCRYPTION_KEY no servidor para salvar as chaves com segurança.");
}
export async function saveAiProvider(provider:AiProviderId,options:Options) {
  mustEncrypt();
  const settings=await readPortalSettings(), current=metadata(settings,provider), previous=rawKey(settings,provider);
  const meta=validateMeta(provider,current,options,options.clearKey===true);
  const supplied=inputKey(options.apiKey);
  if(options.clearKey===true&&supplied)throw new AiConfigError("Escolha salvar a chave ou removê-la.");
  if(provider==="tokenshop"&&previous&&meta.baseUrl!==current.baseUrl&&!supplied&&options.clearKey!==true)throw new AiConfigError("Ao alterar a URL TokenShop, informe uma nova chave para esse endereço.");
  if(options.clearKey!==true&&!supplied&&!previous)throw new AiConfigError("Informe a chave API.");
  if(provider==="tokenshop"&&options.clearKey!==true)await assertPublicProviderDns(meta.baseUrl);
  let stored="";
  if(options.clearKey!==true){
    stored=supplied?await encryptAiKey(supplied,provider):isEncryptedAiKey(previous)?previous:await encryptAiKey(previous,provider);
    // A corrupt or unreadable ciphertext cannot be saved as a healthy connection.
    const plaintext=await actualKey(stored,provider);
    if(plaintext.length>=8&&[meta.model,meta.baseUrl,...meta.allowedModels].some(v=>v.includes(plaintext)))throw new AiConfigError("Não inclua a chave API nos campos de endereço ou modelo.");
  }
  const values:Settings={[metaKey(provider)]:meta,[keyName(provider)]:stored};
  // Migrate historical OpenAI key on the first authorized provider save, atomically.
  const oldOpenAi=rawKey(settings,"openai");
  if(provider!=="openai"&&oldOpenAi&&!isEncryptedAiKey(oldOpenAi))values.openai_api_key=await encryptAiKey(oldOpenAi,"openai");
  await writePortalSettings(values);
  return getAiIntegratorState();
}
export async function connectionForAiAction(provider:AiProviderId,options:Options,forModels=false) {
  const settings=await readPortalSettings(), current=metadata(settings,provider),raw=rawKey(settings,provider);
  const meta=validateMeta(provider,current,options,forModels);
  const supplied=inputKey(options.apiKey);
  if(provider==="tokenshop"&&meta.baseUrl!==current.baseUrl&&!supplied)throw new AiConfigError("Informe uma chave para a nova URL TokenShop.");
  const apiKey=supplied||await actualKey(raw,provider);
  if(!apiKey)throw new AiConfigError("Informe a chave API.");
  if(!forModels&&!meta.model)throw new AiConfigError("Selecione o modelo a testar.");
  if(apiKey.length>=8&&[meta.model,meta.baseUrl].some(v=>v.includes(apiKey)))throw new AiConfigError("Não inclua a chave API nos campos de endereço ou modelo.");
  const connection:AiProviderConnection={provider,apiKey,model:meta.model,baseUrl:meta.baseUrl};
  const saved=Boolean(raw&&isEncryptedAiKey(raw)&&current.baseUrl===meta.baseUrl&&current.allowedModels.includes(meta.model)&&(!supplied||supplied===await actualKey(raw,provider)));
  return {connection,saved,fingerprint:saved?await fingerprint(provider,current,raw,meta.model):null};
}
export async function recordAiProviderTest(provider:AiProviderId,model:string,expectedFingerprint:string|null) {
  if(!expectedFingerprint)return false;
  const settings=await readPortalSettings(),meta=metadata(settings,provider),raw=rawKey(settings,provider);
  if(!meta.allowedModels.includes(model)||!raw||expectedFingerprint!==await fingerprint(provider,meta,raw,model))return false;
  const records=await validTests(settings,provider,meta,raw);
  const testedAt=new Date().toISOString();
  await writePortalSettings({[testsKey(provider)]:[...records.filter(r=>r.model!==model),{model,fingerprint:expectedFingerprint,testedAt}].slice(-100)});
  return true;
}
export async function selectAiPrimary(provider:AiProviderId,modelInput:unknown) {
  const settings=await readPortalSettings(),meta=metadata(settings,provider),raw=rawKey(settings,provider);
  const model=modelId(modelInput===undefined?meta.model:modelInput);
  if(!(await validTests(settings,provider,meta,raw)).some(r=>r.model===model))throw new AiConfigError("Salve e teste este modelo com a chave atual antes de definir como principal.");
  await actualKey(raw,provider);
  await writePortalSettings({[primaryKey]:{provider,model},[metaKey(provider)]:{...meta,model}});
  return getAiIntegratorState();
}
export async function saveAiChatSettings(enabled:unknown,prompt:unknown) {
  if(typeof enabled!=="boolean"||typeof prompt!=="string"||prompt.length>4000)throw new AiConfigError("Configuração de chat inválida.");
  await writePortalSettings({ai_chat_enabled:enabled,ai_chat_prompt:prompt.trim()});
  return getAiIntegratorState();
}

export async function fetchAiProvider(connection:AiProviderConnection,path:string,init:RequestInit={}) {
  const base=connection.provider==="tokenshop"?normalizeTokenShopBase(connection.baseUrl):defaults[connection.provider].baseUrl;
  if(!/^\/[A-Za-z0-9._~:@/-]+(?:\?[A-Za-z0-9._~%=&+-]+)?$/.test(path)||path.includes("..")||path.includes("//"))throw new AiConfigError("Operação de integração inválida.");
  if(connection.provider==="tokenshop")await assertPublicProviderDns(base);
  const headers=new Headers(init.headers);
  headers.delete("authorization");headers.delete("x-goog-api-key");headers.delete("host");headers.delete("cookie");
  if(connection.provider==="gemini")headers.set("x-goog-api-key",connection.apiKey);else headers.set("Authorization","Bearer "+connection.apiKey);
  headers.set("Accept","application/json");
  let result:Response;
  try {result=await fetch(base+path,{...init,headers,redirect:"error",signal:init.signal?AbortSignal.any([init.signal,AbortSignal.timeout(100000)]):AbortSignal.timeout(30000)});}
  catch {throw new AiConfigError("Não foi possível conectar ao provedor de IA. Verifique o endereço e a conexão.");}
  if(!result.ok){await result.body?.cancel().catch(()=>{});throw new AiConfigError("O provedor de IA recusou a operação (HTTP "+result.status+"). Verifique a chave, o modelo e a quota.");}
  return result;
}
export async function listAiProviderModels(connection:AiProviderConnection) {
  const entries:Array<{id:string;name:string}>=[];
  let pageToken="";
  const seenTokens=new Set<string>();
  for(let page=0;page<5;page++){
    const path=connection.provider==="gemini"?"/models?pageSize=100"+(pageToken?"&pageToken="+encodeURIComponent(pageToken):""):"/models";
    const response=await fetchAiProvider(connection,path);
    const payload=await response.json().catch(()=>null) as {data?:Array<{id:string}>;models?:Array<{name:string;displayName?:string;supportedGenerationMethods?:string[]}>;nextPageToken?:string}|null;
    if(connection.provider==="gemini"){
      if(Array.isArray(payload?.models))for(const m of payload.models)if(typeof m?.name==="string"&&m.supportedGenerationMethods?.includes("generateContent"))entries.push({id:m.name.replace(/^models\//,""),name:typeof m.displayName==="string"?m.displayName:m.name});
      const next=payload?.nextPageToken;
      if(typeof next!=="string"||!/^[A-Za-z0-9._~+/-]{1,500}={0,2}$/.test(next)||seenTokens.has(next)||entries.length>=500)break;
      seenTokens.add(next);pageToken=next;
    }else{
      if(Array.isArray(payload?.data))for(const m of payload.data)if(typeof m?.id==="string")entries.push({id:m.id,name:m.id});
      break;
    }
  }
  const valid=entries.filter(m=>{try{return modelId(m.id)===m.id&&!m.id.includes(connection.apiKey)&&!m.name.includes(connection.apiKey);}catch{return false;}});
  if(!valid.length)throw new AiConfigError("O provedor não retornou modelos utilizáveis.");
  return [...new Map(valid.map(m=>[m.id,{id:m.id,name:m.name.slice(0,180)}])).values()].slice(0,500).sort((a,b)=>a.id.localeCompare(b.id));
}
