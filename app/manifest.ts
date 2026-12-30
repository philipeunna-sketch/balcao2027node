import type { MetadataRoute } from "next";
import {readCachedPortalSettings} from "../db/settings";
import {publicSiteIcon} from "../db/site-icon";

export const dynamic="force-dynamic";
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const siteIcon=publicSiteIcon(await readCachedPortalSettings().catch(()=>({})));
  return {
    name: "Portal Balcão",
    short_name: "Balcão",
    description: "Anúncios classificados em Belo Horizonte.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    background_color: "#ffffff",
    theme_color: "#d71920",
    lang: "pt-BR",
    categories: ["shopping", "business", "lifestyle"],
    icons: siteIcon?[
      {src:siteIcon.icons[192],sizes:"192x192",type:"image/png",purpose:"any"},
      {src:siteIcon.icons[512],sizes:"512x512",type:"image/png",purpose:"any"},
    ]:[
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
