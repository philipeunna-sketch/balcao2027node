import { verificationToken } from "../../../../lib/seo-admin";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { readPortalSettings, writePortalSettings } from "../../../../db/settings";
import { SITE_URL } from "../../../../lib/site-url";
import {configuredAdSenseSettings,globalAdSenseSettings,parseGlobalAdSenseCode,globalAdSenseCode} from "../../../../lib/adsense-global";
import {extractGa4Measurement,ga4MeasurementsFromSettings} from "../../../../lib/ga4-tag";
import {validateAdsTxt} from "../../../../lib/ads-text";

const DEFAULT_TITLE = "Portal Balcão — Classificados em Belo Horizonte";
const DEFAULT_DESCRIPTION = "Anúncios classificados de imóveis, veículos, celulares, eletrônicos, serviços e empregos em Belo Horizonte.";
const DEFAULT_KEYWORDS = "classificados, anúncios, Belo Horizonte, imóveis, veículos, empregos, serviços";
const headers={"Cache-Control":"no-store"};

function clean(value: unknown, max: number) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
const textSetting=(settings:Record<string,unknown>,key:string,fallback="")=>typeof settings[key]==="string"?settings[key] as string:fallback;
const hint=(measurementId:string)=>measurementId?`${measurementId.slice(0,4)}••••${measurementId.slice(-3)}`:null;
const supplied=(body:Record<string,unknown>,key:string)=>Object.prototype.hasOwnProperty.call(body,key);
const measurementFields = [
  {code:"analyticsCode",clear:"analyticsClear",setting:"google_analytics_id",label:"principal"},
  {code:"analyticsMobileCode",clear:"analyticsMobileClear",setting:"google_analytics_mobile_id",label:"mobile"},
  {code:"analyticsDesktopCode",clear:"analyticsDesktopClear",setting:"google_analytics_desktop_id",label:"desktop"},
] as const;

function responseSettings(settings:Record<string,unknown>){
  const ga=ga4MeasurementsFromSettings(settings);
  const configured=configuredAdSenseSettings(settings),active=globalAdSenseSettings(settings);
  const adsenseClient=configured?.client||"",adsenseSlot=configured?.slot||"";
  return {
    analyticsConfigured:Boolean(ga.principal),analyticsHint:hint(ga.principal),
    analyticsMobileConfigured:Boolean(ga.mobile),analyticsMobileHint:hint(ga.mobile),
    analyticsDesktopConfigured:Boolean(ga.desktop),analyticsDesktopHint:hint(ga.desktop),
    adsTxt:textSetting(settings,"seo_ads_txt"),adsTxtUrl:`${SITE_URL}/ads.txt`,
    adsenseConfigured:Boolean(adsenseClient&&adsenseSlot),adsenseEnabled:Boolean(active),
    adsenseCode:configured?globalAdSenseCode(configured):"",
    adsenseHint:adsenseClient?`${adsenseClient.slice(0,10)}••••${adsenseClient.slice(-4)}`:null,
    adsenseSlotHint:adsenseSlot?`••••${adsenseSlot.slice(-4)}`:null,
    siteTitle:textSetting(settings,"seo_site_title",DEFAULT_TITLE),description:textSetting(settings,"seo_description",DEFAULT_DESCRIPTION),
    keywords:textSetting(settings,"seo_keywords",DEFAULT_KEYWORDS),googleVerification:textSetting(settings,"google_site_verification"),
    schemaEnabled:settings.seo_schema_enabled!==false,sitemapUrl:`${SITE_URL}/sitemap.xml`,robotsUrl:`${SITE_URL}/robots.txt`,
  };
}
async function authorized(request: Request) { return Boolean(await getAdminFromRequest(request)); }

export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401,headers });
  return NextResponse.json(responseSettings(await readPortalSettings()),{headers});
}

