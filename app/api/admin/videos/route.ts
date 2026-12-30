import {mediaBucket} from "../../../../lib/r2-external";
import {requireContentOwner} from "../../../../db/public-profiles";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { createAdminVideo, listAdminVideos } from "../../../../db/admin-videos";
import { readPortalSettings } from "../../../../db/settings";
import { invalidatePublicListingsCache } from "../../../../db/public-listings";
import { portalCategories } from "../../../categories";

import {normalizeAdminVideoInput,requireStoredVideoMedia} from "../../../../lib/admin-video-input";
async function categories(){const settings=await readPortalSettings();return Array.isArray(settings.categories)?settings.categories:portalCategories;}
export async function GET(request:Request){if(!(await getAdminFromRequest(request)))return NextResponse.json({error:"Acesso não autorizado."},{status:401});const stored=await listAdminVideos();return NextResponse.json({videos:stored,categories:await categories()},{headers:{"Cache-Control":"no-store"}});}
export async function POST(request:Request){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if(!await getAdminFromRequest(request))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  const body=await request.json().catch(()=>({})) as Record<string,unknown>;
  let input:ReturnType<typeof normalizeAdminVideoInput>;
  try{input=normalizeAdminVideoInput(body,await categories() as Array<{name:string;subs:string[]}>);const {env}=await import("cloudflare:workers");await requireStoredVideoMedia(input,await mediaBucket(env.BUCKET));await requireContentOwner(input.userId);}
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Dados inválidos."},{status:400});}
  const video=await createAdminVideo(input);invalidatePublicListingsCache();
  return NextResponse.json({video},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error('Video create',error);return NextResponse.json({error:"Não foi possível cadastrar o vídeo. Tente novamente."},{status:503});}
}
