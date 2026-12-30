import {storePurchaseLink} from "../lib/store-purchase";
import { ensureCustomerTables } from "./customer-auth";
import { ensureAllListingSlugs, ensureListingSlugs, storeListingKey } from "./listing-slugs";

export type StorePurchaseMode = "classified" | "affiliate";
export function normalizeStorePurchaseMode(value:unknown):StorePurchaseMode|undefined { if(value===undefined)return undefined;if(value==="classified"||value==="affiliate")return value;throw new Error("Modo de compra inválido."); }
export function safeStorePurchaseUrl(value:unknown):string|null { return storePurchaseLink("affiliate",value)||null; }
export type StoreType = "real_estate" | "vehicle" | "general";
export type StorePlanCode = "store-free" | "store-pro" | "store-unlimited";
export type StoreIntegrationType = "manual" | "xml" | "json" | "api" | "wordpress" | "website" | "partner";
export type StoreSocialLinks = { instagram?: string; facebook?: string; youtube?: string; tiktok?: string; linkedin?: string };

export type VirtualStoreRecord = {
  id: string;
  userId: number;
  slug: string;
  name: string;
  type: StoreType;
  logoUrl: string | null;
  bannerUrl: string | null;
  offerBannerUrl: string | null;
  purchaseMode: StorePurchaseMode;
  primaryColor: string;
  secondaryColor: string;
  description: string;
  planCode: StorePlanCode;
  adLimit: number;
  featuredLimit:number; featuredCount:number; listingCount:number; paymentVerified:number; accessEnabled:boolean; planCurrent:boolean; subscriptionStatus:"free"|"active"|"pending"|"expired"|"disabled"; requestedPlanCode:StorePlanCode|null;
  integrationType: StoreIntegrationType;
  feedUrl: string | null;
  partnerName: string | null;
  websiteUrl: string | null;
  email: string;
  phone: string;
  whatsapp: string;
  socialLinks: StoreSocialLinks;
  address: string;
  city: string;
  state: string;
  active: boolean;
  isDemo: boolean;
  planStartedAt: string | null;
  planEndsAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StoreListingRecord = {
  id: string;
  slug: string | null;
  storeId: string;
  title: string;
  description: string;
  category: string;
  subcategory: string;
  priceCents: number | null;
  address: string;
  coverImage: string;
  imagesJson: string;
  attributesJson: string;
  externalUrl: string | null;
  source: string;
  featured: boolean;
  status: string;
  createdAt: string;
};

export const virtualStorePlans = {
  "store-free": { code: "store-free" as const, name: "Loja Essencial", priceCents: 0, adLimit: 50 },
  "store-pro": { code: "store-pro" as const, name: "Loja Profissional", priceCents: 9900, adLimit: 200 },
  "store-unlimited": { code: "store-unlimited" as const, name: "Loja Ilimitada", priceCents: 24900, adLimit: 999999 },
};

function mapStore(row: Record<string, unknown>): VirtualStoreRecord {
  const result = {
    id: String(row.id), userId: Number(row.userId), slug: String(row.slug), name: String(row.name),
    type: String(row.type) as StoreType, logoUrl: row.logoUrl ? String(row.logoUrl) : null,
    bannerUrl: row.bannerUrl ? String(row.bannerUrl) : null,offerBannerUrl:row.offerBannerUrl?String(row.offerBannerUrl):null,purchaseMode:row.purchaseMode==="affiliate"?"affiliate":"classified",
    primaryColor: String(row.primaryColor || "#d71920"), secondaryColor: String(row.secondaryColor || "#17191e"),
    description: String(row.description || ""), planCode: String(row.planCode) as StorePlanCode,
    adLimit: Number(row.adLimit),featuredLimit:Number(row.featuredLimit||0),featuredCount:Number(row.featuredCount||0),listingCount:Number(row.listingCount||0),paymentVerified:Number(row.paymentVerified||0),accessEnabled:row.accessEnabled==null?true:Boolean(row.accessEnabled),requestedPlanCode:row.requestedPlanCode?String(row.requestedPlanCode) as StorePlanCode:null, integrationType: String(row.integrationType) as StoreIntegrationType,
    feedUrl: row.feedUrl ? String(row.feedUrl) : null, partnerName: row.partnerName ? String(row.partnerName) : null,
    websiteUrl: row.websiteUrl ? String(row.websiteUrl) : null, email: String(row.email || ""), phone: String(row.phone || ""),
    whatsapp: String(row.whatsapp || ""), socialLinks: safeSocialLinks(String(row.socialLinksJson || "{}")), address: String(row.address || ""), city: String(row.city || ""),
    state: String(row.state || ""), active: Boolean(row.active), isDemo: Boolean(row.isDemo),
    planStartedAt: row.planStartedAt ? String(row.planStartedAt) : null, planEndsAt: row.planEndsAt ? String(row.planEndsAt) : null,
    createdAt: String(row.createdAt), updatedAt: String(row.updatedAt),
  } as Omit<VirtualStoreRecord,"planCurrent"|"subscriptionStatus">;
  const planCurrent=storePlanIsCurrent(result);
  const subscriptionStatus=!result.accessEnabled?"disabled":planCurrent?result.planCode==="store-free"?"free":"active":result.requestedPlanCode?"pending":result.paymentVerified||result.planEndsAt?"expired":"disabled";
  // Models are fictional storefronts, never inherit actual owner contact data.
  if(result.isDemo)Object.assign(result,{email:"",phone:"",whatsapp:"",websiteUrl:null,socialLinks:{},feedUrl:null,partnerName:null,address:""});
  return {...result,planCurrent,subscriptionStatus};
}

function safeSocialLinks(value: string): StoreSocialLinks {
  try { const parsed = JSON.parse(value); return parsed && typeof parsed === "object" ? parsed as StoreSocialLinks : {}; }
  catch { return {}; }
}

function mapListing(row: Record<string, unknown>): StoreListingRecord {
  return {
    id: String(row.id), slug: row.slug ? String(row.slug) : null, storeId: String(row.storeId), title: String(row.title), description: String(row.description),
    category: String(row.category), subcategory: String(row.subcategory), priceCents: row.priceCents == null ? null : Number(row.priceCents),
    address: String(row.address), coverImage: String(row.coverImage), imagesJson: String(row.imagesJson || "[]"),
    attributesJson: String(row.attributesJson || "{}"), externalUrl: row.externalUrl ? String(row.externalUrl) : null,
    source: String(row.source || "manual"),
    featured: Boolean(row.featured), status: String(row.status), createdAt: String(row.createdAt),
  };
}

const storeSelect = `SELECT id, user_id AS userId, slug, name, type, logo_url AS logoUrl, banner_url AS bannerUrl,offer_banner_url AS offerBannerUrl,purchase_mode AS purchaseMode,
  primary_color AS primaryColor, secondary_color AS secondaryColor, description,
  plan_code AS planCode, ad_limit AS adLimit, integration_type AS integrationType, feed_url AS feedUrl,
  partner_name AS partnerName, website_url AS websiteUrl, email, phone, whatsapp, social_links_json AS socialLinksJson,
  address, city, state, active, is_demo AS isDemo, plan_started_at AS planStartedAt, plan_ends_at AS planEndsAt,
  featured_limit AS featuredLimit,payment_verified AS paymentVerified,access_enabled AS accessEnabled,
  (SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=portal_virtual_stores.id AND l.status='active') AS listingCount,
  (SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=portal_virtual_stores.id AND l.status='active' AND l.featured=1) AS featuredCount,
  (SELECT requested_plan_code FROM portal_store_renewal_requests r WHERE r.store_id=portal_virtual_stores.id AND r.status IN ('pending','creating') ORDER BY r.created_at DESC LIMIT 1) AS requestedPlanCode,
  created_at AS createdAt, updated_at AS updatedAt FROM portal_virtual_stores`;

const listingSelect = `SELECT id, slug, store_id AS storeId, title, description, category, subcategory,
  price_cents AS priceCents, address, cover_image AS coverImage, images_json AS imagesJson,
  attributes_json AS attributesJson, external_url AS externalUrl, source, featured, status, created_at AS createdAt
  FROM portal_store_listings`;

export async function ensureStoreTables() {
  const { env } = await import("cloudflare:workers");
  await ensureCustomerTables();
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_virtual_stores (
      id TEXT PRIMARY KEY NOT NULL, user_id INTEGER NOT NULL, slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'general', logo_url TEXT, banner_url TEXT,offer_banner_url TEXT,purchase_mode TEXT NOT NULL DEFAULT 'classified' CONSTRAINT portal_virtual_stores_purchase_mode_check CHECK(purchase_mode IN ('classified','affiliate')),
      primary_color TEXT NOT NULL DEFAULT '#d71920', secondary_color TEXT NOT NULL DEFAULT '#17191e', description TEXT NOT NULL DEFAULT '',
      plan_code TEXT NOT NULL DEFAULT 'store-free', ad_limit INTEGER NOT NULL DEFAULT 50,
      integration_type TEXT NOT NULL DEFAULT 'manual', feed_url TEXT, partner_name TEXT, website_url TEXT,
      email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', whatsapp TEXT NOT NULL DEFAULT '', social_links_json TEXT NOT NULL DEFAULT '{}',
      address TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1, is_demo INTEGER NOT NULL DEFAULT 0, plan_started_at TEXT, plan_ends_at TEXT,featured_limit INTEGER NOT NULL DEFAULT 0,payment_verified INTEGER NOT NULL DEFAULT 0,access_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_virtual_stores_type_idx ON portal_virtual_stores (type, active, name)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_store_listings (
      id TEXT PRIMARY KEY NOT NULL, store_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
      category TEXT NOT NULL, subcategory TEXT NOT NULL, price_cents INTEGER, address TEXT NOT NULL,
      cover_image TEXT NOT NULL, images_json TEXT NOT NULL DEFAULT '[]', attributes_json TEXT NOT NULL DEFAULT '{}', external_url TEXT,
      source TEXT NOT NULL DEFAULT 'manual', featured INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_store_listings_store_idx ON portal_store_listings (store_id, status, created_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS portal_store_renewal_requests (
      id TEXT PRIMARY KEY NOT NULL, store_id TEXT NOT NULL, user_id INTEGER NOT NULL,
      requested_plan_code TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,amount_cents INTEGER,payment_method TEXT,provider_reference TEXT,provider_status TEXT,expires_at TEXT,paid_at TEXT,period_start TEXT,period_end TEXT,failure_reason TEXT
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portal_store_renewal_requests_store_idx ON portal_store_renewal_requests (store_id, created_at)"),
  ]);
  const storeColumns = await env.DB.prepare("PRAGMA table_info(portal_virtual_stores)").all<{ name: string }>();
  const storeColumnNames = new Set(storeColumns.results.map((column) => column.name));
  if (!storeColumnNames.has("website_url")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN website_url TEXT").run();
  if (!storeColumnNames.has("address")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN address TEXT NOT NULL DEFAULT ''").run();
  if (!storeColumnNames.has("banner_url")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN banner_url TEXT").run();
  if (!storeColumnNames.has("offer_banner_url")) try{await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN offer_banner_url TEXT").run();}catch(error){if(!/duplicate column/i.test(String(error)))throw error;}
  if (!storeColumnNames.has("primary_color")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN primary_color TEXT NOT NULL DEFAULT '#d71920'").run();
  if (!storeColumnNames.has("secondary_color")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN secondary_color TEXT NOT NULL DEFAULT '#17191e'").run();
  if (!storeColumnNames.has("phone")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN phone TEXT NOT NULL DEFAULT ''").run();
  if (!storeColumnNames.has("social_links_json")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN social_links_json TEXT NOT NULL DEFAULT '{}'").run();
  if (!storeColumnNames.has("plan_started_at")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN plan_started_at TEXT").run();
  if (!storeColumnNames.has("plan_ends_at")) await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN plan_ends_at TEXT").run();
  for(const [name,type] of [["featured_limit","INTEGER NOT NULL DEFAULT 0"],["payment_verified","INTEGER NOT NULL DEFAULT 0"],["access_enabled","INTEGER NOT NULL DEFAULT 1"]] as const){
    if(!storeColumnNames.has(name))try{await env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN "+name+" "+type).run();}catch(error){if(!/duplicate column/i.test(String(error)))throw error;}
  }
  const renewalColumns=new Set((await env.DB.prepare("PRAGMA table_info(portal_store_renewal_requests)").all<{name:string}>()).results.map(row=>row.name));
  for(const [name,type] of [["amount_cents","INTEGER"],["payment_method","TEXT"],["provider_reference","TEXT"],["provider_status","TEXT"],["expires_at","TEXT"],["paid_at","TEXT"],["period_start","TEXT"],["period_end","TEXT"],["failure_reason","TEXT"]] as const){
    if(!renewalColumns.has(name))try{await env.DB.prepare("ALTER TABLE portal_store_renewal_requests ADD COLUMN "+name+" "+type).run();}catch(error){if(!/duplicate column/i.test(String(error)))throw error;}
  }
  await env.DB.batch([
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS portal_virtual_stores_real_owner_idx ON portal_virtual_stores(user_id) WHERE is_demo=0"),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS portal_store_renewals_provider_idx ON portal_store_renewal_requests(provider_reference) WHERE provider_reference IS NOT NULL"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS portal_store_import_staging(import_id TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(import_id,id))")
  ]);
  const listingColumns = await env.DB.prepare("PRAGMA table_info(portal_store_listings)").all<{ name: string }>();
  const listingColumnNames = new Set(listingColumns.results.map((column) => column.name));
  if (!listingColumnNames.has("external_url")) await env.DB.prepare("ALTER TABLE portal_store_listings ADD COLUMN external_url TEXT").run();
  if(!storeColumnNames.has("purchase_mode"))try{await env.DB.batch([env.DB.prepare("ALTER TABLE portal_virtual_stores ADD COLUMN purchase_mode TEXT NOT NULL DEFAULT 'classified' CONSTRAINT portal_virtual_stores_purchase_mode_check CHECK(purchase_mode IN ('classified','affiliate'))"),env.DB.prepare("UPDATE portal_virtual_stores SET purchase_mode='affiliate' WHERE is_demo=0 AND EXISTS(SELECT 1 FROM portal_store_listings l WHERE l.store_id=portal_virtual_stores.id AND (LOWER(TRIM(l.external_url)) LIKE 'https://_%' OR LOWER(TRIM(l.external_url)) LIKE 'http://_%'))")]);}catch(error){if(!/duplicate column/i.test(String(error)))throw error;}
}

export async function listVirtualStores(type?: StoreType): Promise<VirtualStoreRecord[]> {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  const activePeriod = storeCurrentSql();
  const query = type
    ? env.DB.prepare(`${storeSelect} WHERE ${activePeriod} AND type = ? ORDER BY name`).bind(type)
    : env.DB.prepare(`${storeSelect} WHERE ${activePeriod} ORDER BY name`);
  const rows = await query.all<Record<string, unknown>>();
  return rows.results.map(mapStore);
}

// Read-only storefront paths: the deployment migrations own schema creation.
// Avoid running global slug reconciliation and CREATE/PRAGMA on every page view.
export async function getPublicOrDemoStoreBySlug(slug:string):Promise<VirtualStoreRecord|null>{
 const {env}=await import("cloudflare:workers");
 const row=await env.DB.prepare(`${storeSelect} WHERE slug=? AND (${storeCurrentSql()} OR (is_demo=1 AND active=1 AND access_enabled=1)) LIMIT 1`).bind(slug).first<Record<string,unknown>>();
 return row?mapStore(row):null;
}
export async function listPublicStorefrontListings(storeId:string):Promise<StoreListingRecord[]>{
 const {env}=await import("cloudflare:workers");
 const rows=await env.DB.prepare(`${listingSelect} WHERE store_id=? AND status='active' AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=portal_store_listings.store_id AND (${storeCurrentSql("s.")} OR (s.is_demo=1 AND s.active=1 AND s.access_enabled=1))) ORDER BY featured DESC,created_at DESC LIMIT 3000`).bind(storeId).all<Record<string,unknown>>();
 return rows.results.map(mapListing);
}

/** Scoped lookup for a public inventory item. Never borrows an item from a
 * different store or exposes a draft/expired store via the legacy URL. */
export async function getPublicStorefrontListingBySegment(storeId:string,segment:string,legacy=false):Promise<StoreListingRecord|null>{
 const {env}=await import("cloudflare:workers");
 const row=await env.DB.prepare(`${listingSelect} WHERE store_id=? AND status='active'
 AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=portal_store_listings.store_id AND (${storeCurrentSql("s.")} OR (s.is_demo=1 AND s.active=1 AND s.access_enabled=1)))
 AND (slug=? OR EXISTS(SELECT 1 FROM portal_listing_slug_history h WHERE h.slug=? AND h.source_key='store:'||portal_store_listings.store_id||':'||portal_store_listings.id)${legacy?" OR id=?":""})
 ORDER BY CASE WHEN slug=? THEN 0 ELSE 1 END LIMIT 1`).bind(storeId,segment,segment,...(legacy?[segment]:[]),segment).first<Record<string,unknown>>();
 return row?mapListing(row):null;
}

export async function getVirtualStoreBySlug(slug: string): Promise<VirtualStoreRecord | null> {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  const row = await env.DB.prepare(`${storeSelect} WHERE slug = ? AND ${storeCurrentSql()} LIMIT 1`).bind(slug).first<Record<string, unknown>>();
  return row ? mapStore(row) : null;
}

export async function getVirtualStoreById(id: string): Promise<VirtualStoreRecord | null> {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  const row = await env.DB.prepare(`${storeSelect} WHERE id = ? AND ${storeCurrentSql()} LIMIT 1`)
    .bind(id).first<Record<string, unknown>>();
  return row ? mapStore(row) : null;
}

/** Administrative lookup only. Unlike public storefront queries it includes
 * disabled, expired, pending and explicitly demonstrative stores. */
export async function getVirtualStoreByIdForAdmin(id:string):Promise<VirtualStoreRecord|null>{
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const row=await env.DB.prepare(`${storeSelect} WHERE id=? LIMIT 1`).bind(id).first<Record<string,unknown>>();
 return row?mapStore(row):null;
}

export async function listStoreListingsForAdmin(storeId:string):Promise<Array<StoreListingRecord&{updatedAt:string}>>{
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const rows=await env.DB.prepare(`${listingSelect.replace("created_at AS createdAt","created_at AS createdAt, updated_at AS updatedAt")} WHERE store_id=? ORDER BY created_at DESC,id DESC`).bind(storeId).all<Record<string,unknown>>();
 return rows.results.map(row=>({...mapListing(row),updatedAt:String(row.updatedAt||row.createdAt)}));
}

export async function getVirtualStoreByUser(userId: number): Promise<VirtualStoreRecord | null> {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  const row = await env.DB.prepare(`${storeSelect} WHERE user_id = ? AND is_demo=0 LIMIT 1`).bind(userId).first<Record<string, unknown>>();
  return row ? mapStore(row) : null;
}

export async function listStoreListings(storeId: string): Promise<StoreListingRecord[]> {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  await ensureAllListingSlugs();
  const rows = await env.DB.prepare(`${listingSelect} WHERE store_id = ? AND status = 'active' ORDER BY featured DESC, created_at DESC`).bind(storeId).all<Record<string, unknown>>();
  return rows.results.map(mapListing);
}

export async function listActiveStoreListingsForPortal(limit = 3000, fastRead = false) {
  const { env } = await import("cloudflare:workers");
  if (!fastRead) await ensureStoreTables();
  const now = new Date().toISOString();
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 3000);
  return (await env.DB.prepare(`SELECT l.id,l.slug,l.store_id AS storeId,l.title,l.description,l.category,l.subcategory,
    l.price_cents AS priceCents,l.address,l.cover_image AS coverImage,l.images_json AS imagesJson,
    l.attributes_json AS attributesJson,l.external_url AS externalUrl,l.created_at AS createdAt,
    s.slug AS storeSlug,s.name AS storeName,s.logo_url AS storeLogo
    FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id
    WHERE l.status='active' AND ${storeCurrentSql('s.')} ORDER BY l.created_at DESC LIMIT ?`)
    .bind(safeLimit).all<Record<string,unknown>>()).results;
}

export async function getStoreListing(storeId: string, listingId: string): Promise<StoreListingRecord | null> {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  const row = await env.DB.prepare(`${listingSelect} WHERE store_id = ? AND id = ? AND status = 'active' LIMIT 1`).bind(storeId, listingId).first<Record<string, unknown>>();
  return row ? mapListing(row) : null;
}

/** The offers creative is a passive image, never script, HTML, or a private media URL. */
export function normalizeOfferBannerUrl(value:unknown,allowDemoAssets=false):string|null|undefined{
 if(value===undefined)return undefined;
 if(value===null||value==="")return null;
 if(typeof value!=="string")throw new Error("Banner de ofertas inválido.");
 const raw=value.trim();
 if(!raw)return null;
 if(raw.length>2000||/[\u0000-\u0020\\]/.test(raw)||raw.startsWith("//"))throw new Error("Banner de ofertas inválido.");
 if(raw.startsWith("/api/media/")){
   let key:string;try{key=decodeURIComponent(raw.slice("/api/media/".length));}catch{throw new Error("Banner de ofertas inválido.");}
   if(!/^[a-z0-9][a-z0-9_./-]*\.(?:png|jpe?g|webp|avif|gif)$/i.test(key)||key.split("/").some(part=>!part||part==="."||part==="..")||key.startsWith("_private_review_"))throw new Error("Envie uma imagem JPG, PNG, WebP, AVIF ou GIF válida.");
   return raw;
 }
 if(allowDemoAssets&&/^\/demo-stores\/[a-z0-9-]+\.(?:svg|png|webp|jpe?g)$/i.test(raw))return raw;
 try{const url=new URL(raw);if(url.protocol!=="https:"||url.username||url.password||!url.hostname.includes(".")||url.port||/^(?:\d+\.){3}\d+$|^\[|(?:^|\.)(?:localhost|local|internal|invalid|test|lan)$/i.test(url.hostname))throw new Error();return url.href;}catch{throw new Error("Informe uma imagem HTTPS válida para o banner de ofertas.");}
}
export async function saveVirtualStore(userId: number, input: {
  slug: string; name: string; type: StoreType; logoUrl: string | null; bannerUrl: string | null;offerBannerUrl?:string|null;purchaseMode?:StorePurchaseMode;
  primaryColor: string; secondaryColor: string; description: string; integrationType: StoreIntegrationType; feedUrl: string | null;
  partnerName: string | null; websiteUrl: string | null; email: string; phone: string; whatsapp: string;
  socialLinks: StoreSocialLinks; address: string; city: string; state: string;
}) {
  const { env } = await import("cloudflare:workers");
  await ensureCustomerTables();
  await ensureStoreTables();
  const existing = await getVirtualStoreByUser(userId);
  const plan = virtualStorePlans[existing?.planCode || "store-free"];
  const offerBanner=normalizeOfferBannerUrl(input.offerBannerUrl);
  const mode=normalizeStorePurchaseMode(input.purchaseMode);
  const id = existing?.id || crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO portal_virtual_stores
      (id, user_id, slug, name, type, logo_url, banner_url, offer_banner_url, purchase_mode, primary_color, secondary_color, description,
       plan_code, ad_limit, integration_type, feed_url, partner_name, website_url, email, phone, whatsapp,
       social_links_json, address, city, state, active, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
      ON CONFLICT(user_id) WHERE is_demo=0 DO UPDATE SET slug = excluded.slug, name = excluded.name, type = excluded.type,
      logo_url = excluded.logo_url, banner_url = excluded.banner_url,offer_banner_url=CASE WHEN ?=1 THEN excluded.offer_banner_url ELSE portal_virtual_stores.offer_banner_url END, purchase_mode=CASE WHEN ?=1 THEN excluded.purchase_mode ELSE portal_virtual_stores.purchase_mode END, primary_color = excluded.primary_color,
      secondary_color = excluded.secondary_color, description = excluded.description,
      integration_type = excluded.integration_type, feed_url = excluded.feed_url,
      partner_name = excluded.partner_name, website_url = excluded.website_url, email = excluded.email,
      phone = excluded.phone, whatsapp = excluded.whatsapp, social_links_json = excluded.social_links_json,
      address = excluded.address, city = excluded.city, state = excluded.state, updated_at = excluded.updated_at`)
      .bind(id, userId, input.slug, input.name, input.type, input.logoUrl, input.bannerUrl,offerBanner??null,mode??"classified",input.primaryColor,
        input.secondaryColor, input.description, plan.code, existing?.adLimit || plan.adLimit, input.integrationType,
        input.feedUrl, input.partnerName, input.websiteUrl, input.email, input.phone, input.whatsapp,
        JSON.stringify(input.socialLinks), input.address, input.city, input.state, now, now,offerBanner===undefined?0:1,mode===undefined?0:1),
  ]);
  return getVirtualStoreByUser(userId);
}

export type AdminStoreInput={userId:number;email:string;planCode:StorePlanCode;adLimit?:number;featuredLimit?:number;planStartedAt?:string|null;planEndsAt?:string|null;active:boolean;storeId?:string;isDemo?:boolean;name?:string;slug?:string;type?:StoreType;description?:string;logoUrl?:string|null;bannerUrl?:string|null;offerBannerUrl?:string|null;purchaseMode?:StorePurchaseMode;phone?:string;whatsapp?:string;websiteUrl?:string|null;address?:string;city?:string;state?:string;primaryColor?:string;secondaryColor?:string;socialLinks?:StoreSocialLinks;integrationType?:StoreIntegrationType;feedUrl?:string|null;partnerName?:string|null};
export async function saveVirtualStoreFromAdmin(input:AdminStoreInput){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const user=await env.DB.prepare("SELECT id,name,email,whatsapp,status,is_admin AS isAdmin FROM portal_users WHERE id=? LIMIT 1").bind(input.userId).first<{id:number;name:string;email:string;whatsapp:string;status:string;isAdmin:number}>();
 if(!user||user.isAdmin)throw new Error("USER_NOT_FOUND");
 const row=input.storeId?await env.DB.prepare(storeSelect+" WHERE id=? AND user_id=?").bind(input.storeId,user.id).first<Record<string,unknown>>():null;
 if(input.storeId&&!row)throw new Error("STORE_NOT_FOUND");
 const existing=row?mapStore(row):input.isDemo?null:await getVirtualStoreByUser(user.id);
 if(existing&&Boolean(input.isDemo)!==existing.isDemo&&input.isDemo!==undefined)throw new Error("STORE_MODE_IMMUTABLE");
 const demo=existing?.isDemo??Boolean(input.isDemo),id=existing?.id||crypto.randomUUID(),now=new Date().toISOString();
 const slugBase=(input.name||user.name).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60)||"loja";
 const slug=input.slug||existing?.slug||slugBase+"-"+(demo?id.slice(0,8):user.id);
 const requestedPlan=virtualStorePlans[input.planCode];if(!Object.hasOwn(virtualStorePlans,input.planCode)||!requestedPlan)throw new Error("INVALID_PLAN");
 if(!demo&&existing&&input.planCode==="store-free"&&storePaidPlanIsCurrent(existing))throw new Error("STORE_PAID_CURRENT");
 const requestedPaid=input.planCode!=="store-free"&&!demo;
 // Editing a paid subscription never extends or sets its dates. Existing live plans are retained.
 const planCode=demo?input.planCode:requestedPaid?(existing?.planCode||input.planCode):"store-free";
 if(!demo&&existing&&input.planCode==="store-free"&&existing.listingCount>50)throw new Error("STORE_LIMIT_REACHED");
 const active=demo?input.active:input.active&&(planCode==="store-free"||Boolean(existing?.paymentVerified));
 const featuredLimit=planCode==="store-free"&&!requestedPaid?0:Math.max(0,Math.min(1000000,Math.trunc(input.featuredLimit??existing?.featuredLimit??0)));
 if(!demo&&existing&&planCode!=="store-free"&&featuredLimit<existing.featuredCount)throw new Error("STORE_FEATURED_LIMIT");
 const verified=demo?0:planCode==="store-free"?0:existing?.paymentVerified||0;
 const start=planCode==="store-free"?null:existing?.planStartedAt||null,end=planCode==="store-free"?null:existing?.planEndsAt||null;
 const offerBanner=normalizeOfferBannerUrl(input.offerBannerUrl,demo);
 const mode=normalizeStorePurchaseMode(input.purchaseMode)??existing?.purchaseMode??"classified";
 const values={name:input.name??existing?.name??user.name,type:input.type??existing?.type??"general",description:input.description??existing?.description??"Loja virtual no Portal Balcão",logo:input.logoUrl===undefined?existing?.logoUrl||null:input.logoUrl,banner:input.bannerUrl===undefined?existing?.bannerUrl||null:input.bannerUrl,offerBanner:offerBanner===undefined?existing?.offerBannerUrl||null:offerBanner,primary:input.primaryColor??existing?.primaryColor??"#d71920",secondary:input.secondaryColor??existing?.secondaryColor??"#17191e",phone:input.phone??existing?.phone??"",whatsapp:input.whatsapp??existing?.whatsapp??user.whatsapp,website:input.websiteUrl===undefined?existing?.websiteUrl||null:input.websiteUrl,address:input.address??existing?.address??"",city:input.city??existing?.city??"",state:input.state??existing?.state??"",social:JSON.stringify(input.socialLinks??existing?.socialLinks??{}),integration:input.integrationType??existing?.integrationType??"manual",feed:input.feedUrl===undefined?existing?.feedUrl||null:input.feedUrl,partner:input.partnerName===undefined?existing?.partnerName||null:input.partnerName};
 const savedChange=await env.DB.prepare(`INSERT INTO portal_virtual_stores(id,user_id,slug,name,type,description,logo_url,banner_url,offer_banner_url,purchase_mode,primary_color,secondary_color,plan_code,ad_limit,featured_limit,payment_verified,access_enabled,integration_type,feed_url,partner_name,website_url,email,phone,whatsapp,social_links_json,address,city,state,active,is_demo,plan_started_at,plan_ends_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
 ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,name=excluded.name,type=excluded.type,description=excluded.description,logo_url=excluded.logo_url,banner_url=excluded.banner_url,offer_banner_url=excluded.offer_banner_url,purchase_mode=excluded.purchase_mode,primary_color=excluded.primary_color,secondary_color=excluded.secondary_color,plan_code=excluded.plan_code,ad_limit=excluded.ad_limit,featured_limit=excluded.featured_limit,payment_verified=excluded.payment_verified,access_enabled=excluded.access_enabled,integration_type=excluded.integration_type,feed_url=excluded.feed_url,partner_name=excluded.partner_name,website_url=excluded.website_url,email=excluded.email,phone=excluded.phone,whatsapp=excluded.whatsapp,social_links_json=excluded.social_links_json,address=excluded.address,city=excluded.city,state=excluded.state,active=excluded.active,plan_started_at=excluded.plan_started_at,plan_ends_at=excluded.plan_ends_at,updated_at=excluded.updated_at WHERE portal_virtual_stores.updated_at=? AND portal_virtual_stores.payment_verified=? AND COALESCE(portal_virtual_stores.plan_ends_at,'')=COALESCE(?,'')`)
 .bind(id,user.id,slug,values.name,values.type,values.description,values.logo,values.banner,values.offerBanner,mode,values.primary,values.secondary,planCode,virtualStorePlans[planCode].adLimit,featuredLimit,verified,input.active?1:0,values.integration,demo?null:values.feed,demo?null:values.partner,demo?null:values.website,demo?"":input.email||user.email,demo?"":values.phone,demo?"":values.whatsapp,demo?"{}":values.social,demo?"":values.address,values.city,values.state,active?1:0,demo?1:0,start,end,now,now,existing?.updatedAt||now,existing?.paymentVerified||0,existing?.planEndsAt||null).run();
 if(!savedChange.meta.changes)throw new Error("STORE_CHANGED");
 const saved=await env.DB.prepare(storeSelect+" WHERE id=?").bind(id).first<Record<string,unknown>>();
 if(!saved)throw new Error("STORE_NOT_FOUND");
 const store=mapStore(saved);
 if(requestedPaid&&store.accessEnabled&&(!storePaidPlanIsCurrent(store)||planCode!==input.planCode))await requestStoreRenewal(store,input.planCode);
 if(planCode==="store-free"&&!requestedPaid)await env.DB.prepare("UPDATE portal_store_listings SET featured=0 WHERE store_id=? AND featured=1").bind(id).run();
 const fresh=await env.DB.prepare(storeSelect+" WHERE id=?").bind(id).first<Record<string,unknown>>();return fresh?mapStore(fresh):store;
}
export async function ensureStoreForCustomer(userId:number,email:string,planCode:StorePlanCode){
 const existing=await getVirtualStoreByUser(userId);
 if(existing){
  if(!existing.accessEnabled)throw new Error("STORE_DISABLED");
  if(planCode==="store-free"){
   const {env}=await import("cloudflare:workers");
   const pending=await env.DB.prepare("SELECT id FROM portal_store_renewal_requests WHERE store_id=? AND status IN ('pending','creating') AND (payment_method IS NOT NULL OR provider_reference IS NOT NULL)").bind(existing.id).first();
   if(pending)throw new Error("STORE_PAYMENT_PENDING");
   await env.DB.prepare("UPDATE portal_store_renewal_requests SET status='cancelled',updated_at=? WHERE store_id=? AND status='pending' AND payment_method IS NULL AND provider_reference IS NULL").bind(new Date().toISOString(),existing.id).run();
  }
  if(planCode==="store-free"&&(existing.planCode!=="store-free"||!storePlanIsCurrent(existing))){
   if(storePaidPlanIsCurrent(existing))throw new Error("STORE_PAID_CURRENT");
   const {env}=await import("cloudflare:workers");
   const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM portal_store_listings WHERE store_id=? AND status IN ('active','draft')").bind(existing.id).first<{total:number}>();
   if(Number(count?.total||0)>50)throw new Error("STORE_LIMIT_REACHED");
   await env.DB.batch([env.DB.prepare("UPDATE portal_virtual_stores SET plan_code='store-free',ad_limit=50,featured_limit=0,payment_verified=0,active=1,plan_started_at=NULL,plan_ends_at=NULL,updated_at=? WHERE id=? AND access_enabled=1 AND NOT(plan_code<>'store-free' AND payment_verified IN (1,2) AND julianday(plan_started_at)<=julianday('now') AND julianday(plan_ends_at)>julianday('now'))").bind(new Date().toISOString(),existing.id),env.DB.prepare("UPDATE portal_store_listings SET featured=0 WHERE store_id=? AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=? AND s.plan_code='store-free')").bind(existing.id,existing.id)]);
   const fresh=(await getVirtualStoreByUser(userId))!;if(fresh.planCode!=="store-free")throw new Error("STORE_CHANGED");return fresh;
  }
  return existing;
 }
 return (await saveVirtualStoreFromAdmin({userId,email,planCode,active:true}))!;
}
export async function listVirtualStoresForAdmin() {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  return (await env.DB.prepare(`SELECT s.*, u.name AS customerName, u.email AS customerEmail
    FROM (${storeSelect}) s JOIN portal_users u ON u.id=s.userId ORDER BY s.updatedAt DESC`)
    .all<Record<string, unknown>>()).results.map((row) => ({ ...mapStore(row), customerName: String(row.customerName || ""), customerEmail: String(row.customerEmail || "") }));
}

export function storeCurrentSql(prefix=""){
 const p=prefix;
 return `${p}active=1 AND ${p}is_demo=0 AND ${p}access_enabled=1 AND ((${p}plan_code='store-free' AND (${p}plan_started_at IS NULL OR julianday(${p}plan_started_at)<=julianday('now')) AND (${p}plan_ends_at IS NULL OR julianday(${p}plan_ends_at)>julianday('now'))) OR (${p}plan_code IN ('store-pro','store-unlimited') AND ${p}payment_verified IN (1,2) AND julianday(${p}plan_started_at)<=julianday('now') AND julianday(${p}plan_ends_at)>julianday('now')))`;
}
export function storePlanIsCurrent(store:Pick<VirtualStoreRecord,"active"|"isDemo"|"accessEnabled"|"planCode"|"paymentVerified"|"planStartedAt"|"planEndsAt">){
 const now=Date.now();
 if(!store.active||store.isDemo||!store.accessEnabled)return false;
 if(store.planCode==="store-free")return (!store.planStartedAt||Date.parse(store.planStartedAt)<=now)&&(!store.planEndsAt||Date.parse(store.planEndsAt)>now);
 return ["store-pro","store-unlimited"].includes(store.planCode)&&[1,2].includes(store.paymentVerified)&&!!store.planStartedAt&&!!store.planEndsAt&&Date.parse(store.planStartedAt)<=now&&Date.parse(store.planEndsAt)>now;
}
export function storePaidPlanIsCurrent(store:VirtualStoreRecord){return store.planCode!=="store-free"&&storePlanIsCurrent(store);}
export async function requestStoreRenewal(store:VirtualStoreRecord,requestedPlanCode:StorePlanCode){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();if(store.isDemo||!store.accessEnabled||requestedPlanCode==="store-free"||!Object.hasOwn(virtualStorePlans,requestedPlanCode))throw new Error("INVALID_PLAN");
 const now=new Date().toISOString(),id=crypto.randomUUID(),amount=virtualStorePlans[requestedPlanCode].priceCents;
 // One pending checkout at a time; different plans may replace only an uncharged pending request.
 const current=await env.DB.prepare("SELECT id,requested_plan_code AS planCode,provider_reference AS reference,status,payment_method AS method FROM portal_store_renewal_requests WHERE store_id=? AND status IN ('pending','creating') ORDER BY created_at DESC LIMIT 1").bind(store.id).first<{id:string;planCode:StorePlanCode;reference:string|null;status:string;method:string|null}>();
 if(current){
  if(current.planCode===requestedPlanCode)return current.id;
  if(current.reference||current.status==="creating"||current.method)throw new Error("STORE_PAYMENT_PENDING");
  await env.DB.prepare("UPDATE portal_store_renewal_requests SET requested_plan_code=?,amount_cents=?,updated_at=? WHERE id=? AND status='pending' AND provider_reference IS NULL AND payment_method IS NULL").bind(requestedPlanCode,amount,now,current.id).run();
  return current.id;
 }
 await env.DB.prepare("INSERT INTO portal_store_renewal_requests(id,store_id,user_id,requested_plan_code,status,amount_cents,created_at,updated_at) SELECT ?,?,?,?,'pending',?,?,? WHERE NOT EXISTS(SELECT 1 FROM portal_store_renewal_requests WHERE store_id=? AND status IN ('pending','creating'))").bind(id,store.id,store.userId,requestedPlanCode,amount,now,now,store.id).run();
 const saved=await env.DB.prepare("SELECT id FROM portal_store_renewal_requests WHERE store_id=? AND status IN ('pending','creating') ORDER BY created_at DESC LIMIT 1").bind(store.id).first<{id:string}>();
 if(!saved)throw new Error("STORE_REQUEST_FAILED");return saved.id;
}
export async function listPublicStoreDirectory(){
 const {env}=await import("cloudflare:workers");const stores=await listVirtualStores();
 const rows=(await env.DB.prepare("SELECT DISTINCT l.store_id AS id,l.category FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE l.status='active' AND "+storeCurrentSql("s.")).all<{id:string;category:string}>()).results;
 const categories=new Map<string,string[]>();for(const row of rows){const list=categories.get(row.id)||[];list.push(row.category);categories.set(row.id,list);}
 return stores.map(store=>({...store,categories:categories.get(store.id)||[]}));
}
export async function listModelStores(type?:StoreType){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();const query=env.DB.prepare(storeSelect+" WHERE is_demo=1 AND active=1"+(type?" AND type=?":"")+" ORDER BY name");return (await (type?query.bind(type):query).all<Record<string,unknown>>()).results.map(mapStore);
}
export async function getModelStoreBySlug(slug:string){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();const row=await env.DB.prepare(storeSelect+" WHERE slug=? AND is_demo=1 AND active=1").bind(slug).first<Record<string,unknown>>();return row?mapStore(row):null;
}
export async function createManualStoreListing(store:VirtualStoreRecord,input:ImportedStoreListing,featured=false,status:"active"|"draft"="active",source="manual"){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();await ensureAllListingSlugs();
 if(!storePlanIsCurrent(store))throw new Error("STORE_INACTIVE");
 if(featured&&(!storePaidPlanIsCurrent(store)||store.featuredLimit<=0))throw new Error("STORE_FEATURED_LIMIT");
 const id=crypto.randomUUID(),now=new Date().toISOString();
 const result=await env.DB.prepare(`INSERT INTO portal_store_listings(id,store_id,title,description,category,subcategory,price_cents,address,cover_image,images_json,attributes_json,external_url,source,featured,status,created_at,updated_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,CASE WHEN (SELECT purchase_mode FROM portal_virtual_stores WHERE id=?)='affiliate' THEN ? ELSE NULL END,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=? AND s.user_id=? AND ${storeCurrentSql("s.")} AND (SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.status IN ('active','draft'))<s.ad_limit AND (?=0 OR (s.plan_code<>'store-free' AND s.featured_limit>(SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.status IN ('active','draft') AND l.featured=1))))`)
 .bind(id,store.id,input.title,input.description,input.category,input.subcategory,input.priceCents,input.address,input.coverImage,JSON.stringify(input.images),JSON.stringify(input.attributes),store.id,safeStorePurchaseUrl(input.externalUrl),source,featured?1:0,status,now,now,store.id,store.userId,featured?1:0).run();
 if(!result.meta.changes)throw new Error(featured?"STORE_FEATURED_LIMIT":"STORE_LIMIT_REACHED");
 await ensureListingSlugs([{key:storeListingKey(store.id,id),id,title:input.title,table:"portal_store_listings"}]);return id;
}
export async function setStoreListingFeatured(store:VirtualStoreRecord,id:string,featured:boolean){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 if(!storePlanIsCurrent(store))throw new Error("STORE_INACTIVE");
 if(featured&&!storePaidPlanIsCurrent(store))throw new Error("STORE_FEATURED_LIMIT");
 const result=await env.DB.prepare(`UPDATE portal_store_listings SET featured=?,updated_at=? WHERE id=? AND store_id=? AND status='active' AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=? AND s.user_id=? AND ${storeCurrentSql("s.")} AND (?=0 OR (s.plan_code<>'store-free' AND (portal_store_listings.featured=1 OR s.featured_limit>(SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.status IN ('active','draft') AND l.featured=1)))))`).bind(featured?1:0,new Date().toISOString(),id,store.id,store.id,store.userId,featured?1:0).run();
 if(!result.meta.changes)throw new Error("STORE_FEATURED_LIMIT");return true;
}
export async function deleteManualStoreListing(store: VirtualStoreRecord, listingId: string) {
  const { env } = await import("cloudflare:workers"); await ensureStoreTables();
  await env.DB.prepare("DELETE FROM portal_store_listings WHERE id=? AND store_id=? AND source='manual'").bind(listingId,store.id).run();
}

export type ImportedStoreListing = {
  title: string; description: string; category: string; subcategory: string; priceCents: number | null;
  address: string; coverImage: string; images: string[]; externalUrl: string | null;
  attributes: Record<string, string | number | boolean>;
};

export async function replaceIntegratedListings(store: VirtualStoreRecord, items: ImportedStoreListing[]) {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  await ensureAllListingSlugs();
  if(!storePlanIsCurrent(store))throw new Error("STORE_INACTIVE");
  const manual=await env.DB.prepare("SELECT COUNT(*) AS total FROM portal_store_listings WHERE store_id=? AND source<>'integration' AND status IN ('active','draft')").bind(store.id).first<{total:number}>();
  const limit = Math.min(items.length,Math.max(0,store.adLimit-Number(manual?.total||0)));
  const now = new Date().toISOString();
  type Previous = { id: string; title: string; category: string; coverImage: string; externalUrl: string | null; attributesJson: string; createdAt: string;featured:number };
  const previous = (await env.DB.prepare(`SELECT id,title,category,cover_image AS coverImage,external_url AS externalUrl,
    attributes_json AS attributesJson,created_at AS createdAt,featured FROM portal_store_listings WHERE store_id=? AND source='integration'`)
    .bind(store.id).all<Previous>()).results;
  const remaining = new Set(previous.map((row) => row.id));
  const sourceCode = (attributes: Record<string, unknown>) => String(attributes.sku || attributes.id || attributes.codigo || attributes.code || "").trim();
  const currentRows = items.slice(0, limit).map((item) => {
    const matching = (predicate: (row: Previous) => boolean) => previous.find((row) => remaining.has(row.id) && predicate(row));
    const sourceId = sourceCode(item.attributes);
    const row = (item.externalUrl && matching((candidate) => candidate.externalUrl === item.externalUrl))
      || (sourceId && matching((candidate) => {
        try { return sourceCode(JSON.parse(candidate.attributesJson) as Record<string, unknown>) === sourceId; } catch { return false; }
      }))
      || matching((candidate) => candidate.title === item.title && candidate.category === item.category && candidate.coverImage === item.coverImage)
      || (item.coverImage !== store.logoUrl && matching((candidate) => candidate.coverImage === item.coverImage && previous.filter((other) => other.coverImage === item.coverImage).length === 1))
      || matching((candidate) => candidate.title === item.title && candidate.category === item.category);
    if (row) remaining.delete(row.id);
    return { item, priorExternalUrl:row?.externalUrl??null, id: row?.id || `${store.id}-integration-${crypto.randomUUID()}`, createdAt: row?.createdAt || now,featured:Boolean(row?.featured) };
  });
  const importId=crypto.randomUUID();
  const staged=currentRows.map(row=>({id:row.id,payload:JSON.stringify({item:{...row.item,externalUrl:safeStorePurchaseUrl(row.item.externalUrl)},priorExternalUrl:row.priorExternalUrl,createdAt:row.createdAt,featured:row.featured?1:0})}));
  try{
   for(let i=0;i<staged.length;i+=30){const chunk=staged.slice(i,i+30);await env.DB.prepare("INSERT INTO portal_store_import_staging(import_id,id,payload,created_at) VALUES "+chunk.map(()=>"(?,?,?,?)").join(",")).bind(...chunk.flatMap(row=>[importId,row.id,row.payload,now])).run();}
   const currentGuard=`EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=? AND s.user_id=? AND ${storeCurrentSql("s.")})`;
   // One transaction: a concurrent manual publication or expiry cannot exceed the live quota or erase the previous feed.
   const result=await env.DB.batch([
    env.DB.prepare(`DELETE FROM portal_store_listings WHERE store_id=? AND source='integration' AND ${currentGuard}`).bind(store.id,store.id,store.userId),
    env.DB.prepare(`INSERT INTO portal_store_listings(id,store_id,title,description,category,subcategory,price_cents,address,cover_image,images_json,attributes_json,external_url,source,featured,status,created_at,updated_at)
     SELECT q.id,?,json_extract(q.payload,'$.item.title'),json_extract(q.payload,'$.item.description'),json_extract(q.payload,'$.item.category'),json_extract(q.payload,'$.item.subcategory'),json_extract(q.payload,'$.item.priceCents'),json_extract(q.payload,'$.item.address'),json_extract(q.payload,'$.item.coverImage'),json_extract(q.payload,'$.item.images'),json_extract(q.payload,'$.item.attributes'),CASE WHEN (SELECT purchase_mode FROM portal_virtual_stores WHERE id=?)='affiliate' THEN COALESCE(json_extract(q.payload,'$.item.externalUrl'),json_extract(q.payload,'$.priorExternalUrl')) ELSE json_extract(q.payload,'$.priorExternalUrl') END,'integration',CASE WHEN json_extract(q.payload,'$.featured')=1 AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=? AND s.plan_code<>'store-free' AND s.featured_limit>=(SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.featured=1 AND l.status IN ('active','draft'))+(SELECT COUNT(*) FROM portal_store_import_staging earlier WHERE earlier.import_id=q.import_id AND earlier.rowid<=q.rowid AND json_extract(earlier.payload,'$.featured')=1)) THEN 1 ELSE 0 END,'active',json_extract(q.payload,'$.createdAt'),? FROM portal_store_import_staging q WHERE q.import_id=? AND ${currentGuard} ORDER BY q.rowid LIMIT MAX(0,COALESCE((SELECT ad_limit FROM portal_virtual_stores WHERE id=?),0)-(SELECT COUNT(*) FROM portal_store_listings WHERE store_id=? AND status IN ('active','draft')))`).bind(store.id,store.id,store.id,now,importId,store.id,store.userId,store.id,store.id),
    env.DB.prepare("DELETE FROM portal_store_import_staging WHERE import_id=?").bind(importId)
   ]);
   if(!result[1].meta.changes&&limit>0){const actual=await getVirtualStoreByUser(store.userId);if(!actual||!storePlanIsCurrent(actual))throw new Error("STORE_INACTIVE");}
   const inserted=Number(result[1].meta.changes||0);
   // Only rows actually saved need slug reservations; keep prior aliases stable.
   await ensureListingSlugs(currentRows.slice(0,inserted).map(({item,id})=>({key:storeListingKey(store.id,id),id,title:item.title,table:"portal_store_listings" as const})));
   return inserted;
  }finally{await env.DB.prepare("DELETE FROM portal_store_import_staging WHERE import_id=?").bind(importId).run().catch(()=>undefined);}
}
