import {parse,parseFragment,type DefaultTreeAdapterTypes as T} from "parse5";
import {normalizeTokenShopBase,publicDnsAddress} from "./ai-provider-network";
import {plainNewsText,sanitizeNewsArticleHtml} from "./news-publication";

export const NEWS_SOURCE_MAX_BYTES=2_000_000;
const MAX_REDIRECTS=3;
const BLOCKED_PATH=/(?:^|\/)(?:wp-admin|wp-login\.php|admin|api|wp-json|xmlrpc\.php|login|log-in|signin|sign-in|logout|auth|account|private|internal|preview|subscribe|assinatura|member|members)(?:\/|$)/i;
const BLOCKED_QUERY=/^(?:access[_-]?token|token|auth|authorization|api[_-]?key|key|password|pass|secret|signature|sig|session|sessionid|cookie|preview(?:_id|_nonce)?|nonce|code|x-amz-.+|x-goog-.+)$/i;
const SKIP_TAGS=new Set(["script","style","template","noscript","iframe","object","embed","svg","math","form","input","button","textarea","select","video","audio","header","footer","nav","aside"]);
const CONTENT_CLASS=/(?:^|\s)(?:entry-content|post-content|article-content|article-body|article__body|story-body|story-content|post-body|materia-conteudo|content-text)(?:\s|$)/i;
const IGNORE_CLASS=/(?:^|[\s_-])(?:advertisement|advertising|related|recommendations|comments|newsletter|share-buttons|social-share|author-bio|cookie-banner|ad-slot)(?:$|[\s_-])/i;
const DIRECT_PAYWALL=/(?:^|[-_\s])(?:paywall|subscriber[-_ ]only|subscribers[-_ ]only|restricted[-_ ]content|access[-_ ]denied|premium[-_ ]content)(?:$|[-_\s])/i;
const ACCESS_MESSAGE=/(?:conteúdo exclusivo (?:para|de) assinantes|exclusiv[oa] para assinantes|esta (?:matéria|reportagem|notícia) é exclusiv[oa]|assine para (?:continuar|ler)|faça login para continuar|subscribe to (?:continue|read)|(?:this article|content) is (?:for subscribers|subscriber.only|for members)|sign in to continue reading)/i;
const OWN_HOSTS=new Set(["balcaonews.com.br","www.balcaonews.com.br"]);

export class NewsSourceError extends Error {
  constructor(message:string,public status=400){super(message);}
}
type Fetcher=typeof fetch;
type Element=T.Element;
const invalidUrl=()=>new NewsSourceError("Informe uma URL HTTPS pública de uma matéria, sem credenciais ou acesso privado.");

