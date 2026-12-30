"use client";

export function recordVideoClick(id:string,event:"play"|"open-video"|"custom-contact",field?:string){
 if(!id||id.length>160)return;
 try{
  const preference=JSON.parse(localStorage.getItem("balcao-cookie-consent-v1")||"null");
  if(preference?.analytics!==true)return;
  void fetch("/api/videos/click",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,event,eventId:crypto.randomUUID(),...(field?{field}:{}),consent:true}),credentials:"same-origin",keepalive:true}).catch(()=>undefined);
 }catch{/* Do not interrupt the video or contact action when measurement fails. */}
}
