import { fromApi, type PortalListing } from "../app/listing-presentation";
import { itatiaiaVideoListings } from "../app/itatiaia-videos";
import type { PublicListing } from "../db/public-listings";
import { shuffleHome } from "./home-presentation";

export function selectHomeVideos(data: PublicListing[]) {
  const eligible = [...data.map(fromApi), ...itatiaiaVideoListings].filter(item =>
    item.videoUrl && ["Imóveis", "Veículos"].includes(item.category) && !item.id.startsWith("video-demo-"));
  const unique = new Map<string, PortalListing>();
  for (const video of eligible) if (!unique.has(video.videoUrl!)) unique.set(video.videoUrl!, video);
  return shuffleHome([...unique.values()]).slice(0, 5);
}

