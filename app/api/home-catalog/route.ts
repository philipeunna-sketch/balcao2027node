import { getHomeCatalog } from "../../../lib/home-catalog";
import {compactHomeCatalog,compactHomeCard,latestHomeListings} from "../../../lib/home-presentation";
export const dynamic="force-dynamic";
export async function GET(request:Request) {
 const result=await getHomeCatalog(),view=new URL(request.url).searchParams.get("view");
 const body=view==="initial"?{catalog:compactHomeCatalog(result.data)}:view==="more"?{items:latestHomeListings(result.data).map(compactHomeCard)}:result;
 return Response.json(body,{headers:{"Cache-Control":"public, max-age=30, s-maxage=60"}});
}
