import {listHomeShopOffers} from "../../../db/home-shop-offers";
import {listHomeDeals} from "../../../db/deals";
import {readAchadinhosPublisher} from "../../../db/achadinhos-profile";
import {dealDestination,dealPartnerKey} from "../../../lib/deals";
export const dynamic="force-dynamic";
export async function GET(){
 try{
  const [deals,publisher,shops]=await Promise.all([listHomeDeals(),readAchadinhosPublisher(),listHomeShopOffers().catch(()=>[])]);
  const offers=deals.map(d=>({id:d.id,title:d.title,merchant:d.merchant,imageUrl:d.imageUrl,...dealDestination(d),isDemo:Boolean(d.isDemo),partnerKey:dealPartnerKey(d),highlightUntil:d.highlightUntil,countdownEnabled:d.countdownEnabled!==false,publishMode:d.publishMode||"direct"}));
  return Response.json({offers:[...offers,...shops],publisher:publisher?{name:publisher.name,slug:publisher.slug}:null,showcaseEndsAt:offers.map(d=>d.highlightUntil||"").sort().at(-1)||null},{headers:{"Cache-Control":"public,max-age=0,s-maxage=20,stale-while-revalidate=20"}});
 }catch{return Response.json({error:"Ofertas temporariamente indisponíveis."},{status:503,headers:{"Cache-Control":"no-store"}});}
}
