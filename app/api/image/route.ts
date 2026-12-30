const rasterTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "image/bmp", "image/tiff", "image/x-icon"]);
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

function validRemoteUrl(value: string) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    // Only public, named HTTP image origins; redirects are checked too.
    if (!host.includes(".") || host === "localhost" || /\.(?:local|internal|localhost|test|invalid)$/.test(host) ||
        /^[\d.]+$/.test(host) || host.includes(":")) return null;
    if (url.protocol === "http:") url.protocol = "https:";
    return url;
  } catch { return null; }
}

type ImageBinding = {input(stream: ReadableStream): {transform(options: Record<string, unknown>): {output(options: {format: string; quality: number}): Promise<{response(): Response}>}}};

async function fetchImage(initial: URL) {
  let remote = initial;
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetch(remote, {
      headers: {Accept:"image/avif,image/webp,image/*,*/*;q=0.8", "User-Agent":"Mozilla/5.0 Portal Balcao Image Optimizer"},
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("Location");
      void response.body?.cancel().catch(() => undefined);
      if (!location) throw new Error("Redirecionamento inválido");
      const next = validRemoteUrl(new URL(location, remote).href);
      if (!next) throw new Error("Origem inválida");
      remote = next;
      continue;
    }
    return response;
  }
  throw new Error("Muitos redirecionamentos");
}

async function boundedImage(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) { await reader.cancel(); return null; }
      chunks.push(new Uint8Array(value));
    }
    return new Blob(chunks);
  } finally { reader.releaseLock(); }
}

function imageHeaders(type: string, optimized: boolean) {
  return new Headers({
    "Content-Type": type,
    "Cache-Control": optimized ? "public, max-age=604800, stale-while-revalidate=2592000" : "public, max-age=86400, stale-while-revalidate=604800",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const remote = validRemoteUrl(url.searchParams.get("url") || "");
  if (!remote) return new Response("URL inválida.", {status:400});
  const rawWidth = Number(url.searchParams.get("w")) || 800;
  const width = Math.min(Math.max(Math.round(rawWidth), 160), 1920);
  const requested = url.searchParams.get("format");
  const format = requested === "avif" ? "image/avif" : "image/webp";
  try {
    const source = await fetchImage(remote);
    const type = (source.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!source.ok || !rasterTypes.has(type) || !source.body) {
      void source.body?.cancel().catch(() => undefined);
      return new Response("Imagem indisponível.", {status:404});
    }
    if (Number(source.headers.get("content-length")) > MAX_IMAGE_BYTES) {
      void source.body.cancel().catch(() => undefined);
      return new Response("Imagem muito grande.", {status:413});
    }
    const bytes = await boundedImage(source.body);
    if (!bytes) return new Response("Imagem muito grande.", {status:413});
    const {env} = await import("cloudflare:workers");
    const images = (env as unknown as {IMAGES?:ImageBinding}).IMAGES;
    if (images) {
      try {
        const transformed = await images.input(bytes.stream()).transform({width,fit:"scale-down"})
          .output({format,quality:requested === "avif" ? 68 : 78});
        const response = transformed.response();
        if (response.ok && response.body) return new Response(response.body, {status:200,headers:imageHeaders(format,true)});
        void response.body?.cancel().catch(() => undefined);
      } catch { /* Retain the original public image if image resizing is unavailable. */ }
    }
    return new Response(bytes, {headers:imageHeaders(type,false)});
  } catch { return new Response("Imagem indisponível.", {status:502}); }
}
