import {NextResponse} from "next/server";
import {resolvePublicStoreDetail} from "../../../db/public-store-detail";
import {listRelatedStoreOffers} from "../../../db/store-related-offers";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const params=new URL(request.url).searchParams,store=params.get("store")||"",item=params.get("item")||"";
 try{
  const result=await resolvePublicStoreDetail(store,item);
  if(!result)return NextResponse.json({items:[]},{status:404,headers:{"Cache-Control":"no-store"}});
  const items=await listRelatedStoreOffers(result.store,result.listing);
  return NextResponse.json({items},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({items:[]},{status:503,headers:{"Cache-Control":"no-store"}});}
}