export function validateNewsSourceUrl(input:unknown,base?:URL):URL {
  if(typeof input!=="string"||!input.trim()||input.length>2000||/[\x00-\x20\\]/.test(input.trim()))throw invalidUrl();
  let url:URL;
  try{url=base?new URL(input.trim(),base):new URL(input.trim());}catch{throw invalidUrl();}
  if(url.protocol!=="https:"||url.username||url.password||url.port)throw invalidUrl();
  // Shared strict hostname validation rejects literal IPs, private/local
  // suffixes, alternate IPv4 encodings and non-public names.
  try{normalizeTokenShopBase(url.origin);}catch{throw invalidUrl();}
  let path=url.pathname;
  try {for(let i=0;i<4&&/%[\da-f]{2}/i.test(path);i++)path=decodeURIComponent(path);}catch{throw invalidUrl();}
  if(BLOCKED_PATH.test(path)||/[\\\x00-\x1f%]/.test(path)||[...url.searchParams.keys()].some(key=>BLOCKED_QUERY.test(key)))throw invalidUrl();
  url.hash="";
  return url;
}
function noAccess(){return new NewsSourceError("A matéria está inacessível, restrita ou exige autorização. Não é possível importar conteúdo privado ou pago.",422);}
function limitError(){return new NewsSourceError("A página excede o tamanho máximo permitido para consulta.",413);}
async function boundedText(response:Response,maxBytes:number){
  const declared=response.headers.get("content-length");
  if(declared&&Number(declared)>maxBytes){await response.body?.cancel().catch(()=>{});throw limitError();}
  if(!response.body)throw new NewsSourceError("A página não retornou conteúdo.",422);
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let bytes=0,output="";
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      bytes+=value.byteLength;if(bytes>maxBytes)throw limitError();
      output+=decoder.decode(value,{stream:true});
    }
    return output+decoder.decode();
  } catch(error){void reader.cancel().catch(()=>{});throw error;}
}
async function resolvePublicDns(host:string,performFetch:Fetcher,signal:AbortSignal){
  try{
    const answers=await Promise.all([1,28].map(async type=>{
      const dns=new URL("https://cloudflare-dns.com/dns-query");
      dns.searchParams.set("name",host);dns.searchParams.set("type",String(type));
      const response=await performFetch(dns,{headers:{Accept:"application/dns-json"},redirect:"manual",credentials:"omit",signal});
      if(!response.ok)throw Error("DNS");
      const data=JSON.parse(await boundedText(response,65_536)) as {Status?:number;Answer?:Array<{type:number;data:string}>};
      if(data.Status!==0||!Array.isArray(data.Answer??[]))throw Error("DNS");
      return (data.Answer??[]).filter(a=>a.type===1||a.type===28).map(a=>a.data);
    }));
    if(!answers.flat().length||!answers.flat().every(address=>typeof address==="string"&&publicDnsAddress(address)))throw Error("DNS_PRIVATE");
  }catch{throw new NewsSourceError("O endereço precisa resolver apenas para IPs públicos válidos.",400);}
}
function disallowsExtraction(value:string){return /(?:^|[,;\s])(?:nosnippet|noai|max-snippet\s*:\s*0)(?:$|[,;\s])/i.test(value);}
export async function fetchPublicNewsHtml(input:unknown,options:{performFetch?:Fetcher;signal?:AbortSignal;denyHosts?:ReadonlySet<string>}={}){
  const performFetch=options.performFetch??fetch;
  const signal=options.signal??AbortSignal.timeout(15_000);
  let url=validateNewsSourceUrl(input);
  const visited=new Set<string>();
  // In deployed Cloudflare Workers global fetch blocks non-public IP
  // destinations at connection time; the DNS check adds an explicit fail-closed
  // preflight for every hostname, and redirects never bypass that check.
  // Do not use this transport in runtimes without protected outbound fetch.
  for(let attempt=0;attempt<=MAX_REDIRECTS;attempt++){
    if(options.denyHosts?.has(url.hostname))throw new NewsSourceError("Use uma fonte jornalística externa, não uma página deste painel.",400);
    if(visited.has(url.href))throw new NewsSourceError("Redirecionamento circular na URL informada.",400);
    visited.add(url.href);
    await resolvePublicDns(url.hostname,performFetch,signal);
    let response:Response;
    try{response=await performFetch(url,{method:"GET",headers:{Accept:"text/html, application/xhtml+xml"},redirect:"manual",credentials:"omit",signal});}
    catch{throw new NewsSourceError("Não foi possível consultar a página no tempo permitido.",502);}
    if([301,302,303,307,308].includes(response.status)){
      const location=response.headers.get("location");
      void response.body?.cancel().catch(()=>{});
      if(!location||attempt===MAX_REDIRECTS)throw new NewsSourceError("A página excedeu o limite de redirecionamentos.",400);
      url=validateNewsSourceUrl(location,url);
      continue;
    }
    if([401,402,403,429,451].includes(response.status)){void response.body?.cancel().catch(()=>{});throw noAccess();}
    if(!response.ok){void response.body?.cancel().catch(()=>{});throw new NewsSourceError("A página não retornou uma matéria acessível.",422);}
    if(disallowsExtraction(response.headers.get("x-robots-tag")||"")){void response.body?.cancel().catch(()=>{});throw noAccess();}
    if(!/^\s*(?:text\/html|application\/xhtml\+xml)(?:\s*;|\s*$)/i.test(response.headers.get("content-type")||"")){
      void response.body?.cancel().catch(()=>{});throw new NewsSourceError("Informe o link de uma página HTML de notícia, não um arquivo.",422);
    }
    return {url,html:await boundedText(response,NEWS_SOURCE_MAX_BYTES)};
  }
  throw new NewsSourceError("Não foi possível abrir a página.",422);
}
const attr=(el:Element,name:string)=>el.attrs.find(a=>a.name.toLowerCase()===name)?.value||"";
function elements(root:T.Node,skipHidden=false){
  const result:Element[]=[];
  const queue:Array<{node:T.Node;depth:number}>=[{node:root,depth:0}];
  let visited=0;
  while(queue.length){
    const {node,depth}=queue.pop()!;
    if(++visited>60_000||depth>120)throw new NewsSourceError("A estrutura da página é muito complexa.",422);
    if("tagName" in node){
      if(skipHidden&&isHidden(node))continue;
      result.push(node);
    }
    if("childNodes" in node)for(let i=node.childNodes.length-1;i>=0;i--)queue.push({node:node.childNodes[i],depth:depth+1});
  }
  return result;
}
function isHidden(el:Element){
  return SKIP_TAGS.has(el.tagName)||el.attrs.some(a=>a.name==="hidden")||attr(el,"aria-hidden")==="true"
    || /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attr(el,"style"))||IGNORE_CLASS.test(attr(el,"class")+" "+attr(el,"id"));
}
function cleanText(input:string){return input.replace(/\u00a0/g," ").replace(/\s+/g," ").trim();}
function textOf(root:T.Node,skipHidden=true,max=40_000){
  const queue:T.Node[]=[root];let output="",visited=0;
  while(queue.length&&output.length<max){
    const node=queue.pop()!;
    if(++visited>60_000)break;
    if("tagName" in node&&skipHidden&&isHidden(node))continue;
    if(node.nodeName==="#text"&&"value" in node)output+=node.value+" ";
    else if("childNodes" in node)for(let i=node.childNodes.length-1;i>=0;i--)queue.push(node.childNodes[i]);
  }
  return cleanText(output).slice(0,max).trim();
}
const byWords=(input:string,max:number)=>input.split(/\s+/).filter(Boolean).slice(0,max).join(" ");
const wordCount=(input:string)=>input.split(/\s+/).filter(Boolean).length;
const meta=(list:Element[],...names:string[])=>{
  for(const name of names){
    const found=list.find(el=>[attr(el,"property").toLowerCase(),attr(el,"name").toLowerCase(),attr(el,"itemprop").toLowerCase()].includes(name));
    const value=found&&cleanText(attr(found,"content"));if(value)return value;
  }
  return "";
};
function imageRef(raw:string,base:URL){
  if(!raw)return "";
  try {
    const url=new URL(raw,base);
    // Reference only. Do not fetch or rehost source images.
    return validateNewsSourceUrl(url.href).href;
  }catch{return "";}
}

