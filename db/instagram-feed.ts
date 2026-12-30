import { ensureSettingsTable, writePortalSettings } from "./settings";
import { fetchInstagramFeed, normalizeInstagramPosts, validateInstagramToken, instagramAccountId, InstagramFeedError, INSTAGRAM_USERNAME, INSTAGRAM_REFRESH_MS, type InstagramPost, type InstagramPublicFeed } from "../lib/instagram-feed";

const CONFIG_KEY = "_private_instagram_feed_access_token_credentials";
const STATE_KEY = "_private_instagram_feed_state";
const PREFIX = "enc:instagram:v1:";
const encoder = new TextEncoder(), aad = encoder.encode("jornal-balcao:instagram-feed:access-token:v1");
const secret = () => process.env.INSTAGRAM_FEED_ENCRYPTION_KEY || process.env.AI_INTEGRATOR_ENCRYPTION_KEY || process.env.SEO_ENCRYPTION_KEY || process.env.BALCAO_R2_ENCRYPTION_KEY || "";
export const instagramEncryptionReady = () => secret().length >= 32;
type Connection = { accessToken: string; accountId: string; revision: string };
type State = { revision: string; accountId: string; enabled: boolean; posts: InstagramPost[]; updatedAt: string; lastTestAt: string; lastError: string;
  nextRefreshAt: number; lockUntil: number; lockId: string; lastAttemptAt: number };
