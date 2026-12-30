import { NextResponse } from "next/server";
import { getCustomerBySessionToken,readCustomerCookie } from "../../../db/customer-auth";
import { getVirtualStoreById,getStoreListing } from "../../../db/stores";
import { ensureStoreMetricTables } from "../../../db/store-metrics";
import {storePurchaseLink} from "../../../lib/store-purchase";
import { SITE_URL } from "../../../lib/site-url";

export async function POST(request:Request) {
  const origin=request.headers.get("origin");
  if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return new Response(null,{status:403});
  if(!request.headers.get("content-type")?.includes("application/json"))return new Response(null,{status:400});
  if(Number(request.headers.get("content-length")||0)>4096)return new Response(null,{status:413});
  let parsed:unknown;
  try{
    if(!request.body)return new Response(null,{status:400});
    const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,text="";
    try{while(true){const {done,value}=await reader.read();if(done)break;if(value){size+=value.byteLength;if(size>4096){await reader.cancel();return new Response(null,{status:413});}text+=decoder.decode(value,{stream:true});}}text+=decoder.decode();}finally{reader.releaseLock();}
    parsed=JSON.parse(text);
  }catch{return new Response(null,{status:400});}
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return new Response(null,{status:400});
  const body=parsed as {listingId?:unknown;event?:unknown;eventId?:unknown;consent?:unknown};
  if(body.consent!==true)return new Response(null,{status:204});
  if(body.event!=="purchase_click"&&body.event!=="whatsapp_click"||typeof body.eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.eventId))return NextResponse.json({error:"Evento inválido."},{status:400});
  const key=typeof body.listingId==="string"&&body.listingId.length<=300?body.listingId:"";
  const match=key.match(/^store:([^:]+):(.+)$/);
  if(!match)return NextResponse.json({error:"Anúncio inválido."},{status:400});
  const store=await getVirtualStoreById(match[1]);
  const listing=store?await getStoreListing(store.id,match[2]):null;
  if(!store||!listing||store.isDemo)return NextResponse.json({error:"Anúncio indisponível."},{status:404});
  if(body.event==="purchase_click"&&!storePurchaseLink(store.purchaseMode,listing.externalUrl)||body.event==="whatsapp_click"&&!store.whatsapp)return NextResponse.json({error:"Contato indisponível."},{status:404});
  const customer=await getCustomerBySessionToken(readCustomerCookie(request));
  if(customer?.id===store.userId)return new Response(null,{status:204});
  const {env}=await import("cloudflare:workers");
  await ensureStoreMetricTables();
  await env.DB.prepare("INSERT OR IGNORE INTO portal_store_outbound_events (id,listing_key,event_type,occurred_at) VALUES (?,?,?,?)").bind(body.eventId,key,body.event,new Date().toISOString()).run();
  return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
}
export const dynamic="force-dynamic";
