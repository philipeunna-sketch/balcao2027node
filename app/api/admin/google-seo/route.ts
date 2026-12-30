import { NextResponse } from 'next/server';
import { adminAccess, seoState, verificationToken, verificationFile, validateText, saveSeoValue, PRIVATE_SEO, crypt, oauthCallback, googleApi, publicLocalUrl, defaultRobots } from '../../../../lib/seo-admin';
import { writePortalSettings } from '../../../../db/settings';
import { SITE_URL } from '../../../../lib/site-url';
import { validateAdsTxt } from '../../../../lib/ads-text';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){try{
 await adminAccess(request);const {settings:s,privateState:p}=await seoState();
 return json({verification:s.google_site_verification||'',file:s.google_verification_file||null,ads:s.seo_ads_txt||'',robots:s.seo_robots_txt??defaultRobots,history:s._private_seo_history||[],oauth:{configured:!!p.clientId&&!!p.clientSecret,connected:!!p.tokens,property:p.property||`${SITE_URL}/`,callback:oauthCallback,lastSync:p.lastSync||null,error:p.error||null},metrics:s._private_search_metrics||null});
}catch(e){return json({error:(e as Error).message},401);}}
export async function POST(request:Request){try{
 const admin=await adminAccess(request);const b=await request.json() as any;const {settings:s,privateState:p}=await seoState();let result:any={ok:true};
 if(b.action==='verification')await saveSeoValue('google_site_verification',verificationToken(String(b.value||'')),admin.email);
 else if(b.action==='file')await saveSeoValue('google_verification_file',b.remove?null:verificationFile(String(b.name||''),String(b.content||'')),admin.email);
 else if(b.action==='text'||b.action==='restore'){
  if(!['ads','robots'].includes(b.kind))throw new Error('Arquivo inválido.');const key=b.kind==='ads'?'seo_ads_txt':'seo_robots_txt';
  const record=b.action==='restore'?(s._private_seo_history as any[]||[]).find(h=>h.key===key&&h.id===b.id):null;
  if(b.action==='restore'&&!record)throw new Error('Versão não encontrada.');
  const content=String(record?record.before??(b.kind==='robots'?defaultRobots:''):b.content??'');
  result.warnings=validateText(b.kind,content,b.confirmBlock===true);
  if(!b.validateOnly)await saveSeoValue(key,b.kind==='ads'?validateAdsTxt(content).content:content,admin.email);
 }else if(b.action==='oauth-config'){
  const property=String(b.property||'');if(property!==`sc-domain:${new URL(SITE_URL).hostname}`&&!property.startsWith(`${SITE_URL}/`))throw new Error('A propriedade deve corresponder ao domínio deste site.');
  const clientId=String(b.clientId||p.clientId||'');if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId))throw new Error('Client ID Google inválido.');
  await writePortalSettings({[PRIVATE_SEO]:{...p,property,clientId,clientSecret:b.clientSecret?await crypt(String(b.clientSecret)):p.clientSecret,...(clientId!==p.clientId?{tokens:null}:{})}});
 }else if(b.action==='connect'){
  if(!p.clientId||!p.clientSecret)throw new Error('Configure as credenciais OAuth antes de conectar.');
  const state=crypto.randomUUID()+crypto.randomUUID();await writePortalSettings({[PRIVATE_SEO]:{...p,state,stateAdmin:admin.id,stateExpires:Date.now()+600000}});
  result.url='https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:p.clientId,redirect_uri:oauthCallback,response_type:'code',scope:'https://www.googleapis.com/auth/webmasters',access_type:'offline',prompt:'consent',state});
 }else if(b.action==='disconnect'){
  if(p.tokens){const t=JSON.parse(await crypt(p.tokens,true));const r=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:t.refresh_token||t.access_token})});if(!r.ok)throw new Error('Google não confirmou a revogação. Tente novamente.');}
  await writePortalSettings({[PRIVATE_SEO]:{...p,tokens:null,state:null},_private_search_metrics:null});
 }else if(['test','sync','inspect','submit-sitemap','sitemap-status'].includes(b.action)){
  const site='/sites/'+encodeURIComponent(p.property||`${SITE_URL}/`);
  try{
   if(b.action==='test')result=await googleApi(site);
   if(b.action==='sync'){
    const start=String(b.start||''),end=String(b.end||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end)throw new Error('Período inválido.');
    const metrics:any={source:'Google Search Console API',start,end,syncedAt:new Date().toISOString()};
    for(const dim of ['total','date','page','query','device'])metrics[dim]=await googleApi(site+'/searchAnalytics/query',{startDate:start,endDate:end,dimensions:dim==='total'?[]:[dim],rowLimit:1000});
    await writePortalSettings({_private_search_metrics:metrics});result=metrics;
   }
   if(b.action==='inspect')result={queriedAt:new Date().toISOString(),...await googleApi('/urlInspection/index:inspect',{inspectionUrl:publicLocalUrl(String(b.url)),siteUrl:p.property,languageCode:'pt-BR'})};
   if(b.action==='submit-sitemap')result=await googleApi(site+'/sitemaps/'+encodeURIComponent(`${SITE_URL}/sitemap.xml`),undefined,'PUT');
   if(b.action==='sitemap-status')result=await googleApi(site+'/sitemaps');
   const current=await seoState();await writePortalSettings({[PRIVATE_SEO]:{...current.privateState,lastSync:new Date().toISOString(),error:null}});
  }catch(e){const current=await seoState();await writePortalSettings({[PRIVATE_SEO]:{...current.privateState,error:(e as Error).message}});throw e;}
 }else if(['check-file','check-tag','diagnose','check-sitemap'].includes(b.action)){
  const file=s.google_verification_file as any;
  if(b.action==='check-file'&&!file)throw new Error('Nenhum arquivo instalado.');
  const path=b.action==='check-file'?'/'+file.name:b.action==='check-sitemap'?'/sitemap.xml':b.action==='check-tag'?'/':new URL(publicLocalUrl(String(b.url||'/'))).pathname;
  const response=await fetch(SITE_URL+path,{redirect:'manual',headers:{'Cache-Control':'no-cache'}});const text=await response.text();
  result={httpStatus:response.status,url:SITE_URL+path,checkedAt:new Date().toISOString()};
  if(b.action==='check-file')result.matches=response.ok&&text===file.content;
  if(b.action==='check-tag')result.matches=response.ok&&!!s.google_site_verification&&text.includes(`content="${s.google_site_verification}"`);
  if(b.action==='check-sitemap')result.valid=response.ok&&/<(urlset|sitemapindex)\s/.test(text);
  if(b.action==='diagnose')Object.assign(result,{title:text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||null,canonical:text.match(/<link[^>]*rel="canonical"[^>]*>/i)?.[0]||null,description:text.match(/<meta[^>]*name="description"[^>]*>/i)?.[0]||null,openGraph:text.match(/<meta[^>]*property="og:(?:title|image|url)"[^>]*>/gi)||[],structuredData:text.includes('application/ld+json'),note:'Diagnóstico do HTML público. Não confirma indexação no Google.'});
 }else throw new Error('Operação inválida.');
 return json(result);
}catch(e){return json({error:(e as Error).message},400);}}
