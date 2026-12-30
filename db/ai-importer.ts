import type { AiImportedListingDraft } from "./openai";
import type { CustomerRecord } from "./customer-auth";
import { createListing, ensureListingTables } from "./listings";
import { ensureStoreTables, storePlanIsCurrent,createManualStoreListing, type VirtualStoreRecord } from "./stores";

export type AiImportScope = "user" | "store";
export type AiImportSaveMode = "draft" | "publish";

function imageList(draft: AiImportedListingDraft) {
  const remote = draft.images.filter((item) => /^https:\/\//i.test(item)).slice(0, 12);
  return remote.length ? remote : ["/logo-balcao.webp"];
}

export async function saveUserAiImport(customer: CustomerRecord, draft: AiImportedListingDraft, mode: AiImportSaveMode) {
  const result = await createListing(customer, {
    title: draft.title,
    description: draft.description,
    negotiationType: draft.negotiationType,
    category: draft.category,
    subcategory: draft.subcategory,
    priceCents: draft.priceCents,
    monthlyRentCents: null,
    iptuCents: null,
    condoCents: null,
    negotiable: draft.priceCents == null,
    address: draft.address || "Localização não informada",
    latitude: null,
    longitude: null,
    displayName: customer.name,
    whatsapp: customer.whatsapp,
    attributes: { importadoPorIa: true, sourceUrl: draft.sourceUrl, externalUrl: draft.externalUrl, confidence: draft.confidence },
    features: draft.features,
    images: imageList(draft),
    publicationType: "free",
    featuredPlan: null,
    paymentMethod: null,
    paymentAmountCents: null,
  });
  if ("error" in result) return result;
  if (mode === "draft") {
    const { env } = await import("cloudflare:workers");
    await env.DB.prepare("UPDATE portal_listings SET status='draft', updated_at=? WHERE id=? AND user_id=?")
      .bind(new Date().toISOString(), result.id, customer.id).run();
  }
  return { id: result.id, status: mode === "draft" ? "draft" : result.status } as const;
}

export async function saveStoreAiImport(store: VirtualStoreRecord, draft: AiImportedListingDraft, mode: AiImportSaveMode) {
  if(!storePlanIsCurrent(store))return {error:"O plano da loja está inativo ou expirado."} as const;
  const images=imageList(draft);
  try{
   const id=await createManualStoreListing(store,{title:draft.title,description:draft.description,category:draft.category,subcategory:draft.subcategory,priceCents:draft.priceCents,address:draft.address||`${store.city} - ${store.state}`,coverImage:images[0],images,attributes:{importadoPorIa:true,sourceUrl:draft.sourceUrl,confidence:draft.confidence},externalUrl:draft.externalUrl},false,mode==="draft"?"draft":"active","ai_import");
   return {id,status:mode==="draft"?"draft":"active"} as const;
  }catch{return {error:"Plano da loja inativo ou limite de anúncios atingido."} as const;}
}

export async function listUserAiDrafts(userId: number) {
  const { env } = await import("cloudflare:workers");
  await ensureListingTables();
  return (await env.DB.prepare(`SELECT id,title,description,category,subcategory,price_cents AS priceCents,address,
    images_json AS imagesJson,attributes_json AS attributesJson,status,created_at AS createdAt
    FROM portal_listings WHERE user_id=? AND status='draft' AND attributes_json LIKE '%"importadoPorIa":true%'
    ORDER BY created_at DESC LIMIT 50`).bind(userId).all<Record<string, unknown>>()).results;
}

export async function listStoreAiDrafts(storeId: string) {
  const { env } = await import("cloudflare:workers");
  await ensureStoreTables();
  return (await env.DB.prepare(`SELECT id,title,description,category,subcategory,price_cents AS priceCents,address,
    images_json AS imagesJson,attributes_json AS attributesJson,external_url AS externalUrl,status,created_at AS createdAt
    FROM portal_store_listings WHERE store_id=? AND source='ai_import' AND status='draft'
    ORDER BY created_at DESC LIMIT 50`).bind(storeId).all<Record<string, unknown>>()).results;
}
