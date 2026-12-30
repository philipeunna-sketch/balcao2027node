import { getHomeListings } from "../db/public-listings";

export async function getHomeCatalog() {
  const data = await getHomeListings({ regularLimit: 240, storeLimit: 40 });
  return {data, seed: 0};
}
