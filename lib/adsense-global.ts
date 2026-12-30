import {parseFragment} from "parse5";

import {validAdSenseUnit,type AdSenseUnit} from "./adsense-unit";
export {validAdSenseUnit,finalAdSenseUnit,legacyAdSenseUnit,type AdSenseUnit} from "./adsense-unit";
type HtmlNode={nodeName:string;tagName?:string;value?:string;attrs?:Array<{name:string;value:string}>;childNodes?:HtmlNode[]};
const allowedLoader="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";
const invalid=()=>new Error("Cole o código oficial de uma única unidade responsiva de anúncios gráficos do Google AdSense, com identificador da conta e da unidade.");
function attrs(node:HtmlNode){return Object.fromEntries((node.attrs||[]).map(a=>[a.name,a.value]));}
function meaningful(nodes:HtmlNode[]=[]){return nodes.filter(n=>n.nodeName!=="#comment"&&(n.nodeName!=="#text"||Boolean(n.value?.trim())));}
export function parseGlobalAdSenseCode(code:unknown):AdSenseUnit{
 if(typeof code!=="string"||!code.trim()||code.length>20000||/[\u0000]/.test(code))throw invalid();
 let malformed=false;
 const fragment=parseFragment(code,{onParseError:()=>{malformed=true;}}) as unknown as HtmlNode;
 if(malformed)throw invalid();
 const nodes=meaningful(fragment.childNodes);
 const ins=nodes.filter(n=>n.tagName==="ins");
 if(ins.length!==1||nodes.some(n=>n.tagName!=="ins"&&n.tagName!=="script"))throw invalid();
 const a=attrs(ins[0]);
 if(a.class!=="adsbygoogle"||Object.keys(a).some(key=>!["class","style","data-ad-client","data-ad-slot","data-ad-format","data-full-width-responsive"].includes(key))||meaningful(ins[0].childNodes).length||a.style&&!/^display\s*:\s*block\s*;?\s*$/i.test(a.style))throw invalid();
 if(a["data-full-width-responsive"]!==undefined&&!["true","false"].includes(a["data-full-width-responsive"]))throw invalid();
 const unit=validAdSenseUnit({client:a["data-ad-client"],slot:a["data-ad-slot"],format:a["data-ad-format"]||"auto",responsive:a["data-full-width-responsive"]!=="false"});
 if(!unit)throw invalid();
 let loaderCount=0,pushCount=0;
 for(const script of nodes.filter(n=>n.tagName==="script")){
  const sa=attrs(script), text=(script.childNodes||[]).map(n=>n.value||"").join("").trim();
  if(sa.src){
   if(++loaderCount>1||Object.keys(sa).some(k=>!["src","async","crossorigin"].includes(k))||text||sa.crossorigin&&sa.crossorigin!=="anonymous")throw invalid();
   let url:URL;try{url=new URL(sa.src);}catch{throw invalid();}
   if(url.origin+url.pathname!==allowedLoader||url.username||url.password||url.hash||url.searchParams.get("client")!==unit.client||[...url.searchParams].length!==1)throw invalid();
  }else{
   if(++pushCount>1||Object.keys(sa).length||!/^\(\s*adsbygoogle\s*=\s*window\.adsbygoogle\s*\|\|\s*\[\s*\]\s*\)\s*\.\s*push\s*\(\s*\{\s*\}\s*\)\s*;?$/.test(text))throw invalid();
  }
 }
 return unit;
}
export function globalAdSenseSettings(settings:Record<string,unknown>):AdSenseUnit|null{
 // Existing site-wide identifiers are honored without changing or deleting stored data.
 if(settings.adsense_enabled===false)return null;
 return validAdSenseUnit(settings.adsense_global_unit)||validAdSenseUnit({client:settings.adsense_client_id,slot:settings.adsense_slot_id,format:"auto",responsive:true});
}
export function configuredAdSenseSettings(settings:Record<string,unknown>):AdSenseUnit|null{
 return globalAdSenseSettings({...settings,adsense_enabled:true});
}
export function globalAdSenseCode(unit:AdSenseUnit){
 return '<script async src="'+allowedLoader+'?client='+unit.client+'" crossorigin="anonymous"></script>\n<ins class="adsbygoogle" style="display:block" data-ad-client="'+unit.client+'" data-ad-slot="'+unit.slot+'" data-ad-format="'+unit.format+'" data-full-width-responsive="'+unit.responsive+'"></ins>\n<script>(adsbygoogle = window.adsbygoogle || []).push({});</script>';
}
