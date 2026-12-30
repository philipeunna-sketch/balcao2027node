import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { getHomeListings, getPublicListings, getPublicListing, getPublicListingSourceKey, normalizeStoreListing } from "../../../db/public-listings";
import {listPublicDeals} from "../../../db/deals";
import PlacementDeals from "../../placement-deals";
import { getStoreListing, getVirtualStoreById } from "../../../db/stores";
import { getItatiaiaVideoListing } from "../../itatiaia-videos";
import { ListingsBootstrap } from "../../shared";
import ListingDetailsClient, { RelatedCards } from "./details-client";
import { SITE_URL } from "../../../lib/site-url";
import { isUsableListingImage, listingCoverImage } from "../../../lib/listing-images";
import { listingPath,storeListingPath,storeItemSlug } from "../../../lib/listing-url";
import { videoSocialCovers } from "../../../lib/video-social-covers";
import { plainListingDescription } from "../../../lib/listing-description";
import {mapCategory} from "../../categories";

export const dynamic = "force-dynamic";
const getListing = cache(getPublicListing);

function absoluteUrl(value: string) {
  return new URL(value, SITE_URL).toString();
}

function socialImage(value: unknown) {
  if (!isUsableListingImage(value)) return null;
  try {
    const original = new URL(value, SITE_URL);
    const prepared=original.origin===new URL(SITE_URL).origin?videoSocialCovers[original.pathname]:null;
    const image = new URL(prepared||value, SITE_URL);
    if (/\.(?:webp|avif)$/i.test(image.pathname)) {
      const preview = new URL("https://wsrv.nl/");
      preview.searchParams.set("url", image.toString());
      preview.searchParams.set("output", "jpg");
      preview.searchParams.set("w", "1200");
      return preview.toString();
    }
    if (image.protocol === "https:") return image.toString();
    if (image.protocol === "http:") return `${SITE_URL}/api/image?url=${encodeURIComponent(image.toString())}&w=1200&format=webp`;
  } catch { /* No public image is available. */ }
  return null;
}

