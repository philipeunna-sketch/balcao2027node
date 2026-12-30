import { parse, parseFragment, type DefaultTreeAdapterTypes as T } from "parse5";
import { fetchPublicNewsHtml, validateNewsSourceUrl, NewsSourceError, NEWS_SOURCE_MAX_BYTES } from "./news-from-url";
import { publicDnsAddress } from "./ai-provider-network";
import { dealStores } from "./deals";

type Element = T.Element;
type Obj = Record<string, unknown>;
type Fetcher = typeof fetch;
const obj = (value: unknown): Obj => value && typeof value === "object" && !Array.isArray(value) ? value as Obj : {};
const arr = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
const attr = (el: Element, key: string) => el.attrs.find(a => a.name.toLowerCase() === key)?.value || "";
const AGENT = "JornalBalcaoImporter";
const OWN = new Set(["jornalbalcao.com.br", "www.jornalbalcao.com.br", "portal-balcao.philipeunna.chatgpt.site", "cloudflare-dns.com"]);
const BLOCKED = /(?:\bpaywall\b|\baccess[-_ ]denied\b|subscriber[-_ ]only|content[-_ ]restricted|cf-chl|captcha[-_ ]challenge)/i;
const ACCESS_MESSAGE = /(?:faça login para (?:continuar|ver o produto|acessar)|(?:acesso|produto|conteúdo) exclusivo (?:para|de) (?:membros|assinantes)|sign in to (?:continue|view this product)|verify (?:that )?you are (?:a )?human|verifique (?:se |que )?você é humano|attention required.*cloudflare)/i;
const disallows = (value: string) => /(?:^|[,;\s])(?:none|noindex|nosnippet|noai|max-snippet\s*:\s*0)(?:$|[,;\s])/i.test(value);
export class DealSourceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const unavailable = () => new DealSourceError("A loja não permite a consulta automática ou exige acesso autorizado. Cadastre os dados manualmente.", 422);

function walk(root: T.Node) {
  const queue: [T.Node, number][] = [[root, 0]];
  const result: Element[] = [];
  let count = 0;
  while (queue.length) {
    const [node, depth] = queue.pop()!;
    if (++count > 60_000 || depth > 120) throw new DealSourceError("Estrutura da página muito complexa.", 422);
    if ("tagName" in node) result.push(node);
    if ("childNodes" in node) for (let i = node.childNodes.length - 1; i >= 0; i--) queue.push([node.childNodes[i], depth + 1]);
  }
  return result;
}
function textOf(root: T.Node, limit = 2000, visible = false) {
  const stack: T.Node[] = [root];
  let out = "", count = 0;
  while (stack.length && out.length < limit && ++count < 60_000) {
    const node = stack.pop()!;
    if (visible && "tagName" in node && (["script", "style", "template", "noscript", "iframe", "svg", "form"].includes(node.tagName) ||
      node.attrs.some(a => a.name === "hidden") || attr(node, "aria-hidden") === "true" || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attr(node, "style")))) continue;
    if (node.nodeName === "#text" && "value" in node) out += node.value;
    else if ("childNodes" in node) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  return out.slice(0, limit);
}
export function cleanDealText(value: unknown, limit: number) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const raw = String(value).slice(0, limit * 4);
  return textOf(parseFragment(raw), limit * 2, true).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}
