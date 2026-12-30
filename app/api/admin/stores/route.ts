import {listAdminStoresWithMetrics} from "../../../../db/admin-store-finance";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { listVirtualStoresForAdmin, saveVirtualStoreFromAdmin,normalizeOfferBannerUrl,normalizeStorePurchaseMode, type StorePlanCode, virtualStorePlans,type AdminStoreInput,type StoreType,type StoreIntegrationType,type StoreSocialLinks } from "../../../../db/stores";
import {SITE_URL} from "../../../../lib/site-url";
const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):undefined;
function url(v:unknown):string|null|undefined{if(v===undefined)return undefined;if(v===null||v==="")return null;if(typeof v!=="string")throw new Error("URL inválida.");if(v.startsWith("/api/media/")||v.startsWith("/assets/")||v.startsWith("/demo-stores/"))return v.slice(0,2000);const u=new URL(v);if(!["https:","http:"].includes(u.protocol)||u.username||u.password)throw new Error("URL inválida.");return u.href;}
export async function GET(request:Request){if(!await getAdminFromRequest(request))return NextResponse.json({error:"Não autorizado."},{status:401});return NextResponse.json(await listAdminStoresWithMetrics(),{headers:{"Cache-Control":"no-store"}});}
export async function POST(request:Request){
 const origin=request.headers.get("origin");if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return NextResponse.json({error:"Origem não autorizada."},{status:403});
 if(!await getAdminFromRequest(request))return NextResponse.json({error:"Não autorizado."},{status:401});
 const body=await request.json().catch(()=>({})) as Record<string,unknown>;
 try{
  const userId=Number(body.userId),email=String(body.email||"").trim().toLowerCase(),planCode=String(body.planCode||"store-free") as StorePlanCode,featuredLimit=body.featuredLimit===undefined?undefined:Number(body.featuredLimit);
  if(!Number.isSafeInteger(userId)||userId<=0||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!Object.hasOwn(virtualStorePlans,planCode)||featuredLimit!==undefined&&(!Number.isInteger(featuredLimit)||featuredLimit<0||featuredLimit>1000000))throw new Error("Dados do plano inválidos.");
  const slug=clean(body.slug,70);if(slug&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw new Error("URL da loja inválida.");
  const type=clean(body.type,20) as StoreType|undefined;if(type&&!["real_estate","vehicle","general"].includes(type))throw new Error("Tipo inválido.");
  const integrationType=clean(body.integrationType,20) as StoreIntegrationType|undefined;if(integrationType&&!["manual","xml","json","api","wordpress","website","partner"].includes(integrationType))throw new Error("Integração inválida.");
  const input:AdminStoreInput={userId,email,planCode,featuredLimit,active:body.active!==false,storeId:clean(body.storeId,100),isDemo:body.isDemo===undefined?undefined:body.isDemo===true,name:clean(body.name,120),slug,type,description:clean(body.description,1500),logoUrl:url(body.logoUrl),bannerUrl:url(body.bannerUrl),offerBannerUrl:normalizeOfferBannerUrl(body.offerBannerUrl,body.isDemo===true),purchaseMode:normalizeStorePurchaseMode(body.purchaseMode),phone:clean(body.phone,30),whatsapp:clean(body.whatsapp,30),websiteUrl:url(body.websiteUrl),address:clean(body.address,240),city:clean(body.city,100),state:clean(body.state,2),primaryColor:clean(body.primaryColor,7),secondaryColor:clean(body.secondaryColor,7),socialLinks:body.socialLinks&&typeof body.socialLinks==="object"?Object.fromEntries(Object.entries(body.socialLinks).filter(([k])=>["instagram","facebook","youtube","tiktok","linkedin"].includes(k)).map(([k,v])=>[k,url(v)||""])) as StoreSocialLinks:undefined,integrationType,feedUrl:url(body.feedUrl),partnerName:clean(body.partnerName,120)};
  return NextResponse.json({ok:true,store:await saveVirtualStoreFromAdmin(input)},{headers:{"Cache-Control":"no-store"}});
 }catch(error){const code=error instanceof Error?error.message:"";const known:Record<string,string>={USER_NOT_FOUND:"Anunciante não encontrado.",STORE_NOT_FOUND:"Loja não encontrada.",STORE_MODE_IMMUTABLE:"Não é permitido converter uma loja modelo em loja real.",STORE_PAID_CURRENT:"O período pago atual deve ser preservado.",STORE_PAYMENT_PENDING:"Já existe uma cobrança pendente."};return NextResponse.json({error:known[code]||(/banner de ofertas|imagem HTTPS|Envie uma imagem|Modo de compra inválido/i.test(code)?code:/unique|constraint/i.test(code)?"URL da loja já utilizada.":"Não foi possível salvar a loja.")},{status:400});}
}
export const dynamic="force-dynamic";
