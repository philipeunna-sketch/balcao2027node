// Provider secrets are encrypted independently of all other settings.
// Never derive the key from public identifiers or persist it in the database.
const prefix = "enc:ai:v1:";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const encryptionSecret = () => process.env.AI_INTEGRATOR_ENCRYPTION_KEY || process.env.SEO_ENCRYPTION_KEY || process.env.BALCAO_R2_ENCRYPTION_KEY || "";
export const aiEncryptionReady = () => encryptionSecret().length >= 32;
const aad = (provider: string) => encoder.encode("balcao-ai-integrator:v1:" + provider);
async function key() {
  if (!aiEncryptionReady()) throw new Error("Configure AI_INTEGRATOR_ENCRYPTION_KEY no servidor para salvar as chaves com segurança.");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", encoder.encode("balcao-ai-integrator:aes-gcm:v1:" + encryptionSecret())), "AES-GCM", false, ["encrypt", "decrypt"]);
}
export const isEncryptedAiKey = (value: string) => value.startsWith(prefix);
export async function encryptAiKey(value: string, provider: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(provider)}, await key(), encoder.encode(value)));
  return prefix + btoa(String.fromCharCode(...iv,...data));
}
export async function decryptAiKey(value: string, provider: string) {
  if (!isEncryptedAiKey(value)) throw new Error("Formato de chave de IA inválido.");
  const bytes = Uint8Array.from(atob(value.slice(prefix.length)), c=>c.charCodeAt(0));
  if (bytes.length < 29) throw new Error("Formato de chave de IA inválido.");
  return decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:aad(provider)},await key(),bytes.slice(12)));
}
