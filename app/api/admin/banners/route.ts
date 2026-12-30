import {mediaBucket} from "../../../../lib/r2-external";
import {syncBannerInvoices} from "../../../../db/invoices";
import {requireContentOwner} from "../../../../db/public-profiles";
import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {backupLegacyBanners,legacyOverview,legacyBackup,saveBanner,deleteBanner,listBanners,toggleBanner,bannerReport,getBanner} from "../../../../db/banners";
import {validateBanner,validPlacement} from "../../../../lib/banner-pro";
function sameOrigin(request:Request){const origin=request.headers.get("origin");return !origin||origin===new URL(request.url).origin;}
export async function GET(request:Request){
 try{
 if(!await getAdminFromRequest(request))return NextResponse.json({error:"Não autorizado."},{status:401});
 await backupLegacyBanners().catch(error=>console.error("Legacy archive unavailable",error));const q=new URL(request.url).searchParams;
 if(q.get("owners")==="1"){
  const {env}=await import("cloudflare:workers");
  const query=(q.get("q")||"").trim().slice(0,100).replace(/[\\%_]/g,c=>"\\"+c),selected=Number(q.get("selected")||0);
  const rows=await env.DB.prepare("SELECT id,name,email FROM portal_users WHERE (id=? OR (is_admin=0 AND (name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\'))) ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END, name LIMIT 60").bind(Number.isSafeInteger(selected)?selected:0,"%"+query+"%","%"+query+"%",Number.isSafeInteger(selected)?selected:0).all();
  return NextResponse.json({users:rows.results},{headers:{"Cache-Control":"no-store"}});
 }
 if(q.get("backup")==="1")return NextResponse.json({format:"balcao-banners-legacy-v1",records:await legacyBackup()},{headers:{"Content-Disposition":"attachment; filename=banners-historico.json","Cache-Control":"no-store"}});
 if(q.has("report")){
 const selected=await getBanner(q.get("report")!);if(!selected)return NextResponse.json({error:"Banner não encontrado."},{status:404});
 const from=q.get("from")||selected.startAt,to=q.get("to")||new Date().toISOString();
 const device=q.get("device")||"",placement=q.get("placement")||"";
 if(!Number.isFinite(Date.parse(from))||!Number.isFinite(Date.parse(to))||Date.parse(from)>=Date.parse(to)||device&&!['desktop','mobile'].includes(device)||placement&&!validPlacement(placement))return NextResponse.json({error:"Período ou filtros inválidos."},{status:400});
 return NextResponse.json(await bannerReport(q.get("report")!,new Date(from).toISOString(),new Date(to).toISOString(),device,placement,q.get("scope")==="campaign"?"campaign":"banner",q.get("period")==="all"),{headers:{"Cache-Control":"no-store"}});
 }
 return NextResponse.json({banners:await listBanners(),archive:await legacyOverview().catch(()=>[])},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("Banners Pro GET",error);return NextResponse.json({error:"Não foi possível carregar Banners Pro."},{status:503});}
}
async function write(request:Request,method:string){
 try{
 if(!sameOrigin(request))return NextResponse.json({error:"Origem não autorizada."},{status:403});
 const admin=await getAdminFromRequest(request);if(!admin)return NextResponse.json({error:"Não autorizado."},{status:401});
 await backupLegacyBanners().catch(error=>console.error("Legacy archive unavailable",error));
 if(method==="DELETE"){const id=new URL(request.url).searchParams.get("id");if(!id)throw new Error("Informe o banner.");await deleteBanner(id);return NextResponse.json({ok:true});}
 const body=await request.json() as Record<string,unknown>;
 if(method==="PATCH"){if(!body.id||!['active','paused'].includes(String(body.status)))throw new Error("Banner ou status inválido.");await toggleBanner(String(body.id),body.status as "active"|"paused");return NextResponse.json({ok:true});}
 if(method==="PUT"&&!body.id)throw new Error("Informe o banner.");
 const input=validateBanner(body);
 input.userId=await requireContentOwner(body.userId);
 // Uploaded bytes must already exist in the persistent bucket.
 const media=input.type==="image"?[input.imageUrl,input.mobileImageUrl]:[input.fallbackImage?.url];
 if(media.some(Boolean)){const {env}=await import("cloudflare:workers");for(const url of media.filter(Boolean) as string[]){const object=await (await mediaBucket(env.BUCKET)).get(url.slice("/api/media/".length));if(!object)throw new Error("Imagem não encontrada. Envie novamente.");await object.body?.cancel();}}
 const id=await saveBanner(input,method==="PUT"?String(body.id):undefined,String(admin.id));const invoiceWarning=await syncBannerInvoices(input.userId).then(()=>undefined).catch(error=>{console.error("Fatura do banner será reconciliada no histórico",error);return "Banner salvo. A fatura será reconciliada no histórico.";});return NextResponse.json({ok:true,id,invoiceWarning});
 }catch(error){console.error("Banners Pro write",error);return NextResponse.json({error:error instanceof Error?error.message:"Não foi possível salvar."},{status:400});}
}
export function POST(r:Request){return write(r,"POST");}export function PUT(r:Request){return write(r,"PUT");}export function PATCH(r:Request){return write(r,"PATCH");}export function DELETE(r:Request){return write(r,"DELETE");}
