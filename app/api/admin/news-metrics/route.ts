import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";

export const dynamic = "force-dynamic";

type Metrics = { sessions: number; pageviews: number };
const headers = { "Cache-Control": "private, no-store" };

// The site's existing, consent-aware tracker already records article navigations
// in portal_analytics_pageviews (unique pageview IDs; session cookie). Do not
// register a duplicate article event. Query the indexed path prefix, ignore
// tracking query strings and accept the optional trailing slash.
const articlePaths = `WITH paths AS (
  SELECT session_id,
    CASE WHEN instr(path, '?') > 0 THEN substr(path, 1, instr(path, '?') - 1) ELSE path END AS path
    FROM portal_analytics_pageviews
    WHERE path >= '/noticias/' AND path < '/noticias0'
  ), slugs AS (
    SELECT session_id, rtrim(substr(path, 11), '/') AS slug FROM paths
  )`;

function decodeSlug(raw: string): string | null {
  try {
    const slug = decodeURIComponent(raw);
    return slug && slug !== "." && slug !== ".." && !/[/?#\u0000-\u001f]/.test(slug) ? slug : null;
  } catch { return null; }
}

export async function GET(request: Request) {
  if (!await getAdminFromRequest(request)) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401, headers });
  }
  const { env } = await import("cloudflare:workers");
  try {
    const aggregate = await env.DB.prepare(`${articlePaths}
      SELECT slug, COUNT(*) AS pageviews, COUNT(DISTINCT session_id) AS sessions
      FROM slugs WHERE slug <> '' AND instr(slug, '/') = 0 GROUP BY slug`)
      .all<{ slug: string; sessions: number; pageviews: number }>();
    const grouped = new Map<string, { raw: string[]; metrics: Metrics }>();
    for (const row of aggregate.results) {
      const slug = decodeSlug(row.slug);
      if (slug === null) continue;
      const group = grouped.get(slug);
      if (group) {
        group.raw.push(row.slug);
        group.metrics.pageviews += Number(row.pageviews);
      } else {
        grouped.set(slug, { raw: [row.slug], metrics: { sessions: Number(row.sessions), pageviews: Number(row.pageviews) } });
      }
    }
    // Percent-encoding aliases can refer to the same article. In that uncommon
    // case, count each actual session only once across all aliases, not once
    // per path. Fetch distinct IDs only for these collisions.
    for (const group of grouped.values()) {
      if (group.raw.length < 2) continue;
      const sessions = new Set<string>();
      for (let start = 0; start < group.raw.length; start += 80) {
        const aliases = group.raw.slice(start, start + 80);
        const result = await env.DB.prepare(`${articlePaths} SELECT DISTINCT session_id FROM slugs
          WHERE slug IN (${aliases.map(() => "?").join(",")})`).bind(...aliases).all<{ session_id: string }>();
        for (const row of result.results) sessions.add(row.session_id);
      }
      group.metrics.sessions = sessions.size;
    }
    return NextResponse.json({
      metrics: Object.fromEntries([...grouped].map(([slug, group]) => [slug, group.metrics])),
    }, { headers });
  } catch {
    // Unavailable measurements are not the same thing as zero views.
    return NextResponse.json({ error: "Não foi possível consultar os indicadores das matérias." }, { status: 503, headers });
  }
}
