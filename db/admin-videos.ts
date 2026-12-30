import {collectVideoMetrics,emptyVideoMetrics,type VideoMetrics} from "./video-metrics";
import {listVideoContractInvoices,saveVideoContractInvoice} from "./invoices";
import {requireContentOwner} from "./public-profiles";
import { ensureListingTables, findStoredListingById, type StoredListing } from "./listings";
import { LISTING_IMAGE_PLACEHOLDER } from "../lib/listing-images";
import {readVideoContacts,videoContactAttributes,type VideoContacts} from "../lib/video-contacts";
import { saveListingWithSlug, ensureAllListingSlugs, ensureListingSlugs, storedListingKey } from "./listing-slugs";

export type AdminVideo = StoredListing & { videoUrl: string; videoType: string; thumbnailUrl: string; videoContacts:VideoContacts;analytics?:VideoMetrics };
function parseAttributes(value: string) { try { return JSON.parse(value) as Record<string, unknown>; } catch { return {}; } }
function normalize(row: StoredListing): AdminVideo { const attributes = parseAttributes(row.attributesJson); const videoUrl = String(attributes.videoUrl || ""); return { ...row, videoUrl, videoType: String(attributes.videoType || (/youtu(?:\.be|be\.com)/i.test(videoUrl) ? "youtube" : "direct")), thumbnailUrl: row.coverImage,videoContacts:readVideoContacts(attributes) }; }

export async function listAdminVideos() {
  const { env } = await import("cloudflare:workers"); await ensureListingTables();
  await ensureAllListingSlugs();
  const rows = (await env.DB.prepare(`SELECT id,slug,user_id AS userId,title,description,negotiation_type AS negotiationType,category,subcategory,
    price_cents AS priceCents,monthly_rent_cents AS monthlyRentCents,iptu_cents AS iptuCents,condo_cents AS condoCents,negotiable,address,
    latitude,longitude,display_name AS displayName,whatsapp,attributes_json AS attributesJson,features_json AS featuresJson,images_json AS imagesJson,
    cover_image AS coverImage,publication_type AS publicationType,featured_plan AS featuredPlan,featured_until AS featuredUntil,expires_at AS expiresAt,
    status,payment_provider AS paymentProvider,payment_reference AS paymentReference,payment_method AS paymentMethod,payment_amount_cents AS paymentAmountCents,
    payment_expires_at AS paymentExpiresAt,payment_status AS paymentStatus,created_at AS createdAt
    FROM portal_listings WHERE json_extract(attributes_json,'$.videoUrl') IS NOT NULL AND trim(json_extract(attributes_json,'$.videoUrl')) <> '' ORDER BY created_at DESC`).all<StoredListing>()).results;
  const [contracts,metrics]=await Promise.all([listVideoContractInvoices(),collectVideoMetrics(rows.map(row=>row.id)).catch(()=>new Map<string,VideoMetrics>())]);
  return rows.map(row=>{const invoice=contracts.find(i=>i.userId===row.userId&&(i.listingId===row.id||i.listingId===`video:${row.id}:${row.userId}`));return {...normalize(row),analytics:metrics.get(row.id)||emptyVideoMetrics(),contractAmountCents:invoice?.amountDefined?invoice.amountCents:null,contractStartsAt:invoice?.startsAt||row.createdAt,contractEndsAt:invoice?.endsAt||null,contractPaid:invoice?.status==="paid"};});
}

