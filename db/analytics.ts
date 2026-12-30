import { SITE_URL } from "../lib/site-url";
import { legacyListingIdFromSegment } from "../lib/listing-url";
import { ensureAllListingSlugs, sourceKeyForSlug } from "./listing-slugs";

export type AnalyticsRange = "24h" | "7d" | "30d" | "today" | "yesterday" | "month" | "quarter" | "year" | "custom";
export type AnalyticsFilters = { start?: string; end?: string; path?: string; matchType?: string; section?: string; category?: string };
const TIME_ZONE = "America/Sao_Paulo";
const dayMs = 86_400_000;
function localDay(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function dayShift(day: string, days: number) {
  return new Date(Date.parse(day + "T00:00:00Z") + days * dayMs).toISOString().slice(0, 10);
}
function validDay(day: string | undefined): day is string {
  return !!day && /^20\d{2}-\d{2}-\d{2}$/.test(day) && day >= "2020-01-01" && Number.isFinite(Date.parse(day)) && dayShift(day, 0) === day;
}
function midnight(day: string) { return day + "T03:00:00.000Z"; } // São Paulo UTC-03 since 2019.
export function analyticsPeriod(range: AnalyticsRange, filters: AnalyticsFilters = {}, now = new Date()) {
  const today = localDay(now);
  let start = today, end = today, since: string, until: string;
  if (range === "yesterday") start = end = dayShift(today, -1);
  if (range === "7d") start = dayShift(today, -6);
  if (range === "month") start = today.slice(0, 7) + "-01";
  if (range === "quarter") start = today.slice(0, 4) + "-" + String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0") + "-01";
  if (range === "year") start = today.slice(0, 4) + "-01-01";
  if (range === "custom") {
    if (!validDay(filters.start) || !validDay(filters.end) || filters.end < filters.start || filters.end > today || Date.parse(filters.end) - Date.parse(filters.start) > 366 * dayMs) throw new Error("Informe datas válidas, de até 366 dias.");
    start = filters.start; end = filters.end;
  }
  since = midnight(start); until = end === today ? new Date(now.getTime()+1).toISOString() : midnight(dayShift(end, 1));
  if (range === "24h" || range === "30d") {
    since = new Date(now.getTime() - (range === "24h" ? dayMs : 30 * dayMs)).toISOString();
    start = localDay(new Date(since));
  }
  const granularity = range === "24h" || start === end ? "hour" : range === "year" || Date.parse(end) - Date.parse(start) > 100 * dayMs ? "month" : "day";
  return { start, end, since, until, timeZone: TIME_ZONE, granularity } as const;
}


export async function ensureAnalyticsTables() {
  const { env } = await import("cloudflare:workers");
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_analytics_sessions (
      id TEXT PRIMARY KEY NOT NULL, first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL,
      landing_path TEXT NOT NULL, current_path TEXT NOT NULL, device_type TEXT NOT NULL, pageviews INTEGER NOT NULL DEFAULT 0
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_analytics_pageviews (
      id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL, path TEXT NOT NULL,
      listing_id TEXT, occurred_at TEXT NOT NULL
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_analytics_search_minutes (
      minute TEXT NOT NULL, term TEXT NOT NULL, searches INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(minute,term)
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_analytics_sessions_last_seen_idx ON portal_analytics_sessions (last_seen_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_analytics_pageviews_occurred_idx ON portal_analytics_pageviews (occurred_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_analytics_pageviews_path_idx ON portal_analytics_pageviews (path, occurred_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_analytics_pageviews_listing_idx ON portal_analytics_pageviews (listing_id, occurred_at)"),
  ]);
}

function normalizePath(value: string) {
  try {
    const url = new URL(value, SITE_URL);
    if (url.origin !== SITE_URL && !(url.protocol === "https:" && url.hostname.replace(/^www\./,"") === new URL(SITE_URL).hostname.replace(/^www\./,""))) return "";
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path.length > 500 || /^\/(api|admin|comercial|minha-conta|entrar|cadastro|recuperar-senha|lojista|editar-anuncio)(\/|$)/.test(path)) return "";
    return path || "/";
  } catch { return ""; }
}

async function listingIdFromPath(path: string) {
  const shop=path.match(/^\/shop\/([^/]+)\/([^/]+)$/);
  if(shop){
    try{const {env}=await import("cloudflare:workers");const row=await env.DB.prepare("SELECT l.store_id AS storeId,l.id FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.slug=? AND l.slug=? AND s.is_demo=0 AND l.status='active' LIMIT 1").bind(decodeURIComponent(shop[1]),decodeURIComponent(shop[2])).first<{storeId:string;id:string}>();return row?`store:${row.storeId}:${row.id}`.slice(0,160):null;}catch{return null;}
  }
  const match = path.match(/^\/anuncio\/([^/?#]+)/);
  if (!match) return null;
  try {
    const segment = decodeURIComponent(match[1]);
    const key = await sourceKeyForSlug(segment);
    return key?.startsWith("listing:") ? key.slice("listing:".length, 120 + "listing:".length) : key?.startsWith("store:") ? key.slice(0, 160) : key ? null : legacyListingIdFromSegment(segment).slice(0, 120);
  }
  catch { return null; }
}

export function safeSearchTerm(rawPath: string) {
  try {
    const url = new URL(rawPath, SITE_URL);
    if (url.origin !== SITE_URL || url.pathname.replace(/\/+$/, "") !== "/busca" || Number(url.searchParams.get("pagina") || 1) > 1) return "";
    const value = (url.searchParams.get("busca") || url.searchParams.get("q") || "").normalize("NFKC").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
    // General product queries only: reject numbers used as personal identifiers, contact info and addresses.
    if (value.length < 2 || value.length > 60 || !/^[\p{L}\p{N} -]+$/u.test(value) || value.split(" ").length > 6 || /(?:\d[ -]*){5,}|\b(?:cpf|cnpj|rg|senha|telefone|whatsapp|rua|avenida|email)\b/i.test(value)) return "";
    return value;
  } catch { return ""; }
}
export async function recordAnalyticsEvent(input: { sessionId: string; path: string; event: "pageview" | "heartbeat"; deviceType: string; pageviewId?: string; searchConsent?: boolean }) {
  const { env } = await import("cloudflare:workers");
  await ensureAnalyticsTables();
  const path = normalizePath(input.path); if (!path) return false;
  const now = new Date().toISOString();
  if (input.event === "heartbeat") {
    await env.DB.prepare("UPDATE portal_analytics_sessions SET last_seen_at=?,current_path=? WHERE id=?").bind(now, path, input.sessionId).run();
    return true;
  }
  const id = input.pageviewId ?? crypto.randomUUID();
  // Older clients have no navigation ID. Apply their original time window inside the same transaction.
  const existing = input.pageviewId ? "id=?" : "session_id=? AND path=? AND occurred_at>=?";
  const lookup = input.pageviewId ? [id] : [input.sessionId, path, new Date(Date.now() - 3_000).toISOString()];
  const newView = `NOT EXISTS (SELECT 1 FROM portal_analytics_pageviews WHERE ${existing})`;
  const searchTerm = input.searchConsent ? safeSearchTerm(input.path) : "";
  const searchStatement = searchTerm ? [env.DB.prepare(`INSERT INTO portal_analytics_search_minutes (minute,term,searches)
      SELECT ?,?,1 WHERE ${newView} AND EXISTS (SELECT 1 FROM portal_listings WHERE status='active' AND (instr(lower(title),?)>0 OR instr(lower(category),?)>0))
      ON CONFLICT(minute,term) DO UPDATE SET searches=searches+1`).bind(now.slice(0,16), searchTerm, ...lookup, searchTerm, searchTerm)] : [];
  await env.DB.batch([
    ...searchStatement,
    env.DB.prepare(`INSERT INTO portal_analytics_sessions (id,first_seen_at,last_seen_at,landing_path,current_path,device_type,pageviews)
      SELECT ?,?,?,?,?,?,1 WHERE ${newView}
      ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at,current_path=excluded.current_path,pageviews=portal_analytics_sessions.pageviews+1`)
      .bind(input.sessionId, now, now, path, path, input.deviceType, ...lookup),
    env.DB.prepare(`INSERT INTO portal_analytics_pageviews (id,session_id,path,listing_id,occurred_at)
      SELECT ?,?,?,?,? WHERE ${newView}`)
      .bind(id, input.sessionId, path, await listingIdFromPath(path), now, ...lookup),
  ]);
  return true;
}

const sections: Record<string, string[]> = { listings: ["/anuncio","/anuncios"], category: ["/categoria"], news: ["/noticias"], stores: ["/shop","/loja","/lojas","/lojas-virtuais","/lojas-de-carros","/imobiliarias"], offers: ["/achadinhos","/promocoes"], search: ["/busca"], videos: ["/videos"], legal: ["/publicidadelegal","/publicidade-legal"], advertisers: ["/anunciante","/anunciantes"] };
function pathOnly(column: string) { return `CASE WHEN instr(${column},'?')>0 THEN substr(${column},1,instr(${column},'?')-1) ELSE ${column} END`; }
function prefixClause(column: string, prefix: string, binds: string[]) {
  binds.push(prefix, prefix + "/");
  return `(${column}=? OR instr(${column},?)=1)`;
}
function filterClause(column: string, filters: AnalyticsFilters) {
  const binds: string[] = [], clauses: string[] = [];
  if (filters.path) {
    if (filters.matchType === "search") { const search=filters.path.trim().toLowerCase().slice(0,500); if(!search) throw new Error("URL inválida."); clauses.push(`instr(lower(${column}),?)>0`); binds.push(search); }
    else { const path = normalizePath(filters.path); if (!path) throw new Error("URL inválida.");
      if(filters.matchType==="prefix" && path!=="/") clauses.push(prefixClause(column,path,binds));
      else if(filters.matchType==="prefix" && path==="/") clauses.push(`substr(${column},1,1)='/'`);
      else {clauses.push(`${column}=?`);binds.push(path);}
    }
  }
  if (filters.section === "home") clauses.push(`${column}='/'`);
  else if (filters.section && filters.section !== "all") {
    if (filters.section === "other") clauses.push(`${column}<>'/' AND NOT (${Object.values(sections).flat().map((p) => prefixClause(column,p,binds)).join(" OR ")})`);
    else if (sections[filters.section]) clauses.push("(" + sections[filters.section].map((p) => prefixClause(column,p,binds)).join(" OR ") + ")");
    else throw new Error("Seção inválida.");
  }
  if (filters.category) {
    const slug = filters.category.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80).replace(/-+$/g,"");
    if (!slug) throw new Error("Categoria inválida.");
    clauses.push(prefixClause(column,"/categoria/"+slug,binds));
  }
  return { sql: clauses.length ? " AND " + clauses.join(" AND ") : "", binds };
}
export async function getAnalyticsDashboard(range: AnalyticsRange = "24h", filters: AnalyticsFilters = {}) {
  const { env } = await import("cloudflare:workers");
  const now = new Date(), period = analyticsPeriod(range,filters,now);
  const pagePath = pathOnly("p.path"), activePath = pathOnly("current_path");
  const pageFilter = filterClause(pagePath,filters), activeFilter = filterClause(activePath,filters);
  await ensureAnalyticsTables();
  await ensureAllListingSlugs();
  const activeSince = new Date(now.getTime() - 5 * 60_000).toISOString();
  const interval = `p.occurred_at>=? AND p.occurred_at<?${pageFilter.sql}`;
  const params = [period.since,period.until,...pageFilter.binds];
  const bucket = period.granularity === "hour" ? "%Y-%m-%d %H:00" : period.granularity === "month" ? "%Y-%m" : "%Y-%m-%d";
  const [summary, totals, topPages, activePages, listings, buckets, activeListings, searches] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS pageviews,COUNT(DISTINCT p.session_id) AS sessions,
      (SELECT COUNT(*) FROM portal_analytics_sessions WHERE last_seen_at>=?${activeFilter.sql}) AS activeVisitors
      FROM portal_analytics_pageviews p WHERE ${interval}`).bind(activeSince,...activeFilter.binds,...params).first<Record<string, number>>(),
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM portal_analytics_pageviews) AS pageviews,
      (SELECT COUNT(*) FROM portal_analytics_sessions) AS sessions`).first<Record<string, number>>(),
    env.DB.prepare(`SELECT ${pagePath} AS path,COUNT(*) AS pageviews,COUNT(DISTINCT p.session_id) AS sessions
      FROM portal_analytics_pageviews p WHERE ${interval} GROUP BY ${pagePath} ORDER BY pageviews DESC LIMIT 20`).bind(...params).all<Record<string, unknown>>(),
    env.DB.prepare(`SELECT ${activePath} AS path,COUNT(*) AS visitors FROM portal_analytics_sessions
      WHERE last_seen_at>=?${activeFilter.sql} GROUP BY ${activePath} ORDER BY visitors DESC LIMIT 12`).bind(activeSince,...activeFilter.binds).all<Record<string, unknown>>(),
    env.DB.prepare(`WITH catalog AS (SELECT id,slug,title,created_at FROM portal_listings UNION ALL
      SELECT 'store:'||store_id||':'||id,slug,title,created_at FROM portal_store_listings)
      SELECT l.id,l.slug,l.title,COUNT(p.id) AS pageviews,COUNT(DISTINCT p.session_id) AS sessions
      FROM catalog l LEFT JOIN portal_analytics_pageviews p ON p.listing_id=l.id AND ${interval}
      GROUP BY l.id,l.slug,l.title HAVING COUNT(p.id)>0 OR ?
      ORDER BY pageviews DESC,l.created_at DESC LIMIT 50`).bind(...params,pageFilter.sql ? 0 : 1).all<Record<string, unknown>>(),
    env.DB.prepare(`SELECT strftime('${bucket}', p.occurred_at, '-3 hours') AS date,COUNT(*) AS pageviews,COUNT(DISTINCT p.session_id) AS sessions
      FROM portal_analytics_pageviews p WHERE ${interval} GROUP BY date ORDER BY date`).bind(...params).all<Record<string, unknown>>(),
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM portal_listings WHERE status='active' AND (expires_at IS NULL OR expires_at='' OR julianday(expires_at)>=julianday(?))) +
     (SELECT COUNT(*) FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE l.status='active' AND s.active=1 AND s.is_demo=0
      AND (s.plan_started_at IS NULL OR julianday(s.plan_started_at)<=julianday(?)) AND (s.plan_ends_at IS NULL OR julianday(s.plan_ends_at)>=julianday(?))) AS total`).bind(now.toISOString(),now.toISOString(),now.toISOString()).first<{total:number}>(),
    (!filters.path || normalizePath(filters.path)==="/busca") && (!filters.section || ["all","search"].includes(filters.section)) && !filters.category
      ? env.DB.prepare(`SELECT term,SUM(searches) AS searches FROM portal_analytics_search_minutes WHERE minute>=? AND minute<? GROUP BY term HAVING SUM(searches)>=3 ORDER BY searches DESC,term LIMIT 30`).bind(period.since.slice(0,16),new Date(Math.ceil(Date.parse(period.until)/60000)*60000).toISOString().slice(0,16)).all<{term:string;searches:number}>()
      : Promise.resolve({results:[]}),
  ]);
  const byBucket = new Map(buckets.results.map(row => [String(row.date),row]));
  const series: {date:string;label:string;pageviews:number;sessions:number}[] = [];
  const append = (date:string,label:string) => { const row=byBucket.get(date); series.push({date,label,pageviews:Number(row?.pageviews||0),sessions:Number(row?.sessions||0)}); };
  if(period.granularity==="hour"){
    let cursor=Math.floor((Date.parse(period.since)-3*3600000)/3600000)*3600000;
    for(;cursor<Date.parse(period.until)-3*3600000;cursor+=3600000){const date=new Date(cursor).toISOString().slice(0,13).replace("T"," ")+":00";append(date,date.slice(11));}
  } else if(period.granularity==="month"){
    const cursor=new Date(period.start.slice(0,7)+"-01T00:00:00Z");
    for(;cursor.toISOString().slice(0,10)<=period.end;cursor.setUTCMonth(cursor.getUTCMonth()+1)){const date=cursor.toISOString().slice(0,7);append(date,date.slice(5)+"/"+date.slice(0,4));}
  } else {
    for(let date=period.start;date<=period.end;date=dayShift(date,1))append(date,date.slice(8)+"/"+date.slice(5,7));
  }
  return {
    range, generatedAt: now.toISOString(), period, filters: {path:filters.path||"",section:filters.section||"",category:filters.category||"",matchType:filters.matchType||"exact"}, series,
    summary: { activeVisitors: Number(summary?.activeVisitors || 0), pageviews: Number(summary?.pageviews || 0), sessions: Number(summary?.sessions || 0), totalPageviews: Number(totals?.pageviews || 0), totalSessions: Number(totals?.sessions || 0), activeListings:Number(activeListings?.total||0) },
    topPages: topPages.results.map((row) => ({ path: String(row.path), pageviews: Number(row.pageviews || 0), sessions: Number(row.sessions || 0) })),
    activePages: activePages.results.map((row) => ({ path: String(row.path), visitors: Number(row.visitors || 0) })),
    listings: listings.results.map((row) => ({ id: String(row.id), slug: String(row.slug || ""), title: String(row.title), pageviews: Number(row.pageviews || 0), sessions: Number(row.sessions || 0) })),
    popularSearches: searches.results.map(row=>({term:String(row.term),searches:Number(row.searches)})),
  };
}
