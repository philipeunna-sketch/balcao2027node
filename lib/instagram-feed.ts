export const INSTAGRAM_USERNAME = "balcao.ofertas";
export const INSTAGRAM_API_VERSION = "v27.0";
const GRAPH = "https://graph.instagram.com";
export const INSTAGRAM_REFRESH_MS = 15 * 60_000;
const TOKEN_LIMIT = 4096;
const RESPONSE_LIMIT = 512_000;

export type InstagramPost = { id: string; title: string; caption: string; imageUrl: string; permalink: string; timestamp: string };
export type InstagramAccount = { accountId: string; username: typeof INSTAGRAM_USERNAME };
export type InstagramPublicFeed = { posts: InstagramPost[]; source: "official" | "fallback"; updatedAt: string; stale: boolean };
export class InstagramFeedError extends Error {
  constructor(message: string, public status = 400, public accountMismatch = false) { super(message); }
}
type Fetcher = typeof fetch;
const invalidToken = () => new InstagramFeedError("Informe um token de acesso do Instagram profissional, não a senha da conta.");
export function validateInstagramToken(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > TOKEN_LIMIT || !/^[A-Za-z0-9_.~+\/=-]{20,4096}$/.test(raw.trim())) throw invalidToken();
  return raw.trim();
}
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export function instagramAccountId(value: unknown) {
  const id = typeof value === "string" ? value : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
  return /^[1-9][0-9]{0,29}$/.test(id) ? id : "";
}
async function boundedJson(response: Pick<Response, "headers" | "body">, limit: number, status = 502) {
  const tooLarge = () => new InstagramFeedError("Resposta do Instagram acima do tamanho permitido.", status);
  if (Number(response.headers.get("content-length") || 0) > limit) { void response.body?.cancel().catch(() => undefined); throw tooLarge(); }
  const reader = response.body?.getReader();
  if (!reader) throw new InstagramFeedError("Resposta inválida.", status);
  const decoder = new TextDecoder();
  let text = "", size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) throw tooLarge();
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof InstagramFeedError) throw error;
    throw new InstagramFeedError("Resposta inválida ou consulta interrompida.", status);
  } finally { void reader.cancel().catch(() => undefined); reader.releaseLock(); }
}
export async function readInstagramAdminBody(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) throw new InstagramFeedError("Envie dados JSON.", 415);
  const value = await boundedJson(request, 12_000, 400);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InstagramFeedError("Dados inválidos.");
  return value;
}
async function graphGet(path: string, fields: string, token: string, performFetch: Fetcher, signal: AbortSignal, limit?: number) {
  // Only callers below construct path values; no URL or pagination link is
  // copied from Meta responses. The token is sent solely in the header.
  const url = new URL("/" + INSTAGRAM_API_VERSION + path, GRAPH);
  url.searchParams.set("fields", fields);
  if (limit !== undefined) url.searchParams.set("limit", String(limit));
  let response: Response;
  try {
    response = await performFetch(url, { method: "GET", redirect: "error", credentials: "omit", cache: "no-store",
      signal, headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
  } catch { throw new InstagramFeedError("Não foi possível consultar o Instagram. Tente novamente.", 502); }
  let value: unknown;
  try { value = await boundedJson(response, RESPONSE_LIMIT); } catch (error) {
    if (response.status === 401 || response.status === 403) throw new InstagramFeedError("Token expirado ou sem permissão. Renove o token do Instagram Login.", 422);
    throw error;
  }
  const payload = record(value), error = record(payload.error);
  // Meta errors can contain credential fragments or account information.
  // Never return/log the provider's raw error body or pagination links.
  if (!response.ok || Object.keys(error).length) {
    if (response.status === 401 || response.status === 403 || [102, 190, 10, 200].includes(Number(error.code)))
      throw new InstagramFeedError("Token expirado ou sem permissão. Renove o token do Instagram Login com instagram_business_basic.", 422);
    if (response.status === 429 || [4, 17, 32, 613].includes(Number(error.code)))
      throw new InstagramFeedError("O Instagram atingiu um limite temporário de consultas. Tente mais tarde.", 429);
    throw new InstagramFeedError("O Instagram não confirmou a consulta. Confira a integração profissional.", response.status >= 500 ? 502 : 422);
  }
  return payload;
}
export async function verifyInstagramAccount(raw: string, options: { performFetch?: Fetcher; signal?: AbortSignal; expectedId?: string } = {}): Promise<InstagramAccount> {
  const token = validateInstagramToken(raw);
  const result = await graphGet("/me", "user_id,username", token, options.performFetch || fetch, options.signal || AbortSignal.timeout(8_000));
  const accountId = instagramAccountId(result.user_id ?? result.id);
  if (!accountId || typeof result.username !== "string") throw new InstagramFeedError("A Meta não confirmou a identidade da conta profissional.", 422);
  if (result.username.toLowerCase() !== INSTAGRAM_USERNAME || options.expectedId && options.expectedId !== accountId)
    throw new InstagramFeedError("O token não pertence à conta profissional @balcao.ofertas previamente identificada.", 422, true);
  return { username: INSTAGRAM_USERNAME, accountId };
}
function safePublicUrl(raw: unknown, secret = ""): URL | null {
  if (typeof raw !== "string" || !raw || raw.length > 4500 || /[\x00-\x20\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hostname.endsWith(".") ||
      [...url.searchParams.keys()].some(key => /^(?:access[_-]?token|oauth[_-]?token|token|authorization|client[_-]?secret)$/i.test(key)) ||
      secret && (raw.includes(secret) || decodeURIComponent(raw).includes(secret))) return null;
    url.hash = "";
    return url;
  } catch { return null; }
}
function instagramPermalink(raw: unknown, secret: string) {
  const url = safePublicUrl(raw, secret);
  if (!url || !["instagram.com", "www.instagram.com"].includes(url.hostname) || !/^\/(?:p|reel|tv)\/[A-Za-z0-9_-]{3,100}\/?$/.test(url.pathname)) return "";
  return "https://www.instagram.com" + url.pathname.replace(/\/?$/, "/");
}
function instagramImage(raw: unknown, secret: string) {
  const url = safePublicUrl(raw, secret);
  if (!url || !["cdninstagram.com", "fbcdn.net"].some(host => url.hostname === host || url.hostname.endsWith("." + host)) ||
    !/\.(?:jpe?g|png|webp|avif)$/i.test(url.pathname)) return "";
  return url.href;
}
function text(raw: unknown, limit: number, secret: string) {
  if (typeof raw !== "string") return "";
  const source = secret ? raw.split(secret).join("") : raw;
  return source.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, limit);
}
function postTime(raw: unknown) {
  const ms = typeof raw === "string" ? Date.parse(raw) : NaN;
  return Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 24 * 60 * 60_000 ? new Date(ms).toISOString() : "";
}
export function normalizeInstagramPosts(raw: unknown, secret = ""): InstagramPost[] {
  if (!Array.isArray(raw) || raw.length > 100) throw new InstagramFeedError("O Instagram não retornou uma lista de publicações válida.", 502);
  const result: InstagramPost[] = [];
  for (const item of raw) {
    const value = record(item), id = instagramAccountId(value.id), permalink = instagramPermalink(value.permalink, secret), timestamp = postTime(value.timestamp);
    // Reels and videos are represented by their static thumbnail only. Never
    // retrieve, proxy or render their video/audio URL on the Jornal Balcão.
    const type = value.media_type;
    if (type !== "IMAGE" && type !== "VIDEO" && type !== "CAROUSEL_ALBUM") continue;
    const imageUrl = instagramImage(type === "VIDEO" ? value.thumbnail_url : value.media_url, secret) ||
      (type === "CAROUSEL_ALBUM" ? instagramImage(value.thumbnail_url, secret) : "");
    if (!id || !permalink || !timestamp || !imageUrl || secret && id.includes(secret)) continue;
    const caption = text(value.caption, 2200, secret);
    const title = (caption.split(/\r?\n/).find(line => line.trim()) || "Publicação de Balcão Ofertas").replace(/\s+/g, " ").trim().slice(0, 120);
    result.push({ id, title, caption, imageUrl, permalink, timestamp });
  }
  const usedIds = new Set<string>(), links = new Set<string>();
  return result.sort((a,b) => b.timestamp.localeCompare(a.timestamp) || a.id.localeCompare(b.id))
    .filter(post => {
      if (usedIds.has(post.id) || links.has(post.permalink)) return false;
      usedIds.add(post.id); links.add(post.permalink); return true;
    }).slice(0, 5);
}
export async function fetchInstagramFeed(token: string, options: { performFetch?: Fetcher; expectedId?: string } = {}) {
  const performFetch = options.performFetch || fetch, signal = AbortSignal.timeout(10_000);
  const account = await verifyInstagramAccount(token, { performFetch, signal, expectedId: options.expectedId });
  const payload = await graphGet("/" + account.accountId + "/media", "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp", token, performFetch, signal, 10);
  return { account, posts: normalizeInstagramPosts(payload.data, token) };
}
