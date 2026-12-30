import { SITE_URL } from "./site-url";

export type Ga4Account = { client_email: string; private_key: string };
export type Ga4Connection = { propertyId: string; account: Ga4Account };
export type Ga4Query = { startDate: string; endDate: string; path: string; matchType: "exact" | "prefix" | "search"; realtime: boolean };
type Counts = { pageviews: number; sessions: number; users: number };
export class Ga4Error extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATA_URL = "https://analyticsdata.googleapis.com/v1beta";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const enc = new TextEncoder();
const MAX_RESPONSE = 2 * 1024 * 1024;
const METRICS = ["screenPageViews", "sessions", "totalUsers"].map(name => ({ name }));

export function parseGa4PropertyId(value: unknown): string {
  if (typeof value !== "string" || !/^[1-9]\d{0,14}$/.test(value.trim()))
    throw new Ga4Error("Informe o ID numérico da propriedade GA4, sem o prefixo G-.");
  return value.trim();
}
function pemBytes(pem: string) {
  return Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "")), c => c.charCodeAt(0));
}
async function importSigningKey(pem: string) {
  try {
    const key = await crypto.subtle.importKey("pkcs8", pemBytes(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    if ((key.algorithm as RsaHashedKeyAlgorithm).modulusLength < 2048) throw new Error();
    return key;
  } catch { throw new Ga4Error("A chave privada RSA da conta de serviço é inválida."); }
}
export async function parseGa4Credentials(input: unknown): Promise<Ga4Account> {
  if (typeof input !== "string" || input.length > 24_000) throw new Ga4Error("Informe o JSON da conta de serviço.");
  let value: Record<string, unknown>;
  try { value = JSON.parse(input); } catch { throw new Ga4Error("JSON da conta de serviço inválido."); }
  if (!value || typeof value !== "object" || Array.isArray(value) || (value.type !== undefined && value.type !== "service_account"))
    throw new Ga4Error("Informe credenciais de uma conta de serviço do Google.");
  const email = value.client_email;
  const pem = value.private_key;
  if (typeof email !== "string" || email.length > 254 || !/^[A-Z0-9._+-]+@[A-Z0-9.-]+\.gserviceaccount\.com$/i.test(email) ||
    typeof pem !== "string" || pem.length > 16_000 || !/^-----BEGIN PRIVATE KEY-----\s+[A-Za-z0-9+/=\s]+-----END PRIVATE KEY-----\s*$/.test(pem))
    throw new Ga4Error("O JSON deve conter client_email e private_key válidos de uma conta de serviço.");
  await importSigningKey(pem);
  // Ignore supplied token_uri, project_id, client_id and every other field.
  return { client_email: email, private_key: pem };
}
function base64url(value: string | ArrayBuffer) {
  const bytes = typeof value === "string" ? enc.encode(value) : new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function readBoundedJson(response: Pick<Response, "headers" | "body">, maxBytes: number) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Ga4Error("A resposta excedeu o tamanho permitido.", 502);
  const reader = response.body?.getReader();
  if (!reader) throw new Ga4Error("Resposta vazia.", 502);
  const decoder = new TextDecoder();
  let size = 0, result = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Ga4Error("A resposta excedeu o tamanho permitido.", 502); }
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return JSON.parse(result);
  } catch (e) {
    if (e instanceof Ga4Error) throw e;
    throw new Ga4Error("Não foi possível interpretar a resposta.", 502);
  } finally { reader.releaseLock(); }
}

