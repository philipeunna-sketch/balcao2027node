import {applyCemigAdjustment} from "./data/cemig-administrative-adjustment";
import {adjustmentDaily,allocate,campaignDays} from "../lib/banner-adjustment";
import {BannerInput,ProBanner,PLACEMENTS,bannerScriptOrigins,validPlacement,bannerStatus,campaignIndicators} from "../lib/banner-pro";
async function database(){const {env}=await import("cloudflare:workers");await applyCemigAdjustment(env.DB);return env.DB;}
type Row={id:string;payload:string;created_at:string;updated_at:string;status:"active"|"paused";impressions?:number;clicks?:number;sessions?:number;pageviews?:number|null;owner_name?:string};
function unpack(row:Row):ProBanner{
 const payload=JSON.parse(row.payload);
 if(payload.type==="script")payload.allowedOrigins=bannerScriptOrigins(payload.scriptCode,payload.allowedOrigins);
 return {...payload,id:row.id,status:row.status,createdAt:row.created_at,updatedAt:row.updated_at,impressions:Number(row.impressions||0),clicks:Number(row.clicks||0),sessions:Number(row.sessions||0),pageviews:row.pageviews==null?null:Number(row.pageviews),ownerName:row.owner_name};}
export async function backupLegacyBanners(){
 const db=await database(),now=new Date().toISOString();
 if(await db.prepare("SELECT id FROM portal_banner_pro_archive WHERE id='snapshot-complete'").first())return;
 // Atomic, idempotent snapshot; no historical row or shared image is deleted.
 await db.batch([
  db.prepare(`INSERT OR IGNORE INTO portal_banner_pro_archive (id,kind,payload,archived_at)
   SELECT 'banner:'||id,'banner',json_object('id',id,'name',name,'placement',placement,'type',type,'imageUrl',image_url,'scriptCode',script_code,'targetUrl',target_url,'startAt',start_at,'endAt',end_at,'status',status,'createdAt',created_at,'updatedAt',updated_at),? FROM portal_banners`).bind(now),
  db.prepare(`INSERT OR IGNORE INTO portal_banner_pro_archive (id,kind,payload,archived_at)
   SELECT 'event:'||id,'event',json_object('id',id,'bannerId',banner_id,'eventType',event_type,'sessionId',session_id,'pagePath',page_path,'createdAt',created_at),? FROM portal_banner_events`).bind(now),
  db.prepare(`INSERT OR IGNORE INTO portal_banner_pro_archive (id,kind,payload,archived_at)
   SELECT 'setting:'||setting_key,'setting',json_object('key',setting_key,'value',setting_value,'updatedAt',updated_at),? FROM portal_settings WHERE setting_key='banners' OR setting_key LIKE 'adsense_%'`).bind(now),
  db.prepare("INSERT OR IGNORE INTO portal_banner_pro_archive(id,kind,payload,archived_at) VALUES('snapshot-complete','manifest','{}',?)").bind(now),
 ]);
}
export async function legacyOverview(){const db=await database();const rows=await db.prepare("SELECT kind,COUNT(*) count FROM portal_banner_pro_archive WHERE kind<>'manifest' GROUP BY kind").all<{kind:string;count:number}>();return rows.results;}
export async function legacyBackup(){const db=await database();return (await db.prepare("SELECT id,kind,payload,archived_at FROM portal_banner_pro_archive ORDER BY kind,id").all()).results;}
export async function listBanners(){const db=await database();return (await db.prepare(`SELECT b.*,
 (SELECT COUNT(*) FROM portal_banner_pro_events e WHERE e.banner_id=b.id AND e.event_type='impression') impressions,
 (SELECT COUNT(*) FROM portal_banner_pro_events e WHERE e.banner_id=b.id AND e.event_type='click') clicks,
 (SELECT COUNT(DISTINCT session_id) FROM portal_banner_pro_events e WHERE e.banner_id=b.id AND e.event_type IN ('impression','pageview')) sessions,
 (SELECT NULLIF(COUNT(*),0) FROM portal_banner_pro_events e WHERE e.banner_id=b.id AND e.event_type='pageview') pageviews,
 (SELECT name FROM portal_users WHERE id=json_extract(b.payload,'$.userId')) owner_name
 FROM portal_banners_pro b WHERE deleted_at IS NULL ORDER BY created_at DESC`).all<Row>()).results.map(unpack);}
