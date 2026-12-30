import { normalizePublicProfile, visiblePublicProfile, publicAvatarFallback, canonicalAvatarUrl } from "../lib/public-profile";

export function advertiserSlug(value:string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,80).replace(/-$/,"");
}
type DB=typeof import("cloudflare:workers").env.DB;
type Owner={id:number;name:string;publicPriority?:number;createdAt?:string};
type SlugRow={slug:string;userId:number;current:number};
async function database(){return (await import("cloudflare:workers")).env.DB;}
const publicStores="s.active=1 AND s.is_demo=0 AND (s.plan_started_at IS NULL OR s.plan_started_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')) AND (s.plan_ends_at IS NULL OR s.plan_ends_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
const publicUsers="u.status='active' AND COALESCE(u.is_admin,0)=0 AND lower(u.email) NOT LIKE 'importacao@%'";

// Reserve old public URLs first: a blocked account must not supersede a previously public name.
export function allocateAdvertiserSlugs(owners:Owner[],existing:SlugRow[]) {
 const result=new Map(existing.filter(s=>s.current===1).map(s=>[s.userId,s.slug]));
 const used=new Set(existing.map(s=>s.slug));
 for(const owner of [...owners].sort((a,b)=>(b.publicPriority??0)-(a.publicPriority??0)||(a.createdAt||"").localeCompare(b.createdAt||"")||a.id-b.id)){
  if(result.has(owner.id))continue;
  const base=advertiserSlug(owner.name)||"anunciante";
  let slug=base,n=0;
  while(used.has(slug)){const suffix="-"+owner.id+(n?"-"+n:"");slug=base.slice(0,80-suffix.length).replace(/-$/,"")+suffix;n++;}
  used.add(slug);result.set(owner.id,slug);
 }
 return result;
}
async function slugInventory(db:DB){
 const [owners,existing]=await db.batch([db.prepare("SELECT u.id,u.name,u.created_at AS createdAt,CASE WHEN "+publicUsers+" THEN 1 ELSE 0 END AS publicPriority FROM portal_users u ORDER BY u.id"),db.prepare("SELECT slug,user_id AS userId,is_current AS current FROM portal_advertiser_slugs")]);
 return {owners:owners.results as Owner[],existing:existing.results as SlugRow[]};
}
export async function listAdvertiserSlugCandidates(){
 const db=await database(),{owners,existing}=await slugInventory(db);return allocateAdvertiserSlugs(owners,existing);
}
async function persistSlug(db:DB,id:number,slug:string){
 await db.prepare("INSERT OR IGNORE INTO portal_advertiser_slugs(slug,user_id,is_current) VALUES(?,?,1)").bind(slug,id).run();
 return (await db.prepare("SELECT slug FROM portal_advertiser_slugs WHERE user_id=? AND is_current=1").bind(id).first<{slug:string}>())?.slug;
}
export async function ensureAdvertiserSlug(id:number):Promise<string|null>{
 const db=await database(),current=await db.prepare("SELECT slug FROM portal_advertiser_slugs WHERE user_id=? AND is_current=1").bind(id).first<{slug:string}>();
 if(current)return current.slug;
 for(let attempt=0;attempt<3;attempt++){
  const {owners,existing}=await slugInventory(db),candidate=allocateAdvertiserSlugs(owners,existing).get(id);
  if(!candidate)return null;
  const saved=await persistSlug(db,id,candidate);if(saved)return saved;
 }
 throw new Error("Não foi possível reservar a URL do anunciante. Tente novamente.");
}
export async function assertAdvertiserSlugAvailable(value:string,id?:number) {
 const slug=advertiserSlug(value); if(!slug)throw new Error("Informe um endereço público válido.");
 const db=await database(),{owners,existing}=await slugInventory(db);
 const assigned=allocateAdvertiserSlugs(owners,existing),reserved=existing.find(r=>r.slug===slug)?.userId??[...assigned].find(([,s])=>s===slug)?.[0];
 if(reserved!==undefined&&reserved!==id)throw new Error("Esse endereço público já pertence a outro anunciante. Escolha outro.");
 return slug;
}
export async function setAdvertiserSlug(id:number,value:string){
 const db=await database();const previous=await ensureAdvertiserSlug(id);const slug=await assertAdvertiserSlugAvailable(value,id);
 if(previous===slug)return slug;
 const alias=await db.prepare("SELECT user_id AS userId FROM portal_advertiser_slugs WHERE slug=?").bind(slug).first<{userId:number}>();
 if(alias&&alias.userId!==id)throw new Error("Esse endereço público já pertence a outro anunciante. Escolha outro.");
 try{
  await db.batch([db.prepare("UPDATE portal_advertiser_slugs SET is_current=0 WHERE user_id=? AND is_current=1").bind(id),alias?db.prepare("UPDATE portal_advertiser_slugs SET is_current=1 WHERE slug=? AND user_id=?").bind(slug,id):db.prepare("INSERT INTO portal_advertiser_slugs(slug,user_id,is_current) VALUES(?,?,1)").bind(slug,id)]);
 }catch{throw new Error("Esse endereço público não está disponível. Escolha outro.");}
 return slug;
}
export async function getAdvertiserBySlug(value:string){
 const slug=advertiserSlug(value);if(!slug||slug!==value)return null;
 const db=await database();
 const bySlug=await db.prepare("SELECT user_id AS id FROM portal_advertiser_slugs WHERE slug=?").bind(slug).first<{id:number}>();
 let id=bySlug?.id;
 if(!id){const {owners,existing}=await slugInventory(db);id=[...allocateAdvertiserSlugs(owners,existing)].find(([,s])=>s===slug)?.[0];}
 if(!id)return null;
 const user=await db.prepare(`SELECT u.id,u.name,u.profile_image_url AS profileImageUrl,u.created_at AS createdAt,p.payload,
   EXISTS(SELECT 1 FROM portal_listings l WHERE l.user_id=u.id AND l.status='active') OR EXISTS(SELECT 1 FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.user_id=u.id AND l.status='active' AND ${publicStores}) AS hasPublicListing
   FROM portal_users u LEFT JOIN portal_public_profiles p ON p.user_id=u.id WHERE u.id=? AND ${publicUsers}`).bind(id).first<DirectoryRow>();
 if(!user)return null;
 const canonical=await ensureAdvertiserSlug(id);if(!canonical)return null;
 return {...publicDirectoryIdentity(user),id,slug:canonical,createdAt:user.createdAt};
}
type DirectoryRow={id:number;name:string;profileImageUrl:string|null;createdAt:string;payload:string|null;hasPublicListing:number;views?:number};
function publicDirectoryIdentity(row:DirectoryRow){
 if(row.payload){try{const p=visiblePublicProfile(normalizePublicProfile(JSON.parse(row.payload)));return {name:p.name||"Anunciante",profileImageUrl:p.avatar||publicAvatarFallback()};}catch{return{name:"Anunciante",profileImageUrl:publicAvatarFallback()};}}
 // In the directory, active advertisers without a separate visibility preference use the registered name/photo.
 return {name:row.name.trim()||"Anunciante",profileImageUrl:row.profileImageUrl?.trim()?canonicalAvatarUrl(row.profileImageUrl):publicAvatarFallback()};
}
export type AdvertiserSort="recentes"|"antigos"|"acessados";
const searchName=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
export async function listAdvertisers(sort:AdvertiserSort,page=1,pageSize=24,search=""){
 const terms=searchName(search.slice(0,120)).split(/\s+/).filter(Boolean);
 const db=await database(),{owners,existing}=await slugInventory(db),assigned=allocateAdvertiserSlugs(owners,existing);
 const [users,viewRows]=await db.batch([
  db.prepare(`SELECT u.id,u.name,u.profile_image_url AS profileImageUrl,u.created_at AS createdAt,p.payload,
   EXISTS(SELECT 1 FROM portal_listings l WHERE l.user_id=u.id AND l.status='active') OR EXISTS(SELECT 1 FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.user_id=u.id AND l.status='active' AND ${publicStores}) AS hasPublicListing
   FROM portal_users u LEFT JOIN portal_public_profiles p ON p.user_id=u.id WHERE ${publicUsers}`),
  db.prepare("SELECT path,COUNT(*) AS views FROM portal_analytics_pageviews WHERE path LIKE '/anunciante/%' OR path LIKE '/anunciantes/%' GROUP BY path")
 ]);
 const slugOwner=new Map([...assigned].map(([id,slug])=>[slug,id]));for(const s of existing)slugOwner.set(s.slug,s.userId);
 const counts=new Map<number,number>();for(const row of viewRows.results as Array<{path:string;views:number}>){const slug=row.path.split(/[?#]/,1)[0].split("/")[2];let key:string;try{key=decodeURIComponent(slug);}catch{continue;}const id=slugOwner.get(key);if(id!==undefined)counts.set(id,(counts.get(id)||0)+Number(row.views));}
 const rows=(users.results as DirectoryRow[]).map(r=>({...r,...publicDirectoryIdentity(r),views:counts.get(r.id)||0})).filter(r=>r.name!=="Anunciante"&&terms.every(term=>searchName(r.name).includes(term)));
 rows.sort((a,b)=>(sort==="acessados"?b.views-a.views:0)||(sort==="antigos"?a.createdAt.localeCompare(b.createdAt)||a.id-b.id:b.createdAt.localeCompare(a.createdAt)||b.id-a.id));
 const total=rows.length,chunk=rows.slice((page-1)*pageSize,page*pageSize);
 // Persist only when a user/profile is accessed or edited, not on every directory read.
 const items=chunk.map(r=>({name:r.name,profileImageUrl:r.profileImageUrl,slug:assigned.get(r.id)||null}));
 return {items:items.filter((r):r is typeof r & {slug:string}=>!!r.slug),total};
}
export async function listCanonicalAdvertiserSlugs(){
 const db=await database(),{owners,existing}=await slugInventory(db),assigned=allocateAdvertiserSlugs(owners,existing);
 const result=await db.prepare(`SELECT DISTINCT u.id FROM portal_users u WHERE ${publicUsers} AND (EXISTS(SELECT 1 FROM portal_listings l WHERE l.user_id=u.id AND l.status='active') OR EXISTS(SELECT 1 FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id WHERE s.user_id=u.id AND l.status='active' AND ${publicStores}))`).all<{id:number}>();
 return result.results.flatMap(r=>{const slug=assigned.get(r.id);return slug?[slug]:[]});
}
export async function advertiserSlugForListing(id:string){
 const db=await database();
 let user: {id:number}|null;
 if(id.startsWith("store:")){
  const parts=id.split(":");
  user=parts.length===3?await db.prepare(`SELECT u.id FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id WHERE l.store_id=? AND l.id=? AND l.status='active' AND ${publicStores} AND ${publicUsers}`).bind(parts[1],parts[2]).first<{id:number}>():await db.prepare(`SELECT u.id FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id WHERE l.id=? AND l.status='active' AND ${publicStores} AND ${publicUsers}`).bind(id.slice(6)).first<{id:number}>();
 }else{
  user=await db.prepare(`SELECT u.id FROM portal_listings l JOIN portal_users u ON u.id=l.user_id WHERE (l.id=? OR l.slug=?) AND l.status='active' AND ${publicUsers}`).bind(id,id).first<{id:number}>();
  if(!user)user=await db.prepare(`SELECT u.id FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id JOIN portal_users u ON u.id=s.user_id WHERE l.slug=? AND l.status='active' AND ${publicStores} AND ${publicUsers}`).bind(id).first<{id:number}>();
 }
 return user?ensureAdvertiserSlug(user.id):null;
}
