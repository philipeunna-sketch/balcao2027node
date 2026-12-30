export type HealthDevice="desktop"|"mobile";
export type HealthStatus="good"|"needs-improvement"|"poor";
export type HealthIssue={id:string;title:string;displayValue:string;kind:"improvement"|"error"};
export type DeviceHealth={device:HealthDevice;measuredAt:string;score:number;lcpMs:number|null;fcpMs:number|null;speedIndexMs:number|null;ttfbMs:number|null;tbtMs:number|null;cls:number|null;errorCount:number;improvementCount:number;issues:HealthIssue[]};
export type HealthSnapshot={lastAttemptAt:string|null;desktop:DeviceHealth|null;mobile:DeviceHealth|null;errors:Partial<Record<HealthDevice,string>>};
export const emptyHealth:HealthSnapshot={lastAttemptAt:null,desktop:null,mobile:null,errors:{}};
export const healthRating=(score:number):HealthStatus=>score>=90?"good":score>=50?"needs-improvement":"poor";
const finite=(value:unknown):number|null=>typeof value==="number"&&Number.isFinite(value)&&value>=0?value:null;
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const clean=(value:unknown,max=180)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max):"";

/** Lighthouse lab timestamps and numeric metrics are reported by Google, not
 * estimated from browser timings or generated when data is unavailable. */
export function parsePageSpeed(raw:unknown,device:HealthDevice,requestedUrl:string,now=new Date()):DeviceHealth{
 const response=object(raw),lighthouse=object(response.lighthouseResult);
 if(lighthouse.runtimeError)throw new Error("O Lighthouse não conseguiu concluir o teste.");
 const requested=clean(lighthouse.requestedUrl,2048),finalUrl=clean(lighthouse.finalDisplayedUrl||lighthouse.finalUrl,2048);
 try{
  const expected=new URL(requestedUrl),actual=new URL(requested);
  if(actual.href!==expected.href)throw new Error();
  if(finalUrl){const final=new URL(finalUrl);if(final.protocol!=="https:"||final.hostname.replace(/^www\./,"")!==expected.hostname.replace(/^www\./,"")||final.pathname!==expected.pathname)throw new Error();}
 }catch{throw new Error("O Google não confirmou a página pública solicitada.");}
 const category=object(object(lighthouse.categories).performance),rawScore=finite(category.score);
 if(rawScore===null||rawScore>1)throw new Error("O Google não retornou uma pontuação válida.");
 const config=object(lighthouse.configSettings),form=clean(config.formFactor||config.emulatedFormFactor);
 if(form&&form!==device)throw new Error("O Google retornou um dispositivo diferente do solicitado.");
 const audits=object(lighthouse.audits),numeric=(id:string)=>finite(object(audits[id]).numericValue);
 const ids=new Set<string>();
 if(Array.isArray(category.auditRefs))for(const ref of category.auditRefs){const id=clean(object(ref).id);if(id)ids.add(id);}
 if(!ids.size)Object.keys(audits).forEach(id=>ids.add(id));
 let errorCount=0,improvementCount=0;
 const errors:HealthIssue[]=[],improvements:HealthIssue[]=[];
 for(const id of ids){
  const audit=object(audits[id]),mode=clean(audit.scoreDisplayMode),score=finite(audit.score);
  if(mode==="notApplicable"||mode==="manual"||mode==="informative")continue;
  const kind=mode==="error"||Boolean(audit.errorMessage)?"error":score!==null&&score<1?"improvement":null;
  if(!kind)continue;
  const issue:HealthIssue={id:clean(id,100),title:clean(audit.title)||clean(id),displayValue:clean(audit.displayValue,130),kind};
  if(kind==="error"){errorCount++;errors.push(issue);}else{improvementCount++;improvements.push(issue);}
 }
 const stamp=clean(lighthouse.fetchTime||response.analysisUTCTimestamp,80);
 const measuredAt=stamp&&Number.isFinite(Date.parse(stamp))?new Date(stamp).toISOString():now.toISOString();
 return {device,measuredAt,score:Math.round(rawScore*100),lcpMs:numeric("largest-contentful-paint"),fcpMs:numeric("first-contentful-paint"),speedIndexMs:numeric("speed-index"),ttfbMs:numeric("server-response-time"),tbtMs:numeric("total-blocking-time"),cls:numeric("cumulative-layout-shift"),errorCount,improvementCount,issues:[...errors,...improvements].slice(0,15)};
}

export function pageSpeedRequestUrl(target:string,device:HealthDevice,key:string){
 const endpoint=new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
 endpoint.searchParams.set("url",target);endpoint.searchParams.set("strategy",device);endpoint.searchParams.set("category","performance");endpoint.searchParams.set("locale","pt-BR");
 if(key)endpoint.searchParams.set("key",key);
 return endpoint.href;
}

export async function runPageSpeed(target:string,device:HealthDevice,key="",fetcher:typeof fetch=fetch):Promise<DeviceHealth>{
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),85_000);
 try{
  let response:Response;
  try{response=await fetcher(pageSpeedRequestUrl(target,device,key),{signal:controller.signal,redirect:"error",headers:{Accept:"application/json"},cache:"no-store"});}
  catch{throw new Error(controller.signal.aborted?"O Google excedeu o tempo de teste. Tente novamente.":"Não foi possível conectar ao Google PageSpeed.");}
  if(response.status===429)throw new Error(key?"Quota do Google PageSpeed esgotada. Verifique o projeto e tente mais tarde.":"Quota sem chave esgotada. Cadastre uma chave da API PageSpeed Insights.");
  if(response.status===401||response.status===403||response.status===400)throw new Error(key?"Chave recusada ou API PageSpeed não habilitada. Confira a configuração no Google Cloud.":"O Google exige uma chave válida para este teste.");
  if(!response.ok)throw new Error("Google PageSpeed indisponível (HTTP "+response.status+").");
  let raw:unknown;try{raw=await response.json();}catch{throw new Error("O Google retornou uma resposta inválida.");}
  return parsePageSpeed(raw,device,target);
 }finally{clearTimeout(timeout);}
}