export async function getBanner(id:string){const db=await database();const row=await db.prepare("SELECT * FROM portal_banners_pro WHERE id=? AND deleted_at IS NULL").bind(id).first<Row>();return row?unpack(row):null;}
export async function activeBanners(placement:string,device:string){
 if(!validPlacement(placement,device))return [];
 const db=await database(),now=new Date().toISOString();
 return (await db.prepare(`SELECT b.* FROM portal_banners_pro b JOIN portal_banner_pro_placements p ON p.banner_id=b.id
 WHERE p.placement=? AND p.device=? AND b.deleted_at IS NULL AND b.status='active' AND b.start_at<=? AND (b.end_at IS NULL OR b.end_at>?) ORDER BY b.created_at,b.id`).bind(placement,device,now,now).all<Row>()).results.map(unpack);
}
export async function saveBanner(input:BannerInput,id?:string,actor="system"){
 const db=await database(),now=new Date().toISOString(),bannerId=id||crypto.randomUUID();
 const previous=id?await getBanner(id):null;
 if(id&&!previous)throw new Error("Banner não encontrado.");
 if(previous&&Object.hasOwn(previous,"billingUserId"))input={...input,billingUserId:previous.billingUserId};
 const statements=[id?db.prepare("UPDATE portal_banners_pro SET payload=?,status=?,start_at=?,end_at=?,updated_at=? WHERE id=? AND deleted_at IS NULL").bind(JSON.stringify(input),input.status,input.startAt,input.endAt||null,now,bannerId):db.prepare("INSERT INTO portal_banners_pro(id,payload,status,start_at,end_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").bind(bannerId,JSON.stringify(input),input.status,input.startAt,input.endAt||null,now,now),db.prepare("DELETE FROM portal_banner_pro_placements WHERE banner_id=?").bind(bannerId),...input.placements.map(code=>db.prepare("INSERT INTO portal_banner_pro_placements(id,banner_id,placement,device) VALUES(?,?,?,?)").bind(`${bannerId}:${code}`,bannerId,code,PLACEMENTS.find(p=>p.code===code)!.device))];
 if(previous&&(previous.administrativeImpressions!==input.administrativeImpressions||previous.administrativeClicks!==input.administrativeClicks||previous.administrativeReason!==input.administrativeReason))statements.push(db.prepare("INSERT INTO portal_banner_pro_archive(id,kind,payload,archived_at) VALUES(?,'administrative_adjustment',?,?)").bind(crypto.randomUUID(),JSON.stringify({bannerId,actor,before:previous,after:input,source:'administrative_update'}),now));
 await db.batch(statements);return bannerId;
}
export async function toggleBanner(id:string,status:"active"|"paused"){const banner=await getBanner(id);if(!banner)throw new Error("Banner não encontrado.");await saveBanner({...banner,status},id);}
export async function deleteBanner(id:string){const db=await database();await db.prepare("UPDATE portal_banners_pro SET deleted_at=?,status='paused',updated_at=? WHERE id=?").bind(new Date().toISOString(),new Date().toISOString(),id).run();}
export async function recordBannerEvent(input:{id:string;bannerId:string;eventType:"impression"|"click"|"pageview";sessionId:string;pagePath:string;placement:string;device:string}){
 const db=await database(),now=new Date().toISOString();
 const b=await getBanner(input.bannerId);if(!b||b.type!=="image"||bannerStatus(b)!=="active"||!b.placements.includes(input.placement))return;
 await db.batch([
 db.prepare("INSERT INTO portal_banner_pro_sessions(id,first_seen_at,last_seen_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen_at=excluded.last_seen_at").bind(input.sessionId,now,now),
 db.prepare(`INSERT OR IGNORE INTO portal_banner_pro_events (id,banner_id,placement,device,event_type,session_id,page_path,created_at)
 SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM portal_banners_pro b JOIN portal_banner_pro_placements p ON p.banner_id=b.id WHERE b.id=? AND b.deleted_at IS NULL AND b.status='active' AND b.start_at<=? AND (b.end_at IS NULL OR b.end_at>?) AND p.placement=? AND p.device=?)`).bind(input.id,input.bannerId,input.placement,input.device,input.eventType,input.sessionId,input.pagePath,now,input.bannerId,now,now,input.placement,input.device),
 ]);
}
export async function bannerReport(id:string,from:string,to:string,device:string,placement:string,scope="banner",allPeriod=false){
 const banner=await getBanner(id);if(!banner)throw new Error("Banner não encontrado.");
 const db=await database();
 const members=scope==='campaign'&&banner.pi?(await db.prepare("SELECT * FROM portal_banners_pro WHERE json_extract(payload,'$.pi')=? ORDER BY created_at").bind(banner.pi).all<Row>()).results.map(unpack):[banner];
 const ids=members.map(b=>b.id),placeholders=ids.map(()=>'?').join(',');
 if(allPeriod){
  const firstEvent=await db.prepare(`SELECT MIN(created_at) first_at FROM portal_banner_pro_events WHERE banner_id IN (${placeholders})`).bind(...ids).first<{first_at:string|null}>();
  from=[...members.map(b=>b.startAt),...(firstEvent?.first_at?[firstEvent.first_at]:[])].sort()[0];
  to=new Date(Math.max(Math.min(Date.now(),Math.max(...members.map(b=>b.endAt?Date.parse(b.endAt):Date.now()))),Date.parse(from)+1000)).toISOString();
 }
 const filter=`banner_id IN (${placeholders}) AND created_at>=? AND created_at<? AND (?='' OR device=?) AND (?='' OR placement=?)`;
 const args=[...ids,from,to,device,device,placement,placement];
 const aggregate="COALESCE(SUM(CASE WHEN event_type='impression' THEN 1 ELSE 0 END),0) impressions,COALESCE(SUM(CASE WHEN event_type='click' THEN 1 ELSE 0 END),0) clicks,COUNT(DISTINCT CASE WHEN event_type IN ('impression','pageview') THEN session_id END) sessions,NULLIF(SUM(CASE WHEN event_type='pageview' THEN 1 ELSE 0 END),0) pageviews";
 const [totals,byDevice,byPlacement,daily,monthly]=await Promise.all([
 db.prepare(`SELECT ${aggregate} FROM portal_banner_pro_events WHERE ${filter}`).bind(...args).first<{impressions:number;clicks:number;sessions:number;pageviews:number|null}>(),
 db.prepare(`SELECT device label,${aggregate} FROM portal_banner_pro_events WHERE ${filter} GROUP BY device`).bind(...args).all(),
 db.prepare(`SELECT placement label,${aggregate} FROM portal_banner_pro_events WHERE ${filter} GROUP BY placement`).bind(...args).all(),
 db.prepare(`SELECT date(created_at,'-3 hours') label,${aggregate} FROM portal_banner_pro_events WHERE ${filter} GROUP BY label ORDER BY label`).bind(...args).all(),
 db.prepare(`SELECT strftime('%Y-%m',created_at,'-3 hours') label,${aggregate} FROM portal_banner_pro_events WHERE ${filter} GROUP BY label ORDER BY label`).bind(...args).all(),
 ]);
 const warnings:string[]=[];
 const contract={...banner};
 // A PI is one contract. Do not add its target/budget once per creative.
 for(const key of ['contractedImpressions','contractValue','contractedCpm'] as const){
  const values=[...new Set(members.map(b=>b[key]).filter(v=>v!=null))];
  contract[key]=values.length===1?values[0]:null;
  if(values.length>1)warnings.push(`Dados contratuais divergentes no PI (${key}). Corrija o cadastro para calcular este indicador.`);
 }
 const site=await db.prepare("SELECT COUNT(*) pageviews,COUNT(DISTINCT session_id) sessions FROM portal_analytics_pageviews WHERE occurred_at>=? AND occurred_at<?").bind(from,to).first().catch(()=>null);
 const counts=totals||{impressions:0,clicks:0,sessions:0,pageviews:null};
 let reportDaily=daily.results as {label:string;impressions:number;clicks:number;sessions:number;contracted?:number}[];
 let source='Mensuração real; contratado distribuído como planejamento diário.';
 const overrides=members.filter(b=>b.administrativeImpressions!=null&&b.administrativeClicks!=null);
 if(overrides.length&&!device&&!placement){
  const overrideIds=overrides.map(b=>b.id),rawOverride=(await db.prepare(`SELECT date(created_at,'-3 hours') label,SUM(CASE WHEN event_type='impression' THEN 1 ELSE 0 END) impressions,SUM(CASE WHEN event_type='click' THEN 1 ELSE 0 END) clicks FROM portal_banner_pro_events WHERE ${filter} AND banner_id IN (${overrideIds.map(()=>'?').join(',')}) GROUP BY label`).bind(...args,...overrideIds).all<{label:string;impressions:number;clicks:number}>()).results;
  const map=new Map(reportDaily.map(r=>[r.label,{...r}]));
  for(const r of rawOverride){const day=map.get(r.label)!;day.impressions-=r.impressions;day.clicks-=r.clicks;}
  const firstDay=new Date(Date.parse(from)-10800000).toISOString().slice(0,10),lastDay=new Date(Date.parse(to)-1-10800000).toISOString().slice(0,10);
  for(const b of overrides)for(const r of adjustmentDaily(b)){if(r.label<firstDay||r.label>lastDay)continue;const d=map.get(r.label)||{label:r.label,impressions:0,clicks:0,sessions:0};d.impressions+=r.impressions;d.clicks+=r.clicks;map.set(r.label,d);}
  reportDaily=[...map.values()].sort((a,b)=>a.label.localeCompare(b.label));counts.impressions=reportDaily.reduce((s,r)=>s+r.impressions,0);counts.clicks=reportDaily.reduce((s,r)=>s+r.clicks,0);
  source='Atualização administrativa — Distribuição estimada proporcional aos dias de veiculação. Eventos originais preservados.';
 }else if(overrides.length)source='Mensuração real filtrada por local/dispositivo; ajuste administrativo global não atribuído a posições ou dispositivos.';
 const plan=contract.contractedImpressions!=null?allocate(contract.contractedImpressions,campaignDays({startAt:members.map(b=>b.startAt).sort()[0],endAt:members.map(b=>b.endAt||new Date().toISOString()).sort().at(-1)!})):[];
 const map=new Map(reportDaily.map(r=>[r.label,r]));const firstDay=new Date(Date.parse(from)-10800000).toISOString().slice(0,10),lastDay=new Date(Date.parse(to)-1-10800000).toISOString().slice(0,10);
 for(const r of plan){if(r.label<firstDay||r.label>lastDay)continue;const d=map.get(r.label)||{label:r.label,impressions:0,clicks:0,sessions:0};d.contracted=r.value;map.set(r.label,d);}
 reportDaily=[...map.values()].sort((a,b)=>a.label.localeCompare(b.label));
 return {banner,from,to,scope,members:members.map(b=>({id:b.id,name:b.name,type:b.type})),totals:{...counts,pageviews:members.every(b=>b.type==="image")?counts.pageviews:null},indicators:campaignIndicators(contract,counts.impressions,counts.clicks),warnings,byDevice:byDevice.results,byPlacement:byPlacement.results,source,daily:reportDaily,monthly:monthly.results,site,logoUrl:"/logo-balcao.jpg",generatedAt:new Date().toISOString(),device,placement,officialAdSenseAvailable:false};
}
