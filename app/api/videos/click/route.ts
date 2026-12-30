import {normalizeVideoClickEvent,recordVideoClick} from "../../../../db/video-metrics";
import {SITE_URL} from "../../../../lib/site-url";
export async function POST(request:Request){
 const origin=request.headers.get("origin");
 if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return new Response(null,{status:403});
 if(!request.headers.get("content-type")?.includes("application/json"))return new Response(null,{status:400});
 if(Number(request.headers.get("content-length")||0)>4096)return new Response(null,{status:413});
 let body:unknown;
 try{
  // Bound even chunked input; tracking payload contains only small IDs and event type.
  if(!request.body)return new Response(null,{status:400});
  const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,text="";
  try{while(true){const {done,value}=await reader.read();if(done)break;if(value){size+=value.byteLength;if(size>4096){await reader.cancel();return new Response(null,{status:413});}text+=decoder.decode(value,{stream:true});}}text+=decoder.decode();}finally{reader.releaseLock();}
  body=JSON.parse(text);
 }catch{return new Response(null,{status:400});}
 if(!body||typeof body!=="object"||(body as {consent?:unknown}).consent!==true)return new Response(null,{status:204});
 const event=normalizeVideoClickEvent(body);if(!event)return new Response(null,{status:400});
 try{await recordVideoClick(event);return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});}catch{return new Response(null,{status:503});}
}
