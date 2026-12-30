import { readListingAiOverrides } from "./ai-review";
import {
  findStoredListingById,
  getListingSellerProfiles,
  listHomeStoredListings,
  listHomeStoredListingsByCategories,
  listImportedVehicleHomeListings,
  listImportedVehicleListings,
  listStoredListings,
  listActiveVideoListings,
  type ListingSellerProfile,
  type StoredListing,
} from "./listings";
import { listActiveStoreListingsForPortal } from "./stores";
import { listingCoverImage, normalizeListingImages } from "../lib/listing-images";
import { listingPath,storeListingPath,storeItemSlug } from "../lib/listing-url";
import {buildPublicSearchIndex,searchPublicIndex,matchingPublicSearchIndex} from "../lib/public-listing-search";
import { ensureAllListingSlugs, ensureListingSlugs, sourceKeyForSlug, storedListingKey, storeListingKey } from "./listing-slugs";

export type PublicListing = {
  id: string;
  url: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  subcategory: string;
  price: number | null;
  formattedPrice: string;
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  images: string[];
  coverImage: string | null;
  featured: boolean;
  createdAt: string | null;
  updatedAt?: string | null;
  expiresAt?: string | null;
  status: string;
  negotiationType: string;
  attributes: Record<string, string | number | boolean>;
  features: string[];
  publicationType: string;
  featuredPlan: string | null;
  paymentStatus: string | null;
  paymentMethod: string | null;
  paymentAmountCents: number | null;
  paymentExpiresAt: string | null;
  storeListing?: boolean;
  imported?: boolean;
  seller: { name?: string; avatar?: string; email?: string; sellerEmail?: string };
  aiReviewed?: boolean;
  analytics?: { views: number; pageViews: number; sessions: number; phoneClicks: number; whatsappClicks: number };
};

function parseJson<T>(value: string, fallback: T) {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function normalizeStored(row: StoredListing, profile?: ListingSellerProfile): PublicListing {
  const storedImages = normalizeListingImages(parseJson<string[]>(row.imagesJson, []));
  const coverImage = listingCoverImage(row.coverImage, storedImages);
  const images = normalizeListingImages([coverImage, ...storedImages]);
  const priceCents = row.negotiable ? null : row.monthlyRentCents ?? row.priceCents;
  const formattedPrice = row.negotiable || !priceCents
    ? "Valor a combinar"
    : `${(priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${row.monthlyRentCents ? "/mês" : ""}`;

  return {
    id: row.id,
    updatedAt: row.updatedAt,
    expiresAt: row.expiresAt,
    url: listingPath(row.slug || ""),
    slug: row.slug || "",
    title: row.title,
    description: row.description,
    category: row.category,
    subcategory: row.subcategory,
    price: priceCents == null ? null : priceCents / 100,
    formattedPrice,
    locationLabel: row.address || "",
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    images,
    coverImage,
    featured: (row.publicationType === "featured" || row.publicationType === "super_featured") && row.paymentStatus === "paid",
    createdAt: row.createdAt,
    status: row.status,
    negotiationType: row.negotiationType,
    attributes: parseJson(row.attributesJson, {}),
    features: parseJson(row.featuresJson, []),
    publicationType: row.publicationType,
    featuredPlan: row.featuredPlan,
    paymentStatus: row.paymentStatus,
    paymentMethod: row.paymentMethod,
    paymentAmountCents: row.paymentAmountCents,
    paymentExpiresAt: row.paymentExpiresAt,
    seller: {
      name: row.displayName || profile?.name,
      avatar: profile?.profileImageUrl || undefined,
    },
    imported: ["importacao@balcao.com", "importacao@balcao.com.br", "importacao@palcao.com.br"].includes((profile?.email || "").toLowerCase()),
  };
}

export function normalizeStoreListing(row: Record<string, unknown>): PublicListing {
  const priceCents = row.priceCents == null ? null : Number(row.priceCents);
  const storedImages = normalizeListingImages(parseJson<string[]>(String(row.imagesJson || "[]"),[]));
  const coverImage = listingCoverImage(row.coverImage, storedImages);
  const images = normalizeListingImages([coverImage, ...storedImages]);
  return {
    id: `store:${String(row.storeId)}:${String(row.id)}`,
    url: row.storeSlug ? storeListingPath(String(row.storeSlug),storeItemSlug({slug:String(row.slug||""),title:String(row.title)})) : listingPath(String(row.slug || "")),
    slug: String(row.slug || ""), title: String(row.title), description: String(row.description || ""),
    category: String(row.category), subcategory: String(row.subcategory), price: priceCents == null ? null : priceCents / 100,
    formattedPrice: priceCents == null ? "Valor a combinar" : (priceCents / 100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}),
    locationLabel: String(row.address || ""), latitude: null, longitude: null, images, coverImage,
    featured: false, createdAt: String(row.createdAt || ""), status: "active", negotiationType: "Venda",
    attributes: parseJson(String(row.attributesJson || "{}"),{}), features: [], publicationType: "store", featuredPlan: null,
    paymentStatus: null, paymentMethod: null, paymentAmountCents: null, paymentExpiresAt: null, storeListing: true,
    seller: { name: String(row.storeName || "Loja Balcão"), avatar: row.storeLogo ? String(row.storeLogo) : undefined },
  };
}