export type NewsSourceMetadata={title:string;subtitle:string;content:string;summary:string;image:string;imageAlt:string;imageReferenceOnly:boolean;sourceName:string;sourceLink:string};
type ExtractedNews={metadata:NewsSourceMetadata;facts:string;owned:boolean};

export function extractPublicNewsArticle(html:string,url:URL):ExtractedNews{
  if(html.length>NEWS_SOURCE_MAX_BYTES)throw limitError();
  const doc=parse(html);
  const all=elements(doc);
  const head=all.find(el=>el.tagName==="head");
  const metas=head?elements(head).filter(el=>el.tagName==="meta"):[];
  if(metas.some(el=>/^(?:robots|googlebot|bingbot)$/i.test(attr(el,"name"))&&disallowsExtraction(attr(el,"content"))))throw noAccess();
  if(metas.some(el=>[attr(el,"property"),attr(el,"name"),attr(el,"itemprop")].some(value=>/^(?:isaccessibleforfree|article:isaccessibleforfree)$/i.test(value))&&/^(?:false|0)$/i.test(attr(el,"content"))))throw noAccess();
  // A paywalled article may advertise access rules in JSON-LD, even when its
  // HTML contains hidden content. Inspect only the access flag, never extract
  // articleBody from JSON-LD or hidden elements.
  if(all.some(el=>el.tagName==="script"&&attr(el,"type").toLowerCase().includes("ld+json")&&/"isAccessibleForFree"\s*:\s*(?:false\b|"false"|0\b|"0")/i.test(textOf(el,false,100_000))))throw noAccess();
  if(all.some(el=>DIRECT_PAYWALL.test(attr(el,"class")+" "+attr(el,"id"))||/^(?:true|1|required|restricted)$/i.test(attr(el,"data-paywall"))))throw noAccess();
  const body=all.find(el=>el.tagName==="body");
  if(!body)throw new NewsSourceError("Não foi possível identificar a matéria na página.",422);
  const visible=elements(body,true);
  const heading=visible.find(el=>el.tagName==="h1");
  const headTitle=all.find(el=>el.tagName==="title");
  const titleRaw=meta(metas,"og:title","twitter:title")||(heading?textOf(heading,true,300):"")||(headTitle?textOf(headTitle,false,300):"");
  const subtitleRaw=meta(metas,"og:description","description","twitter:description");
  const owned=OWN_HOSTS.has(url.hostname);
  const title=byWords(cleanText(titleRaw).slice(0,180),owned?40:25);
  const subtitle=byWords(cleanText(subtitleRaw).slice(0,320),owned?55:Math.max(0,25-wordCount(title)));
  const pools=visible.filter(el=>/\barticleBody\b/i.test(attr(el,"itemprop"))||CONTENT_CLASS.test(attr(el,"class")));
  const article=visible.find(el=>el.tagName==="article");
  const main=visible.find(el=>el.tagName==="main"||attr(el,"role")==="main");
  const candidates=[...pools.slice(0,12),article,main].filter((el):el is Element=>Boolean(el));
  let best="";
  for(const candidate of candidates){
    if(ACCESS_MESSAGE.test(textOf(candidate,true,20_000)))throw noAccess();
    const paragraphs=elements(candidate,true).filter(el=>el.tagName==="p").map(el=>textOf(el,true,2500)).filter(text=>text.length>=35);
    const unique=[...new Set(paragraphs)].slice(0,80);
    const content=unique.join("\n").slice(0,24_000);
    if(content.length>best.length)best=content;
  }
  if(!title||best.length<150||wordCount(best)<30)throw new NewsSourceError("Não foi possível identificar texto público suficiente na página. Use uma URL de matéria acessível.",422);
  if(ACCESS_MESSAGE.test(best))throw noAccess();
  const bestImage=meta(metas,"og:image:secure_url","og:image","twitter:image","twitter:image:src");
  const image=imageRef(bestImage,url);
  const imageAlt=image?(owned?meta(metas,"og:image:alt").slice(0,300)||title:"Imagem de referência da fonte"):"";
  const sourceName=meta(metas,"og:site_name","application-name").slice(0,120)||url.hostname.replace(/^www\./i,"");
  const imageReferenceOnly=Boolean(image&&(!owned||!OWN_HOSTS.has(new URL(image).hostname)));
  return {owned,metadata:{title,subtitle,summary:subtitle,content:"",image,imageAlt,imageReferenceOnly,sourceName,sourceLink:url.href},facts:best};
}
const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]||c));
export function noVerbatimReuse(output:string,source:string,maxRun=10){
  const tokenize=(text:string)=>text.toLocaleLowerCase("pt-BR").match(/[\p{L}\p{N}]+/gu)||[];
  const original=tokenize(source),result=tokenize(output),sequences=new Set<string>();
  for(let i=0;i+maxRun<=original.length;i++)sequences.add(original.slice(i,i+maxRun).join(" "));
  for(let i=0;i+maxRun<=result.length;i++)if(sequences.has(result.slice(i,i+maxRun).join(" ")))return false;
  return true;
}
export function finalizeNewsSourceDraft(source:ExtractedNews,input:unknown,keepTitle:boolean):NewsSourceMetadata&{wordCount:number}{
  if(!input||typeof input!=="object")throw new Error("INVALID_NEWS_DRAFT");
  const draft=input as Record<string,unknown>;
  if(typeof draft.title!=="string"||typeof draft.subtitle!=="string"||typeof draft.content!=="string")throw new Error("INVALID_NEWS_DRAFT");
  const cleanTitle=plainNewsText(draft.title).slice(0,180);
  const title=keepTitle?source.metadata.title:cleanTitle;
  if(!keepTitle&&cleanTitle.normalize("NFKC").toLocaleLowerCase("pt-BR")===source.metadata.title.normalize("NFKC").toLocaleLowerCase("pt-BR"))throw new Error("UNCHANGED_NEWS_DRAFT_TITLE");
  const subtitle=plainNewsText(draft.subtitle).slice(0,320);
  // AI cannot inject media or links. The only article links come from the
  // verified, fetched source and are appended below by the server.
  const fragment=parseFragment(draft.content.slice(0,100_000));
  const editorialTags=new Set(["p","h2","h3","strong","em","ul","ol","li"]);
  const render=(node:T.Node,depth=0):string=>{
    if(depth>100)throw new Error("INVALID_NEWS_DRAFT");
    if(node.nodeName==="#text"&&"value" in node)return escapeHtml(node.value);
    if("tagName" in node&&(SKIP_TAGS.has(node.tagName)||node.namespaceURI!=="http://www.w3.org/1999/xhtml"))return "";
    const children="childNodes" in node?node.childNodes.map(child=>render(child,depth+1)).join(""):"";
    if("tagName" in node&&editorialTags.has(node.tagName))return `<${node.tagName}>${children}</${node.tagName}>`;
    return children;
  };
  const content=sanitizeNewsArticleHtml(render(fragment));
  const plain=plainNewsText(content),words=wordCount(plain);
  if(!title||!subtitle||words<20||words>1500)throw new Error("INVALID_NEWS_DRAFT_LENGTH");
  if(!source.owned&&!noVerbatimReuse([keepTitle?"":title,subtitle,plain].join(" "),source.facts))throw new Error("VERBATIM_NEWS_DRAFT");
  const credit=`<p>Fonte: <a href="${escapeHtml(source.metadata.sourceLink)}" rel="noopener noreferrer">${escapeHtml(source.metadata.sourceName)}</a>.</p>`;
  return {...source.metadata,title,subtitle,summary:subtitle,content:content+credit,wordCount:words};
}