type VideoInput = { videoContacts?:VideoContacts;  userId?:number; title:string; description:string; category:string; subcategory:string; videoUrl:string; videoType:string; thumbnailUrl:string; status:string; source?:string; sourceId?:string; durationLabel?:string; contractAmountCents?:number|null;contractStartsAt?:string|null;contractEndsAt?:string|null;contractPaid?:boolean };
export async function createAdminVideo(input: VideoInput) {
  const { env } = await import("cloudflare:workers"); await ensureListingTables(); const owner=await requireContentOwner(input.userId); const id = crypto.randomUUID(); const now = new Date().toISOString();
  await ensureAllListingSlugs();
  await env.DB.prepare(`INSERT INTO portal_listings (id,user_id,title,description,negotiation_type,category,subcategory,negotiable,address,display_name,whatsapp,attributes_json,features_json,images_json,cover_image,publication_type,status,created_at,updated_at)
    VALUES (?,?,?,?, 'Serviço',?,?,1,'Belo Horizonte, MG','Anunciante','',?,'["Vídeo anúncio"]',?,?, 'video',?,?,?)`)
    .bind(id,owner,input.title,input.description,input.category,input.subcategory,JSON.stringify({videoUrl:input.videoUrl,videoType:input.videoType,...videoContactAttributes(input.videoContacts),...(input.source?{source:input.source}:{}),...(input.sourceId?{sourceId:input.sourceId}:{}),...(input.durationLabel?{durationLabel:input.durationLabel}:{})}),JSON.stringify(input.thumbnailUrl?[input.thumbnailUrl]:[]),input.thumbnailUrl||LISTING_IMAGE_PLACEHOLDER,input.status,now,now).run();
  await ensureListingSlugs([{ key: storedListingKey(id), id, title: input.title, table: "portal_listings" }]);
  const stored=await findStoredListingById(id,true);
  if(!stored)return null;
  const invoiceWarning=await saveVideoContractInvoice({id:stored.id,userId:owner,title:stored.title,createdAt:stored.createdAt},input).then(()=>undefined).catch(error=>{console.error("Falha ao registrar fatura de vídeo",error);return "Vídeo salvo, mas não foi possível registrar a fatura. Confira o histórico e salve novamente a contratação.";});
  return {...normalize(stored),invoiceWarning};
}
export async function updateAdminVideo(id:string,input:VideoInput) {
  const { env } = await import("cloudflare:workers"); const current = await findStoredListingById(id,true); if(!current||!String(parseAttributes(current.attributesJson).videoUrl||"")) return null;
  const owner=await requireContentOwner(input.userId);
  const attributes={...parseAttributes(current.attributesJson),videoUrl:input.videoUrl,videoType:input.videoType,...videoContactAttributes(input.videoContacts),...(input.source?{source:input.source}:{}),...(input.sourceId?{sourceId:input.sourceId}:{}),...(input.durationLabel?{durationLabel:input.durationLabel}:{})};
  const statement = env.DB.prepare(`UPDATE portal_listings SET user_id=?,title=?,description=?,category=?,subcategory=?,attributes_json=?,images_json=?,cover_image=?,publication_type='video',status=?,updated_at=? WHERE id=?`)
    .bind(owner,input.title,input.description,input.category,input.subcategory,JSON.stringify(attributes),JSON.stringify(input.thumbnailUrl?[input.thumbnailUrl]:[]),input.thumbnailUrl||LISTING_IMAGE_PLACEHOLDER,input.status,new Date().toISOString(),id);
  await saveListingWithSlug({key:storedListingKey(id),id,title:current.title,storedSlug:current.slug,table:"portal_listings"},input.title,statement);
  const stored=await findStoredListingById(id,true);
  if(!stored)return null;
  const invoiceWarning=await saveVideoContractInvoice({id:stored.id,userId:owner,title:stored.title,createdAt:stored.createdAt},input).then(()=>undefined).catch(error=>{console.error("Falha ao registrar fatura de vídeo",error);return "Vídeo salvo, mas não foi possível registrar a fatura. Confira o histórico e salve novamente a contratação.";});
  return {...normalize(stored),invoiceWarning};
}
export async function deleteAdminVideo(id:string){ const {env}=await import("cloudflare:workers"); const current=await findStoredListingById(id,true); if(!current||!String(parseAttributes(current.attributesJson).videoUrl||"")) return false; const result=await env.DB.prepare("DELETE FROM portal_listings WHERE id=?").bind(id).run(); return Number(result.meta.changes||0)>0; }
