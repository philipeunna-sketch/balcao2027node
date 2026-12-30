import {mediaBucket} from "../../../../../lib/r2-external";
import {requireContentOwner} from "../../../../../db/public-profiles";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { deleteAdminVideo, updateAdminVideo } from "../../../../../db/admin-videos";
import { invalidatePublicListingsCache } from "../../../../../db/public-listings";

import {readPortalSettings} from "../../../../../db/settings";
import {portalCategories} from "../../../../categories";
import {normalizeAdminVideoInput,requireStoredVideoMedia} from "../../../../../lib/admin-video-input";

export async function PUT(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if(!await getAdminFromRequest(request))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  const {id}=await params,body=await request.json().catch(()=>({})) as Record<string,unknown>;
  const settings=await readPortalSettings();const catalog=Array.isArray(settings.categories)?settings.categories:portalCategories;
  let input:ReturnType<typeof normalizeAdminVideoInput>;
  try{input=normalizeAdminVideoInput(body,catalog as Array<{name:string;subs:string[]}>);const {env}=await import("cloudflare:workers");await requireStoredVideoMedia(input,await mediaBucket(env.BUCKET));await requireContentOwner(input.userId);}
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Dados inválidos."},{status:400});}
  const video=await updateAdminVideo(id,input);if(!video)return NextResponse.json({error:"Vídeo não encontrado."},{status:404});
  invalidatePublicListingsCache();return NextResponse.json({video},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error('Video update',error);return NextResponse.json({error:"Não foi possível atualizar o vídeo."},{status:503});}
}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){const origin=request.headers.get("origin");if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});if(!(await getAdminFromRequest(request)))return NextResponse.json({error:"Acesso não autorizado."},{status:401});const {id}=await params;const deleted=await deleteAdminVideo(id);if(!deleted)return NextResponse.json({error:"Vídeo não encontrado."},{status:404});invalidatePublicListingsCache();return NextResponse.json({ok:true});}
