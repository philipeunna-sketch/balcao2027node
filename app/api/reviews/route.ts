import { NextResponse } from "next/server";
import { getCustomerBySessionToken,readCustomerCookie } from "../../../db/customer-auth";
import { getPublicReviews,submitReview,validateReviewKind,ReviewError } from "../../../db/reviews";
import { ReviewMediaError } from "../../../lib/review-media";
import { SITE_URL } from "../../../lib/site-url";
const headers={"Cache-Control":"no-store"};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
const failure=(error:unknown)=>error instanceof ReviewError?json({error:error.message},error.status):error instanceof ReviewMediaError?json({error:error.message},400):json({error:"Não foi possível processar a avaliação. Tente novamente."},500);
export async function GET(request:Request){
 try{
  const q=new URL(request.url).searchParams,kind=validateReviewKind(q.get("kind")),targetId=q.get("targetId")||"";
  const customer=await getCustomerBySessionToken(readCustomerCookie(request));
  return json(await getPublicReviews(kind,targetId,customer));
 }catch(error){return failure(error);}
}
const MAX_FORM_BYTES=26*1024*1024;
async function boundedForm(request:Request){
 const length=Number(request.headers.get("content-length")||0);
 if(length>MAX_FORM_BYTES)throw new ReviewError("Arquivos muito grandes.",413);
 if(!request.body)throw new ReviewError("Formulário vazio.");
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(value){total+=value.byteLength;if(total>MAX_FORM_BYTES){await reader.cancel();throw new ReviewError("Arquivos muito grandes.",413);}chunks.push(value);}}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 try{return await new Response(bytes,{headers:{"Content-Type":request.headers.get("content-type")||""}}).formData();}
 catch{throw new ReviewError("Formulário inválido.");}
}
export async function POST(request:Request){
 try{
  const origin=request.headers.get("origin");
  if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return json({error:"Origem não autorizada."},403);
  const customer=await getCustomerBySessionToken(readCustomerCookie(request));
  if(!customer)return json({error:"Entre na sua conta para avaliar."},401);
  if(!request.headers.get("content-type")?.includes("multipart/form-data"))return json({error:"Envie os dados em formulário."},400);
  const form=await boundedForm(request),files=form.getAll("files");
  if(files.some(file=>typeof file==="string"))return json({error:"Arquivo inválido."},400);
  return json(await submitReview({kind:validateReviewKind(form.get("kind")),targetId:String(form.get("targetId")||""),rating:form.get("rating"),comment:form.get("comment"),files:files as File[],resubmit:form.get("resubmit")==="true"},customer),201);
 }catch(error){return failure(error);}
}
export const dynamic="force-dynamic";
