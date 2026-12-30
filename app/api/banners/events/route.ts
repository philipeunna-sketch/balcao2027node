import {NextResponse} from "next/server";import {recordBannerEvent} from "../../../../db/banners";import {validPlacement,isAutomatedBannerTraffic} from "../../../../lib/banner-pro";
export async function POST(request:Request){
 if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origem inválida."},{status:403});
 if(isAutomatedBannerTraffic(request.headers.get("user-agent")||""))return NextResponse.json({ok:true,ignored:true});
 const body=await request.json().catch(()=>({})) as Record<string,unknown>;
 const analyticsEnabled = body.analyticsConsent ?? body.analyticsEnabled;
 if(analyticsEnabled!==true||!['impression','click','pageview'].includes(String(body.eventType))||!validPlacement(String(body.placement),String(body.device))||!/^\/[\w\-\/%.]*$/.test(String(body.pagePath))||!/^[-a-zA-Z0-9:]{20,130}$/.test(String(body.id))||body.eventType==='impression'&&(!Number.isFinite(Number(body.visibleMs))||Number(body.visibleMs)<1000)||body.eventType!=='click'&&(!Number.isFinite(Number(body.ratio))||Number(body.ratio)<0.5||Number(body.ratio)>1))return NextResponse.json({error:"Evento inválido."},{status:400});
 const existing=request.headers.get("cookie")?.match(/(?:^|;\s*)balcao_banner_pro_session=([a-f0-9-]{36})/)?.[1];
 const sessionId=existing||crypto.randomUUID();
 try{await recordBannerEvent({id:String(body.id),bannerId:String(body.bannerId),eventType:body.eventType as "impression"|"click"|"pageview",sessionId,pagePath:String(body.pagePath).slice(0,500),placement:String(body.placement),device:String(body.device)});
 const response=NextResponse.json({ok:true});response.cookies.set("balcao_banner_pro_session",sessionId,{httpOnly:true,secure:new URL(request.url).protocol==='https:',sameSite:"lax",maxAge:1800,path:"/"});return response;
 }catch(error){console.error("Banner event",error);return NextResponse.json({error:"Métrica indisponível."},{status:503});}
}
