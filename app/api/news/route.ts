import { NextResponse } from "next/server";
import { getSynchronizedNews } from "../../../db/news";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get("limit") || 10);
  const limit = Math.min(100, Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 10));
  const query = url.searchParams.get("search")?.trim().slice(0, 120) || "";
  const category=url.searchParams.get("category")?.trim().slice(0,120)||"";
  try {
    const result = await getSynchronizedNews({ search: query, category, limit, force: url.searchParams.get("fresh") === "1" });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ posts: [], configured: true, unavailable: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}
