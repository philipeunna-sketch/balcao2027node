const STATIC_CACHE = "balcao-static-v4";
const STATIC_ASSETS = [
  "/logo-balcao.webp",
  "/favicon.ico",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(STATIC_ASSETS.map((asset) => cache.add(asset))),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("balcao-static-") && key !== STATIC_CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode === "navigate") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    /\.(?:avif|webp|png|jpe?g|gif|svg|ico|woff2?|css|js)$/i.test(url.pathname);
  if (!isStaticAsset) return;

  const immutable = /^\/(?:assets|_next\/static)\//.test(url.pathname);
  const result = (async () => {
    const cache = await caches.open(STATIC_CACHE);
    if (immutable) {
      const cached = await cache.match(request);
      if (cached) return {response: cached};
    }
    try {
      // The browser can honor HTTP freshness. Do not return an outdated app
      // script from the previous deployment merely because it was cached.
      const response = await fetch(request);
      const refresh = response.ok && !/\b(no-store|private)\b/i.test(response.headers.get("Cache-Control") || "")
        ? cache.put(request, response.clone()).catch(() => undefined) : undefined;
      return {response, refresh};
    } catch {
      return {response: (await cache.match(request)) || Response.error()};
    }
  })();
  event.respondWith(result.then(value => value.response));
  event.waitUntil(result.then(value => value.refresh).catch(() => undefined));
});
