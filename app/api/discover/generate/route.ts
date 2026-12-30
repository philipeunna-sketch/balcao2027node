import { NextResponse } from "next/server";
import { requestAIText } from "../../../../db/ai-text";
import { getAdminFromRequest } from "../../../../db/admin-auth";

export async function POST(request: Request) {
  if (!(await getAdminFromRequest(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }
  const { title, summary } = await request.json() as { title?: string; summary?: string };
  if (!title?.trim()) return NextResponse.json({ error: "Informe o título da página." }, { status: 400 });
  try {
    const content=await requestAIText({input:`Escreva em português do Brasil um texto informativo, profissional e objetivo para a página "${title.slice(0,160)}" de um portal de classificados. Contexto: ${(summary||"orientação para compradores e anunciantes").slice(0,1200)}. Produza de 3 a 5 parágrafos curtos, sem inventar dados, garantias ou estatísticas.`,max_output_tokens:1600});
    return NextResponse.json({content});
  }catch(error){
    return NextResponse.json({error:error instanceof Error&&error.message==="AI_PROVIDER_NOT_CONFIGURED"?"Configure a IA principal no Integrador de IA.":"Não foi possível gerar o texto. Confira o modelo principal e tente novamente."},{status:502});
  }
}
