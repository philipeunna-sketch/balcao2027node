import {readVideoContacts,videoContactFields,type VideoContactField} from "../lib/video-contacts";

export type VideoMetrics={sessions:number|null;pageviews:number|null;clicks:number|null;contactClicks:number|null;videoClicks:number|null};
type CountRow={id:string;count:number};
type PageRow={id:string;pageviews:number;sessions:number};
export type VideoClickEvent={id:string;eventId:string;event:"play"|"open-video"|"custom-contact";field?:VideoContactField};

export const emptyVideoMetrics=():VideoMetrics=>({sessions:null,pageviews:null,clicks:null,contactClicks:null,videoClicks:null});
export async function ensureVideoClickTable(db:D1Database){
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS portal_video_click_events(event_id TEXT PRIMARY KEY NOT NULL,listing_id TEXT NOT NULL,event_type TEXT NOT NULL,contact_field TEXT,occurred_at TEXT NOT NULL)`),
  db.prepare("CREATE INDEX IF NOT EXISTS portal_video_click_listing_idx ON portal_video_click_events(listing_id,occurred_at)")
 ]);
}
const videoPredicate="status='active' AND json_valid(attributes_json) AND json_type(attributes_json,'$.videoUrl')='text' AND trim(json_extract(attributes_json,'$.videoUrl'))<>''";
const idPattern=/^[a-z0-9:_-]{1,160}$/i;
const uuidPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function normalizeVideoClickEvent(raw:unknown):VideoClickEvent|null{
 if(!raw||typeof raw!=="object")return null;
 const v=raw as Record<string,unknown>;
 if(v.consent!==true||typeof v.id!=="string"||!idPattern.test(v.id)||typeof v.eventId!=="string"||!uuidPattern.test(v.eventId)||v.event!=="play"&&v.event!=="open-video"&&v.event!=="custom-contact")return null;
 if(v.event==="custom-contact"&&(typeof v.field!=="string"||!videoContactFields.includes(v.field as VideoContactField)))return null;
 return {id:v.id,eventId:v.eventId,event:v.event,...(v.event==="custom-contact"?{field:v.field as VideoContactField}:{})};
}
export async function recordVideoClick(input:VideoClickEvent){
 const {env}=await import("cloudflare:workers");
 const row=await env.DB.prepare("SELECT id,attributes_json AS attributesJson FROM portal_listings WHERE id=? AND "+videoPredicate).bind(input.id).first<{id:string;attributesJson:string}>();
 if(!row)return false;
 if(input.event==="custom-contact"){
  let attributes:Record<string,unknown>;try{attributes=JSON.parse(row.attributesJson);}catch{return false;}
  if(!input.field||!readVideoContacts(attributes)[input.field])return false;
 }
 await ensureVideoClickTable(env.DB);
 await env.DB.prepare("INSERT OR IGNORE INTO portal_video_click_events(event_id,listing_id,event_type,contact_field,occurred_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_listings WHERE id=? AND "+videoPredicate+")")
 .bind(input.eventId.toLowerCase(),row.id,input.event,input.field||null,new Date().toISOString(),row.id).run();
 return true;
}
// The pageview id is the identity of an observed navigation. Historical paths
// are only used when no valid stable listing id exists, so the same event
// never contributes twice or to a wrong listing after title/URL changes.
function pageviewSql(placeholders:string){
 return `WITH targets AS (
   SELECT id,slug FROM portal_listings WHERE id IN (${placeholders})
 ), aliases AS (
   SELECT id,slug FROM targets WHERE slug IS NOT NULL AND slug<>''
   UNION SELECT t.id,s.slug FROM targets t JOIN portal_listing_slugs s ON s.source_key='listing:'||t.id OR s.source_key='video:'||t.id
   UNION SELECT t.id,h.slug FROM targets t JOIN portal_listing_slug_history h ON h.source_key='listing:'||t.id OR h.source_key='video:'||t.id
 ), stable AS (
   SELECT p.id AS eventId,t.id AS videoId,p.session_id AS sessionId
   FROM portal_analytics_pageviews p JOIN targets t ON p.listing_id=t.id OR p.listing_id='listing:'||t.id OR p.listing_id='video:'||t.id
 ), fallbackPath AS (
   SELECT p.id AS eventId,p.session_id AS sessionId,
    rtrim(substr(p.path,1,instr(p.path||'?', '?')-1),'/') AS path
   FROM portal_analytics_pageviews p
   WHERE p.path >= '/anuncio/' AND p.path < '/anuncio0'
     AND NOT EXISTS(SELECT 1 FROM portal_listings l WHERE l.id=CASE WHEN p.listing_id LIKE 'listing:%' THEN substr(p.listing_id,9) WHEN p.listing_id LIKE 'video:%' THEN substr(p.listing_id,7) ELSE p.listing_id END)
     AND COALESCE(p.listing_id,'') NOT LIKE 'store:%'
 ), cleanPath AS (
   SELECT eventId,sessionId,rtrim(substr(path,1,instr(path||'#','#')-1),'/') AS path FROM fallbackPath
 ), exactAlias AS (
   SELECT p.eventId,a.id AS videoId,p.sessionId FROM cleanPath p JOIN aliases a ON p.path='/anuncio/'||a.slug
 ), legacyPath AS (
   SELECT p.eventId,t.id AS videoId,p.sessionId FROM cleanPath p JOIN targets t ON (
    p.path='/anuncio/'||t.id OR
    (instr(substr(p.path,10),'--id-')>0 AND substr(substr(p.path,10),instr(substr(p.path,10),'--id-')+5)=t.id AND instr(substr(p.path,10),'/')=0) OR
    (instr(substr(p.path,10),'/')>0 AND substr(substr(p.path,10),instr(substr(p.path,10),'/')+1)=t.id) OR
    (substr(p.path,-length('-'||t.id))='-'||t.id AND instr(substr(p.path,10),'/')=0 AND instr(substr(p.path,10),'--id-')=0 AND (t.id NOT GLOB '*[^0-9]*' OR (length(t.id)=36 AND substr(t.id,9,1)='-' AND substr(t.id,14,1)='-' AND substr(t.id,19,1)='-' AND substr(t.id,24,1)='-' AND lower(replace(t.id,'-','')) NOT GLOB '*[^0-9a-f]*')))
   )
   WHERE NOT EXISTS(SELECT 1 FROM portal_listing_slugs s WHERE p.path='/anuncio/'||s.slug)
     AND NOT EXISTS(SELECT 1 FROM portal_listing_slug_history h WHERE p.path='/anuncio/'||h.slug)
     AND NOT EXISTS(SELECT 1 FROM exactAlias a WHERE a.eventId=p.eventId)
 ), events AS (
   SELECT * FROM stable UNION SELECT * FROM exactAlias UNION SELECT * FROM legacyPath
 )
 SELECT videoId AS id,COUNT(DISTINCT eventId) AS pageviews,COUNT(DISTINCT sessionId) AS sessions FROM events GROUP BY videoId`;
}
export async function collectVideoMetrics(ids:string[]):Promise<Map<string,VideoMetrics>>{
 const {env}=await import("cloudflare:workers"),unique=[...new Set(ids.filter(id=>idPattern.test(id)))],map=new Map(unique.map(id=>[id,emptyVideoMetrics()]));
 if(!unique.length)return map;
 for(let start=0;start<unique.length;start+=60){
  const chunk=unique.slice(start,start+60),ph=chunk.map(()=>"?").join(",");
  const [page,contact,video]=await Promise.allSettled([
   env.DB.prepare(pageviewSql(ph)).bind(...chunk).all<PageRow>(),
   env.DB.prepare(`SELECT listing_id AS id,COUNT(*) AS count FROM portal_listing_contact_events WHERE listing_id IN (${ph}) AND event_type IN ('phone_reveal','whatsapp_click','chat_start','proposal_submit') GROUP BY listing_id`).bind(...chunk).all<CountRow>(),
   env.DB.prepare(`SELECT listing_id AS id,COUNT(*) AS count FROM portal_video_click_events WHERE listing_id IN (${ph}) AND event_type IN ('play','open-video','custom-contact') GROUP BY listing_id`).bind(...chunk).all<CountRow>()
  ]);
  const pages=new Map(page.status==="fulfilled"?page.value.results.map(row=>[row.id,row]):[]);
  const contacts=new Map(contact.status==="fulfilled"?contact.value.results.map(row=>[row.id,Number(row.count)]):[]);
  const videos=new Map(video.status==="fulfilled"?video.value.results.map(row=>[row.id,Number(row.count)]):[]);
  for(const id of chunk){
   const p=pages.get(id),contactClicks=contact.status==="fulfilled"?contacts.get(id)||0:null,videoClicks=video.status==="fulfilled"?videos.get(id)||0:null;
   map.set(id,{sessions:page.status==="fulfilled"?Number(p?.sessions||0):null,pageviews:page.status==="fulfilled"?Number(p?.pageviews||0):null,contactClicks,videoClicks,clicks:contactClicks===null||videoClicks===null?null:contactClicks+videoClicks});
  }
 }
 return map;
}
