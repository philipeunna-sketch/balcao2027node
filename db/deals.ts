import { canPublishDeal, dealSourceKey, normalizeDealInput, internalListingPath, dealPartnerKey, partnerStores, highlightDeadlines, dealSlug, type DealCategory, type Deal, type DealInput, type DealStatus } from "../lib/deals";
import {ensureAchadinhosProfile} from "./achadinhos-profile";
import {shuffleHome} from "../lib/home-random";
import initialDeals from "./data/achadinhos-seed.json";
import reviewedDemos from "./achadinhos-review-data.json";
import { readPortalSettings } from "./settings";
import {listingSearchTerms,normalizeListingSearch} from "../lib/public-listing-search";
import {storeCurrentSql} from "./stores";

async function ensureDealCatalog(db:D1Database){
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS portal_deal_categories (id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS portal_deal_catalog (deal_id TEXT PRIMARY KEY NOT NULL,slug TEXT UNIQUE NOT NULL,description TEXT NOT NULL DEFAULT '',product_description TEXT NOT NULL DEFAULT '',images_json TEXT NOT NULL DEFAULT '[]',category_id TEXT NOT NULL DEFAULT '',portal_categories_json TEXT NOT NULL DEFAULT '[]',show_home INTEGER NOT NULL DEFAULT 1,show_detail INTEGER NOT NULL DEFAULT 0,show_category INTEGER NOT NULL DEFAULT 0,countdown_enabled INTEGER NOT NULL DEFAULT 1,publish_mode TEXT NOT NULL DEFAULT 'direct',access_count INTEGER NOT NULL DEFAULT 0,deleted_at TEXT)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS portal_deal_catalog_category_idx ON portal_deal_catalog(category_id)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS portal_deal_access_events (event_id TEXT PRIMARY KEY NOT NULL,deal_id TEXT NOT NULL,session_id TEXT NOT NULL,event_type TEXT NOT NULL,occurred_at TEXT NOT NULL)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS portal_deal_access_deal_idx ON portal_deal_access_events(deal_id,session_id,event_type)`)
 ]);
}
function unpack(row:Deal & {imagesJson?:string;portalCategoriesJson?:string}):Deal{
 const parse=(value:string|undefined)=>{try{const a=JSON.parse(value||"[]");return Array.isArray(a)?a.filter((v):v is string=>typeof v==="string"):[];}catch{return [];}};
 const {imagesJson,portalCategoriesJson,...deal}=row;
 return {...deal,images:[...new Set([deal.imageUrl,...parse(imagesJson)].filter(Boolean))].slice(0,6),portalCategories:parse(portalCategoriesJson),showHome:Boolean(deal.showHome),showDetail:Boolean(deal.showDetail),showCategory:Boolean(deal.showCategory),countdownEnabled:Boolean(deal.countdownEnabled),accessCount:Number(deal.accessCount||0),sessions:Number(deal.sessions||0),pageviews:Number(deal.pageviews||0),clicks:Number(deal.clicks||0)};
}
type StoredDeal=Deal & {imagesJson?:string;portalCategoriesJson?:string};


const select = `SELECT id,title,merchant,source_url AS sourceUrl,affiliate_url AS affiliateUrl,image_url AS imageUrl,price_cents AS priceCents,price_note AS priceNote,source,status,found_at AS foundAt,created_at AS createdAt,updated_at AS updatedAt,published_at AS publishedAt,user_id AS userId,is_demo AS isDemo,highlight_until AS highlightUntil,
 COALESCE(c.slug,'oferta-'||replace(id,'-','')) AS slug,COALESCE(c.description,'') AS description,COALESCE(c.product_description,'') AS productDescription,COALESCE(c.images_json,'[]') AS imagesJson,COALESCE(c.category_id,'') AS categoryId,COALESCE(c.portal_categories_json,'[]') AS portalCategoriesJson,COALESCE(c.show_home,1) AS showHome,COALESCE(c.show_detail,0) AS showDetail,COALESCE(c.show_category,0) AS showCategory,COALESCE(c.countdown_enabled,1) AS countdownEnabled,COALESCE(c.publish_mode,'direct') AS publishMode,COALESCE(c.access_count,0) AS accessCount, (SELECT COUNT(DISTINCT session_id) FROM portal_deal_access_events e WHERE e.deal_id=portal_deals.id) AS sessions,(SELECT COUNT(*) FROM portal_deal_access_events e WHERE e.deal_id=portal_deals.id AND e.event_type='view') AS pageviews,(SELECT COUNT(*) FROM portal_deal_access_events e WHERE e.deal_id=portal_deals.id AND e.event_type='click') AS clicks FROM portal_deals LEFT JOIN portal_deal_catalog c ON c.deal_id=portal_deals.id`;
const visible="c.deleted_at IS NULL";
export async function listDealCategories():Promise<DealCategory[]>{
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 return (await env.DB.prepare("SELECT id,name,slug FROM portal_deal_categories ORDER BY name COLLATE NOCASE").all<DealCategory>()).results;
}
export async function listDealPortalCategories():Promise<string[]>{
 const settings=await readPortalSettings();
 return (Array.isArray(settings.categories)?settings.categories:[]).flatMap(c=>c&&typeof c.name==="string"?[c.name]:[]);
}
export async function saveDealCategory(name:unknown,id?:string){
 const clean=typeof name==="string"?name.trim().slice(0,100):"";
 if(!clean)throw new Error("Informe o nome da categoria.");
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 if((await listDealCategories()).some(c=>c.id!==id&&dealSlug(c.name)===dealSlug(clean)))throw new Error("Já existe uma categoria com esse nome.");
 if(id){const result=await env.DB.prepare("UPDATE portal_deal_categories SET name=? WHERE id=?").bind(clean,id).run();if(!result.meta.changes)throw new Error("Categoria não encontrada.");}
 else await env.DB.prepare("INSERT INTO portal_deal_categories(id,name,slug) VALUES(?,?,?)").bind(crypto.randomUUID(),clean,dealSlug(clean)).run();
}
export async function deleteDealCategory(id:string){
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 await env.DB.batch([env.DB.prepare("UPDATE portal_deal_catalog SET category_id='' WHERE category_id=?").bind(id),env.DB.prepare("DELETE FROM portal_deal_categories WHERE id=?").bind(id)]);
}
async function validateCatalog(deal:DealInput){
 if(deal.categoryId && !(await listDealCategories()).some(c=>c.id===deal.categoryId))throw new Error("Categoria de oferta inválida.");
 if(deal.portalCategories?.length){const allowed=await listDealPortalCategories();if(deal.portalCategories.some(c=>!allowed.includes(c)))throw new Error("Selecione categorias válidas do portal.");}
}
function catalogWrite(db:D1Database,id:string,deal:DealInput,current?:Deal){
 const legacySlug="oferta-"+id.replace(/-/g,"");
 const slug=current?.slug&&!(current.slug===legacySlug&&current.publishMode!=="product"&&deal.publishMode==="product")?current.slug:((deal.slug&&deal.slug!==legacySlug?deal.slug:dealSlug(deal.title))+"-"+id.replace(/-/g,"").slice(0,12));
 const value={...current,...deal};
 const gallery=[...new Set([value.imageUrl,...(value.images||[])].filter(Boolean))].slice(0,6);
 return db.prepare(`INSERT INTO portal_deal_catalog(deal_id,slug,description,product_description,images_json,category_id,portal_categories_json,show_home,show_detail,show_category,countdown_enabled,publish_mode) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(deal_id) DO UPDATE SET slug=excluded.slug,description=excluded.description,product_description=excluded.product_description,images_json=excluded.images_json,category_id=excluded.category_id,portal_categories_json=excluded.portal_categories_json,show_home=excluded.show_home,show_detail=excluded.show_detail,show_category=excluded.show_category,countdown_enabled=excluded.countdown_enabled,publish_mode=excluded.publish_mode`)
 .bind(id,slug,value.description||"",value.productDescription||"",JSON.stringify(gallery),value.categoryId||"",JSON.stringify(value.portalCategories||[]),Number(value.showHome!==false),Number(value.showDetail===true),Number(value.showCategory===true),Number(value.countdownEnabled!==false),value.publishMode||"direct");
}
export type PublicDealOptions={q?:string;category?:string;sort?:"recent"|"popular"|"oldest"|"price-asc"|"price-desc"|"ending";placement?:"home"|"detail"|"category"|"catalog";portalCategory?:string;page?:number;limit?:number;partnerKey?:string;affiliateOnly?:boolean};
export async function listPublicDeals(options:PublicDealOptions={}){
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 const limit=Math.min(100,Math.max(1,Math.trunc(options.limit||20))),page=Math.max(1,Math.trunc(options.page||1));
 const clauses=[visible,"status='approved'"];const params:string[]=[];
 if(options.placement==="home")clauses.push("COALESCE(c.show_home,1)=1 AND (COALESCE(c.countdown_enabled,1)=0 OR (highlight_until IS NOT NULL AND julianday(highlight_until)>julianday('now')))");
 if(options.placement==="detail")clauses.push("COALESCE(c.show_detail,0)=1");
 if(options.placement==="category")clauses.push("COALESCE(c.show_category,0)=1");
 if(options.portalCategory&&(options.placement==="category"||options.placement==="detail")){clauses.push("EXISTS(SELECT 1 FROM json_each(COALESCE(c.portal_categories_json,'[]')) WHERE value=?)");params.push(options.portalCategory);}
 if(options.category){clauses.push("c.category_id IN (SELECT id FROM portal_deal_categories WHERE id=? OR slug=?)");params.push(options.category,options.category);}
 const rows=(await env.DB.prepare(select+" WHERE "+clauses.join(" AND ")+" ORDER BY published_at DESC,id DESC").bind(...params).all<StoredDeal>()).results.map(unpack);
 const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const q=normalized((options.q||"").trim().slice(0,120));
 let deals=(await visibleDeals(env.DB,rows)).filter(d=>(!options.partnerKey||dealPartnerKey(d)===options.partnerKey)&&(!options.affiliateOnly||!internalListingPath(d.sourceUrl))&&(!q||normalized(d.title+" "+d.merchant+" "+(d.description||"")+" "+(d.productDescription||"")).includes(q)));
 const tie=(a:Deal,b:Deal)=>String(b.publishedAt||b.createdAt).localeCompare(String(a.publishedAt||a.createdAt))||b.id.localeCompare(a.id);
 const end=(d:Deal)=>d.countdownEnabled&&d.highlightUntil&&Date.parse(d.highlightUntil)>Date.now()?Date.parse(d.highlightUntil):Infinity;
 if(options.sort==="popular")deals.sort((a,b)=>(b.accessCount||0)-(a.accessCount||0)||tie(a,b));
 else if(options.sort==="ending")deals.sort((a,b)=>end(a)-end(b)||tie(a,b));
 else if(options.sort==="oldest")deals.sort((a,b)=>-tie(a,b));
 else if(options.sort==="price-asc"||options.sort==="price-desc")deals.sort((a,b)=>a.priceCents===null?(b.priceCents===null?tie(a,b):1):b.priceCents===null?-1:(options.sort==="price-asc"?a.priceCents-b.priceCents:b.priceCents-a.priceCents)||tie(a,b));
 else if(options.placement==="home")deals=shuffleHome(deals);
 const total=deals.length;return {deals:deals.slice((page-1)*limit,page*limit),total,page,limit,totalPages:Math.max(1,Math.ceil(total/limit))};
}
export async function listPublishedProductDeals():Promise<Deal[]>{
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 const rows=(await env.DB.prepare(select+" WHERE "+visible+" AND status='approved' AND is_demo=0 AND c.publish_mode='product' ORDER BY published_at DESC,id DESC").all<StoredDeal>()).results.map(unpack);
 return visibleDeals(env.DB,rows);
}
/** The global catalogue searches every genuine approved offer, not only
 * home/category placement or the current editorial countdown. */
export async function searchPublishedDealMatches(query:string):Promise<Deal[]>{
 const terms=listingSearchTerms(query);if(!terms.length)return [];
 const {env}=await import("cloudflare:workers");
 const sql=`SELECT d.id,d.title,d.merchant,d.source_url AS sourceUrl,d.affiliate_url AS affiliateUrl,d.image_url AS imageUrl,
 d.price_cents AS priceCents,d.price_note AS priceNote,d.source,d.status,d.found_at AS foundAt,d.created_at AS createdAt,
 d.updated_at AS updatedAt,d.published_at AS publishedAt,d.is_demo AS isDemo,d.highlight_until AS highlightUntil,
 COALESCE(c.slug,'oferta-'||replace(d.id,'-','')) AS slug,COALESCE(c.description,'') AS description,
 COALESCE(c.product_description,'') AS productDescription,COALESCE(c.images_json,'[]') AS imagesJson,
 COALESCE(c.publish_mode,'direct') AS publishMode,COALESCE(cat.name,'') AS searchCategory
 FROM portal_deals d LEFT JOIN portal_deal_catalog c ON c.deal_id=d.id LEFT JOIN portal_deal_categories cat ON cat.id=c.category_id
 WHERE d.status='approved' AND COALESCE(d.is_demo,0)=0 AND c.deleted_at IS NULL`;
 let rows;try{rows=(await env.DB.prepare(sql).all<StoredDeal&{searchCategory?:string}>()).results;}
 catch{await ensureDealCatalog(env.DB);rows=(await env.DB.prepare(sql).all<StoredDeal&{searchCategory?:string}>()).results;}
 const matches=rows.filter(row=>{
  const text=normalizeListingSearch([row.title,row.merchant,row.description,row.productDescription,row.searchCategory].filter(Boolean).join(" "));
  return terms.every(term=>text.includes(term));
 }).map(({searchCategory,...row})=>unpack(row));
 return visibleDeals(env.DB,matches);
}
export async function listDealBySlug(slug:string):Promise<Deal|null>{
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 if(!/^[a-z0-9-]{1,160}$/.test(slug))return null;
 const row=await env.DB.prepare(select+" WHERE "+visible+" AND status='approved' AND COALESCE(c.slug,'oferta-'||replace(id,'-',''))=?").bind(slug).first<StoredDeal>();
 if(!row)return null;return (await visibleDeals(env.DB,[unpack(row)]))[0]||null;
}
export async function listDealById(id:string):Promise<Deal|null>{
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 const row=await env.DB.prepare(select+" WHERE "+visible+" AND status='approved' AND id=?").bind(id).first<StoredDeal>();
 return row?(await visibleDeals(env.DB,[unpack(row)]))[0]||null:null;
}
export async function deleteDeal(id:string){
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 const current=await env.DB.prepare(select+" WHERE "+visible+" AND id=?").bind(id).first<StoredDeal>();
 if(!current)throw new Error("Oferta não encontrada.");
 await env.DB.batch([catalogWrite(env.DB,id,unpack(current),unpack(current)),env.DB.prepare("UPDATE portal_deal_catalog SET deleted_at=? WHERE deal_id=?").bind(new Date().toISOString(),id),env.DB.prepare("UPDATE portal_deals SET status='rejected',published_at=NULL,updated_at=? WHERE id=?").bind(new Date().toISOString(),id)]);
}
export async function recordDealAccess(id:string,eventId:string,sessionId:string,event:"view"|"click"){
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 const row=await env.DB.prepare(select+" WHERE "+visible+" AND status='approved' AND id=?").bind(id).first<StoredDeal>();
 if(!row||!(await visibleDeals(env.DB,[unpack(row)])).length)return false;
 const current=unpack(row);if(event==="view"&&current.publishMode!=="product")return false;
 await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO portal_deal_catalog(deal_id,slug) VALUES(?,?)").bind(id,current.slug!),env.DB.prepare("UPDATE portal_deal_catalog SET access_count=access_count+1 WHERE deal_id=? AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM portal_deals WHERE id=portal_deal_catalog.deal_id AND status='approved') AND NOT EXISTS(SELECT 1 FROM portal_deal_access_events WHERE event_id=?)").bind(id,eventId),env.DB.prepare("INSERT OR IGNORE INTO portal_deal_access_events(event_id,deal_id,session_id,event_type,occurred_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_deals JOIN portal_deal_catalog ON deal_id=id WHERE id=? AND status='approved' AND deleted_at IS NULL)").bind(eventId,id,sessionId,event,new Date().toISOString(),id)]);
 return true;
}

async function activeInternalSlugs(db:D1Database,deals:Deal[]){
 const slugs=[...new Set(deals.flatMap(d=>{const path=internalListingPath(d.sourceUrl);return path?[path.slice("/anuncio/".length)]:[];}))];
 const active=new Set<string>();
 for(let i=0;i<slugs.length;i+=80){
  const batch=slugs.slice(i,i+80),params=batch.map(()=>"?").join(",");
  const result=await db.batch([
   db.prepare("SELECT slug FROM portal_listings WHERE status='active' AND (expires_at IS NULL OR expires_at='' OR julianday(expires_at)>julianday('now')) AND slug IN ("+params+")").bind(...batch),
   db.prepare("SELECT l.slug FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE l.status='active' AND "+storeCurrentSql("s.")+" AND l.slug IN ("+params+")").bind(...batch),
  ]);
  for(const r of result)for(const row of r.results as Array<{slug:string}>)active.add(row.slug);
 }
 return active;
}
async function visibleDeals(db:D1Database,rows:Deal[]){
 const active=await activeInternalSlugs(db,rows);
 return rows.filter(d=>{const path=internalListingPath(d.sourceUrl);return canPublishDeal(d)&&(!path||active.has(path.slice("/anuncio/".length)));});
}
export async function listDeals(publicOnly=false,partnerKey?:string):Promise<Deal[]>{
 if(publicOnly)return (await listPublicDeals({partnerKey,limit:20})).deals;
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 return (await env.DB.prepare(select+" WHERE "+visible+" ORDER BY created_at DESC,id DESC LIMIT 1000").all<StoredDeal>()).results.map(unpack);
}
export async function listHomeDeals():Promise<Deal[]>{
 return (await listPublicDeals({placement:"home",limit:20})).deals;
}
export async function listDealsForAdvertiser(id:number):Promise<Deal[]>{
 const {env}=await import("cloudflare:workers");await ensureDealCatalog(env.DB);
 const rows=(await env.DB.prepare(select+" WHERE "+visible+" AND user_id=? AND status='approved' ORDER BY published_at DESC,id DESC LIMIT 40").bind(id).all<StoredDeal>()).results.map(unpack);
 return (await visibleDeals(env.DB,rows)).slice(0,20);
}
function insert(db:D1Database,deal:DealInput,ignoreDuplicate:boolean,userId:number,demo=0,id=crypto.randomUUID()){
 const now=new Date().toISOString();
 return db.prepare(`INSERT INTO portal_deals (id,title,merchant,source_url,source_key,affiliate_url,image_url,price_cents,price_note,source,status,found_at,created_at,updated_at,user_id,is_demo,highlight_until) VALUES (?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?) ${ignoreDuplicate?"ON CONFLICT(source_key) DO NOTHING":""}`)
  .bind(id,deal.title,deal.merchant,deal.sourceUrl,dealSourceKey(deal.sourceUrl),deal.affiliateUrl,deal.imageUrl,deal.priceCents,deal.priceNote,deal.source,deal.foundAt,now,now,userId,demo,deal.countdownEnabled===false?null:deal.highlightUntil||null);
}
export async function importDeals(rows:DealInput[]){
 if(!rows.length)return 0;
 const {env}=await import("cloudflare:workers"),publisher=await ensureAchadinhosProfile();
 const results=await env.DB.batch(rows.slice(0,30).map(row=>insert(env.DB,row,true,publisher.id)));
 return results.reduce((sum,result)=>sum+(result.meta.changes||0),0);
}
export async function importInitialDeals(){return importDeals(initialDeals.map(row=>normalizeDealInput(row,"Pesquisa inicial")));}
export async function createDeal(raw:Record<string,unknown>){
 const {env}=await import("cloudflare:workers"),publisher=await ensureAchadinhosProfile();
 await ensureDealCatalog(env.DB);
 const deal=normalizeDealInput(raw),id=crypto.randomUUID();await validateCatalog(deal);
 await env.DB.batch([insert(env.DB,deal,false,publisher.id,Number(raw.isDemo===true||raw.isDemo===1),id),catalogWrite(env.DB,id,deal)]);
}
export async function updateDeal(id:string,raw:Record<string,unknown>){
 const {env}=await import("cloudflare:workers");
 await ensureDealCatalog(env.DB);
 const row=await env.DB.prepare(select+" WHERE "+visible+" AND id=?").bind(id).first<StoredDeal>();
 const current=row?unpack(row):null;
 if(!current)throw new Error("Oferta não encontrada.");
 const d=normalizeDealInput(raw,current.source),publisher=await ensureAchadinhosProfile(),now=new Date().toISOString();await validateCatalog(d);
 const demo=raw.isDemo===undefined?Number(Boolean(current.isDemo)):Number(raw.isDemo===true||raw.isDemo===1);
 await env.DB.batch([env.DB.prepare("UPDATE portal_deals SET title=?,merchant=?,source_url=?,source_key=?,affiliate_url=?,image_url=?,price_cents=?,price_note=?,found_at=?,updated_at=?,status='pending',published_at=NULL,user_id=?,is_demo=?,highlight_until=? WHERE id=?")
  .bind(d.title,d.merchant,d.sourceUrl,dealSourceKey(d.sourceUrl),d.affiliateUrl,d.imageUrl,d.priceCents,d.priceNote,d.foundAt,now,publisher.id,demo,d.countdownEnabled===false?null:d.highlightUntil===undefined?current.highlightUntil||null:d.highlightUntil,id),catalogWrite(env.DB,id,d,current)]);
}
export async function setDealStatus(ids:string[],status:DealStatus){
 const {env}=await import("cloudflare:workers");
 await ensureDealCatalog(env.DB);
 if(!["pending","approved","rejected"].includes(status))throw new Error("Situação inválida.");
 const unique=[...new Set(ids)].slice(0,100);
 if(!unique.length)throw new Error("Selecione pelo menos uma oferta.");
 const deals=await env.DB.batch<Deal>(unique.map(id=>env.DB.prepare(select+" WHERE "+visible+" AND id=?").bind(id)));
 if(deals.some(row=>!row.results.length))throw new Error("Oferta não encontrada.");
 if(status==="approved"){
  const rows=deals.map(x=>unpack(x.results[0]));if(rows.some(d=>!canPublishDeal(d)))throw new Error("Cadastre uma foto e um link válido em todas as ofertas antes de aprovar.");
  if((await visibleDeals(env.DB,rows)).length!==rows.length)throw new Error("O anúncio interno precisa estar ativo no Jornal Balcão antes de aprovar.");
 }
 const publisher=await ensureAchadinhosProfile(),now=new Date().toISOString();
 const defaults=highlightDeadlines(unique.length,Date.parse(now));
 await env.DB.batch(unique.map((id,i)=>{
  const current=deals[i].results[0].highlightUntil;
  const deadline=!Boolean(deals[i].results[0].countdownEnabled)?null:status==="approved"?(current&&Date.parse(current)>Date.parse(now)?current:defaults[i]):current||null;
  return env.DB.prepare("UPDATE portal_deals SET status=?,updated_at=?,published_at=CASE WHEN ?='approved' THEN COALESCE(published_at,?) ELSE NULL END,user_id=?,highlight_until=? WHERE id=?").bind(status,now,status,now,publisher.id,deadline,id);
 }));
 return unique.length;
}

/** Explicitly authorized one-time setup. Reuse already researched, still-pending offers
 * as labeled examples, without inventing prices, affiliate codes or overwriting live offers. */
export async function bootstrapAchadinhos(){
 const {env}=await import("cloudflare:workers"),publisher=await ensureAchadinhosProfile();
 await ensureDealCatalog(env.DB);
 await env.DB.prepare("UPDATE portal_deals SET user_id=? WHERE user_id IS NULL").bind(publisher.id).run();
 const existing=await env.DB.prepare("SELECT COUNT(*) AS n FROM portal_deals WHERE is_demo=1").first<{n:number}>();
 if(existing?.n)return {publisher,demonstrations:0,total:existing.n};
 let pool=(await env.DB.prepare(select+" WHERE "+visible+" AND status='pending' AND is_demo=0 ORDER BY found_at DESC LIMIT 100").all<Deal>()).results;
 if(pool.length<12){await importInitialDeals();pool=(await env.DB.prepare(select+" WHERE "+visible+" AND status='pending' AND is_demo=0 ORDER BY found_at DESC LIMIT 100").all<Deal>()).results;}
 const selected=shuffleHome(pool.filter(d=>canPublishDeal(d)&&!internalListingPath(d.sourceUrl))).slice(0,12);
 if(selected.length<12)throw new Error("Não há doze sugestões pendentes válidas para a demonstração.");
 const now=new Date().toISOString(),slots=selected.map(()=>"?").join(",");
 const made=await env.DB.prepare("UPDATE portal_deals SET status='approved',is_demo=1,published_at=?,updated_at=?,user_id=? WHERE status='pending' AND id IN ("+slots+") AND NOT EXISTS(SELECT 1 FROM portal_deals WHERE is_demo=1)").bind(now,now,publisher.id,...selected.map(d=>d.id)).run();
 const total=await env.DB.prepare("SELECT COUNT(*) AS n FROM portal_deals WHERE is_demo=1 AND status='approved'").first<{n:number}>();
 await populateMissingHighlightDeadlines();
 return {publisher,demonstrations:made.meta.changes||0,total:total?.n||0};
}

/** Bounded deployment backfill: every existing approved offer receives its own real deadline only once. */
export async function populateMissingHighlightDeadlines(){
 const {env}=await import("cloudflare:workers");
 await ensureDealCatalog(env.DB);
 const rows=(await env.DB.prepare("SELECT id FROM portal_deals LEFT JOIN portal_deal_catalog c ON c.deal_id=portal_deals.id WHERE c.deleted_at IS NULL AND COALESCE(c.countdown_enabled,1)=1 AND status='approved' AND highlight_until IS NULL ORDER BY published_at DESC,id DESC LIMIT 1000").all<{id:string}>()).results;
 const deadlines=highlightDeadlines(rows.length);
 for(let i=0;i<rows.length;i+=50){
  const part=rows.slice(i,i+50);
  await env.DB.batch(part.map((r,j)=>env.DB.prepare("UPDATE portal_deals SET highlight_until=? WHERE id=? AND status='approved' AND highlight_until IS NULL").bind(deadlines[i+j],r.id)));
 }
 return rows.length;
}

/** Replace only visually reviewed demonstration rows, never modify a real approved offer
 * or an example edited since the review. Repeat-safe and keeps the approved demo count. */
export async function repairAchadinhosShowcase(){
 const {env}=await import("cloudflare:workers");
 const publisher=await ensureAchadinhosProfile(),now=new Date().toISOString();
 const swaps=reviewedDemos.flatMap(pair=>[
  env.DB.prepare("UPDATE portal_deals SET status='approved',is_demo=1,published_at=?,updated_at=?,user_id=?,highlight_until=NULL WHERE id=? AND image_url=? AND status='pending' AND is_demo=0 AND EXISTS(SELECT 1 FROM portal_deals WHERE id=? AND image_url=? AND status='approved' AND is_demo=1)").bind(now,now,publisher.id,pair.goodId,pair.goodImage,pair.badId,pair.badImage),
  env.DB.prepare("UPDATE portal_deals SET status='pending',is_demo=0,published_at=NULL,highlight_until=NULL,updated_at=? WHERE id=? AND image_url=? AND status='approved' AND is_demo=1 AND EXISTS(SELECT 1 FROM portal_deals WHERE id=? AND image_url=? AND status='approved' AND is_demo=1)").bind(now,pair.badId,pair.badImage,pair.goodId,pair.goodImage),
 ]);
 if(swaps.length)await env.DB.batch(swaps);
 return populateMissingHighlightDeadlines();
}
