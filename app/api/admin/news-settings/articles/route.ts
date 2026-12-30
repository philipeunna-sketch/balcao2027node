import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { readPortalSettings } from "../../../../../db/settings";
import { createManualNewsArticle, deleteNewsArticle, listNewsArticles } from "../../../../../db/news-articles";
import { categoriesFromSettings, editableNewsFields } from "../../../../../lib/news-article-input";
import type { WordPressNewsPost } from "../../../../../lib/wordpress-news";

const headers={"Cache-Control":"no-store"};

export async function GET(request:Request){
 if(!(await getAdminFromRequest(request)))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
 return NextResponse.json({posts:await listNewsArticles(),categories:categoriesFromSettings(await readPortalSettings())},{headers});
}

export async function POST(request:Request){
  const origin=request.headers.get("origin");
  if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
 if(!(await getAdminFromRequest(request)))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
 const body=await request.json().catch(()=>({})) as {post?:Partial<WordPressNewsPost>};
 let fields;
 try{fields=editableNewsFields(body.post||{},categoriesFromSettings(await readPortalSettings()));}
 catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Matéria inválida."},{status:400});}
 try{
  const post=await createManualNewsArticle(fields);
  return NextResponse.json({ok:true,post,posts:await listNewsArticles()},{status:201,headers});
 }catch(error){
  if(error instanceof Error&&error.message==="SOURCE_ALREADY_REGISTERED")return NextResponse.json({error:"Já existe uma matéria cadastrada ou excluída com esse endereço de origem."},{status:409});
  return NextResponse.json({error:"Não foi possível criar a matéria."},{status:500});
 }
}

export async function DELETE(request:Request){
  const origin=request.headers.get("origin");
  if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
 if(!(await getAdminFromRequest(request)))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
 const id=Number(new URL(request.url).searchParams.get("id")||0);
 if(!Number.isSafeInteger(id)||!id)return NextResponse.json({error:"Matéria inválida."},{status:400});
 if(!await deleteNewsArticle(id))return NextResponse.json({error:"Matéria não encontrada."},{status:404});
 return NextResponse.json({ok:true,posts:await listNewsArticles()},{headers});
}