type Snapshot = { config: string; state: State | null; rawState: string };
const REVISION = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const FALLBACK: InstagramPublicFeed = { posts: [], source: "fallback", updatedAt: "", stale: false };
const EMPTY_OFFICIAL: InstagramPublicFeed = { posts: [], source: "official", updatedAt: "", stale: true };
const genericError = "Não foi possível sincronizar as publicações. Confira a conexão do Instagram.";
const encryptionError = "A chave de criptografia do servidor precisa ser configurada ou restaurada.";
const safeError = (error: unknown) => error instanceof InstagramFeedError ? error.message : genericError;
const epoch = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
const date = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : "";
async function key() {
  if (!instagramEncryptionReady()) throw new InstagramFeedError(encryptionError, 503);
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", encoder.encode("jornal-balcao:instagram-feed:aes-gcm:v1:" + secret())), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(connection: Connection) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, await key(), encoder.encode(JSON.stringify(connection))));
  return PREFIX + btoa(String.fromCharCode(...iv, ...cipher));
}
async function open(snapshot: Snapshot): Promise<Connection> {
  try {
    if (!snapshot.state || !snapshot.config.startsWith(PREFIX) || snapshot.config.length > 12_000) throw new Error();
    const bytes = Uint8Array.from(atob(snapshot.config.slice(PREFIX.length)), c => c.charCodeAt(0));
    if (bytes.length < 29) throw new Error();
    const connection = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: aad }, await key(), bytes.slice(12)))) as Connection;
    if (connection.revision !== snapshot.state.revision || connection.accountId !== snapshot.state.accountId) throw new Error();
    validateInstagramToken(connection.accessToken);
    return connection;
  } catch { throw new InstagramFeedError(encryptionError, 503); }
}
function parseJson(value: string) { try { return JSON.parse(value); } catch { return null; } }
function parseState(raw: string): State | null {
  const state = parseJson(raw) as Partial<State> | null;
  if (!state || typeof state.revision !== "string" || !REVISION.test(state.revision) || !instagramAccountId(state.accountId) || typeof state.enabled !== "boolean") return null;
  // Validate even persisted URLs before returning public references; DB state
  // alone never authorizes arbitrary hosts or playback of video/audio.
  let posts: InstagramPost[] = [];
  if (Array.isArray(state.posts)) {
    try { posts = normalizeInstagramPosts(state.posts.slice(0, 5).map(p => ({ id: p?.id, caption: p?.caption, media_type: "IMAGE", media_url: p?.imageUrl, permalink: p?.permalink, timestamp: p?.timestamp }))); }
    catch { posts = []; }
  }
  return { revision: state.revision, accountId: state.accountId!, enabled: state.enabled, posts, updatedAt: date(state.updatedAt), lastTestAt: date(state.lastTestAt),
    lastError: typeof state.lastError === "string" ? state.lastError.replace(/[\x00-\x1f]/g, " ").slice(0, 300) : "",
    nextRefreshAt: epoch(state.nextRefreshAt), lockUntil: epoch(state.lockUntil), lockId: typeof state.lockId === "string" && REVISION.test(state.lockId) ? state.lockId : "", lastAttemptAt: epoch(state.lastAttemptAt) };
}
async function snapshot(): Promise<Snapshot> {
  await ensureSettingsTable();
  const { env } = await import("cloudflare:workers");
  const result = await env.DB.prepare("SELECT setting_key AS key, setting_value AS value FROM portal_settings WHERE setting_key IN (?,?)")
    .bind(CONFIG_KEY, STATE_KEY).all<{key: string; value: string}>();
  const rawConfig = result.results.find(row => row.key === CONFIG_KEY)?.value || "";
  const rawState = result.results.find(row => row.key === STATE_KEY)?.value || "";
  const config = parseJson(rawConfig);
  return { config: typeof config === "string" ? config : "", state: parseState(rawState), rawState };
}
async function compareAndSet(before: Snapshot, state: State) {
  if (!before.rawState) return false;
  const { env } = await import("cloudflare:workers");
  const now = new Date().toISOString();
  const result = await env.DB.prepare("UPDATE portal_settings SET setting_value=?, updated_at=? WHERE setting_key=? AND setting_value=?")
    .bind(JSON.stringify(state), now, STATE_KEY, before.rawState).run();
  return result.meta.changes === 1;
}
async function updateClaim(revision: string, lockId: string, update: (state: State) => State) {
  // Keep credential replacement/removal authoritative. A late response from
  // an older token must never resurrect its configuration or public posts.
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await snapshot();
    if (!current.config || !current.state || current.state.revision !== revision || current.state.lockId !== lockId) return;
    if (await compareAndSet(current, update(current.state))) return;
  }
}
function configFor(value: Snapshot) {
  const configured = Boolean(value.config), state = value.state;
  return { configured, enabled: configured && state?.enabled === true, username: INSTAGRAM_USERNAME, accountId: configured ? state?.accountId || "" : "",
    encryptionReady: instagramEncryptionReady(), lastTestAt: configured ? state?.lastTestAt || "" : "", lastSyncAt: configured ? state?.updatedAt || "" : "",
    lastError: configured ? (!instagramEncryptionReady() ? encryptionError : state?.lastError || (!state ? genericError : "")) : "", postCount: configured ? state?.posts.length || 0 : 0 };
}
export async function getInstagramFeedConfig() { return configFor(await snapshot()); }
function publicFeed(value: Snapshot): InstagramPublicFeed {
  if (!value.config || value.state?.enabled === false) return { ...FALLBACK };
  if (!value.state) return { ...EMPTY_OFFICIAL };
  return { source: "official", posts: value.state.posts, updatedAt: value.state.updatedAt,
    stale: !value.state.updatedAt || Boolean(value.state.lastError) || Date.now() - Date.parse(value.state.updatedAt) > INSTAGRAM_REFRESH_MS };
}
function tokenFrom(body: Record<string, unknown>) {
  if (body.accessToken === undefined || body.accessToken === "") return "";
  return validateInstagramToken(body.accessToken);
}
export async function saveInstagramFeed(body: Record<string, unknown>) {
  const previous = await snapshot();
  if (body.enabled !== undefined && typeof body.enabled !== "boolean") throw new InstagramFeedError("Estado da integração inválido.");
  const supplied = tokenFrom(body);
  // Pausing an expired/revoked credential must never require a Meta call.
  // Clearing the current lock also prevents its in-flight read from winning.
  if (!supplied && body.enabled === false) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const value = attempt === 0 ? previous : await snapshot();
      if (!value.config) return configFor(value);
      if (!value.state) throw new InstagramFeedError("Configuração indisponível. Remova a integração para desativá-la.", 503);
      if (await compareAndSet(value, { ...value.state, enabled: false, lockId: "", lockUntil: 0 })) return configFor(await snapshot());
    }
    throw new InstagramFeedError("A configuração mudou durante a operação. Tente novamente.", 409);
  }
  const current = supplied ? null : previous.config ? await open(previous) : null;
  const accessToken = supplied || current?.accessToken;
  if (!accessToken) throw new InstagramFeedError("Informe o token oficial do Instagram Login.");
  if (!instagramEncryptionReady()) throw new InstagramFeedError(encryptionError, 503);
  const result = await fetchInstagramFeed(accessToken, { expectedId: current?.accountId });
  const now = Date.now(), timestamp = new Date(now).toISOString(), revision = crypto.randomUUID();
  const connection: Connection = { accessToken, accountId: result.account.accountId, revision };
  const state: State = { revision, accountId: connection.accountId, enabled: typeof body.enabled === "boolean" ? body.enabled : previous.state?.enabled ?? true,
    posts: result.posts, updatedAt: timestamp, lastTestAt: timestamp, lastError: "", nextRefreshAt: now + INSTAGRAM_REFRESH_MS,
    lockUntil: 0, lockId: "", lastAttemptAt: now };
  const config = await seal(connection);
  await writePortalSettings({ [CONFIG_KEY]: config, [STATE_KEY]: state });
  return configFor({ config, state, rawState: JSON.stringify(state) });
}
export async function testInstagramFeed(body: Record<string, unknown>) {
  const previous = await snapshot();
  const supplied = tokenFrom(body);
  const current = supplied ? null : previous.config ? await open(previous) : null;
  const accessToken = supplied || current?.accessToken;
  if (!accessToken) throw new InstagramFeedError("Informe o token oficial do Instagram Login.");
  const result = await fetchInstagramFeed(accessToken, { expectedId: current?.accountId });
  const timestamp = new Date().toISOString();
  // A token supplied in a test is a draft, not a saved credential.
  if (current) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const value = await snapshot();
      if (value.state?.revision !== current.revision) break;
      if (await compareAndSet(value, { ...value.state, lastTestAt: timestamp })) break;
    }
  }
  return { config: configFor(await snapshot()), testedAt: timestamp, testedUsername: result.account.username, testedAccountId: result.account.accountId, testedPostCount: result.posts.length };
}
async function refresh(before: Snapshot, manual: boolean) {
  const state = before.state, now = Date.now();
  if (!before.config || !state?.enabled) return { snapshot: before, refreshed: false };
  if (state.lockUntil > now || (manual ? now - state.lastAttemptAt < 20_000 : state.nextRefreshAt > now))
    return { snapshot: before, refreshed: false };
  const lockId = crypto.randomUUID();
  const locked: State = { ...state, lockId, lockUntil: now + 25_000, lastAttemptAt: now, nextRefreshAt: now + INSTAGRAM_REFRESH_MS };
  if (!await compareAndSet(before, locked)) return { snapshot: await snapshot(), refreshed: false };
  let failure: InstagramFeedError | null = null;
  try {
    const connection = await open(before);
    const result = await fetchInstagramFeed(connection.accessToken, { expectedId: connection.accountId });
    const timestamp = new Date().toISOString();
    await updateClaim(state.revision, lockId, current => ({ ...current, posts: result.posts, updatedAt: timestamp, lastError: "", lockId: "", lockUntil: 0 }));
  } catch (error) {
    failure = new InstagramFeedError(safeError(error), error instanceof InstagramFeedError ? error.status : 502, error instanceof InstagramFeedError && error.accountMismatch);
    // A transient failure preserves the last successful official feed. A
    // confirmed changed account is different: stop displaying those posts.
    await updateClaim(state.revision, lockId, current => ({ ...current, ...(failure?.accountMismatch ? { posts: [], updatedAt: "" } : {}),
      lastError: failure!.message, lockId: "", lockUntil: 0 }));
  }
  return { snapshot: await snapshot(), refreshed: !failure, failure };
}
export async function syncInstagramFeed() {
  const before = await snapshot();
  if (!before.config || !before.state?.enabled) throw new InstagramFeedError("Configure e habilite a integração do Instagram primeiro.");
  const result = await refresh(before, true);
  if (result.failure) throw result.failure;
  return { config: configFor(result.snapshot), refreshed: result.refreshed };
}
export async function readPublicInstagramFeed() {
  const before = await snapshot();
  if (!before.config || !before.state?.enabled) return publicFeed(before);
  try { return publicFeed((await refresh(before, false)).snapshot); }
  catch { return { ...publicFeed(before), stale: true }; }
}
export async function removeInstagramFeed() {
  await writePortalSettings({ [CONFIG_KEY]: "", [STATE_KEY]: null });
  return configFor({ config: "", state: null, rawState: "" });
}