export async function POST(request: Request) {
  const admin=await getAdminFromRequest(request);
  if (!admin) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401,headers });
  if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origem inválida."},{status:403,headers});
  const body = await request.json().catch(() => null) as Record<string, unknown>|null;
  if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"Solicitação inválida."},{status:400,headers});
  const current = await readPortalSettings();
  const changes:Record<string,unknown>={};
  let adsTxtWarnings:string[]=[];
  try{
    // Blank measurement fields preserve saved IDs; clearing requires a
    // deliberate flag or DELETE. A partial save never touches omitted fields.
    for(const field of measurementFields){
      if(body[field.clear]===true){changes[field.setting]="";continue;}
      if(!supplied(body,field.code))continue;
      const raw=body[field.code];
      if(typeof raw!=="string")throw new Error(`Informe um ID válido do Google Analytics (${field.label}).`);
      if(!raw.trim())continue;
      const id=extractGa4Measurement(raw);
      if(!id)throw new Error(`Informe apenas um ID válido G- do Google Analytics (${field.label}) ou seu script oficial.`);
      changes[field.setting]=id;
    }
    if(supplied(body,"adsTxt")){
      if(typeof body.adsTxt!=="string")throw new Error("Informe o conteúdo do ads.txt como texto.");
      if(body.adsTxt!==textSetting(current,"seo_ads_txt")){
        const checked=validateAdsTxt(body.adsTxt);
        adsTxtWarnings=checked.warnings;changes.seo_ads_txt=checked.content;
        if(checked.content!==textSetting(current,"seo_ads_txt")){
          const history=Array.isArray(current._private_seo_history)?current._private_seo_history:[];
          changes._private_seo_history=[{id:crypto.randomUUID(),key:"seo_ads_txt",before:current.seo_ads_txt??null,after:checked.content,actor:admin.email,at:new Date().toISOString()},...history].slice(0,100);
        }
      }
    }
    const submittedAdsense=typeof body.adsenseCode==="string"?body.adsenseCode.trim():"";
    if(submittedAdsense||typeof body.adsenseEnabled==="boolean"){
      const unit=submittedAdsense?parseGlobalAdSenseCode(submittedAdsense):configuredAdSenseSettings(current);
      changes.adsense_global_unit=unit;
      changes.adsense_client_id=unit?.client||"";
      changes.adsense_slot_id=unit?.slot||"";
      changes.adsense_enabled=Boolean(unit)&&(submittedAdsense?body.adsenseEnabled!==false:typeof body.adsenseEnabled==="boolean"?body.adsenseEnabled:current.adsense_enabled!==false);
    }
    if(supplied(body,"siteTitle"))changes.seo_site_title=clean(body.siteTitle,80)||DEFAULT_TITLE;
    if(supplied(body,"description"))changes.seo_description=clean(body.description,180)||DEFAULT_DESCRIPTION;
    if(supplied(body,"keywords"))changes.seo_keywords=clean(body.keywords,500);
    if(supplied(body,"googleVerification"))changes.google_site_verification=verificationToken(clean(body.googleVerification,1000));
    if(typeof body.schemaEnabled==="boolean")changes.seo_schema_enabled=body.schemaEnabled;
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Configuração inválida."},{status:400,headers});}
  if(Object.keys(changes).length)await writePortalSettings(changes);
  return NextResponse.json({ok:true,...responseSettings({...current,...changes}),adsTxtWarnings},{headers});
}

export async function DELETE(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401,headers });
  if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origem inválida."},{status:403,headers});
  await writePortalSettings({google_analytics_id:"",google_analytics_mobile_id:"",google_analytics_desktop_id:""});
  return NextResponse.json({ ok: true },{headers});
}

export async function PUT(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401,headers });
  if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origem inválida."},{status:403,headers});
  await writePortalSettings({ adsense_global_unit: null, adsense_client_id: "", adsense_slot_id: "", adsense_enabled: false });
  return NextResponse.json({ ok: true },{headers});
}

export const dynamic = "force-dynamic";
