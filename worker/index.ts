/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { ensureAllListingSlugs, slugForSourceKey, lookupListingRoute, storedListingKey, videoListingKey } from "../db/listing-slugs";
import { getPublicListing } from "../db/public-listings";
import { legacyListingIdFromSegment, listingPath } from "../lib/listing-url";
import { SITE_URL } from "../lib/site-url";
import {normalizePublicHomeJsonVary} from "../lib/public-home-cache";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET: R2Bucket;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

// Optimized public image variants are cacheable by their complete URL and
// requested format/width. Never use this cache for documents, sessions, ads,
// user APIs or range requests.
function publicImageCache(request: Request, url: URL) {
  if (request.method !== "GET" || request.headers.has("authorization") || request.headers.has("range") ||
      !["avif", "webp"].includes(url.searchParams.get("format") || "") || !url.searchParams.has("w")) return undefined;
  if (url.pathname !== "/api/image" && !/^\/api\/media\/[^/]+$/.test(url.pathname)) return undefined;
  if (typeof caches === "undefined") return undefined;
  return (caches as CacheStorage & {default?: Cache}).default;
}
let nextBackupCleanup=0;
let nextExportResume=0;
// Bounded editorial rollout requested by the owner: genuine individual deadlines and corrected demo photos.
// Runs separately from schema migration and in the background, never delaying the home.
const achadinhosSetupUntil=1798603782741;
let achadinhosSetup:Promise<void>|null=null;
const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.hostname === "www.jornalbalcao.com.br") {
      url.protocol = "https:";
      url.host = "jornalbalcao.com.br";
      url.port = "";
      return Response.redirect(url.href, 308);
    }
    // No public setup endpoint, credentials, or request data: this is a fixed, one-time launch task.
    if(env.DB&&request.method==="GET"&&(url.pathname==="/"||url.pathname==="/api/home-deals")&&Date.now()<achadinhosSetupUntil){
      if(!achadinhosSetup){
        achadinhosSetup=(async()=>{
          const pending=await env.DB.prepare("SELECT 1 FROM portal_deals WHERE status='approved' AND highlight_until IS NULL LIMIT 1").first();
          if(pending){const {repairAchadinhosShowcase}=await import("../db/deals");await repairAchadinhosShowcase();}
        })().catch(()=>{achadinhosSetup=null;});
      }
      ctx.waitUntil(achadinhosSetup);
    }
    // Vinext treats multipart POSTs as server actions and caps them at 1 MiB.
    // These upload routes authenticate and enforce their own document limits.
    if (request.method === 'POST' && url.pathname === '/api/admin/r2-connection' && request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      const {POST}=await import('../app/api/admin/r2-connection/route');return POST(request);
    }
    if (request.method === "POST" && url.pathname === "/api/admin/legal-publications") {
      const { POST } = await import("../app/api/admin/legal-publications/route");
      return POST(request);
    }
    if (request.method === "POST" && url.pathname === "/api/admin/legal-publications/preview") {
      const { POST } = await import("../app/api/admin/legal-publications/preview/route");
      return POST(request);
    }
    if(url.pathname.startsWith('/db/exportacao')||url.pathname==='/api/admin/migration'){
      const {handleBackup}=await import('../lib/backup-http');
      return handleBackup(request,env,p=>ctx.waitUntil(p));
    }
    if(Date.now()>nextExportResume){nextExportResume=Date.now()+30000;ctx.waitUntil(import('../lib/backup-v2').then(m=>m.resumePending(env)).catch(()=>undefined));}

    if(url.pathname!=="/api/admin/backups/json" && Date.now()>nextBackupCleanup){
      nextBackupCleanup=Date.now()+3600000;
      ctx.waitUntil(import('../lib/backup-service').then(m=>m.cleanupBackups()).catch(()=>undefined));
    }

    if (/^\/google[a-zA-Z0-9_-]{4,100}\.html$/.test(url.pathname) && ['GET','HEAD'].includes(request.method)) {
      const row=await env.DB.prepare("SELECT setting_value FROM portal_settings WHERE setting_key = 'google_verification_file'").first<{setting_value:string}>();
      const file=row?JSON.parse(row.setting_value):null;
      if(!file || url.pathname!=='/'+file.name)return new Response('Arquivo não encontrado.',{status:404});
      return new Response(request.method==='HEAD'?null:file.content,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'none'",'X-Content-Type-Options':'nosniff'}});
    }
    const adPath = url.pathname.match(/^\/anuncio\/([^/]+)\/?$/);
    if (adPath && (request.method === "GET" || request.method === "HEAD")) {
      let segment: string;
      try { segment = decodeURIComponent(adPath[1]); }
      catch { return new Response("Endereço inválido.", { status: 404 }); }
      // Common canonical and historical URLs are indexed point reads. Only
      // old/unregistered links need the expensive global slug reconciliation.
      let route=await lookupListingRoute(segment);
      if(!route.sourceKey&&!route.alias){await ensureAllListingSlugs();route=await lookupListingRoute(segment);}
      const alias = route.alias;
      if(alias)return new Response(null,{status:301,headers:{Location:`${SITE_URL}${listingPath(alias)}`,"Cache-Control":"public, max-age=3600"}});
      if (!route.sourceKey) {
        const id = legacyListingIdFromSegment(segment);
        let slug = await slugForSourceKey(storedListingKey(id)) || await slugForSourceKey(videoListingKey(id));
        if (!slug && id.startsWith("store:")) slug = await slugForSourceKey(id);
        if (!slug) slug = (await getPublicListing(id))?.slug || null;
        if (slug && url.pathname !== listingPath(slug)) {
          return new Response(null, { status: 301, headers: { Location: `${SITE_URL}${listingPath(slug)}`, "Cache-Control": "public, max-age=86400" } });
        }
      }
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    const imageCache = publicImageCache(request, url);
    const imageKey = imageCache ? new Request(url.toString(), {method:"GET"}) : undefined;
    if (imageCache && imageKey) {
      const cached = await imageCache.match(imageKey).catch(() => undefined);
      if (cached) return cached;
    }
    const response = await handler.fetch(request, env, ctx);
    const headers = new Headers(response.headers);
    const isVersionedAsset = url.pathname.startsWith("/assets/") || /^\/fonts\/inter-[0-9a-f]{8}\.woff2$/.test(url.pathname);
    const isLongLivedMedia = url.pathname.startsWith("/videos/") ||
      ["/logo-balcao.jpg", "/logo-balcao.webp", "/banner-miart-lar.jpg", "/banner-home-classificados.webp", "/favicon.ico", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/listing-no-photo.svg"].includes(url.pathname);
    const isPublicDocument = request.method === "GET" && (
      url.pathname === "/" ||
      url.pathname === "/anuncios" ||
      url.pathname.startsWith("/anuncio/") ||
      url.pathname.startsWith("/descubra/") ||
      url.pathname.startsWith("/loja/") ||
      url.pathname.startsWith("/shop/") ||
      url.pathname === "/lojas" ||
      url.pathname === "/imobiliarias" ||
      url.pathname === "/lojas-de-carros" ||
      url.pathname === "/lojas-virtuais" ||
      url.pathname === "/robots.txt" ||
      url.pathname === "/sitemap.xml"
    );
    const bannerRoute = url.pathname === "/api/banners" || url.pathname.startsWith("/api/banners/");
    const campaignDocument = ["/", "/sw.js"].includes(url.pathname) || url.pathname.startsWith("/anuncio/") || url.pathname.startsWith("/shop/");
    if (bannerRoute || campaignDocument) {
      headers.set("Cache-Control", "no-store, must-revalidate");
      headers.set("CDN-Cache-Control", "no-store");
      headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    } else if (isPublicDocument && response.ok && url.pathname !== "/robots.txt" && url.pathname !== "/sitemap.xml") {
      // Cached page and RSC responses can reference JavaScript removed by a later deployment.
      headers.set("Cache-Control", "no-store, must-revalidate");
    } else if (isPublicDocument && response.ok) {
      headers.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=86400");
    } else if (response.ok && isVersionedAsset) {
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
    } else if (response.ok && isLongLivedMedia) {
      headers.set("Cache-Control", "public, max-age=2592000, stale-while-revalidate=86400");
    } else if (response.ok && /^\/(?:category-icons|balcao-ofertas|video-social|images)\/[^/]+\.(?:webp|png|jpe?g|svg)$/i.test(url.pathname)) {
      // These names are not content-hashed: allow fresh updates after one day.
      headers.set("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400");
    } else if (response.ok && url.pathname === "/manifest.webmanifest") {
      headers.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
    }
    normalizePublicHomeJsonVary(request,response,headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
    const document = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    const restricted = /^\/(?:admin|api|comercial|lojista|minha-conta|entrar|cadastro|recuperar-senha|editar-anuncio|anunciar|criar-anuncio-ia|db)(?:\/|$)/i;
    if (request.method === "GET" && response.ok && /^text\/html\b/i.test(headers.get("Content-Type") || "") && !restricted.test(url.pathname)) {
      // RootLayout has already read and cached portal settings. Reuse that
      // snapshot instead of a second D1 query on every public HTML response.
      const {readCachedPortalSettings} = await import("../db/settings");
      const settings = await readCachedPortalSettings().catch(() => ({} as Record<string,unknown>));
      const markup = settings["_private_public_head_tags"];
      document.headers.set("Cache-Control", "no-store, must-revalidate");
      document.headers.delete("ETag");
      if (typeof markup === "string" && markup) {
        document.headers.delete("Content-Length");
        return new HTMLRewriter().on("head", {
          element(head) { head.append(markup, {html:true}); }
        }).transform(document);
      }
    }
    if (imageCache && imageKey && document.status === 200 &&
        /^image\/(?:avif|webp|jpeg|png|gif)\b/i.test(headers.get("Content-Type") || "") &&
        /\bpublic\b/i.test(headers.get("Cache-Control") || "") &&
        !/\b(?:private|no-store)\b/i.test(headers.get("Cache-Control") || "") &&
        !headers.has("Set-Cookie")) {
      ctx.waitUntil(imageCache.put(imageKey, document.clone()).catch(() => undefined));
    }
    return document;
  },
};

export default worker;
