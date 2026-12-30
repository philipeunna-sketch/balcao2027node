import {getHomeListings,getPublicListing,getPublicListingSourceKey} from "../../../db/public-listings";
import {listPublicDeals} from "../../../db/deals";
import {fromApi} from "../../listing-presentation";
import {compactHomeCard} from "../../../lib/home-presentation";
import type {Deal} from "../../../lib/deals";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
function publicPromotion(deal:Deal):Deal{
 const {id,title,merchant,sourceUrl,affiliateUrl,imageUrl,priceCents,priceNote,foundAt,status,createdAt,updatedAt,publishedAt,isDemo,slug,publishMode,countdownEnabled,highlightUntil}=deal;
 return {id,title,merchant,sourceUrl,affiliateUrl,imageUrl,priceCents,priceNote,source:"",foundAt,status,createdAt,updatedAt,publishedAt,isDemo,slug,publishMode,countdownEnabled,highlightUntil};
}
export async function GET(request:Request){
 const slug=new URL(request.url).searchParams.get("slug")||"";
 if(!/^[a-z0-9-]{1,180}$/.test(slug))return Response.json({error:"Anúncio inválido."},{status:400,headers});
 try{
  const key=await getPublicListingSourceKey(slug);
  const item=key?.startsWith("listing:")?await getPublicListing(key.slice("listing:".length)):null;
  if(!item||item.slug!==slug||item.status!=="active")return Response.json({error:"Anúncio não encontrado."},{status:404,headers});
  const [catalogue,promotions]=await Promise.all([
   getHomeListings({regularLimit:28,storeLimit:4}),
   listPublicDeals({placement:"detail",portalCategory:item.category,limit:6,affiliateOnly:true}).then(result=>result.deals).catch(()=>[]),
  ]);
  const related=catalogue.filter(entry=>entry.id!==item.id&&entry.category===item.category&&entry.status==="active").slice(0,12).map(entry=>compactHomeCard(fromApi(entry)));
  return Response.json({related,promotions:promotions.map(publicPromotion)},{headers});
 }catch{return Response.json({error:"Não foi possível carregar sugestões."},{status:503,headers});}
}
