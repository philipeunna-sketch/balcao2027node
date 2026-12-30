import {resolvePublicStoreDetail} from "../../../../../db/public-store-detail";
import {legacyListingIdFromSegment} from "../../../../../lib/listing-url";
import {SITE_URL} from "../../../../../lib/site-url";
export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{slug:string;listingId:string}>}){
 const {slug,listingId}=await params;
 const result=await resolvePublicStoreDetail(slug,listingId,true)||await resolvePublicStoreDetail(slug,legacyListingIdFromSegment(listingId),true);
 if(!result)return new Response("Anúncio não encontrado.",{status:404});
 return Response.redirect(new URL(result.path,SITE_URL),301);
}
export const HEAD=GET;
