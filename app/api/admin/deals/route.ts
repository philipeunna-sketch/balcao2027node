import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { bootstrapAchadinhos,createDeal, importDeals, importInitialDeals, listDeals, setDealStatus, updateDeal, listDealCategories, listDealPortalCategories, saveDealCategory, deleteDealCategory, deleteDeal } from "../../../../db/deals";
import { searchDealsWithAI } from "../../../../db/deals-search";
import {readAchadinhosPublisher} from "../../../../db/achadinhos-profile";
import { hasAiProvider,getAiProviderConnection } from "../../../../db/ai-integrator-config";
import { SITE_URL } from "../../../../lib/site-url";
import type { DealStatus } from "../../../../lib/deals";

const headers = { "Cache-Control":"no-store" };
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
export async function GET(request:Request){
  if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
  try {const [deals,key,publisher,categories,portalCategories]=await Promise.all([listDeals(),hasAiProvider(),readAchadinhosPublisher(),listDealCategories(),listDealPortalCategories()]);return json({deals,categories,portalCategories,aiConfigured:Boolean(key),aiProvider:key?(await getAiProviderConnection()).provider:null,publisher});}
  catch{ return json({error:"Não foi possível carregar as ofertas."},503); }
}
export async function POST(request:Request){
  if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
  const origin=request.headers.get("origin");
  if(origin&&origin!==new URL(request.url).origin&&origin!==SITE_URL)return json({error:"Origem não autorizada."},403);
  const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
  if(!body)return json({error:"Dados inválidos."},400);
  try{
    let message="";
    switch(body.action){
      case "setup-achadinhos": {const result=await bootstrapAchadinhos();message=result.total+" demonstrações preparadas.";break;}
      case "seed": {const added=await importInitialDeals();message=`${added} sugestões adicionadas para revisão.`;break;}
      case "search": {
        const q=typeof body.query==="string"?body.query.trim().slice(0,500):"";
        if(!q)throw new Error("Informe o que deseja buscar.");
        const count=Math.max(1,Math.min(30,Math.floor(Number(body.count)||10)));
        const domains=Array.isArray(body.domains)?body.domains.filter((x):x is string=>typeof x==="string").slice(0,9):[];
        const found=await searchDealsWithAI(q,domains,count);
        const added=await importDeals(found);message=`${found.length} ofertas encontradas; ${added} novas sugestões pendentes. Duplicatas ignoradas.`;break;}
      case "create": await createDeal(body.deal as Record<string,unknown>||{});message="Oferta cadastrada para revisão.";break;
      case "update": {if(typeof body.id!=="string")throw new Error("Oferta inválida.");await updateDeal(body.id,body.deal as Record<string,unknown>||{});message="Oferta salva e enviada para revisão.";break;}
      case "category-create": await saveDealCategory(body.name);message="Categoria cadastrada.";break;
      case "category-update": if(typeof body.id!=="string")throw new Error("Categoria inválida.");await saveDealCategory(body.name,body.id);message="Categoria atualizada.";break;
      case "category-delete": if(typeof body.id!=="string")throw new Error("Categoria inválida.");await deleteDealCategory(body.id);message="Categoria removida. As ofertas foram preservadas.";break;
      case "delete": if(typeof body.id!=="string")throw new Error("Oferta inválida.");await deleteDeal(body.id);message="Oferta removida.";break;
      case "status": {
        const ids=Array.isArray(body.ids)?body.ids.filter((x):x is string=>typeof x==="string"&&x.length<=100).slice(0,100):[];
        const status=body.status as DealStatus;
        const count=await setDealStatus(ids,status);message=`${count} oferta(s) atualizada(s).`;break;}
      default:return json({error:"Ação inválida."},400);
    }
    return json({ok:true,deals:await listDeals(),categories:await listDealCategories(),portalCategories:await listDealPortalCategories(),publisher:await readAchadinhosPublisher(),message});
  }catch(error){
    const msg=error instanceof Error?error.message:"Erro inesperado.";
    return json({error:msg==="AI_PROVIDER_NOT_CONFIGURED"||msg==="OPENAI_NOT_CONFIGURED"?"Configure o provedor e o modelo principal no Integrador de IA antes de pesquisar.":/UNIQUE constraint/i.test(msg)?"Este produto já está cadastrado.":/D1_ERROR|SQLITE|database/i.test(msg)?"Não foi possível salvar. Tente novamente.":msg},400);
  }
}
