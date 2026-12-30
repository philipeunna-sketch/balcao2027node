import {notFound,permanentRedirect} from "next/navigation";
import {resolvePublicStoreDetail} from "../../../../../db/public-store-detail";
export const dynamic="force-dynamic";
export default async function LegacyStoreItemPage({params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const result=await resolvePublicStoreDetail(slug,id,true);
 if(!result)notFound();
 permanentRedirect(result.path);
}
