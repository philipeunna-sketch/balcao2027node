import {getAdminFromRequest} from "../../../../db/admin-auth";
import {readPrivateSetting, writePortalSettings} from "../../../../db/settings";
import {validateHeadTags} from "../../../../lib/head-tags";

export const dynamic = "force-dynamic";
const setting = "_private_public_head_tags";
const headers = {"Cache-Control": "no-store"};

export async function GET(request: Request) {
  if (!await getAdminFromRequest(request)) return Response.json({error:"Acesso não autorizado."}, {status:401, headers});
  return Response.json({markup:await readPrivateSetting(setting)}, {headers});
}

export async function POST(request: Request) {
  if (!await getAdminFromRequest(request)) return Response.json({error:"Acesso não autorizado."}, {status:401, headers});
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({error:"Origem inválida."}, {status:403, headers});
  }
  const body = await request.json().catch(() => null);
  let markup: string;
  try { markup = validateHeadTags(body?.markup); }
  catch (error) { return Response.json({error:error instanceof Error ? error.message : "HTML inválido."}, {status:400, headers}); }
  await writePortalSettings({[setting]:markup});
  return Response.json({markup}, {headers});
}
