import { normalizeListingClickEvent,recordListingCardClick } from "../../../db/listing-click-metrics";
import { SITE_URL } from "../../../lib/site-url";

function validOrigin(request:Request){
 const origin=request.headers.get("origin");if(!origin)return false;
 if(origin===new URL(request.url).origin||origin===SITE_URL)return true;
 try{const actual=new URL(origin),canonical=new URL(SITE_URL);return actual.origin===origin&&actual.protocol==="https:"&&canonical.protocol==="https:"&&actual.port===canonical.port&&actual.hostname.replace(/^www\./,"")===canonical.hostname.replace(/^www\./,"");}catch{return false;}
}
export async function POST(request:Request){
 if(!validOrigin(request))return new Response(null,{status:403});
 if(!request.headers.get("content-type")?.includes("application/json"))return new Response(null,{status:400});
 if(Number(request.headers.get("content-length")||0)>4096)return new Response(null,{status:413});
 let body:unknown;
 try{
  if(!request.body)return new Response(null,{status:400});
  const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,text="";
  try{while(true){const {done,value}=await reader.read();if(done)break;if(value){size+=value.byteLength;if(size>4096){await reader.cancel();return new Response(null,{status:413});}text+=decoder.decode(value,{stream:true});}}text+=decoder.decode();}finally{reader.releaseLock();}
  body=JSON.parse(text);
 }catch{return new Response(null,{status:400});}
 if(!body||typeof body!=="object"||(body as {consent?:unknown}).consent!==true)return new Response(null,{status:204});
 const event=normalizeListingClickEvent(body);if(!event)return new Response(null,{status:400});
 try{const accepted=await recordListingCardClick(event);return new Response(null,{status:accepted?204:404,headers:{"Cache-Control":"no-store"}});}catch{return new Response(null,{status:503});}
}
export const dynamic="force-dynamic";
