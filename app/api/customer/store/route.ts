import {beginStoreSubscription,getPendingStoreRenewal,listStoreRenewals,storePaymentConfiguration} from "../../../../db/store-subscriptions";
import { SITE_URL } from "../../../../lib/site-url";
import { NextResponse } from "next/server";
import { getCustomerBySessionToken, onlyDigits, readCustomerCookie } from "../../../../db/customer-auth";
import { getVirtualStoreByUser, listStoreListings, requestStoreRenewal, saveVirtualStore,normalizeOfferBannerUrl,normalizeStorePurchaseMode, type StorePurchaseMode, storePlanIsCurrent, type StoreIntegrationType, type StorePlanCode, type StoreSocialLinks, type StoreType, virtualStorePlans } from "../../../../db/stores";

const storeTypes = new Set<StoreType>(["real_estate", "vehicle", "general"]);
const integrationTypes = new Set<StoreIntegrationType>(["manual", "xml", "json", "api", "wordpress", "website", "partner"]);
const colorPattern = /^#[0-9a-f]{6}$/i;

function cleanSlug(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
}

export async function GET(request: Request) {
  const customer = await getCustomerBySessionToken(readCustomerCookie(request));
  if (!customer) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const store = await getVirtualStoreByUser(customer.id);
  return NextResponse.json({ store, listings: store ? await listStoreListings(store.id) : [], planCurrent: store ? storePlanIsCurrent(store) : false, plans: Object.values(virtualStorePlans),pendingRequest:store?await getPendingStoreRenewal(store.id,customer.id):null,renewals:store?await listStoreRenewals(store.id,customer.id):[],paymentConfig:await storePaymentConfiguration() },{headers:{"Cache-Control":"no-store"}});
}

