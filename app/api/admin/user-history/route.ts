import { NextResponse } from "next/server";
import { getAdminFromRequest,getAdminFromRequestReadOnly } from "../../../../db/admin-auth";
import { adminHistoryActor,cleanHistoryText,listUserHistory,recordUserHistoryEvent,validHistoryUserId,validHistoryRequestId } from "../../../../db/user-history";
import { SITE_URL } from "../../../../lib/site-url";

const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const MAX_BODY=32768;
async function boundedJson(request:Request):Promise<unknown>{
 if(!request.body||!request.headers.get("content-type")?.includes("application/json"))throw new Error("INVALID_BODY");
 if(Number(request.headers.get("content-length")||0)>MAX_BODY)throw new Error("BODY_TOO_LARGE");
 const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,text="";
 try{while(true){const {done,value}=await reader.read();if(done)break;if(value){size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw new Error("BODY_TOO_LARGE");}text+=decoder.decode(value,{stream:true});}}text+=decoder.decode();return JSON.parse(text);}finally{reader.releaseLock();}
}

export async function GET(request:Request){
 if(!await getAdminFromRequestReadOnly(request))return reply({error:"Não autorizado."},401);
 const query=new URL(request.url).searchParams,userId=validHistoryUserId(query.get("userId"));
 if(!userId)return reply({error:"Informe o identificador do anunciante."},400);
 try{return reply(await listUserHistory(userId,Number(query.get("page")||1),Number(query.get("limit")||25)));}
 catch(error){if(error instanceof Error&&error.message==="USER_NOT_FOUND")return reply({error:"Anunciante não encontrado."},404);return reply({error:"Não foi possível consultar o histórico."},503);}
}

export async function POST(request:Request){
 const origin=request.headers.get("origin");if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return reply({error:"Origem não autorizada."},403);
 const admin=await getAdminFromRequest(request);if(!admin)return reply({error:"Não autorizado."},401);
 let body:unknown;
 try{body=await boundedJson(request);}catch(error){return error instanceof Error&&error.message==="BODY_TOO_LARGE"?reply({error:"Conteúdo muito grande."},413):reply({error:"Dados inválidos."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return reply({error:"Dados inválidos."},400);
 const data=body as {userId?:unknown;note?:unknown;requestId?:unknown};const userId=validHistoryUserId(data.userId);
 if(data.requestId!==undefined&&!validHistoryRequestId(data.requestId))return reply({error:"Identificador de solicitação inválido."},400);
 if(!userId||typeof data.note!=="string"||data.note.length>4000)return reply({error:"Informe o anunciante e uma anotação de até 4.000 caracteres."},400);
 const detail=cleanHistoryText(data.note);if(!detail)return reply({error:"Escreva uma anotação."},400);
 try{const event=await recordUserHistoryEvent({userId,type:"note",detail,actor:adminHistoryActor(admin),requestId:typeof data.requestId==="string"?data.requestId:undefined});return reply({event},201);}
 catch(error){if(error instanceof Error&&error.message==="USER_NOT_FOUND")return reply({error:"Anunciante não encontrado."},404);if(error instanceof Error&&error.message==="HISTORY_REQUEST_CONFLICT")return reply({error:"Identificador de solicitação já utilizado."},409);return reply({error:"Não foi possível salvar a anotação."},503);}
}
export const dynamic="force-dynamic";
