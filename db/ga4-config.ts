import { readPrivateSetting, writePortalSettings } from "./settings";
import { Ga4Error, parseGa4Credentials, parseGa4PropertyId, type Ga4Connection } from "../lib/ga4-data";

const CONFIG = "_private_ga4_service_account_credentials";
const ACTIVITY = "_private_ga4_activity";
const PREFIX = "enc:ga4:v1:";
const enc = new TextEncoder();
const aad = enc.encode("jornal-balcao:ga4-data:service-account:v1");
type Connection = Ga4Connection & { enabled: boolean; revision: string };
type Activity = { revision: string; lastTestAt: string; lastSyncAt: string };
export type Ga4State = { connection: Connection | null; activity: Activity | null };
const secret = () => process.env.GA4_ENCRYPTION_KEY || process.env.AI_INTEGRATOR_ENCRYPTION_KEY || process.env.SEO_ENCRYPTION_KEY || process.env.BALCAO_R2_ENCRYPTION_KEY || "";
export const ga4EncryptionReady = () => secret().length >= 32;
async function encryptionKey() {
  if (!ga4EncryptionReady()) throw new Ga4Error("Configure a chave de criptografia do servidor para salvar a integração GA4 com segurança.", 503);
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("jornal-balcao:ga4-data:aes-gcm:v1:" + secret())), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(value: Connection) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, await encryptionKey(), enc.encode(JSON.stringify(value))));
  return PREFIX + btoa(String.fromCharCode(...iv, ...bytes));
}
async function open(value: string): Promise<Connection> {
  try {
    if (!value.startsWith(PREFIX) || value.length > 50_000) throw new Error();
    const bytes = Uint8Array.from(atob(value.slice(PREFIX.length)), c => c.charCodeAt(0));
    if (bytes.length < 29) throw new Error();
    const plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: aad }, await encryptionKey(), bytes.slice(12)));
    const state = JSON.parse(plain) as Connection;
    if (typeof state.revision !== "string" || typeof state.enabled !== "boolean" || !state.account?.client_email || !state.account?.private_key) throw new Error();
    parseGa4PropertyId(state.propertyId);
    return state;
  } catch { throw new Ga4Error("Configuração GA4 indisponível. Confira a chave de criptografia no servidor.", 503); }
}
function readActivity(raw: string, revision: string): Activity {
  try {
    const a = JSON.parse(raw) as Activity;
    if (a?.revision === revision && typeof a.lastTestAt === "string" && typeof a.lastSyncAt === "string") return a;
  } catch { /* Missing or stale activity is not a completed sync. */ }
  return { revision, lastTestAt: "", lastSyncAt: "" };
}
export async function readGa4State(): Promise<Ga4State> {
  const [raw, meta] = await Promise.all([readPrivateSetting(CONFIG), readPrivateSetting(ACTIVITY)]);
  if (!raw) return { connection: null, activity: null };
  if (typeof raw !== "string") throw new Ga4Error("Configuração GA4 indisponível.", 503);
  const connection = await open(raw);
  return { connection, activity: readActivity(meta, connection.revision) };
}
export function publicGa4Config(state: Ga4State) {
  const c = state.connection;
  const activity = state.activity?.revision === c?.revision ? state.activity : null;
  return { propertyId: c?.propertyId || "", configured: Boolean(c), enabled: c?.enabled === true,
    credentialHint: c ? "Conta de serviço configurada" : "", encryptionReady: ga4EncryptionReady(),
    lastTestAt: activity?.lastTestAt || "", lastSyncAt: activity?.lastSyncAt || "" };
}
export async function draftGa4Connection(body: Record<string, unknown>, state: Ga4State): Promise<Connection> {
  const old = state.connection;
  const propertyId = body.propertyId === undefined ? old?.propertyId : parseGa4PropertyId(body.propertyId);
  if (!propertyId) throw new Ga4Error("Informe o ID numérico da propriedade GA4.");
  if (body.credentials !== undefined && typeof body.credentials !== "string") throw new Ga4Error("Informe o JSON da conta de serviço.");
  const supplied = typeof body.credentials === "string" ? body.credentials.trim() : "";
  const account = supplied ? await parseGa4Credentials(supplied) : old?.account;
  if (!account) throw new Ga4Error("Informe o JSON da conta de serviço do Google.");
  if (body.enabled !== undefined && typeof body.enabled !== "boolean") throw new Ga4Error("Estado da integração inválido.");
  const changed = !old || old.propertyId !== propertyId || old.account.client_email !== account.client_email || old.account.private_key !== account.private_key;
  return { propertyId, account, enabled: typeof body.enabled === "boolean" ? body.enabled : old?.enabled ?? true, revision: changed ? crypto.randomUUID() : old.revision };
}
export async function saveGa4Connection(connection: Connection, state: Ga4State): Promise<Ga4State> {
  const activity = state.activity?.revision === connection.revision ? state.activity : { revision: connection.revision, lastTestAt: "", lastSyncAt: "" };
  await writePortalSettings({ [CONFIG]: await seal(connection), [ACTIVITY]: JSON.stringify(activity) });
  return { connection, activity };
}
export async function markGa4Activity(revision: string, event: "test" | "sync"): Promise<Ga4State> {
  // Never overwrite credentials when a report finishes after reconfiguration.
  const current = await readGa4State();
  if (current.connection?.revision !== revision || !current.activity) return current;
  const activity = { ...current.activity, [event === "test" ? "lastTestAt" : "lastSyncAt"]: new Date().toISOString() };
  await writePortalSettings({ [ACTIVITY]: JSON.stringify(activity) });
  return { connection: current.connection, activity };
}
export async function removeGa4Connection(): Promise<Ga4State> {
  await writePortalSettings({ [CONFIG]: "", [ACTIVITY]: "" });
  return { connection: null, activity: null };
}
