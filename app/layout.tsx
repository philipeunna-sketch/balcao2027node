import type { Metadata, Viewport } from "next";
import { cache } from "react";
import "./globals.css";
import "./design-system.css";
import "./premium.css";
import DeferredGlobalExperience from "./deferred-global-experience";
import { readCachedPortalSettings } from "../db/settings";
import { SITE_URL } from "../lib/site-url";
import { ga4MeasurementsFromSettings } from "../lib/ga4-tag";
import {publicSiteIcon} from "../db/site-icon";


const DEFAULT_TITLE = "Portal Balcão — Classificados em Belo Horizonte";
const DEFAULT_DESCRIPTION = "Anúncios classificados de imóveis, veículos, celulares, eletrônicos, serviços e empregos em Belo Horizonte.";

const portalSeoSettings = cache(async function portalSeoSettings() {
  return readCachedPortalSettings().catch(() => ({} as Record<string, unknown>));
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await portalSeoSettings();
  const title = typeof settings.seo_site_title === "string" && settings.seo_site_title ? settings.seo_site_title : DEFAULT_TITLE;
  const description = typeof settings.seo_description === "string" && settings.seo_description ? settings.seo_description : DEFAULT_DESCRIPTION;
  const keywords = typeof settings.seo_keywords === "string" ? settings.seo_keywords.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 30) : [];
  const googleVerification = typeof settings.google_site_verification === "string" ? settings.google_site_verification : "";
  const siteIcon=publicSiteIcon(settings);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: "%s" },
    description,
    keywords,
    applicationName: "Portal Balcão",
    authors: [{ name: "Portal Balcão", url: SITE_URL }],
    creator: "Portal Balcão",
    publisher: "Portal Balcão",
    category: "classificados",
    referrer: "origin-when-cross-origin",
    robots: { index: true, follow: true, nocache: false, googleBot: { index: true, follow: true, noimageindex: false, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
    openGraph: { locale: "pt_BR", siteName: "Portal Balcão", type: "website", title, description, url: SITE_URL, images: [{ url: "/logo-balcao.jpg", width: 1200, height: 630, alt: "Portal Balcão" }] },
    twitter: { card: "summary_large_image", title, description, images: ["/logo-balcao.jpg"] },
    verification: googleVerification ? { google: googleVerification } : undefined,
    manifest: siteIcon?`/manifest.webmanifest?v=${siteIcon.version}`:"/manifest.webmanifest",
    appleWebApp: { capable: true, statusBarStyle: "default", title: "Balcão" },
    formatDetection: { telephone: false, address: false, email: false },
    icons: siteIcon?{
      icon:[{url:siteIcon.icons[48],type:"image/png",sizes:"48x48"},{url:siteIcon.icons[192],type:"image/png",sizes:"192x192"}],
      shortcut:siteIcon.icons[48],
      apple:[{url:siteIcon.icons[180],type:"image/png",sizes:"180x180"}],
    }:{
      icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/icon-192.png", type: "image/png", sizes: "192x192" }],
      shortcut: "/favicon.ico",
      apple: [{ url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
    },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#d71920", colorScheme: "light" };

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await portalSeoSettings();
  const analytics = ga4MeasurementsFromSettings(settings);
  const schemaEnabled = settings.seo_schema_enabled !== false;
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: "Portal Balcão", url: SITE_URL, logo: { "@type": "ImageObject", url: `${SITE_URL}/logo-balcao.jpg` } },
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: "Portal Balcão", publisher: { "@id": `${SITE_URL}/#organization` }, inLanguage: "pt-BR", potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/busca?busca={search_term_string}` }, "query-input": "required name=search_term_string" } },
    ],
  };
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preload" href="/fonts/inter-85f3b60b.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {schemaEnabled ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} /> : null}
      </head>
      <body className="antialiased">
        {children}
        <DeferredGlobalExperience
          aiChatEnabled={settings.ai_chat_enabled !== false}
          measurementId={analytics.principal}
          mobileMeasurementId={analytics.mobile}
          desktopMeasurementId={analytics.desktop}
        />
      </body>
    </html>
  );
}
