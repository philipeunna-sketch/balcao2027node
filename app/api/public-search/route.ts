import {searchPublicGlobal,globalSearchPreview} from "../../../db/public-global-search";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
// This endpoint never consults an administrative session, even if the browser
// sends a cookie required by its hosting provider.
export async function GET(request:Request){
 const term=(new URL(request.url).searchParams.get("search")||"").trim().slice(0,120);
 if(term.length<2)return Response.json({data:[],total:0},{headers});
 try{
  const result=await searchPublicGlobal(term,{limit:5,offset:0});
  const data=result.data.map(globalSearchPreview);
  return Response.json({data,total:result.total,listingTotal:result.listingTotal,dealTotal:result.dealTotal,demoTotal:result.demoTotal},{headers});
 }catch{return Response.json({error:"Busca temporariamente indisponível."},{status:503,headers});}
}
