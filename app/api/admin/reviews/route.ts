import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { listAdminReviews,moderateReview,ReviewError } from "../../../../db/reviews";
import { SITE_URL } from "../../../../lib/site-url";
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}});
const failure=(error:unknown)=>error instanceof ReviewError?json({error:error.message},error.status):json({error:"Não foi possível processar a avaliação. Tente novamente."},500);
export async function GET(request:Request){
 try{
  if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
  const q=new URL(request.url).searchParams;
  return json(await listAdminReviews({status:q.get("status")||"all",kind:q.get("kind")||undefined,q:q.get("q")||undefined,page:Number(q.get("page")||1),limit:Number(q.get("limit")||50)}));
 }catch(error){return failure(error);}
}
export async function POST(request:Request){
 try{
  const origin=request.headers.get("origin");
  if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return json({error:"Origem não autorizada."},403);
  const admin=await getAdminFromRequest(request);if(!admin)return json({error:"Acesso não autorizado."},401);
  const body=await request.json().catch(()=>null);
  if(!body||typeof body.id!=="string")return json({error:"Avaliação inválida."},400);
  return json(await moderateReview(body.id,body.status,body.reason,admin.id,body.expectedRevision));
 }catch(error){return failure(error);}
}
export const dynamic="force-dynamic";