const typeIs = (value: Obj, type: string) => arr(value["@type"]).some(x => typeof x === "string" && x.split(/[\/#]/).pop()?.toLowerCase() === type.toLowerCase());
function productNodes(elements: Element[]) {
  const products: Obj[] = [];
  let inspected = 0;
  for (const node of elements.filter(el => el.tagName === "script" && /(?:^|;)application\/ld\+json(?:;|$)/i.test(attr(el, "type").replace(/\s/g, ""))).slice(0, 40)) {
    const raw = textOf(node, 200_001);
    if (raw.length > 200_000) continue;
    let value: unknown;
    try { value = JSON.parse(raw); } catch { continue; }
    const stack: [unknown, number][] = [[value, 0]];
    while (stack.length) {
      const [entry, depth] = stack.pop()!;
      if (++inspected > 20_000 || depth > 30) throw new DealSourceError("Metadados do produto muito complexos.", 422);
      if (Array.isArray(entry)) { for (const child of entry) stack.push([child, depth + 1]); continue; }
      const record = obj(entry);
      if (record.isAccessibleForFree === false || record.isAccessibleForFree === "false") throw unavailable();
      if (typeIs(record, "Product") && cleanDealText(record.name, 180)) products.push(record);
      // Product pages may contain recommendations. Favor Product at the graph
      // root / mainEntity; nested recommendations aren't standalone evidence.
      for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemOffered"]) if (record[key]) stack.push([record[key], depth + 1]);
    }
  }
  return products;
}
const fold = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function matchingProduct(products: Obj[], page: URL, name: string) {
  if (!products.length) return null;
  const merge = (selected: Obj[]) => selected.length === 1 ? selected[0] : {
    ...selected[0],
    offers: selected.flatMap(p => arr(p.offers)),
    image: selected.flatMap(p => arr(p.image)),
  };
  const unique = new Map(products.map(p => [fold(cleanDealText(p.name, 180)), p]));
  if (unique.size === 1) return merge(products);
  const matching = products.filter(p => {
    const candidate = cleanDealText(p.name, 180);
    if (name && fold(name) === fold(candidate)) return true;
    return [p.url, p["@id"], obj(p.mainEntityOfPage)["@id"]].some(value => {
      if (typeof value !== "string") return false;
      try { const url = new URL(value, page); return url.origin === page.origin && url.pathname.replace(/\/$/, "") === page.pathname.replace(/\/$/, "") && !url.hash; } catch { return false; }
    });
  });
  const matched = new Map(matching.map(p => [fold(cleanDealText(p.name, 180)), p]));
  if (matched.size !== 1) throw new DealSourceError("A página contém vários produtos sem um item principal identificável. Use o link direto de um produto.", 422);
  return merge(matching);
}
function cents(raw: unknown): number | null {
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  const value = String(raw).trim();
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(value)) return null;
  const n = Math.round(Number(value.replace(",", ".")) * 100);
  return Number.isSafeInteger(n) && n > 0 && n <= 100_000_000 ? n : null;
}
function priceEvidence(product: Obj | null, metadata: (name: string) => string[]) {
  const amounts: number[] = [];
  let conflicting = false;
  for (const value of arr(product?.offers)) {
    const offer = obj(value);
    // AggregateOffer low/high, installments or non-BRL values are not the
    // current total product price. Never infer a currency or parse free text.
    if (typeIs(offer, "AggregateOffer")) { conflicting = true; continue; }
    if (typeof offer.priceValidUntil === "string" && /^\d{4}-\d{2}-\d{2}/.test(offer.priceValidUntil) &&
      offer.priceValidUntil.slice(0, 10) < new Date().toISOString().slice(0, 10)) { conflicting = true; continue; }
    const price = String(offer.priceCurrency || "").toUpperCase() === "BRL" ? cents(offer.price) : null;
    if (price === null) conflicting = true; else amounts.push(price);
  }
  const metaPrices = [...metadata("product:price:amount"), ...metadata("og:price:amount")];
  const metaCurrencies = [...metadata("product:price:currency"), ...metadata("og:price:currency")];
  if (metaPrices.length) {
    if (!metaCurrencies.length || metaCurrencies.some(c => c.toUpperCase() !== "BRL")) conflicting = true;
    else for (const value of metaPrices) { const price = cents(value); if (price === null) conflicting = true; else amounts.push(price); }
  }
  return !conflicting && amounts.length && new Set(amounts).size === 1 ? amounts[0] : null;
}
function imageRef(value: unknown, base: URL): string {
  if (typeof value !== "string" || value.length > 2000) return "";
  try { return validateNewsSourceUrl(value, base).href; } catch { return ""; }
}
function nameOf(value: unknown) { return cleanDealText(typeof value === "object" ? obj(value).name : value, 180); }
function factualFields(product: Obj | null) {
  if (!product) return [];
  const fields: [string,string][] = [["brand", "Marca"], ["model", "Modelo"], ["sku", "SKU"], ["mpn", "Código do fabricante"],
    ["manufacturer", "Fabricante"], ["color", "Cor"], ["size", "Tamanho"], ["material", "Material"], ["gtin", "GTIN"], ["gtin13", "EAN"]];
  const facts = fields.flatMap(([key,label]) => { const value = nameOf(product[key]); return value ? [label + ": " + value] : []; });
  for (const value of arr(product.additionalProperty).slice(0, 16)) {
    const prop = obj(value), name = cleanDealText(prop.name, 60), fact = cleanDealText(prop.value, 160), unit = cleanDealText(prop.unitText, 20);
    if (name && fact) facts.push(name + ": " + fact + (unit ? " " + unit : ""));
  }
  return [...new Set(facts)].slice(0, 20);
}
export function extractDealDraft(html: string, original: URL, resolved: URL) {
  if (html.length > NEWS_SOURCE_MAX_BYTES) throw new DealSourceError("Página acima do tamanho máximo.", 413);
  const doc = parse(html), all = walk(doc), head = all.find(el => el.tagName === "head");
  const metas = head ? walk(head).filter(el => el.tagName === "meta") : [];
  const metadata = (name: string) => metas.filter(el => [attr(el, "name"), attr(el, "property"), attr(el, "itemprop")].some(key => key.toLowerCase() === name))
    .map(el => attr(el, "content").trim()).filter(Boolean);
  if (metas.some(el => /^(?:robots|googlebot|bingbot|jornalbalcaoimporter)$/i.test(attr(el, "name")) && disallows(attr(el, "content")))) throw unavailable();
  if (metadata("isaccessibleforfree").some(x => /^(?:false|0)$/i.test(x))) throw unavailable();
  if (all.some(el => BLOCKED.test(attr(el, "class") + " " + attr(el, "id")) || /^(?:true|1|required)$/i.test(attr(el, "data-paywall")))) throw unavailable();
  const body = all.find(el => el.tagName === "body");
  if (body && ACCESS_MESSAGE.test(textOf(body, 35_000, true))) throw unavailable();
  const heading = all.find(el => el.tagName === "h1");
  const headline = cleanDealText(heading ? textOf(heading, 500, true) : "", 180);
  const ogTitle = cleanDealText(metadata("og:title")[0], 180);
  const product = matchingProduct(productNodes(all), resolved, headline || ogTitle);
  const productMarker = metadata("og:type").some(x => /^product(?:[.:]|$)/i.test(x)) ||
    all.some(el => /(?:^|\/)Product$/i.test(attr(el, "itemtype"))) || metadata("product:price:amount").length > 0;
  if (!product && !productMarker) throw new DealSourceError("Não encontramos metadados verificáveis de um produto. Use o link direto da oferta.", 422);
  const title = cleanDealText(product?.name, 180) || headline || ogTitle;
  if (!title) throw new DealSourceError("Não foi possível confirmar o título do produto.", 422);
  const merchant = dealStores.find(([, domain]) => resolved.hostname === domain || resolved.hostname.endsWith("." + domain))?.[0] ||
    cleanDealText(metadata("og:site_name")[0], 80) || resolved.hostname.replace(/^www\./, "").slice(0, 80);
  const candidates = arr(product?.image).flatMap(value => typeof value === "string" ? [value] : [obj(value).contentUrl, obj(value).url, obj(value)["@id"]]);
  candidates.push(...metadata("og:image:secure_url"), ...metadata("og:image"), ...metadata("twitter:image"), ...metadata("twitter:image:src"));
  const images = [...new Set(candidates.map(value => imageRef(value, resolved)).filter(Boolean))].slice(0, 6);
  const priceCents = priceEvidence(product, metadata);
  return { draft: { title, merchant, sourceUrl: original.href, affiliateUrl: "", imageUrl: "", priceCents,
    priceNote: priceCents === null ? "Preço não confirmado; consulte a loja." : "Preço informado pela loja; confirme no site.",
    description: "", foundAt: new Date().toISOString(), source: "Importação por link" },
    images, facts: factualFields(product), resolvedUrl: resolved.href, requiresImageAuthorization: images.length > 0 };
}

async function boundedText(response: Response, max: number) {
  if (Number(response.headers.get("content-length") || 0) > max || !response.body) { void response.body?.cancel(); throw unavailable(); }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, content = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > max) throw unavailable();
      content += decoder.decode(part.value, { stream: true });
    }
    return content + decoder.decode();
  } finally { void reader.cancel().catch(() => undefined); reader.releaseLock(); }
}
type Rule = { allow: boolean; pattern: string };
export function robotsAllows(text: string, path: string) {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let group: { agents: string[]; rules: Rule[] } | undefined;
  for (const raw of text.split(/\r?\n/).slice(0, 20_000)) {
    const m = /^\s*([^:#]+):\s*(.*?)\s*(?:#.*)?$/.exec(raw);
    if (!m) continue;
    const key = m[1].trim().toLowerCase(), value = m[2].trim();
    if (key === "user-agent") {
      if (!group || group.rules.length) { group = { agents: [], rules: [] }; groups.push(group); }
      group.agents.push(value.toLowerCase());
    } else if (group && (key === "allow" || key === "disallow") && value && value.length <= 2000) group.rules.push({ allow: key === "allow", pattern: value });
  }
  const specific = groups.filter(g => g.agents.some(a => a !== "*" && a && AGENT.toLowerCase().includes(a)));
  const selected = specific.length ? specific : groups.filter(g => g.agents.includes("*"));
  let matched: Rule | null = null, longest = -1;
  for (const rule of selected.flatMap(g => g.rules)) {
    // Avoid constructing regex from untrusted robots.txt. Each '*' consumes an
    // arbitrary span, '%' retains URL bytes, '$' anchors the end.
    const end = rule.pattern.endsWith("$"), value = end ? rule.pattern.slice(0, -1) : rule.pattern;
    const parts = value.split("*"); let position = parts[0].length;
    if (!path.startsWith(parts[0])) continue;
    let valid = true;
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (end && i === parts.length - 1) {
        if (!path.endsWith(part) || path.length - part.length < position) valid = false;
        position = path.length;
      } else {
        const next = path.indexOf(part, position);
        if (next < 0) { valid = false; break; } position = next + part.length;
      }
    }
    if (!valid || (end && position !== path.length)) continue;
    const length = value.replace(/\*/g, "").length;
    if (length > longest || length === longest && rule.allow) { matched = rule; longest = length; }
  }
  return matched?.allow !== false;
}
async function imagesWithPublicDns(images: string[], performFetch: Fetcher, signal: AbortSignal) {
  const hosts = [...new Set(images.map(image => new URL(image).hostname))];
  const checked = await Promise.all(hosts.map(async host => {
    try {
      const answers = await Promise.all([1, 28].map(async type => {
        const url = new URL("https://cloudflare-dns.com/dns-query");
        url.searchParams.set("name", host); url.searchParams.set("type", String(type));
        const response = await performFetch(url, { headers: { Accept: "application/dns-json" }, redirect: "manual", credentials: "omit", signal });
        if (!response.ok) throw unavailable();
        const data = JSON.parse(await boundedText(response, 65_536)) as { Status?: number; Answer?: Array<{ type: number; data: string }> };
        if (data.Status !== 0 || !Array.isArray(data.Answer ?? [])) throw unavailable();
        return (data.Answer ?? []).filter(a => a.type === 1 || a.type === 28).map(a => a.data);
      }));
      const values = answers.flat();
      return values.length && values.every(v => typeof v === "string" && publicDnsAddress(v)) ? host : "";
    } catch { return ""; }
  }));
  const allowed = new Set(checked.filter(Boolean));
  return images.filter(image => allowed.has(new URL(image).hostname));
}
export async function fetchDealDraft(raw: unknown, options: { performFetch?: Fetcher; signal?: AbortSignal; denyHosts?: ReadonlySet<string> } = {}) {
  let original: URL;
  try { original = validateNewsSourceUrl(raw); } catch { throw new DealSourceError("Informe uma URL HTTPS pública de um produto, sem credenciais."); }
  const signal = options.signal || AbortSignal.timeout(18_000), performFetch = options.performFetch || fetch;
  const robots = new Map<string, string>();
  let policyError: DealSourceError | undefined;
  const guarded: Fetcher = async (input, init) => {
    const url = input instanceof URL ? input : new URL(typeof input === "string" ? input : input.url);
    if (url.origin === "https://cloudflare-dns.com" && url.pathname === "/dns-query") return performFetch(input, init);
    // The shared transport has already verified public DNS for this host.
    // Robots checks use the same protected Worker fetch; never follow a
    // robots redirect to an unchecked origin.
    try {
      if (!robots.has(url.origin)) {
        const response = await performFetch(new URL("/robots.txt", url), { method: "GET", headers: { Accept: "text/plain", "User-Agent": AGENT + "/1.0" }, redirect: "manual", credentials: "omit", signal });
        if (response.status === 404 || response.status === 410) { void response.body?.cancel(); robots.set(url.origin, ""); }
        else {
          if (!response.ok || !/^text\/plain(?:\s*;|$)/i.test(response.headers.get("content-type") || "")) { void response.body?.cancel(); throw unavailable(); }
          robots.set(url.origin, await boundedText(response, 128_000));
        }
      }
      if (!robotsAllows(robots.get(url.origin) || "", url.pathname + url.search)) throw unavailable();
    } catch { policyError = unavailable(); throw policyError; }
    const headers = new Headers(init?.headers); headers.set("User-Agent", AGENT + "/1.0");
    const result = await performFetch(input, { ...init, headers });
    if (disallows(result.headers.get("x-robots-tag") || "")) { void result.body?.cancel(); policyError = unavailable(); throw policyError; }
    return result;
  };
  try {
    const result = await fetchPublicNewsHtml(original.href, { performFetch: guarded, signal, denyHosts: new Set([...OWN, ...(options.denyHosts || [])]) });
    const draft = extractDealDraft(result.html, original, result.url);
    // Do not retrieve image bodies or upload them. Only public DNS candidates
    // may be presented as references for a later explicit rights confirmation.
    draft.images = await imagesWithPublicDns(draft.images, performFetch, signal);
    draft.requiresImageAuthorization = draft.images.length > 0;
    return draft;
  } catch (error) {
    if (policyError) throw policyError;
    if (error instanceof DealSourceError) throw error;
    if (error instanceof NewsSourceError) throw new DealSourceError(error.status === 413 ? "Página acima do tamanho máximo." :
      error.status === 400 ? "URL, DNS ou redirecionamento público inválido." : "A loja não retornou uma página de produto acessível. Cadastre os dados manualmente.", error.status);
    throw new DealSourceError("Não foi possível consultar a oferta com segurança.", 502);
  }
}
