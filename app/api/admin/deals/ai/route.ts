import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { requestAIText } from "../../../../../db/ai-text";
import { DealSourceError } from "../../../../../lib/deals-from-url";
import { buildDealAiRequest, finalizeDealAiDescription, readDealDraftRequest, validatedDealAiInput } from "../../../../../lib/deal-draft-ai";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
export async function POST(request: Request) {
  if (!await getAdminFromRequest(request)) return json({ error: "Acesso não autorizado." }, 401);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Origem não autorizada." }, 403);
  try {
    const body = await readDealDraftRequest(request);
    const input = validatedDealAiInput(body);
    const output = await requestAIText(buildDealAiRequest(input));
    return json(finalizeDealAiDescription(output, input));
  } catch (error) {
    if (error instanceof DealSourceError) return json({ error: error.message }, error.status);
    if (error instanceof Error && /AI_PROVIDER_NOT_CONFIGURED|OPENAI_NOT_CONFIGURED/.test(error.message))
      return json({ error: "Configure o provedor e o modelo principal no Integrador de IA." }, 422);
    return json({ error: "Não foi possível gerar uma descrição fiel aos dados informados. Confira o modelo principal de IA e as informações do produto." }, 502);
  }
}
