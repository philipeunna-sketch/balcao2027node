"use client";

export const listingClickConsentKey="balcao-cookie-consent-v1";
export function isListingDetailHref(href:unknown):href is string{
 return typeof href==="string"&&(/^\/anuncio\/[^/?#]+(?:[?#].*)?$/.test(href)||/^\/shop\/[^/?#]+\/[^/?#]+(?:[?#].*)?$/.test(href));
}
export function recordListingClick(listingId:string,href:string){
 if(!listingId||listingId.length>240||!isListingDetailHref(href))return;
 try{
  const preference=JSON.parse(localStorage.getItem(listingClickConsentKey)||"null");
  if(preference?.analytics!==true)return;
  void fetch("/api/listing-click",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId,eventId:crypto.randomUUID(),consent:true}),credentials:"same-origin",keepalive:true}).catch(()=>undefined);
 }catch{/* Analytics must never block ordinary navigation. */}
}
