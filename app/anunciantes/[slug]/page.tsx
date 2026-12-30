import { notFound, permanentRedirect } from "next/navigation";
import { getAdvertiserBySlug } from "../../../db/advertisers";
export const dynamic="force-dynamic";
export default async function LegacyAdvertiserPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const user=await getAdvertiserBySlug(slug);if(!user)notFound();
 permanentRedirect("/anunciante/"+user.slug);
}
