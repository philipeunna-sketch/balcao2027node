export class AiConfigError extends Error {}
const invalidBase = () => new AiConfigError("Informe uma URL HTTPS pública e válida para a API TokenShop (sem credenciais).");
const blockedSuffixes = [".localhost",".local",".internal",".lan",".home",".test",".invalid",".example",".onion",".arpa",".corp"];
export function normalizeTokenShopBase(input: unknown): string {
  if (typeof input !== "string" || input.length > 500 || /[\x00-\x20%\\]/.test(input.trim()) || /\/(?:\.|\.\.)(?:\/|$)/.test(input.trim())) throw invalidBase();
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw invalidBase(); }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port ||
      hostname.endsWith(".") || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(hostname) ||
      blockedSuffixes.some(s=>hostname.endsWith(s)) || /(?:^|\.)localhost(?:\.|$)/.test(hostname) ||
      /[%\\]/.test(url.pathname) || !/^\/[A-Za-z0-9._~/-]*$/.test(url.pathname)) throw invalidBase();
  return url.origin + url.pathname.replace(/\/+$/, "");
}
export function publicDnsAddress(value: string) {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) {
    const [a,b,c,d] = value.split(".").map(Number);
    if ([a,b,c,d].some(n=>n>255)) return false;
    // Reject all non-global/special IPv4 ranges, including CGNAT/docs/benchmark.
    return a!==0 && a!==10 && a!==127 && a<224 && !(a===100&&b>=64&&b<=127) && !(a===169&&b===254) &&
      !(a===172&&b>=16&&b<=31) && !(a===192&&(b===0||b===168||b===88&&c===99)) &&
      !(a===198&&(b===18||b===19||b===51&&c===100)) && !(a===203&&b===0&&c===113);
  }
  // Only global-unicast IPv6; reject IPv4 mapped, ULA, link local, multicast, documentation, 6to4 and Teredo.
  if (!/^[0-9a-f:]+$/i.test(value) || !/^[23][0-9a-f]{3}:/i.test(value)) return false;
  let canonical:string;
  try { canonical=new URL("https://["+value+"]/").hostname.slice(1,-1); } catch { return false; }
  const [first,second]=canonical.split(":").map(part=>parseInt(part||"0",16));
  if(first===0x2001&&(second<0x200||second===0xdb8))return false;
  return first!==0x2002&&first!==0x3fff;
}
export async function assertPublicProviderDns(baseUrl: string) {
  const host = new URL(normalizeTokenShopBase(baseUrl)).hostname;
  const records = await Promise.all([1,28].map(async type=>{
    const dns = new URL("https://cloudflare-dns.com/dns-query");
    dns.searchParams.set("name",host); dns.searchParams.set("type",String(type));
    const result = await fetch(dns,{headers:{Accept:"application/dns-json"},redirect:"error",signal:AbortSignal.timeout(5000)});
    if (!result.ok) throw new AiConfigError("Não foi possível validar o DNS público da API TokenShop.");
    const payload = await result.json() as {Status?:number;Answer?:Array<{type:number;data:string}>};
    if (payload.Status !== 0 || !Array.isArray(payload.Answer ?? [])) throw new AiConfigError("O endereço da API TokenShop não possui DNS público válido.");
    return (payload.Answer ?? []).filter(a=>a.type===1||a.type===28).map(a=>a.data);
  })).catch(()=>{throw new AiConfigError("Não foi possível validar o DNS público da API TokenShop.");});
  if (!records.flat().length || !records.flat().every(publicDnsAddress)) throw new AiConfigError("O endereço da API TokenShop precisa resolver apenas para endereços públicos.");
}
