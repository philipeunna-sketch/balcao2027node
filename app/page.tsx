import type { Metadata } from "next";

import HomeClient, {HomeFooterBanner} from "./home-client";
import Instagram from "./home-instagram";
import HomeDeals from "./home-deals";
import { LatestNews, ListingsBootstrap, PortalFooter, PortalHeader } from "./shared";
import FixedTopBanner from "./fixed-top-banner";
import { SITE_URL } from "../lib/site-url";

export const metadata: Metadata = {
  title: "Jornal Balcão - Anunciou,Vendeu (31) 3330-9600",
  description: "Anúncios de imóveis, veículos, celulares, eletrônicos, serviços e empregos no Portal Balcão.",
  alternates: { canonical: "/" },
};
export const dynamic = "force-dynamic";

function HomeSchema() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: "Portal Balcão",
        url: SITE_URL,
        potentialAction: {
          "@type": "SearchAction",
          target: `${SITE_URL}/busca?busca={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />;
}

export default function HomePage() {
  // No catalog or video query in the initial request; the visible top and static navigation render immediately.
  return <main className="market-home">
    <ListingsBootstrap data={[]}><PortalHeader hideTopBanner /></ListingsBootstrap>
    <FixedTopBanner />
    <div className="bx-container bx-home">
      <HomeDeals />
      <Instagram />
      <HomeClient />
      <LatestNews title="Balcão News" deferUntilNear limit={12} />
      <HomeFooterBanner />
    </div>
    <PortalFooter deferUntilNear />
    <HomeSchema />
  </main>;
}
