"use client";

// Aggregate real clicks/views only after the visitor has explicitly selected
// analytics. No affiliate visit is initiated by this function. The identifier
// is limited to a browser tab session and never tied to an account.
export function recordDealAccess(id:string,event:"view"|"click"="click") {
 if(!id||id.length>120)return;
 try{
  const pref=JSON.parse(localStorage.getItem("balcao-cookie-consent-v1")||"null");
  if(pref?.analytics!==true)return;
  let sessionId=sessionStorage.getItem("balcao-deal-session-v1");
  if(!sessionId){sessionId=crypto.randomUUID();sessionStorage.setItem("balcao-deal-session-v1",sessionId);}
  const eventId=crypto.randomUUID();
  void fetch("/api/deals/access",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,eventId,sessionId,event,consent:true}),keepalive:true,credentials:"same-origin"}).catch(()=>undefined);
 }catch{/* A tracking failure must not block the offer. */}
}
