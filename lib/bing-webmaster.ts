export const BING_SITE="https://jornalbalcao.com.br/";
export const BING_XML_URL=BING_SITE+"BingSiteAuth.xml";
export const BING_SITEMAPS=[BING_SITE+"sitemap.xml",BING_SITE+"news-sitemap.xml"] as const;
export function validateBingXml(input:unknown):string{
 if(typeof input!=="string"||input.length>8192)throw Error("Envie o arquivo BingSiteAuth.xml original (até 8 KB).");
 const original=input.replace(/^\uFEFF/,"");
 if(!/^\s*(?:<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']UTF-8["'])?\s*\?>\s*)?<users>\s*<user>\s*[A-Za-z0-9_-]{8,128}\s*<\/user>\s*<\/users>\s*$/i.test(original))throw Error("O XML não corresponde ao arquivo de verificação do Bing. Baixe-o novamente no Webmaster Tools.");
 return original;
}
function listOf(value:unknown):Record<string,unknown>[]{
 const v=value as {d?:unknown}|null;
 if(!v||!Array.isArray(v.d)||v.d.length>10000)throw Error("Resposta inválida do Bing.");
 return v.d.filter((row):row is Record<string,unknown>=>!!row&&typeof row==="object"&&!Array.isArray(row));
}
export function verifiedBingSite(raw:unknown){
 return listOf(raw).some(row=>{try{const url=new URL(String(row.Url));return row.IsVerified===true&&url.href===BING_SITE;}catch{return false;}});
}
function dateOf(v:unknown){
 if(typeof v!=="string")return "";
 const match=v.match(/^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/);
 const time=match?Number(match[1]):Date.parse(v);
 return Number.isFinite(time)&&time>=0&&time<=Date.now()+86400000?new Date(time).toISOString().slice(0,10):"";
}
export type BingTrafficRow={date:string;clicks:number;impressions:number};
export function bingTraffic(raw:unknown){
 const rows=new Map<string,BingTrafficRow>();
 for(const row of listOf(raw)){
  const date=dateOf(row.Date),clicks=Number(row.Clicks),impressions=Number(row.Impressions);
  if(!date||!Number.isSafeInteger(clicks)||clicks<0||!Number.isSafeInteger(impressions)||impressions<0||row.Clicks===null||row.Impressions===null)throw Error("O Bing retornou métricas inválidas.");
  rows.set(date,{date,clicks,impressions});
 }
 return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-30);
}
export async function bingApi(method:"GetUserSites"|"GetRankAndTrafficStats"|"SubmitFeed",key:string,options:{feedUrl?:string}={},request:typeof fetch=fetch){
 if(!/^[A-Za-z0-9_-]{8,256}$/.test(key))throw Error("Chave do Bing inválida.");
 const url=new URL("https://ssl.bing.com/webmaster/api.svc/json/"+method);
 url.searchParams.set("apikey",key);
 if(method==="GetRankAndTrafficStats")url.searchParams.set("siteUrl",BING_SITE);
 let init:RequestInit={headers:{Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)};
 if(method==="SubmitFeed"){
  if(!BING_SITEMAPS.includes(options.feedUrl as typeof BING_SITEMAPS[number]))throw Error("Sitemap inválido.");
  init={...init,method:"POST",headers:{...init.headers,"Content-Type":"application/json"},body:JSON.stringify({siteUrl:BING_SITE,feedUrl:options.feedUrl})};
 }
 try{
  const response=await request(url,init);
  if(!response.ok)throw Error("Bing");
  const result=await response.json();
  if(!result||typeof result!=="object"||!("d" in result))throw Error("Bing");
  if(method==="SubmitFeed"&&result.d!==null)throw Error("Bing");
  return result;
 }catch{throw Error("O Bing não confirmou a solicitação. Verifique a chave, a propriedade e as permissões no Webmaster Tools.");}
}
