import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { analyticsPeriod, getAnalyticsDashboard, type AnalyticsRange } from "../../../../db/analytics";

export async function GET(request: Request) {
  if (!(await getAdminFromRequest(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const value = params.get("range") || "24h";
  const valid = ["24h","7d","30d","today","yesterday","month","quarter","year","custom"];
  const range = (valid.includes(value) ? value : "24h") as AnalyticsRange;
  const filters = { start:params.get("start")||undefined,end:params.get("end")||undefined,path:params.get("path")||undefined,matchType:params.get("matchType")||undefined,section:params.get("section")||undefined,category:params.get("category")||undefined };
  try { analyticsPeriod(range,filters); } catch(error) { return NextResponse.json({error:String((error as Error).message)}, {status:400}); }
  try {
    return NextResponse.json(await getAnalyticsDashboard(range,filters), { headers: { "Cache-Control": "no-store" } });
  } catch(error) {
    if (error instanceof Error && ["URL inválida.","Seção inválida.","Categoria inválida."].includes(error.message)) return NextResponse.json({error:error.message},{status:400});
    throw error;
  }
}
export const dynamic = "force-dynamic";
