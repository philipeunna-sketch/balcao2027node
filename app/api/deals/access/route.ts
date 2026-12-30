import { recordDealAccess } from "../../../../db/deals";
import { SITE_URL } from "../../../../lib/site-url";
export async function POST(request:Request){
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin&&origin!==SITE_URL)return Response.json({error:"Origem não autorizada."},{status:403});
 const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
 const payload=await request.json().catch(()=>null) as Record<string,unknown>|null;
 if(!payload||payload.consent!==true)return new Response(null,{status:204});
 if(typeof payload.id!=="string"||!/^[a-z0-9-]{1,100}$/i.test(payload.id)||typeof payload.eventId!=="string"||!uuid.test(payload.eventId)||typeof payload.sessionId!=="string"||!uuid.test(payload.sessionId)||(payload.event!=="view"&&payload.event!=="click"))return Response.json({error:"Evento inválido."},{status:400});
 try{await recordDealAccess(payload.id,payload.eventId,payload.sessionId,payload.event);return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});}
 catch{return Response.json({error:"Não foi possível registrar o acesso."},{status:503});}
}
