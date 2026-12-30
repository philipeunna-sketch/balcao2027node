import {ensureStoreTables,storeCurrentSql} from "./stores";
import {ensureAllListingSlugs} from "./listing-slugs";
export type StorePromoItem={id:string;storeId:string;slug:string;title:string;category:string;subcategory:string;priceCents:number|null;coverImage:string;imagesJson:string;storeName:string;storeSlug:string};
const fold=(column:string)=>{let value=column;for(const [from,to] of Object.entries({"á":"a","à":"a","ã":"a","â":"a","ä":"a","Á":"a","À":"a","Ã":"a","Â":"a","Ä":"a","é":"e","ê":"e","É":"e","Ê":"e","í":"i","Í":"i","ó":"o","ô":"o","õ":"o","Ó":"o","Ô":"o","Õ":"o","ú":"u","Ú":"u","ç":"c","Ç":"c"}))value=`replace(${value},'${from}','${to}')`;return `lower(${value})`;};
const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const from=`FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE l.status='active' AND ${storeCurrentSql("s.")} AND l.slug IS NOT NULL AND l.slug<>''`;
export async function listStorePromoCategories(){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();
 const rows=await env.DB.prepare(`SELECT DISTINCT l.category AS name ${from} AND l.category<>'' ORDER BY l.category`).all<{name:string}>();
 return rows.results.map(row=>row.name);
}
export async function listStorePromoCatalog({q="",category="",sort="recent",page=1,limit=12}:{q?:string;category?:string;sort?:string;page?:number;limit?:number}){
 const {env}=await import("cloudflare:workers");await ensureStoreTables();await ensureAllListingSlugs();
 const filters:string[]=[],params:string[]=[];
 if(q.trim()){const words=normalize(q.trim()).split(/\s+/).slice(0,8);for(const word of words){filters.push(`instr(${fold("l.title||' '||l.description||' '||l.subcategory||' '||l.category||' '||s.name")},?)>0`);params.push(word);}}
 if(category){filters.push(`(${fold("l.category") }=? OR ${fold("l.subcategory") }=?)`);params.push(normalize(category),normalize(category));}
 const where=from+(filters.length?" AND "+filters.join(" AND "):"");
 const order=sort==="oldest"?"l.created_at ASC":sort==="price-asc"?"l.price_cents IS NULL,l.price_cents ASC,l.created_at DESC":sort==="price-desc"?"l.price_cents IS NULL,l.price_cents DESC,l.created_at DESC":"l.featured DESC,l.created_at DESC";
 const count=await env.DB.prepare("SELECT COUNT(*) AS total "+where).bind(...params).first<{total:number}>();
 const total=Number(count?.total||0),size=Math.min(24,Math.max(1,Math.trunc(limit))),totalPages=Math.max(1,Math.ceil(total/size)),current=Math.max(1,Math.min(totalPages,Math.trunc(page)||1));
 const {results}=await env.DB.prepare(`SELECT l.id,l.store_id AS storeId,l.slug,l.title,l.category,l.subcategory,l.price_cents AS priceCents,l.cover_image AS coverImage,l.images_json AS imagesJson,s.name AS storeName,s.slug AS storeSlug ${where} ORDER BY ${order},l.id LIMIT ? OFFSET ?`).bind(...params,size,(current-1)*size).all<StorePromoItem>();
 return {items:results,total,totalPages,page:current};
}
