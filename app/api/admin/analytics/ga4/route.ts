import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { draftGa4Connection, markGa4Activity, publicGa4Config, readGa4State, removeGa4Connection, saveGa4Connection } from "../../../../../db/ga4-config";
import { Ga4Error, parseGa4Query, readBoundedJson, readGa4Report, testGa4 } from "../../../../../lib/ga4-data";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
const fail = (error: unknown) => error instanceof Ga4Error
  ? json({ error: error.message }, error.status)
  : json({ error: "Não foi possível concluir a consulta ao Google Analytics." }, 503);
function sameOrigin(request: Request) { return request.headers.get("origin") === new URL(request.url).origin; }

export async function GET(request: Request) {
  if (!await getAdminFromRequest(request)) return json({ error: "Acesso não autorizado." }, 401);
  if (request.headers.has("origin") && !sameOrigin(request)) return json({ error: "Origem inválida." }, 403);
  try { return json({ config: publicGa4Config(await readGa4State()) }); }
  catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  if (!await getAdminFromRequest(request)) return json({ error: "Acesso não autorizado." }, 401);
  if (!sameOrigin(request)) return json({ error: "Origem inválida." }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) return json({ error: "Envie um objeto JSON." }, 415);
  let payload: Record<string, unknown>;
  try {
    const value = await readBoundedJson(request, 32_768);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    payload = value;
  } catch { return json({ error: "JSON inválido ou acima do tamanho permitido." }, 400); }
  try {
    if (payload.action === "remove") {
      if (payload.confirmation !== "REMOVER") throw new Ga4Error("Confirme a remoção da conexão GA4.");
      return json({ ok: true, config: publicGa4Config(await removeGa4Connection()) });
    }
    const state = await readGa4State();
    if (payload.action === "save") {
      const connection = await draftGa4Connection(payload, state);
      return json({ ok: true, config: publicGa4Config(await saveGa4Connection(connection, state)) });
    }
    if (payload.action === "test") {
      const connection = await draftGa4Connection(payload, state);
      await testGa4(connection);
      if (state.connection?.revision === connection.revision) {
        const recorded = await markGa4Activity(connection.revision, "test");
        if (recorded.connection?.revision !== connection.revision) throw new Ga4Error("A configuração mudou durante o teste. Tente novamente.", 409);
        return json({ ok: true, config: publicGa4Config(recorded) });
      }
      // Testing a new draft does not save it or persist its credentials.
      return json({ ok: true, config: publicGa4Config({ connection, activity: { revision: connection.revision, lastTestAt: new Date().toISOString(), lastSyncAt: "" } }) });
    }
    if (payload.action !== "report" && payload.action !== "sync") throw new Ga4Error("Operação inválida.");
    if (!state.connection?.enabled) throw new Ga4Error("Configure e habilite a integração GA4 antes de consultar os dados.");
    const query = parseGa4Query(payload);
    const report = await readGa4Report(state.connection, query);
    const updated = payload.action === "sync" ? await markGa4Activity(state.connection.revision, "sync") : await readGa4State();
    if (updated.connection?.revision !== state.connection.revision || !updated.connection.enabled)
      throw new Ga4Error("A configuração mudou durante a consulta. Tente novamente.", 409);
    return json({ ok: true, config: publicGa4Config(updated), report });
  } catch (error) { return fail(error); }
}
