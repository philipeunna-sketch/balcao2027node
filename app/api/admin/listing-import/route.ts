import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";

export const dynamic="force-dynamic";

// The old external JSON quick-import workflow was retired. Keep an explicit
// response for cached clients; no job, setting, or stored listing is changed.
async function retired(request:Request) {
  if(!await getAdminFromRequest(request))return NextResponse.json({error:"Acesso não autorizado."},{status:401,headers:{"Cache-Control":"no-store"}});
  return NextResponse.json({error:"A sincronização de anúncios por link JSON foi desativada."},{status:410,headers:{"Cache-Control":"no-store"}});
}

export const GET=retired;
export const POST=retired;
