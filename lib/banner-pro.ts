export const PLACEMENTS = [
  {code:"HOME_TOP",label:"Home topo — Desktop",device:"desktop",group:"Home — Desktop"},
  {code:"HOME_MEIO",label:"Home meio — Desktop",device:"desktop",group:"Home — Desktop"},
  {code:"HOME_ANUNCIOS",label:"Banner anúncios — Desktop",device:"desktop",group:"Home — Desktop"},
  {code:"HOME_RODAPE",label:"Home rodapé — Desktop",device:"desktop",group:"Home — Desktop"},
  {code:"HOME_MOBILE_TOP",label:"Home topo — Celular",device:"mobile",group:"Home — Celular"},
  {code:"HOME_MOBILE_MEIO",label:"Home Celular Meio (histórico)",device:"mobile",group:"Home — Celular"},
  {code:"HOME_MOBILE_ANUNCIOS",label:"Banner anúncios — Celular",device:"mobile",group:"Home — Celular"},
  {code:"HOME_MOBILE_RODAPE",label:"Home rodapé — Celular",device:"mobile",group:"Home — Celular"},
  ...["TOPO","MEIO","RODAPE"].flatMap(position => ["desktop","mobile"].map(device => ({code:`CATEGORIA_${position}_${device.toUpperCase()}`,label:`Categorias ${position.toLowerCase()} — ${device === "mobile" ? "Celular" : "Desktop"}`,device,group:"Categorias"}))),
  ...["TOPO","COMENTARIOS"].flatMap(position => ["desktop","mobile"].map(device => ({code:`NOTICIA_${position}_${device.toUpperCase()}`,label:`Matérias ${position==="TOPO"?"topo":"antes dos comentários"} — ${device==="mobile"?"Celular":"Desktop"}`,device,group:"Matérias"}))),
  ...["TOPO","LATERAL","RECOMENDADOS","RODAPE"].flatMap(position => ["desktop","mobile"].map(device => ({code:`DETALHE_${position}_${device.toUpperCase()}`,label:`Detalhe ${position==="LATERAL"?"meio":position==="RECOMENDADOS"?"após anúncios semelhantes":position.toLowerCase()} — ${device === "mobile" ? "Celular" : "Desktop"}`,device,group:"Detalhe do anúncio"}))),
] as const;
export const SELECTABLE_PLACEMENTS = PLACEMENTS.filter(p=>p.code!=="HOME_MOBILE_MEIO");
export type Device = "desktop" | "mobile";
export type BannerType = "image" | "script" | "adsense";
export type CampaignFields = {
 userId?:number|null;billingUserId?:number|null;
 fallbackImage?:{url:string;width:number;height:number;href:string};
 administrativeImpressions?:number|null;administrativeClicks?:number|null;administrativeReason?:string;
 pi?:string;campaignName?:string;theme?:string;agency?:string;advertiser?:string;
 contractedImpressions?:number|null;contractValue?:number|null;contractedCpm?:number|null;
 mobileImageUrl?:string;mobileWidth?:number;mobileHeight?:number;
};
export type BannerInput = CampaignFields & {
  name:string;description:string;type:BannerType;placements:string[];imageUrl:string;targetUrl:string;
  width:number;height:number;scriptCode:string;allowedOrigins:string[];adsenseClient:string;adsenseSlot:string;
  customCss:string;startAt:string;endAt:string;status:"active"|"paused";
};
export type ProBanner = BannerInput & {id:string;createdAt:string;updatedAt:string;impressions:number;clicks:number;sessions:number;pageviews?:number|null;ownerName?:string};
export const STATUS_LABELS:Record<string,string>={active:"Ativo",scheduled:"Agendado",paused:"Pausado",expired:"Encerrado"};
export function bannerStatus(b:Pick<BannerInput,"status"|"startAt"|"endAt">, now=Date.now()) {
  if(b.status === "paused") return "paused";
  if(b.endAt && Date.parse(b.endAt)<=now) return "expired";
  if(Date.parse(b.startAt)>now) return "scheduled";
  return "active";
}
export function validPlacement(code:string,device?:string){return PLACEMENTS.some(p=>p.code===code&&(!device||p.device===device));}
export function ctr(impressions:number, clicks:number){return impressions>0?100*clicks/impressions:0;}
export function toUtcDate(value:string){
  if(!value) return "";
  // The administrative scheduling fields explicitly use Brasília time.
  const date=new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)?`${value}:00-03:00`:value);
  if(!Number.isFinite(date.getTime())) throw new Error("Data de veiculação inválida.");
  return date.toISOString();
}
export function localDate(value:string){return value?new Date(Date.parse(value)-3*3600000).toISOString().slice(0,16):"";}
const cssProperties = new Set(["width","max-width","height","max-height","margin","margin-top","margin-right","margin-bottom","margin-left","padding","padding-top","padding-right","padding-bottom","padding-left","border","border-width","border-color","border-style","border-radius","object-fit","text-align"]);
export function scopedStyle(css:string):Record<string,string>{
  const result:Record<string,string>={};
  for(const declaration of css.split(";")) {
    if(!declaration.trim())continue;
    const match=declaration.trim().match(/^([a-z-]+)\s*:\s*([a-zA-Z0-9#.%(),\s-]+)$/);
    if(!match||!cssProperties.has(match[1])||/url|expression|var\(|!important/i.test(match[2])) throw new Error("CSS inválido. Use somente propriedades de tamanho, margens, bordas e alinhamento.");
    result[match[1].replace(/-([a-z])/g,(_,x:string)=>x.toUpperCase())]=match[2].trim();
  }
  return result;
}
export function httpsUrl(value:string){try {const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}}
export function parseAdSense(code:string){return {client:code.match(/(?:data-ad-client\s*=\s*["']|client=)(ca-pub-\d{16})/)?.[1]||"",slot:code.match(/data-ad-slot\s*=\s*["'](\d{5,30})/)?.[1]||""};}
export function normalizeBannerCode(value:string){
  let code=value.trim();
  // Spreadsheet exports wrap the entire cell and double every literal quote.
  if(/^"\s*</.test(code)&&/>\s*"$/.test(code)&&code.includes('""')){
    code=code.slice(1,-1).replaceAll('""','"').trim();
  }
  // Some Space tags already append their loader in a window load callback.
  const loader="https://cdn.00px.net/static/space.didnfhd.min.js";
  if(/\.src\s*=\s*["']https:\/\/cdn\.00px\.net\/static\/space\.didnfhd\.min\.js["']/.test(code)
     && /\.appendChild\(/.test(code)&&/\.createElement\(\s*["']script["']\s*\)/.test(code)){
    code=code.replace(/<script\b[^>]*\bsrc\s*=\s*(["'])([^"']+)\1[^>]*>\s*<\/script\s*>/gi,
      (tag,quote,src)=>src===loader?"":tag).trimEnd();
  }
  return code;
}

function detectedOrigins(code:string){
  const origins=new Set<string>();
  for(const match of code.matchAll(/(?:https:)?\/\/[a-z0-9.-]+(?::[0-9]+)?(?=[/?#\s"'\x60<>)]|$)/gi)){
    if(match[0].startsWith("//")&&/[a-z0-9:]/i.test(code[(match.index??0)-1]||" "))continue;
    const value=match[0].startsWith("//")?"https:"+match[0]:match[0];
    if(httpsUrl(value))origins.add(new URL(value).origin);
  }
  return [...origins];
}

// Space's loader fetches the creative decision from a second, fixed origin.
export function bannerScriptOrigins(code:string, configured:string[]=[]){
  const origins=new Set(configured.length?configured:detectedOrigins(code));
  if(origins.has("https://cdn.00px.net") && code.includes("https://cdn.00px.net/static/space.didnfhd.min.js")){
    origins.add("https://00px.net");
  }
  return [...origins];
}

export function validateBanner(raw:Record<string,unknown>):BannerInput {
  const str=(key:string,max=2000)=>String(raw[key]??"").trim().slice(0,max);
  const type=str("type") as BannerType;
  const placements=Array.isArray(raw.placements)?[...new Set(raw.placements.map(String))]:[];
  const startAt=toUtcDate(str("startAt")),endAt=toUtcDate(str("endAt"));
  const name=str("name",120),imageUrl=str("imageUrl"),targetUrl=str("targetUrl"),scriptCode=normalizeBannerCode(String(raw.scriptCode??""));
  const width=Number(raw.width),height=Number(raw.height);
  const customCss=str("customCss",3000);scopedStyle(customCss);
  if(!name||!startAt)throw new Error("Informe nome e data inicial.");
  if(!["image","script","adsense"].includes(type))throw new Error("Tipo inválido.");
  if(!placements.length||placements.some(p=>!SELECTABLE_PLACEMENTS.some(slot=>slot.code===p)))throw new Error("Selecione ao menos um local válido.");
  if(endAt&&endAt<=startAt)throw new Error("A data final deve ser posterior à inicial.");
  if(!["active","paused"].includes(str("status")))throw new Error("Status inválido.");
  if(type==="image"&&(!/^\/api\/media\/banner-pro-[a-f0-9-]+\.(jpg|png|webp|avif|gif)$/.test(imageUrl)||(targetUrl&&!httpsUrl(targetUrl))||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>20000||height>20000))throw new Error("Envie uma imagem válida e informe um destino HTTPS.");
  let allowedOrigins=Array.isArray(raw.allowedOrigins)?[...new Set(raw.allowedOrigins.map(v=>String(v).trim()).filter(Boolean))]:[];
  if(type==="script"){
    if(!scriptCode)throw new Error("Cole o código do banner.");
    if(scriptCode.length>120000)throw new Error("O código excede o limite de 120.000 caracteres.");
    allowedOrigins=bannerScriptOrigins(scriptCode,allowedOrigins);
    allowedOrigins=[...new Set(allowedOrigins.map(origin=>{
      if(!httpsUrl(origin))throw new Error("Informe um domínio HTTPS válido.");
      const url=new URL(origin);
      if(url.pathname!=="/"||url.search||url.hash||!/^[a-z0-9.-]+$/i.test(url.hostname))throw new Error("Informe o domínio HTTPS sem caminho.");
      return url.origin;
    }))];
    if(allowedOrigins.length>10)throw new Error("Cada banner aceita até 10 domínios.");
    if(/javascript\s*:|<\s*base\b|<\s*meta\b|<\s*(?:object|embed)\b|\beval\s*\(|new\s+Function\s*\(/i.test(scriptCode))throw new Error("O código contém recursos não permitidos.");
    for(const match of scriptCode.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)){
      const resource=match[1].startsWith("//")?"https:"+match[1]:match[1];
      if(!httpsUrl(resource)||!allowedOrigins.includes(new URL(resource).origin))throw new Error("Todas as URLs do script devem pertencer às origens autorizadas.");
    }
  }
  const imported=parseAdSense(scriptCode),adsenseClient=str("adsenseClient")||imported.client,adsenseSlot=str("adsenseSlot")||imported.slot;
  if(type==="adsense"&&(!/^ca-pub-\d{16}$/.test(adsenseClient)||!/^\d{5,30}$/.test(adsenseSlot)))throw new Error("Informe os identificadores válidos da conta e unidade AdSense.");
  const optionalNumber=(key:string,integer=false)=>{const v=raw[key];if(v==null||v==="")return null;const n=Number(v);if(!Number.isFinite(n)||n<0||n>1e12||(integer&&!Number.isSafeInteger(n)))throw new Error("Valor inválido para "+key);return n;};
  const mobileImageUrl=str("mobileImageUrl"),mobileWidth=Number(raw.mobileWidth||0),mobileHeight=Number(raw.mobileHeight||0);
  if(mobileImageUrl&&(!/^\/api\/media\/banner-pro-[a-f0-9-]+\.(jpg|png|webp|avif|gif)$/.test(mobileImageUrl)||!Number.isInteger(mobileWidth)||!Number.isInteger(mobileHeight)||mobileWidth<1||mobileHeight<1||mobileWidth>20000||mobileHeight>20000))throw new Error("Envie uma imagem mobile válida.");
  if((raw.administrativeImpressions!=null)!==(raw.administrativeClicks!=null))throw new Error("Informe entrega e cliques juntos para o ajuste.");
  if((raw.administrativeImpressions!=null||raw.administrativeClicks!=null)&&!str("administrativeReason",1000))throw new Error("Informe a origem/justificativa do ajuste administrativo.");
  let fallbackImage:BannerInput["fallbackImage"];
  if(type==="script" && raw.fallbackImage!=null){
    const file=raw.fallbackImage as Record<string,unknown>;
    const url=String(file.url||""),width=Number(file.width),height=Number(file.height),href=String(file.href??"").trim();
    if(!/^\/api\/media\/banner-pro-[a-f0-9-]+\.(jpg|png|webp|avif|gif)$/.test(url) ||
       ![width,height].every(v=>Number.isInteger(v)&&v>0&&v<=20000) || (href&&!httpsUrl(href))){
      throw new Error("Confira a imagem de reserva da campanha e o link HTTPS.");
    }
    fallbackImage={url,width,height,href};
  }
  return {fallbackImage,administrativeImpressions:optionalNumber("administrativeImpressions",true),administrativeClicks:optionalNumber("administrativeClicks",true),administrativeReason:str("administrativeReason",1000),pi:str("pi",80),campaignName:str("campaignName",200),theme:str("theme",500),agency:str("agency",200),advertiser:str("advertiser",200),contractedImpressions:optionalNumber("contractedImpressions",true),contractValue:optionalNumber("contractValue"),contractedCpm:optionalNumber("contractedCpm"),mobileImageUrl,mobileWidth,mobileHeight,name,description:str("description",1000),type,placements,imageUrl:type==="image"?imageUrl:"",targetUrl:type==="image"?targetUrl:"",width:type==="image"?width:1100,height:type==="image"?height:250,scriptCode:type==="script"?scriptCode:"",allowedOrigins:type==="script"?allowedOrigins:[],adsenseClient:type==="adsense"?adsenseClient:"",adsenseSlot:type==="adsense"?adsenseSlot:"",customCss,startAt,endAt,status:str("status") as "active"|"paused"};
}
// Recognize the standard Space queue only. Custom tags keep their saved behavior.
export function standardSpacePlacement(b:Pick<BannerInput,"scriptCode"|"allowedOrigins">){
  if(!["https://00px.net","https://cdn.00px.net"].every(host=>b.allowedOrigins.includes(host)))return null;
  const code=b.scriptCode.trim();
  const tags=code.match(/^<script(?:\s+type=["']text\/javascript["'])?\s*>([\s\S]*?)<\/script>\s*<script\s+src=["']https:\/\/cdn\.00px\.net\/static\/space\.didnfhd\.min\.js["'](?:\s+type=["']text\/javascript["'])?\s*>\s*<\/script>$/i);
  if(!tags)return null;
  const setup=tags[1].replace(/^\s*\/\*[\s\S]*?\*\//,"").replace(/\s+/g,"");
  const queue=setup.match(/^varspace=space\|\|\{\};space\.runs=space\.runs\|\|\[\];space\.runs\.push\(function\(\)\{space\.ad\((['"])([A-Za-z0-9+/=]{4,256})\1\)\.setSize\((\d+),(\d+)\)\.setMacro\((['"])\5\)\.fire\(\);?\}\);?$/);
  if(!queue)return null;
  const width=Number(queue[3]),height=Number(queue[4]);
  if(![width,height].every(n=>n>=1&&n<=20000))return null;
  return {token:queue[2],width,height};
}

export function scriptDocument(b:Pick<BannerInput,"scriptCode"|"allowedOrigins">){
 const code=normalizeBannerCode(b.scriptCode);
 const hosts=bannerScriptOrigins(code,b.allowedOrigins).filter(origin=>{
   try{return httpsUrl(origin)&&new URL(origin).origin===origin&&/^[a-z0-9.-]+$/i.test(new URL(origin).hostname);}catch{return false;}
 }).join(" ");
 const sources=hosts||"'none'";
 const policy=`default-src 'none'; script-src 'unsafe-inline' ${hosts}; img-src data: ${hosts}; style-src 'unsafe-inline' ${hosts}; connect-src ${sources}; frame-src ${sources}; font-src ${sources}; media-src ${sources}; form-action 'none'; base-uri ${sources}`;
 const markup=code.startsWith("<")?code:`<script>${code.replace(/<\/script/gi,"<\\/script")}\n</script>`;
 // Record only the failing origin. Provider URLs may include campaign tokens.
 const diagnostics=`<script>
 function reportAdResource(reason,address){
   try{
     const url=new URL(address,document.baseURI);
     const origin=url.origin;
     if(reason==="Falha ao carregar script" && ((origin==="https://00px.net" && url.pathname.startsWith("/target/")) ||
       (origin==="https://cdn.00px.net" && url.pathname==="/static/space.didnfhd.min.js"))){
       window.parent.postMessage({type:"jornal-balcao-banner-failed"},"*");
     }
     document.documentElement.dataset.bannerError=reason+" "+origin;
     console.warn("Publicidade:",reason,origin);
   }catch{}
 }
 window.addEventListener("error",function(event){
   const target=event.target;
   if(target&&target.tagName==="SCRIPT"&&target.src)reportAdResource("Falha ao carregar script",target.src);
 },true);
 document.addEventListener("securitypolicyviolation",function(event){
   reportAdResource("Bloqueado por "+event.effectiveDirective,event.blockedURI);
 });
 </script>`;
 const resize=`<script>(function(){function size(){var h=Math.ceil(document.body.getBoundingClientRect().height);if(h>0)parent.postMessage({type:"balcao-banner-resize",height:h},"*");}window.addEventListener("load",size);if(window.ResizeObserver)new ResizeObserver(size).observe(document.body);size();})();</script>`;
 return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;max-width:100%;overflow:hidden;text-align:center}img,iframe{max-width:100%}img{height:auto}</style>${diagnostics}</head><body>${markup}${resize}</body></html>`;
}

export function campaignIndicators(b:CampaignFields,impressions:number,clicks:number){
 const goal=b.contractedImpressions??null,value=b.contractValue??null;
 return {contractedImpressions:goal,impressions,clicks,deliveryPercent:goal&&goal>0?100*impressions/goal:null,ctr:impressions>0?100*clicks/impressions:null,contractValue:value,contractedCpm:b.contractedCpm??null,effectiveCpm:value!==null&&impressions>0?value/impressions*1000:null};
}
export function isAutomatedBannerTraffic(userAgent:string){return /bot\b|crawler|spider|headless|preview|facebookexternalhit|meta-externalagent|slurp|wget|curl|python-requests/i.test(userAgent);}
export function bannerImageForDevice(b:BannerInput,device:Device){return device==='mobile'&&b.mobileImageUrl?{url:b.mobileImageUrl,width:b.mobileWidth||b.width,height:b.mobileHeight||b.height}:{url:b.imageUrl,width:b.width,height:b.height};}
