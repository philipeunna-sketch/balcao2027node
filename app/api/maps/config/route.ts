import { NextResponse } from "next/server";
import { getMapConfiguration } from "../../../../db/google-maps";

export async function GET() {
  let configuration: Awaited<ReturnType<typeof getMapConfiguration>>;
  try {
    configuration = await getMapConfiguration();
  } catch (error) {
    console.error("Map configuration unavailable", error);
    return NextResponse.json({ provider: "google", configured: false, apiKey: null, error: "Configurações de mapa indisponíveis no momento." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ provider: configuration.provider, configured: Boolean(configuration.selectedKey), apiKey: configuration.selectedKey || null }, { headers: { "Cache-Control": "no-store" } });
}
