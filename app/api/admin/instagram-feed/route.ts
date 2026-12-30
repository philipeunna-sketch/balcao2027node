import { getAdminFromRequest } from "../../../../db/admin-auth";
import { getInstagramFeedConfig, removeInstagramFeed, saveInstagramFeed, syncInstagramFeed, testInstagramFeed } from "../../../../db/instagram-feed";
import { InstagramFeedError, readInstagramAdminBody } from "../../../../lib/instagram-feed";
import { SITE_URL } from "../../../../lib/site-url";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const fail = (error: unknown) => error instanceof InstagramFeedError ? json({ error: error.message }, error.status) :
  json({ error: "Não foi possível concluir a operação do Instagram." }, 503);
const sameOrigin = (request: Request) => {
  const origin = request.headers.get("origin");
  return origin === new URL(request.url).origin || origin === SITE_URL ||
    (SITE_URL === "https://jornalbalcao.com.br" && origin === "https://www.jornalbalcao.com.br");
};
export async function GET(request: Request) {
  if (!await getAdminFromRequest(request)) return json({ error: "Acesso não autorizado." }, 401);
  if (request.headers.has("origin") && !sameOrigin(request)) return json({ error: "Origem inválida." }, 403);
  try { return json({ config: await getInstagramFeedConfig() }); } catch (error) { return fail(error); }
}
export async function POST(request: Request) {
  if (!await getAdminFromRequest(request)) return json({ error: "Acesso não autorizado." }, 401);
  if (!sameOrigin(request)) return json({ error: "Origem inválida." }, 403);
  try {
    const body = await readInstagramAdminBody(request);
    switch (body.action) {
      case "save": return json({ ok: true, config: await saveInstagramFeed(body) });
      case "test": return json({ ok: true, ...await testInstagramFeed(body) });
      case "sync": return json({ ok: true, ...await syncInstagramFeed() });
      case "remove":
        if (body.confirmation !== "REMOVER") return json({ error: "Confirme a remoção da conexão." }, 400);
        return json({ ok: true, config: await removeInstagramFeed() });
      default: return json({ error: "Operação inválida." }, 400);
    }
  } catch (error) { return fail(error); }
}