const resolveListing = cache(async (slug: string) => {
  const sourceKey = await getPublicListingSourceKey(slug);
  if (!sourceKey) return null;
  if (sourceKey.startsWith("video:")) {
    const videoItem = getItatiaiaVideoListing(sourceKey.slice("video:".length));
    return videoItem ? { item: null, videoItem, store: null, storeListing: null } : null;
  }
  if (sourceKey.startsWith("store:")) {
    const separator = sourceKey.lastIndexOf(":");
    const store = await getVirtualStoreById(sourceKey.slice("store:".length, separator));
    const storeListing = store ? await getStoreListing(store.id, sourceKey.slice(separator + 1)) : null;
    if (!store || !storeListing || storeListing.slug !== slug) return null;
    const item = normalizeStoreListing({ ...storeListing, storeSlug: store.slug, storeName: store.name, storeLogo: store.logoUrl });
    return { item, videoItem: null, store, storeListing };
  }
  if (!sourceKey.startsWith("listing:")) return null;
  const item = await getListing(sourceKey.slice("listing:".length));
  return item?.slug === slug ? { item, videoItem: null, store: null, storeListing: null } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const listing = await resolveListing(slug);
  const resolved = listing?.item || listing?.videoItem;
  const title = resolved ? `${resolved.title} | Portal Balcão` : "Anúncio não encontrado | Portal Balcão";
  const description = resolved ? plainListingDescription(resolved.description).slice(0, 220) : "Consulte anúncios classificados no Portal Balcão.";
  const image = socialImage(listing?.videoItem?.image || listingCoverImage(listing?.item?.coverImage, listing?.item?.images || [])) || `${SITE_URL}/logo-balcao.jpg`;
  const canonical = `${SITE_URL}${listing?.store&&listing.storeListing?storeListingPath(listing.store.slug,storeItemSlug(listing.storeListing)):listingPath(slug)}`;
  return {
    title,
    description,
    alternates: { canonical },
    robots: resolved ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: { type: "website", locale: "pt_BR", url: canonical, siteName: "Portal Balcão", title: resolved?.title || title, description, images: [{ url: image, secureUrl: image, ...(/\.jpe?g(?:[?#]|$)/i.test(image)?{type:"image/jpeg"}:{}), alt: resolved?.title || "Portal Balcão" }] },
    twitter: { card: "summary_large_image", title: resolved?.title || title, description, images: [image] },
  };
}

export default async function ListingDetailsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const listing = await resolveListing(slug);
  if (!listing) notFound();
  const { item, videoItem, store, storeListing } = listing;
  if (store && storeListing) permanentRedirect(storeListingPath(store.slug,storeItemSlug(storeListing)));
  const resolved = item || videoItem;
  if (!resolved) notFound();
  const canonical = `${SITE_URL}${listingPath(slug)}`;
  const videoUrl = videoItem?.videoUrl || (typeof item?.attributes?.videoUrl === "string" ? item.attributes.videoUrl : "");
  const dealCategory=videoUrl?mapCategory(resolved.category,resolved.title):resolved.category;
  const durationLabel = String(videoItem?.attributes?.durationLabel || item?.attributes?.durationLabel || "");
  const durationMatch = durationLabel.match(/(?:(\d+):)?(\d{1,2}):(\d{2})/);
  const duration = durationMatch ? `PT${durationMatch[1] ? `${Number(durationMatch[1])}H` : ""}${Number(durationMatch[2]) ? `${Number(durationMatch[2])}M` : ""}${Number(durationMatch[3])}S` : undefined;
  const structuredData = resolved ? videoUrl ? {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: resolved.title,
    description: plainListingDescription(resolved.description),
    thumbnailUrl: [socialImage(videoItem?.image || listingCoverImage(item?.coverImage, item?.images || []))].filter(Boolean),
    contentUrl: absoluteUrl(videoUrl),
    embedUrl: canonical,
    uploadDate: item?.createdAt || videoItem?.createdAt || "2026-08-17T00:00:00-03:00",
    ...(duration ? { duration } : {}),
    publisher: { "@type": "Organization", name: "Portal Balcão", logo: { "@type": "ImageObject", url: `${SITE_URL}/logo-balcao.jpg` } },
  } : {
    "@context": "https://schema.org",
    "@type": "Product",
    name: resolved.title,
    description: plainListingDescription(resolved.description),
    image: item?.images.length ? item.images.map(socialImage).filter(Boolean) : [socialImage(listingCoverImage(item?.coverImage, []))].filter(Boolean),
    url: canonical,
    category: resolved.category,
    offers: {
      "@type": "Offer",
      priceCurrency: "BRL",
      ...(resolved.price ? { price: resolved.price } : {}),
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/UsedCondition",
      url: canonical,
      seller: { "@type": "Organization", name: item?.seller.name || "Portal Balcão" },
    },
  } : null;

  return (
    <ListingsBootstrap data={item ? [item] : []}>
      {structuredData ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} /> : null}
      <ListingDetailsClient key={resolved.id} slug={resolved.id} publicSlug={slug} videoItem={videoItem || undefined}
        relatedCards={videoUrl?<Suspense fallback={null}><RelatedListings item={resolved} video/></Suspense>:undefined}
        promotions={videoUrl?<Suspense fallback={null}><DetailPlacement category={dealCategory}/></Suspense>:undefined}
        deferRelated={!videoUrl}/>
    </ListingsBootstrap>
  );
}

async function RelatedListings({item, video}: {item: {id: string; title: string; category: string; subcategory?: string | null}; video: boolean}) {
  const listings = await getHomeListings({ regularLimit: 28, storeLimit: 4 });
  const category=video?mapCategory(item.category,item.title):item.category;
  const relevant=(entry:{id:string;category:string;title:string})=>entry.id!==item.id&&(video?mapCategory(entry.category,entry.title):entry.category)===category;
  let candidates=listings.filter(relevant);
  if(video&&candidates.length<12)candidates=(await getPublicListings()).filter(relevant).slice(0,12);
  return <ListingsBootstrap data={candidates.slice(0, 12)}>
    <RelatedCards item={{id: item.id, category, subcategory: item.subcategory ?? undefined}} video={video} />
  </ListingsBootstrap>;
}

async function DetailPlacement({category}:{category:string}){
 const deals=await listPublicDeals({placement:"detail",portalCategory:category,limit:6,affiliateOnly:true}).then(result=>result.deals).catch(()=>[]);
 return deals.length?<PlacementDeals deals={deals} placement="detail"/>:null;
}
