import {NextResponse} from "next/server";
import {getHomeVideoListings} from "../../../db/public-listings";
import {selectHomeVideos} from "../../../lib/home-video-presentation";
import {compactHomeCard} from "../../../lib/home-presentation";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const initial=new URL(request.url).searchParams.get("view")==="initial";
 try{
  const data=await getHomeVideoListings();
  return NextResponse.json(initial?{items:selectHomeVideos(data).map(compactHomeCard)}:{data},{headers:{"Cache-Control":initial?"public, max-age=20, s-maxage=30":"no-store"}});
 }catch{
  if(initial)return NextResponse.json({items:selectHomeVideos([]).map(compactHomeCard)},{headers:{"Cache-Control":"no-store"}});
  return NextResponse.json({error:"Não foi possível carregar os vídeos."},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
