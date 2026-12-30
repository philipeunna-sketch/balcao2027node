import { getSitePages } from "../db/site-pages";
import type { MetadataRoute } from "next";
import { getPublicListings } from "../db/public-listings";
import { listVirtualStores } from "../db/stores";
import { listCanonicalAdvertiserSlugs } from "../db/advertisers";
import { SITE_URL } from "../lib/site-url";
import { categoryPath, listingPath } from "../lib/listing-url";
import { readPortalSettings } from "../db/settings";
import {readPublicNewsFeed} from "./news-public-feed";
import {listPublishedProductDeals} from "../db/deals";
import {newsPublicUrl,validatedNewsDate} from "./news-publication";



export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [listings, stores, advertisers, settings] = await Promise.all([getPublicListings(), listVirtualStores().catch(() => []), listCanonicalAdvertiserSlugs().catch(() => []), readPortalSettings()]);
  const [news,products] = await Promise.all([readPublicNewsFeed(1000),listPublishedProductDeals().catch(()=>[])]);
  const categories = settings.categories as Array<{ name: string; subs: string[] }>;

  const pages = await getSitePages();
  const entries: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE_URL}/anunciantes`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/anuncios`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/promocoes`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/videos`, changeFrequency: "daily", priority: 0.85 },
    { url: `${SITE_URL}/noticias`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${SITE_URL}/publicidadelegal`, changeFrequency: "daily", priority: 0.85 },
    { url: `${SITE_URL}/lojas`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/imobiliarias`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/lojas-de-carros`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/lojas-virtuais`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/campanha/anuncie-seu-imovel`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/campanha/anuncie-seu-veiculo`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/campanha/anuncio-destacado`, changeFrequency: "weekly", priority: 0.8 },
    ...pages.filter(page => page.active).map(page => ({url: `${SITE_URL}/${encodeURIComponent(page.slug)}`, changeFrequency: "monthly" as const, priority: 0.5})),
    ...stores.map((store) => ({ url: `${SITE_URL}/shop/${encodeURIComponent(store.slug)}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...advertisers.map((slug) => ({ url: `${SITE_URL}/anunciante/${encodeURIComponent(slug)}`, changeFrequency: "daily" as const, priority: 0.75 })),
    ...categories.map((category) => ({ url: `${SITE_URL}${categoryPath(category.name)}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...categories.flatMap((category) => category.subs.map((sub) => ({ url: `${SITE_URL}${categoryPath(category.name, sub)}`, changeFrequency: "daily" as const, priority: 0.75 }))),
    ...listings.filter(item=>item.slug && (!item.expiresAt || Date.parse(item.expiresAt)>Date.now())).map((item) => ({ url: new URL(item.url || listingPath(item.slug || ""), SITE_URL).toString(), lastModified: item.updatedAt || item.createdAt ? new Date(item.updatedAt || item.createdAt!) : undefined, changeFrequency: "weekly" as const, priority: item.featured ? 0.9 : 0.7 })),
    ...products.filter(deal=>deal.slug&&deal.publishMode==="product"&&!deal.isDemo).map(deal=>({url:`${SITE_URL}/promocoes/${encodeURIComponent(deal.slug!)}`,lastModified:validatedNewsDate(deal.updatedAt),changeFrequency:"daily" as const,priority:0.7})),
    ...news.map((post) => ({ url: newsPublicUrl(post), lastModified: validatedNewsDate(post.modified) || validatedNewsDate(post.date), changeFrequency: "daily" as const, priority: 0.8 })),
  ];
  return [...new Map(entries.filter(entry => {
    try { const u = new URL(entry.url); return u.origin === SITE_URL && !/^\/(admin|api|minha-conta|entrar|cadastro|anunciar|editar-anuncio)(\/|$)/.test(u.pathname); } catch { return false; }
  }).map(entry=>[entry.url,entry])).values()];
}
