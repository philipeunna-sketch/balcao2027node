import {getAdminFromRequest} from "../../../../db/admin-auth";
import {readPortalSettings} from "../../../../db/settings";
import {requestAIText} from "../../../../db/ai-text";
import {recordUserHistoryEvent,adminHistoryActor} from "../../../../db/user-history";
import {applyAdminStoreIdentity,assertStoreQuota,createAdminStoreListing,generateStoreLogo,publishAdminStoreDraft,readAdminStoreListings,requireAdminStore} from "../../../../db/admin-store-listings";
import {StoreListingAdminError,finalizeStoreDrafts,ownedStoreImageKey,plainStoreText,readStoreAdminBody,storeAiSeeds,storeDraftRequest,storeIdentityRequest,validStoreAdminId,validateStoreAdminListing} from "../../../../lib/admin-store-listings";
import {SITE_URL} from "../../../../lib/site-url";
import type {PortalCategory} from "../../../categories";

export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const sameOrigin=(request:Request)=>{const origin=request.headers.get("origin");return origin===new URL(request.url).origin||origin===SITE_URL||(SITE_URL==="https://jornalbalcao.com.br"&&origin==="https://www.jornalbalcao.com.br");};
const failure=(error:unknown)=>{
 if(error instanceof StoreListingAdminError)return json({error:error.message},error.status);
 const known:Record<string,string>={STORE_LIMIT_REACHED:"O limite de anúncios do plano foi atingido.",STORE_FEATURED_LIMIT:"Destaques disponíveis apenas no plano pago vigente e dentro da cota.",STORE_INACTIVE:"O plano da loja está inativo ou expirado.",AI_PROVIDER_NOT_CONFIGURED:"Configure o provedor e o modelo principal no Integrador de IA."};
 const message=error instanceof Error?known[error.message]:undefined;
 return json({error:message||"Não foi possível concluir a operação. Confira os dados e, se aplicável, o provedor de IA."},message?409:502);
};
const categories=async()=>{const settings=await readPortalSettings();return (Array.isArray(settings.categories)?settings.categories:[]) as PortalCategory[];};
export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);
 if(request.headers.has("origin")&&!sameOrigin(request))return json({error:"Origem não autorizada."},403);
 try{return json(await readAdminStoreListings(await requireAdminStore(validStoreAdminId(new URL(request.url).searchParams.get("storeId")))));}catch(error){return failure(error);}
}
export async function POST(request:Request){
 const admin=await getAdminFromRequest(request);if(!admin)return json({error:"Acesso não autorizado."},401);
 if(!sameOrigin(request))return json({error:"Origem não autorizada."},403);
 try{
  const body=await readStoreAdminBody(request),store=await requireAdminStore(validStoreAdminId(body.storeId));
  const audit=async(type:string,detail:string)=>{try{await recordUserHistoryEvent({userId:store.userId,type,detail:(store.isDemo?"Loja modelo (demonstrativa): ":"")+detail,actor:adminHistoryActor(admin)});return "";}
   catch{return "A alteração foi salva, mas não foi possível gravar o histórico.";}};
  if(body.action==="identity"){
   const facts=plainStoreText(body.facts,4000);
   const response=JSON.parse(await requestAIText(storeIdentityRequest(store,facts)));
   const description=plainStoreText(response?.description,1500,true);
   return json({name:store.name,description:store.isDemo&&!/demonstrativ[oa]|exemplo/i.test(description)?"Loja modelo demonstrativa. "+description:description,isDemo:store.isDemo});
  }
  if(body.action==="logo"){
   if(body.confirmed!==true)throw new StoreListingAdminError("Confirme a geração da ilustração pela IA.");
   const prompt=plainStoreText(body.prompt,1500,true);
   return json({imageUrl:await generateStoreLogo(store,prompt),illustration:true});
  }
  if(body.action==="apply-identity"){
   if(body.reviewConfirmed!==true)throw new StoreListingAdminError("Revise e confirme os dados da identidade da loja.");
   const fields:{name?:string;description?:string;logoUrl?:string}={};
   if(body.name!==undefined)fields.name=plainStoreText(body.name,120,true);
   if(body.description!==undefined)fields.description=plainStoreText(body.description,1500);
   if(body.logoUrl!==undefined){if(typeof body.logoUrl!=="string"||!ownedStoreImageKey(body.logoUrl,store,true))throw new StoreListingAdminError("Use um logotipo gerado ou enviado pelo campo de upload.");fields.logoUrl=body.logoUrl;}
   if(!Object.keys(fields).length)throw new StoreListingAdminError("Nenhuma alteração de identidade informada.");
   const updated=await applyAdminStoreIdentity(store,fields);
   return json({ok:true,store:updated,message:"Identidade da loja atualizada.",warning:await audit("store_identity_updated","Identidade da loja atualizada: "+Object.keys(fields).map(key=>key==="name"?"nome":key==="description"?"descrição":"logotipo").join(", ")+"." )});
  }
  if(body.action==="preview"){
   const input=storeAiSeeds(body,store,await categories());
   await assertStoreQuota(store,input.amount);
   const drafts=finalizeStoreDrafts(await requestAIText(storeDraftRequest(input)),input);
   return json({drafts,isDemo:store.isDemo});
  }
  if(body.action==="create"){
   await assertStoreQuota(store);
   const {listing,featured}=validateStoreAdminListing(body.listing,store,await categories(),true);
   const id=await createAdminStoreListing(store,listing,featured,"active",false);
   return json({ok:true,id,message:store.isDemo?"Exemplo demonstrativo cadastrado.":"Anúncio da loja publicado.",warning:await audit("store_listing_created","Anúncio publicado: "+listing.title)},201);
  }
  if(body.action==="create-ai"){
   if(!Array.isArray(body.listings)||!body.listings.length||body.listings.length>10)throw new StoreListingAdminError("Selecione de 1 a 10 rascunhos.");
   await assertStoreQuota(store,body.listings.length);
   const cats=await categories(),entries=body.listings.map(value=>validateStoreAdminListing(value,store,cats,false));
   const ids:string[]=[],warnings:string[]=[];
   for(const {listing} of entries){
    try{const id=await createAdminStoreListing(store,listing,false,"draft",true);ids.push(id);const warning=await audit("store_listing_draft_created","Rascunho de IA cadastrado para revisão: "+listing.title);if(warning&&!warnings.includes(warning))warnings.push(warning);}
    catch(error){if(!ids.length)throw error;warnings.push("O cadastro foi interrompido após "+ids.length+" rascunho(s); apenas os identificadores retornados foram confirmados.");break;}
   }
   return json({ok:true,ids,partial:ids.length!==entries.length,message:ids.length+" rascunho(s) salvo(s). Revise cada anúncio antes de publicar.",warning:warnings.join(" ")},ids.length===entries.length?201:207);
  }
  if(body.action==="publish"){
   if(body.reviewConfirmed!==true)throw new StoreListingAdminError("Revise e confirme as informações do anúncio antes de publicar.");
   const id=validStoreAdminId(body.listingId),{listing,featured,externalUrlProvided}=validateStoreAdminListing(body.listing,store,await categories(),true);
   await publishAdminStoreDraft(store,id,listing,featured,externalUrlProvided);
   return json({ok:true,id,message:"Rascunho revisado e publicado.",warning:await audit("store_listing_published","Rascunho revisado e publicado: "+listing.title)});
  }
  return json({error:"Operação inválida."},400);
 }catch(error){return failure(error);}
}