async function withStoredSlugs(rows: StoredListing[]) {
  if (rows.every((row) => Boolean(row.slug))) return rows;
  const assigned = await ensureListingSlugs(rows.map((row) => ({ key: storedListingKey(row.id), id: row.id, title: row.title, storedSlug: row.slug, table: "portal_listings" })));
  return rows.map((row) => ({ ...row, slug: assigned.get(storedListingKey(row.id)) || row.slug }));
}

async function withStoreSlugs(rows: Record<string, unknown>[]) {
  if (rows.every((row) => Boolean(row.slug))) return rows;
  const assigned = await ensureListingSlugs(rows.map((row) => ({ key: storeListingKey(String(row.storeId), String(row.id)), id: String(row.id), title: String(row.title), storedSlug: row.slug ? String(row.slug) : null, table: "portal_store_listings" })));
  return rows.map((row) => ({ ...row, slug: assigned.get(storeListingKey(String(row.storeId), String(row.id))) || row.slug }));
}

let publicCache: { expiresAt: number; data: PublicListing[] } | null = null;
let publicPending: Promise<PublicListing[]>|null=null;
let publicGeneration=0;
let searchCatalogueCache:{data:PublicListing[];expiresAt:number}|null=null;
let searchCataloguePending:Promise<PublicListing[]>|null=null;
const searchIndexes=new WeakMap<PublicListing[],ReturnType<typeof buildPublicSearchIndex<PublicListing>>>();
const homeCache = new Map<string, { expiresAt: number; data: PublicListing[] }>();
const homePending = new Map<string, Promise<PublicListing[]>>();
let homeGeneration = 0;
let homeVideoCache: {expiresAt:number;data:PublicListing[]} | null = null;
let homeVideoPending: Promise<PublicListing[]> | null = null;
// Stored customer listings and active store inventory are the single
// catalogue. Historical JSON imports remain in D1; external fallback feeds
// are not consulted at request time.

export function invalidatePublicListingsCache() {
  publicCache = null;
  publicPending=null;
  searchCatalogueCache=null;
  searchCataloguePending=null;
  publicGeneration++;
  homeGeneration++;
  homeCache.clear();
  homePending.clear();
  homeVideoCache = null;
  homeVideoPending = null;
}

function listingRank(item: PublicListing) {
  if (item.publicationType === "super_featured" && item.paymentStatus === "paid") return 4;
  if (item.publicationType === "featured" && item.paymentStatus === "paid") return 3;
  // Publicações reais de usuários entram antes do catálogo complementar das lojas.
  return item.storeListing ? 1 : 2;
}

