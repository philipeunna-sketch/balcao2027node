export type SearchPreview={id:string;slug?:string;url?:string;title:string;price:number;priceLabel:string;image:string;images?:string[];createdAt?:string;
 kind?:"listing"|"deal"|"demo";storeListing?:boolean;dealId?:string;merchant?:string;external?:boolean;affiliate?:boolean};
export async function fetchSearchPreview(term:string,signal:AbortSignal,request:typeof fetch=fetch):Promise<{data:SearchPreview[]}>{
 const normalized=term.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
 const url="/api/public-search?search="+encodeURIComponent(normalized);
 for(let attempt=0;attempt<2;attempt++){
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  try{
   const response=await request(url,{signal,credentials:"same-origin",cache:"no-store"});
   if(!response.ok)throw new Error("Busca indisponível");
   const payload=await response.json();
   if(!Array.isArray(payload.data))throw new Error("Resposta inválida");
   return {data:payload.data.slice(0,5)};
  }catch(error){
   if(signal.aborted||attempt===1)throw error;
   await new Promise(resolve=>setTimeout(resolve,300));
  }
 }
 throw new Error("Busca indisponível");
}
