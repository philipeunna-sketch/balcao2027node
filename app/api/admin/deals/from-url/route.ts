import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { DealSourceError, fetchDealDraft } from "../../../../../lib/deals-from-url";
import { readDealDraftRequest } from "../../../../../lib/deal-draft-ai";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
export async function POST(request: Request) {
  if (!await getAdminFromRequest(request)) return json({ error: "Acesso não autorizado." }, 401);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Origem não autorizada." }, 403);
  // The shared source transport relies on Cloudflare protected outbound
  // connections to prevent DNS-rebinding after its explicit DNS preflight.
  if (process.env.APP_RUNTIME === "vercel" || typeof navigator === "undefined" || navigator.userAgent !== "Cloudflare-Workers")
    return json({ error: "A consulta de lojas externas precisa do runtime Cloudflare com proteção de rede." }, 501);
  try {
    const body = await readDealDraftRequest(request);
    const draft = await fetchDealDraft(body.url, { denyHosts: new Set([new URL(request.url).hostname]) });
    return json(draft);
  } catch (error) {
    if (error instanceof DealSourceError) return json({ error: error.message }, error.status);
    return json({ error: "Não foi possível identificar os dados públicos do produto. Cadastre-os manualmente." }, 502);
  }
}
