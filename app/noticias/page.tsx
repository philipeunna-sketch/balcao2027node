import type { Metadata } from "next";
import { getPublicListings } from "../../db/public-listings";
import { LatestNews, ListingsBootstrap, PortalFooter, PortalHeader } from "../shared";

export const metadata: Metadata = {
  title: "Últimas notícias — Balcão News",
  description: "Últimas notícias publicadas pelo Balcão News.",
  alternates: { canonical: "/noticias", types: {"application/rss+xml":"/feed-noticias.xml"} },
};

export const dynamic = "force-dynamic";

export default async function NewsPage({searchParams}:{searchParams:Promise<{category?:string}>}) {
  const raw=(await searchParams).category;const category=typeof raw==="string"?raw.trim().slice(0,120):undefined;
  const listings = await getPublicListings();
  return (
    <ListingsBootstrap data={listings.slice(0, 120)}>
      <main>
        <PortalHeader />
        <div className="page-shell news-page-shell"><LatestNews category={category} title={category?"Notícias de "+category:undefined} limit={20} /></div>
        <PortalFooter />
      </main>
    </ListingsBootstrap>
  );
}
