import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  serverExternalPackages: ["postgres", "nodemailer"],
  webpack(config, { webpack }) {
    config.module.rules.push({
      test: /pdf\.worker\.min\.mjs$/,
      resourceQuery: /url/,
      type: "asset/resource",
    });
    config.resolve.alias["cloudflare:workers"] = path.resolve(
      process.cwd(),
      "lib/vercel-runtime.ts",
    );
    config.resolve.alias["cloudflare:sockets"] = path.resolve(
      process.cwd(),
      "lib/cloudflare-sockets-unavailable.ts",
    );
    config.plugins.push(
      new webpack.NormalModuleReplacementPlugin(/(?:^|[\\/])db[\\/]smtp$/, (resource: { request: string }) => {
        resource.request = path.resolve(process.cwd(), "db/smtp-vercel.ts");
      }),
      new webpack.NormalModuleReplacementPlugin(/^cloudflare:workers$/, (resource: { request: string }) => {
        resource.request = path.resolve(process.cwd(), "lib/vercel-runtime.ts");
      }),
      new webpack.NormalModuleReplacementPlugin(/^cloudflare:sockets$/, (resource: { request: string }) => {
        resource.request = path.resolve(process.cwd(), "lib/cloudflare-sockets-unavailable.ts");
      }),
    );
    return config;
  },
  async rewrites() { return [{source:"/:filename(google[a-zA-Z0-9_-]+\\.html)",destination:"/api/public/google-verification/:filename"}]; },
  async headers() {
    const publicAssets = [
      "/logo-balcao.jpg",
      "/logo-balcao.webp",
      "/banner-miart-lar.jpg",
      "/favicon.ico",
      "/icon-192.png",
      "/icon-512.png",
      "/apple-touch-icon.png",
    ];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
      ...["/", "/anuncio/:path*", "/api/banners/:path*"].map(source => ({
        source,
        headers: [
          { key: "Cache-Control", value: "no-store, must-revalidate" },
          { key: "CDN-Cache-Control", value: "no-store" },
          { key: "Cloudflare-CDN-Cache-Control", value: "no-store" },
        ],
      })),
      {
        source: "/publicidade-legal",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=60, stale-while-revalidate=86400" }],
      },
      {
        source: "/assets/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/videos/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }],
      },
      ...publicAssets.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      })),
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