function sameOrigin(request:Request){const origin=request.headers.get("origin");return !!origin&&(origin===new URL(request.url).origin||origin===SITE_URL);}
export async function PUT(request: Request) {
  if(!sameOrigin(request))return NextResponse.json({error:"Origem não autorizada."},{status:403});
  const customer = await getCustomerBySessionToken(readCustomerCookie(request));
  if (!customer) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const existing=await getVirtualStoreByUser(customer.id);if(!existing||!storePlanIsCurrent(existing))return NextResponse.json({error:"Seu plano de loja está inativo ou expirado."},{status:403});
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const name = String(body.name || "").trim();
  const slug = cleanSlug(String(body.slug || name));
  const type = String(body.type || "general") as StoreType;
  const integrationType = String(body.integrationType || "manual") as StoreIntegrationType;
  const description = String(body.description || "").trim().slice(0, 1500);
  const logoUrl = String(body.logoUrl || "").trim() || null;
  const bannerUrl = body.bannerUrl===undefined?existing.bannerUrl:String(body.bannerUrl || "").trim() || null;
  let purchaseMode:StorePurchaseMode|undefined;let offerBannerUrl:string|null|undefined;try{offerBannerUrl=normalizeOfferBannerUrl(body.offerBannerUrl);purchaseMode=normalizeStorePurchaseMode(body.purchaseMode);}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Banner de ofertas inválido."},{status:400});}
  const primaryColor = colorPattern.test(String(body.primaryColor || "")) ? String(body.primaryColor) : "#d71920";
  const secondaryColor = colorPattern.test(String(body.secondaryColor || "")) ? String(body.secondaryColor) : "#17191e";
  const feedUrl = String(body.feedUrl || "").trim() || null;
  const partnerName = String(body.partnerName || "").trim().slice(0, 120) || null;
  const websiteUrl = String(body.websiteUrl || "").trim() || null;
  const email = String(body.email || customer.email).trim().toLowerCase();
  const phone = onlyDigits(String(body.phone || "")).slice(0, 13);
  const whatsapp = onlyDigits(String(body.whatsapp || customer.whatsapp)).slice(0, 13);
  const socialLinks = Object.fromEntries(Object.entries(body.socialLinks && typeof body.socialLinks === "object" ? body.socialLinks as Record<string, unknown> : {}).flatMap(([key, raw]) => {
    if (!["instagram", "facebook", "youtube", "tiktok", "linkedin"].includes(key)) return [];
    const url = String(raw || "").trim(); return !url || /^https:\/\//i.test(url) ? [[key, url]] : [];
  })) as StoreSocialLinks;
  const address = String(body.address || "").trim().slice(0, 240);
  const city = String(body.city || "").trim().slice(0, 100);
  const state = String(body.state || "").trim().toUpperCase().slice(0, 2);
  if (name.length < 3) return NextResponse.json({ error: "Informe o nome da loja." }, { status: 400 });
  if (slug.length < 3) return NextResponse.json({ error: "Informe uma URL profissional válida." }, { status: 400 });
  if (!storeTypes.has(type)) return NextResponse.json({ error: "Tipo de loja inválido." }, { status: 400 });
  if (!integrationTypes.has(integrationType)) return NextResponse.json({ error: "Tipo de integração inválido." }, { status: 400 });
  if (logoUrl && !logoUrl.startsWith("/api/media/") && !/^https:\/\//i.test(logoUrl)) {
    return NextResponse.json({ error: "A logo informada é inválida." }, { status: 400 });
  }
  if (bannerUrl && !bannerUrl.startsWith("/api/media/") && !/^https:\/\//i.test(bannerUrl)) return NextResponse.json({ error: "O banner informado é inválido." }, { status: 400 });
  if (feedUrl && !/^https?:\/\//i.test(feedUrl)) return NextResponse.json({ error: "Informe uma URL HTTP ou HTTPS para o feed." }, { status: 400 });
  if (websiteUrl && !/^https?:\/\//i.test(websiteUrl)) return NextResponse.json({ error: "Informe uma URL HTTP ou HTTPS para o site de compra." }, { status: 400 });
  if (whatsapp && whatsapp.length < 10) return NextResponse.json({ error: "Informe um WhatsApp profissional válido." }, { status: 400 });
  try {
    const store = await saveVirtualStore(customer.id, { slug, name, type, logoUrl, bannerUrl, offerBannerUrl,purchaseMode, primaryColor, secondaryColor, description, integrationType, feedUrl, partnerName, websiteUrl, email, phone, whatsapp, socialLinks, address, city, state });
    return NextResponse.json({ store, publicUrl: `/loja/${slug}` });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique|constraint/i.test(message)) return NextResponse.json({ error: "Esta URL profissional já está em uso." }, { status: 409 });
    return NextResponse.json({ error: "Não foi possível salvar a loja." }, { status: 500 });
  }
}

export async function POST(request: Request) {
 if(!sameOrigin(request))return NextResponse.json({error:"Origem não autorizada."},{status:403});
 const customer=await getCustomerBySessionToken(readCustomerCookie(request));if(!customer)return NextResponse.json({error:"Sessão expirada."},{status:401});
 const body=await request.json().catch(()=>({})) as Record<string,unknown>;
 const store=await getVirtualStoreByUser(customer.id);
 const planCode=String(body.planCode||store?.planCode||"store-free") as StorePlanCode;
 if(!Object.hasOwn(virtualStorePlans,planCode))return NextResponse.json({error:"Plano inválido."},{status:400});
 try{return NextResponse.json(await beginStoreSubscription(customer,planCode,body),{headers:{"Cache-Control":"no-store"}});}
 catch(error){const code=error instanceof Error?error.message:"";
  const messages:Record<string,string>={STORE_PAYMENTS_UNAVAILABLE:"Pagamentos de lojas indisponíveis no momento. Nenhuma cobrança foi realizada.",STORE_PAYMENT_UNCERTAIN:"O pagamento aguarda confirmação; não envie nova cobrança antes de conferir o pedido.",STORE_PAYMENT_PENDING:"Existe um pagamento pendente. Conclua ou aguarde a confirmação antes de trocar o plano.",STORE_PAID_CURRENT:"O período pago atual ainda está vigente. Renove o mesmo plano ou altere após o vencimento.",STORE_DISABLED:"Seu acesso à loja está desabilitado.",STORE_LIMIT_REACHED:"Reduza os anúncios para o limite do plano gratuito.",INVALID_CARD:"Confira os dados do cartão.",STORE_DOCUMENT_REQUIRED:"Complete o CPF/CNPJ antes de pagar.",INVALID_PAYMENT_METHOD:"Forma de pagamento inválida."};
  return NextResponse.json({error:messages[code]||"Não foi possível contratar o plano.",status:code==="STORE_PAYMENT_UNCERTAIN"?"pending":undefined,requestId:code==="STORE_PAYMENT_UNCERTAIN"&&store?(await getPendingStoreRenewal(store.id,customer.id))?.requestId:undefined},{status:code==="STORE_PAYMENTS_UNAVAILABLE"?503:code==="STORE_PAYMENT_UNCERTAIN"?502:409});
 }
}
export const dynamic = "force-dynamic";