async function googleJson(url: string, init: RequestInit, kind: "token" | "report") {
  let response: Response;
  try { response = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000) }); }
  catch { throw new Ga4Error("Não foi possível consultar o Google Analytics. Tente novamente.", 502); }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 429) throw new Ga4Error("A cota ou o limite temporário do Google Analytics foi atingido. Tente mais tarde.", 429);
    if (response.status === 401 || response.status === 403 || (kind === "token" && response.status === 400))
      throw new Ga4Error("O Google não autorizou a consulta. Verifique a conta de serviço, a chave, a API Data e a permissão de Leitor na propriedade GA4.", 422);
    if (response.status === 404) throw new Ga4Error("Propriedade GA4 não encontrada ou sem acesso.", 422);
    if (response.status === 400) throw new Ga4Error("O Google recusou os parâmetros do relatório.", 422);
    throw new Ga4Error("O Google Analytics está temporariamente indisponível.", 502);
  }
  return readBoundedJson(response, kind === "token" ? 32_768 : MAX_RESPONSE);
}
async function ga4Token(connection: Ga4Connection): Promise<string> {
  const key = await importSigningKey(connection.account.private_key);
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: connection.account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 600 };
  const unsigned = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + base64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(unsigned));
  const payload = await googleJson(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + base64url(sig) }) }, "token");
  if (typeof payload?.access_token !== "string" || !/^[A-Za-z0-9._~+/=-]{10,8192}$/.test(payload.access_token))
    throw new Ga4Error("Token de acesso do Google inválido.", 502);
  return payload.access_token;
}
function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
export function parseGa4Query(payload: Record<string, unknown>): Ga4Query {
  const { startDate, endDate } = payload;
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate || endDate > new Date().toISOString().slice(0, 10) ||
    Date.parse(endDate) - Date.parse(startDate) > 365 * 86_400_000)
    throw new Ga4Error("Informe um período válido, sem datas futuras e de até 366 dias.");
  if (payload.path !== undefined && typeof payload.path !== "string") throw new Ga4Error("Filtro de endereço inválido.");
  const path = String(payload.path || "").trim();
  const matchType = payload.matchType === undefined ? "prefix" : payload.matchType;
  if (matchType !== "exact" && matchType !== "prefix" && matchType !== "search") throw new Ga4Error("Tipo de filtro inválido.");
  if (path.length > 300 || /[\u0000-\u001f\u007f?#]/.test(path) || (path && matchType !== "search" && !path.startsWith("/")))
    throw new Ga4Error("Informe um caminho do site (ex.: /noticias/), sem domínio ou parâmetros.");
  if (payload.realtime !== undefined && typeof payload.realtime !== "boolean") throw new Ga4Error("Filtro de tempo real inválido.");
  return { startDate, endDate, path, matchType, realtime: payload.realtime !== false };
}

const portalHosts = [...new Set(["jornalbalcao.com.br", "www.jornalbalcao.com.br",
  "portal-balcao.philipeunna.chatgpt.site", "portalbalcao.philipeluquini.chatgpt.site", "jornal-balcao.dappledpistachio64.chatgpt.site",
  new URL(SITE_URL).hostname])];
function dimensionFilter(query: Ga4Query) {
  const host = { filter: { fieldName: "hostName", inListFilter: { values: portalHosts, caseSensitive: false } } };
  if (!query.path) return host;
  const matchType = { exact: "EXACT", prefix: "BEGINS_WITH", search: "CONTAINS" }[query.matchType];
  return { andGroup: { expressions: [host, { filter: { fieldName: "pagePath", stringFilter: { matchType, value: query.path, caseSensitive: query.matchType !== "search" } } }] } };
}
function reportInput(query: Ga4Query) {
  return { dateRanges: [{ startDate: query.startDate, endDate: query.endDate }], metrics: METRICS, dimensionFilter: dimensionFilter(query), keepEmptyRows: false };
}
type GaRow = { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] };
type GaReport = { metricHeaders?: { name?: string }[]; rows?: GaRow[]; metadata?: { subjectToThresholding?: boolean; dataLossFromOtherRow?: boolean; samplingMetadatas?: unknown[] } };
function validatedRows(value: unknown, expected: string[], maxRows: number): GaRow[] {
  const report = value as GaReport;
  if (!report || !Array.isArray(report.metricHeaders) || report.metricHeaders.map(x => x.name).join(",") !== expected.join(",") ||
    (report.rows !== undefined && (!Array.isArray(report.rows) || report.rows.length > maxRows)))
    throw new Ga4Error("Relatório do Google Analytics incompleto.", 502);
  return report.rows || [];
}
function count(value: unknown): number {
  if (typeof value !== "string" || !/^\d{1,16}$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new Ga4Error("O Google retornou uma métrica inválida.", 502);
  return Number(value);
}
function counts(row: GaRow): Counts {
  if (row.metricValues?.length !== 3) throw new Ga4Error("Relatório do Google Analytics incompleto.", 502);
  return { pageviews: count(row.metricValues[0].value), sessions: count(row.metricValues[1].value), users: count(row.metricValues[2].value) };
}
function label(row: GaRow): string {
  const value = row.dimensionValues?.[0]?.value;
  if (typeof value !== "string" || value.length > 2048) throw new Ga4Error("Dimensão do relatório inválida.", 502);
  return value;
}
function dataRequest(path: string, token: string, body: unknown) {
  return googleJson(DATA_URL + path, { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(body) }, "report");
}
export async function testGa4(connection: Ga4Connection) {
  const resource = "/properties/" + parseGa4PropertyId(connection.propertyId);
  const token = await ga4Token(connection);
  const result = await dataRequest(resource + ":runReport", token, { dateRanges: [{ startDate: "yesterday", endDate: "yesterday" }], metrics: [{ name: "screenPageViews" }], limit: "1" });
  validatedRows(result, ["screenPageViews"], 1).forEach(row => count(row.metricValues?.[0]?.value));
}
export async function readGa4Report(connection: Ga4Connection, query: Ga4Query) {
  const resource = "/properties/" + parseGa4PropertyId(connection.propertyId);
  const token = await ga4Token(connection);
  const base = reportInput(query);
  const batch = await dataRequest(resource + ":batchRunReports", token, { requests: [
    { ...base, limit: "1" },
    { ...base, dimensions: [{ name: "date" }], orderBys: [{ dimension: { dimensionName: "date" } }], limit: "366" },
    { ...base, dimensions: [{ name: "pagePath" }], orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }], limit: "20" },
  ] });
  if (!Array.isArray(batch?.reports) || batch.reports.length !== 3) throw new Ga4Error("Relatório do Google Analytics incompleto.", 502);
  const [totalRows, dailyRows, topRows] = batch.reports.map((report: GaReport, index: number) => validatedRows(report, METRICS.map(x => x.name), [1, 366, 20][index])) as [GaRow[], GaRow[], GaRow[]];
  const zero = { pageviews: 0, sessions: 0, users: 0 };
  const totals = totalRows[0] ? counts(totalRows[0]) : zero;
  const daily = dailyRows.map(row => {
    const raw = label(row);
    const date = raw.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
    if (!validDate(date) || date < query.startDate || date > query.endDate) throw new Ga4Error("O Google retornou uma data inválida.", 502);
    return { date, ...counts(row) };
  });
  const topPages = topRows.map(row => ({ path: label(row), ...counts(row) }));
  const warnings: string[] = [];
  const thresholded = batch.reports.some((r: GaReport) => r.metadata?.subjectToThresholding === true);
  if (thresholded) warnings.push("O Google aplicou limites de privacidade; parte dos dados pode estar oculta.");
  if (batch.reports.some((r: GaReport) => r.metadata?.dataLossFromOtherRow === true)) warnings.push("O Google agrupou dados de alta cardinalidade; alguns valores por página podem estar incompletos.");
  if (batch.reports.some((r: GaReport) => (r.metadata?.samplingMetadatas?.length || 0) > 0)) warnings.push("O Google informa que o relatório usa amostragem.");
  let activeUsers: number | null = null;
  if (query.realtime) {
    try {
      const realtime = await dataRequest(resource + ":runRealtimeReport", token, { metrics: [{ name: "activeUsers" }], limit: "1" });
      const rows = validatedRows(realtime, ["activeUsers"], 1);
      activeUsers = rows[0] ? count(rows[0].metricValues?.[0]?.value) : 0;
    } catch { warnings.push("Usuários ativos em tempo real indisponíveis; os dados históricos foram consultados."); }
  }
  // Property totals are queried independently, not fabricated by adding distinct
  // users or sessions from day/page rows. Realtime is property-wide.
  return { startDate: query.startDate, endDate: query.endDate, path: query.path, matchType: query.matchType,
    totals, daily, topPages, activeUsers, realtimeScope: "property", hosts: portalHosts, thresholded, warnings, generatedAt: new Date().toISOString() };
}