function orderListings(items: PublicListing[]) {
  return items.sort((a, b) => listingRank(b) - listingRank(a) || Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
}

function coverOnly(item: PublicListing): PublicListing {
  const cover = listingCoverImage(item.coverImage, item.images);
  const videoUrl = typeof item.attributes?.videoUrl === "string" ? item.attributes.videoUrl : undefined;
  return {
    ...item,
    description: "",
    latitude: null,
    longitude: null,
    images: cover ? [cover] : [],
    coverImage: cover,
    attributes: Object.fromEntries(Object.entries(item.attributes || {}).filter(([key]) => ["videoUrl","durationLabel","year","transmission","mileage","bedrooms","area","parkingSpaces"].includes(key))),
    features: [],
    paymentMethod: null,
    paymentAmountCents: null,
    paymentExpiresAt: null,
    seller: { name: item.seller.name },
  };
}

async function applyOverrides(listings: PublicListing[]) {
  const overrides = await readListingAiOverrides(listings.map((item) => item.id));
  return listings.map((item) => {
    const override = overrides.get(item.id);
    return override
      ? { ...item, category: override.category, subcategory: override.subcategory, aiReviewed: true }
      : item;
  });
}

export async function getPublicListings(options: { includePending?: boolean; fresh?: boolean } = {}) {
  const includePending = options.includePending === true;
  if (!includePending && !options.fresh && publicCache && publicCache.expiresAt > Date.now()) return publicCache.data;
  if(!includePending&&!options.fresh&&publicPending)return publicPending;
  const generation=publicGeneration;
  const load=async()=>{try {
    await ensureAllListingSlugs();
    const [stored,storeRows] = await Promise.all([
      listStoredListings(includePending),
      includePending ? [] : listActiveStoreListingsForPortal(),
    ]);
    const profiles = await getListingSellerProfiles(stored.map((listing) => listing.userId));
    const regular = await applyOverrides((await withStoredSlugs(stored)).map((listing) => normalizeStored(listing, profiles.get(listing.userId))));
    const storeListings = (await withStoreSlugs(storeRows)).map(normalizeStoreListing);
    const data = orderListings([...new Map([
      ...regular,
      ...storeListings,
    ].map((listing) => [listing.id, listing])).values()]);
    if (!includePending&&generation===publicGeneration) publicCache = { data, expiresAt: Date.now() + 60_000 };
    return data;
  } catch {
    return !includePending && publicCache ? publicCache.data : [];
  }};
  if(includePending||options.fresh)return load();
  const request=load().finally(()=>{if(publicPending===request)publicPending=null;});
  publicPending=request;return request;
}

export async function getHomeListings(options: { regularLimit?: number; storeLimit?: number; fresh?: boolean } = {}) {
  const regularLimit = Math.min(Math.max(options.regularLimit || 140, 20), 400);
  const storeLimit = Math.min(Math.max(options.storeLimit || 30, 1), 100);
  const key = `${regularLimit}:${storeLimit}`;
  const cached = homeCache.get(key);
  if (!options.fresh && cached && cached.expiresAt > Date.now()) return cached.data;
  const pending = homePending.get(key);
  if (!options.fresh && pending) return pending;
  const generation = homeGeneration;
  const load = async () => {
  try {
    // Slug assignment for missing rows is scoped to the selected home records.
    // Do not scan every listing/store in the database on a cold homepage.
    // Read the three local catalog sources in parallel. Auxiliary collections
    // must never prevent the main listings from rendering.
    const [stored, categoryRows, importedVehicles, storeRows] = await Promise.all([
      listHomeStoredListings(regularLimit)
        .catch(() => listStoredListings(false, regularLimit, true))
        .catch(() => listStoredListings(false, regularLimit)),
      listHomeStoredListingsByCategories(["Veículos", "Imóveis", "Empregos", "Comércio e Negócios", "Informática", "Tecnologia", "Animais"], 9)
        .catch(() => []),
      listImportedVehicleHomeListings(40)
        .catch(() => listImportedVehicleListings(40, true))
        .catch(() => []),
      listActiveStoreListingsForPortal(storeLimit, true).catch(() => []),
    ]);
    const combined = [...new Map([...stored, ...categoryRows, ...importedVehicles].map((listing) => [listing.id, listing])).values()];
    const importedVehicleIds = new Set(importedVehicles.map((listing) => listing.id));
    // Stored imports remain part of the canonical database catalogue.
    const regular = (await withStoredSlugs(combined)).map((listing) => ({
      ...normalizeStored(listing),
      imported: importedVehicleIds.has(listing.id),
    }));
    const data = orderListings([...new Map([
      ...regular,
      ...(await withStoreSlugs(storeRows)).map(normalizeStoreListing),
    ].map((listing) => [listing.id, listing])).values()]).map(coverOnly);
    if (generation === homeGeneration) {
      if (homeCache.size >= 8 && !homeCache.has(key)) homeCache.delete(homeCache.keys().next().value!);
      homeCache.set(key, {data, expiresAt: Date.now() + 300_000});
    }
    return data;
  } catch {
    return cached?.data || [];
  }
  };
  const request = load().finally(() => { if (homePending.get(key) === request) homePending.delete(key); });
  homePending.set(key, request);
  return request;
}

async function getPublicSearchCatalogue(){
  if(publicCache&&publicCache.expiresAt>Date.now())return publicCache.data;
  if(searchCatalogueCache&&searchCatalogueCache.expiresAt>Date.now())return searchCatalogueCache.data;
  if(searchCataloguePending)return searchCataloguePending;
  const generation=publicGeneration;
  const request=(async()=>{
    try{
      // Read active data directly, without loading the seller profile for every
      // result: autocomplete only needs the same public listing fields and URLs.
      const [stored,storeRows]=await Promise.all([
        listStoredListings(false,undefined,true),
        listActiveStoreListingsForPortal(3000,true),
      ]);
      const regular=await applyOverrides((await withStoredSlugs(stored)).map(row=>normalizeStored(row)));
      const stores=(await withStoreSlugs(storeRows)).map(normalizeStoreListing);
      const data=[...new Map([...regular,...stores].map(item=>[item.id,item])).values()];
      if(generation===publicGeneration)searchCatalogueCache={data,expiresAt:Date.now()+45_000};
      return data;
    }catch{
      // Older installations missing the lazy-initialized tables retain the existing public fallback.
      return getPublicListings();
    }
  })().finally(()=>{if(searchCataloguePending===request)searchCataloguePending=null;});
  searchCataloguePending=request;return request;
}
export async function searchPublicListings(query: string, options: { limit?: number; offset?: number; city?: string } = {}) {
  const catalogue=await getPublicSearchCatalogue();
  let index=searchIndexes.get(catalogue);
  if(!index){index=buildPublicSearchIndex(catalogue);searchIndexes.set(catalogue,index);}
  return searchPublicIndex(index,query,options);
}

export async function searchPublicListingMatches(query:string){
  const catalogue=await getPublicSearchCatalogue();
  let index=searchIndexes.get(catalogue);
  if(!index){index=buildPublicSearchIndex(catalogue);searchIndexes.set(catalogue,index);}
  return matchingPublicSearchIndex(index,query);
}

export async function getPublicListing(id: string) {
  try {
    // Detail reads are authoritative: no cached blocked/withdrawn records and
    // no global slug/table reconciliation for already registered listings.
    const row = await findStoredListingById(id,false,true);
    if (!row) return null;
    const [profiles,overrides,assigned]=await Promise.all([
     getListingSellerProfiles([row.userId],true).catch(error=>{if(!/no such (?:table|column)/i.test(String(error)))throw error;return getListingSellerProfiles([row.userId]);}),
     readListingAiOverrides([row.id],true),withStoredSlugs([row]),
    ]);
    const item=normalizeStored(assigned[0],profiles.get(row.userId)),override=overrides.get(item.id);
    if(override)return {...item,category:override.category,subcategory:override.subcategory,aiReviewed:true};
    return item || null;
  } catch { return null; }
}

export async function getPublicListingSourceKey(slug: string) {
  const existing=await sourceKeyForSlug(slug);
  if(existing)return existing;
  await ensureAllListingSlugs();
  return sourceKeyForSlug(slug);
}

// Independent of the limited home catalog: every active registered video participates.
export async function getHomeVideoListings(): Promise<PublicListing[]> {
  if (homeVideoCache && homeVideoCache.expiresAt > Date.now()) return homeVideoCache.data;
  if (homeVideoPending) return homeVideoPending;
  const generation = homeGeneration;
  const request = (async () => {
    const rows = await listActiveVideoListings();
    const data = (await withStoredSlugs(rows)).map(row => coverOnly(normalizeStored(row)));
    if (generation === homeGeneration) homeVideoCache = {data, expiresAt: Date.now() + 30_000};
    return data;
  })().finally(() => { if (homeVideoPending === request) homeVideoPending = null; });
  homeVideoPending = request;
  return request;
}
