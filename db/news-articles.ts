import { configuredNewsPosts, newsCategoryKey, canonicalNewsSource, slugifyNewsTitle } from "../lib/news-editor";
import type { WordPressNewsPost } from "../lib/wordpress-news";
import { validatedNewsDate } from "../lib/news-publication";
import { readPortalSettings, writePortalSettings } from "./settings";

type NewsRow = { id: number; slug: string; source_key: string | null; source_slug: string | null; source_url: string | null; article_json: string; published_at: string; modified_at: string; editor_edited_at: string | null; deleted_at: string | null };
type SourceIdentity = { key: string | null; slug: string | null; url: string | null };
const TABLE_SQL = `CREATE TABLE IF NOT EXISTS portal_news_articles (
 id INTEGER PRIMARY KEY NOT NULL, slug TEXT NOT NULL UNIQUE,
 source_key TEXT UNIQUE, source_slug TEXT, source_url TEXT UNIQUE,
 article_json TEXT NOT NULL, category_key TEXT NOT NULL DEFAULT '', published_at TEXT NOT NULL, modified_at TEXT NOT NULL,
 editor_edited_at TEXT, deleted_at TEXT
)`;
const INDEX_SQL = "CREATE INDEX IF NOT EXISTS portal_news_articles_active_date_idx ON portal_news_articles(deleted_at,published_at)";
const CATEGORY_INDEX_SQL = "CREATE INDEX IF NOT EXISTS portal_news_articles_category_date_idx ON portal_news_articles(deleted_at,category_key,published_at)";
const fields = "id,slug,source_key,source_slug,source_url,article_json,published_at,modified_at,editor_edited_at,deleted_at";

let ready: Promise<void> | null = null;
function dates(post: WordPressNewsPost) {
  return { published: validatedNewsDate(post.date) || "", modified: validatedNewsDate(post.modified) || validatedNewsDate(post.date) || "" };
}

function sourceIdentity(post: Pick<WordPressNewsPost,"id"|"slug"|"sourceLink">, wordpressApi = ""): SourceIdentity {
  const url = canonicalNewsSource(post.sourceLink || "");
  let host = "";
  try { host = new URL(url || wordpressApi).hostname.toLowerCase().replace(/^www\./,""); } catch { /* legacy source without URL */ }
  return { key: Number.isSafeInteger(post.id) && post.id > 0 && host ? `${host}:${post.id}` : null, slug: post.slug || null, url };
}

function persisted(row: NewsRow): WordPressNewsPost {
  const post = JSON.parse(row.article_json) as WordPressNewsPost;
  return { ...post, id: Number(row.id), slug: row.slug, link: `/noticias/${encodeURIComponent(row.slug)}` };
}

function visible(row: NewsRow | null | undefined) {
  return row && !row.deleted_at ? persisted(row) : null;
}

function negativeId() {
  return -(Date.now() * 1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 1000);
}

async function dbConnection() {
 const { env } = await import("cloudflare:workers");
 return env.DB;
}

// Startup migration is idempotent and leaves the old settings value intact as a
// recovery snapshot. Existing rows (including tombstones) are never overwritten.
export async function ensureNewsArticles() {
 if (!ready) {
   ready = (async () => {
     const db = await dbConnection();
     await db.prepare(TABLE_SQL).run();
     await db.prepare(INDEX_SQL).run();
     await db.prepare(CATEGORY_INDEX_SQL).run();
     const settings = await readPortalSettings();
     const legacy = configuredNewsPosts(settings.imported_news_posts);
     const count = await db.prepare("SELECT COUNT(*) AS total FROM portal_news_articles").first<{total:number}>();
     if (settings.news_articles_v1_migrated === true && ((count?.total || 0) > 0 || !legacy.length)) return;
     const base = String(settings.wordpress_api_url || "https://balcaonews.com.br");
     for (const post of legacy) {
       if (!Number.isSafeInteger(post.id) || !post.id || !post.slug) continue;
       const identity = sourceIdentity(post,base);
       const d = dates(post);
       await db.prepare(`INSERT OR IGNORE INTO portal_news_articles(id,slug,source_key,source_slug,source_url,article_json,category_key,published_at,modified_at,editor_edited_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`)
         .bind(post.id,post.slug,identity.key,identity.slug,identity.url,JSON.stringify({...post,sourceType:post.sourceType || "wordpress"}),newsCategoryKey(post.category||""),d.published,d.modified,post.editorEditedAt||null).run();
     }
     await writePortalSettings({ news_articles_v1_migrated: true });
   })().catch(error => { ready = null; throw error; });
 }
 await ready;
}

export async function listNewsArticles(options: { limit?: number; category?: string } = {}) {
 await ensureNewsArticles();
 const db=await dbConnection(),category=newsCategoryKey(options.category||"");
 const limit=typeof options.limit==="number"&&Number.isFinite(options.limit)?Math.max(1,Math.trunc(options.limit)):undefined;
 const query=`SELECT ${fields} FROM portal_news_articles WHERE deleted_at IS NULL${category?" AND category_key=?":""} ORDER BY published_at DESC,id DESC${limit?" LIMIT ?":""}`;
 const params=[...(category?[category]:[]),...(limit?[limit]:[])];
 const statement=db.prepare(query);
 const result=await (params.length?statement.bind(...params):statement).all<NewsRow>();
 return (result.results||[]).map(persisted);
}

async function rowById(id: number) {
 const db = await dbConnection();
 return db.prepare(`SELECT ${fields} FROM portal_news_articles WHERE id=?`).bind(id).first<NewsRow>();
}
async function rowBySlug(slug: string) {
 const db = await dbConnection();
 return db.prepare(`SELECT ${fields} FROM portal_news_articles WHERE slug=?`).bind(slug).first<NewsRow>();
}
async function rowBySource(identity: SourceIdentity) {
 const db=await dbConnection();
 if (identity.key) {
   const row=await db.prepare(`SELECT ${fields} FROM portal_news_articles WHERE source_key=?`).bind(identity.key).first<NewsRow>();
   if(row)return row;
 }
 if (identity.url) {
   const row=await db.prepare(`SELECT ${fields} FROM portal_news_articles WHERE source_url=?`).bind(identity.url).first<NewsRow>();
   if(row)return row;
 }
 // WordPress may change its source URL or slug. An origin-scoped source
 // slug is a secondary match; it must never resurrect a deleted article.
 if(identity.key && identity.slug){
   const prefix=identity.key.slice(0,identity.key.lastIndexOf(":")+1);
   return db.prepare(`SELECT ${fields} FROM portal_news_articles WHERE source_slug=? AND substr(source_key,1,?)=?`).bind(identity.slug,prefix.length,prefix).first<NewsRow>();
 }
 return null;
}

export async function readNewsArticleById(id: number) {
 await ensureNewsArticles();
 return visible(await rowById(id));
}

// Distinguish absent and logically deleted. Public WordPress fallback is
// allowed only for absent records, never for a tombstone.
export async function lookupNewsArticleSlug(slug: string): Promise<{ found: boolean; post: WordPressNewsPost | null }> {
 await ensureNewsArticles();
 const row=await rowBySlug(slug);
 return {found:Boolean(row),post:visible(row)};
}

async function insertNew(post: WordPressNewsPost, identity: SourceIdentity, preferredId?:number) {
 const db=await dbConnection();
 const baseSlug=post.slug || slugifyNewsTitle(post.title);
 for(let index=0;index<100;index++){
   const slug=index===0?baseSlug:`${baseSlug.slice(0,110)}-${index+1}`;
   if(await rowBySlug(slug))continue;
   const id=index===0&&preferredId&&!await rowById(preferredId)?preferredId:negativeId();
   const article={...post,id,slug,link:`/noticias/${encodeURIComponent(slug)}`};
   const d=dates(article);
   const result=await db.prepare(`INSERT OR IGNORE INTO portal_news_articles(id,slug,source_key,source_slug,source_url,article_json,category_key,published_at,modified_at,editor_edited_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(id,slug,identity.key,identity.slug,identity.url,JSON.stringify(article),newsCategoryKey(article.category||""),d.published,d.modified,article.editorEditedAt||null).run();
   if(Number(result.meta?.changes||0)>0)return article;
   if(await rowBySource(identity))return null;
 }
 throw new Error("Não foi possível reservar um endereço único para a matéria.");
}

export async function createManualNewsArticle(fields: Pick<WordPressNewsPost,"title"|"subtitle"|"excerpt"|"content"|"image"|"imageAlt"|"category"|"sourceName"|"sourceLink">) {
 await ensureNewsArticles();
 const identity:SourceIdentity={key:null,slug:null,url:canonicalNewsSource(fields.sourceLink)};
 if(await rowBySource(identity))throw new Error("SOURCE_ALREADY_REGISTERED");
 const now=new Date().toISOString();
 const article:WordPressNewsPost={...fields,id:0,slug:slugifyNewsTitle(fields.title),link:"",date:now,modified:now,author:"Jornal Balcão",editorEditedAt:now,sourceType:"manual"};
 const created=await insertNew(article,identity);
 if(!created)throw new Error("SOURCE_ALREADY_REGISTERED");
 return created;
}

export async function updateNewsArticle(id:number,patch:Pick<WordPressNewsPost,"title"|"subtitle"|"excerpt"|"content"|"image"|"imageAlt"|"category"|"sourceName"|"sourceLink">) {
 await ensureNewsArticles();
 const db=await dbConnection(),row=await rowById(id);
 if(!row||row.deleted_at)return null;
 const now=new Date().toISOString();
 const article:WordPressNewsPost={...persisted(row),...patch,modified:now,editorEditedAt:now};
 const result=await db.prepare("UPDATE portal_news_articles SET article_json=?,category_key=?,modified_at=?,editor_edited_at=? WHERE id=? AND deleted_at IS NULL").bind(JSON.stringify(article),newsCategoryKey(article.category||""),now,now,id).run();
 return Number(result.meta?.changes||0)>0?article:null;
}

export async function deleteNewsArticle(id:number){
 await ensureNewsArticles();
 const db=await dbConnection();
 const existing=await rowById(id);
 if(!existing)return false;
 if(existing.deleted_at)return true;
 const now=new Date().toISOString();
 await db.prepare("UPDATE portal_news_articles SET deleted_at=? WHERE id=? AND deleted_at IS NULL").bind(now,id).run();
 return true;
}

/** Import or resolve a fetched WP article, guaranteeing that edits and deletions
 * win over concurrent synchronization. Tombstoned records are never returned. */
export async function persistWordPressArticle(post:WordPressNewsPost, wordpressApi:string) {
 if(!Number.isSafeInteger(post.id)||post.id<=0||!post.slug)return null;
 await ensureNewsArticles();
 const db=await dbConnection(),identity=sourceIdentity(post,wordpressApi);
 let existing=await rowBySource(identity);
 if(!existing){
   // A legacy source with no hostname may still match its original ID + slug.
   const same=await rowById(post.id);
   if(same&&!same.source_key&&same.source_slug===post.slug)existing=same;
 }
 if(existing){
   if(existing.deleted_at)return null;
   if(existing.editor_edited_at)return persisted(existing);
   const prior=persisted(existing);
   const article:WordPressNewsPost={...post,id:prior.id,slug:prior.slug,link:prior.link,date:prior.date||post.date,sourceLink:prior.sourceLink||post.sourceLink,sourceType:"wordpress"};
   const d=dates(article);
   // A simultaneous admin edit or deletion must never be overwritten.
   await db.prepare("UPDATE portal_news_articles SET article_json=?,category_key=?,modified_at=? WHERE id=? AND deleted_at IS NULL AND editor_edited_at IS NULL")
     .bind(JSON.stringify(article),newsCategoryKey(article.category||""),d.modified,existing.id).run();
   return visible(await rowById(existing.id));
 }
 const row={...post,sourceType:"wordpress" as const};
 const created=await insertNew(row,identity,post.id);
 return created || visible(await rowBySource(identity));
}

// Resolve a whole import from one snapshot, then batch conditional writes.
// This avoids exceeding small D1 query budgets during routine synchronization.
function sourceRowFromSnapshot(rows:NewsRow[],identity:SourceIdentity){
 const prefix=identity.key?.slice(0,identity.key.lastIndexOf(":")+1);
 return rows.find(row=>identity.key&&row.source_key===identity.key)
   ||rows.find(row=>identity.url&&row.source_url===identity.url)
   ||rows.find(row=>prefix&&identity.slug&&row.source_slug===identity.slug&&row.source_key?.startsWith(prefix))
   ||null;
}

export async function persistWordPressArticles(posts:WordPressNewsPost[],wordpressApi:string){
 await ensureNewsArticles();
 const db=await dbConnection();
 const snapshot=(await db.prepare(`SELECT ${fields} FROM portal_news_articles`).all<NewsRow>()).results||[];
 const identities:SourceIdentity[]=[], statements:ReturnType<typeof db.prepare>[]=[];
 for(const post of posts){
   if(!Number.isSafeInteger(post.id)||post.id<=0||!post.slug)continue;
   const identity=sourceIdentity(post,wordpressApi);identities.push(identity);
   let existing=sourceRowFromSnapshot(snapshot,identity);
   if(!existing)existing=snapshot.find(row=>row.id===post.id&&!row.source_key&&row.source_slug===post.slug)||null;
   if(existing){
     if(existing.deleted_at||existing.editor_edited_at)continue;
     const prior=persisted(existing);
     const article:WordPressNewsPost={...post,id:prior.id,slug:prior.slug,link:prior.link,date:prior.date||post.date,sourceLink:prior.sourceLink||post.sourceLink,sourceType:"wordpress"};
     const d=dates(article);
     statements.push(db.prepare("UPDATE portal_news_articles SET article_json=?,category_key=?,modified_at=? WHERE id=? AND deleted_at IS NULL AND editor_edited_at IS NULL").bind(JSON.stringify(article),newsCategoryKey(article.category||""),d.modified,existing.id));
     existing.article_json=JSON.stringify(article);
     continue;
   }
   let id=post.id,slug=post.slug;
   while(snapshot.some(row=>row.id===id))id=negativeId();
   for(let suffix=2;snapshot.some(row=>row.slug===slug);suffix++)slug=`${post.slug.slice(0,110)}-${suffix}`;
   const article:WordPressNewsPost={...post,id,slug,link:`/noticias/${encodeURIComponent(slug)}`,sourceType:"wordpress"};
   const d=dates(article);
   const fresh:NewsRow={id,slug,source_key:identity.key,source_slug:identity.slug,source_url:identity.url,article_json:JSON.stringify(article),published_at:d.published,modified_at:d.modified,editor_edited_at:null,deleted_at:null};
   snapshot.push(fresh);
   statements.push(db.prepare(`INSERT OR IGNORE INTO portal_news_articles(id,slug,source_key,source_slug,source_url,article_json,category_key,published_at,modified_at,editor_edited_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(id,slug,identity.key,identity.slug,identity.url,fresh.article_json,newsCategoryKey(article.category||""),d.published,d.modified,null));
 }
 for(let i=0;i<statements.length;i+=25)await db.batch(statements.slice(i,i+25));
 // Re-read after the writes: admin edits/deletions racing with the import win.
 const latest=(await db.prepare(`SELECT ${fields} FROM portal_news_articles`).all<NewsRow>()).results||[];
 return [...new Map(identities.flatMap(identity=>{const row=sourceRowFromSnapshot(latest,identity),post=visible(row);return post?[[post.id,post] as const]:[]})).values()];
}

/** Remote search/detail can show an article that hasn't been imported yet,
 * but may never bypass a tombstone or hijack a reserved local slug. */
export async function resolvePublicWordPressArticles(posts:WordPressNewsPost[],wordpressApi:string){
 await ensureNewsArticles();
 const db=await dbConnection();
 const candidates=new Map<number,NewsRow>();
 for(let offset=0;offset<posts.length;offset+=15){
   const batch=posts.slice(offset,offset+15);
   const identities=batch.map(post=>sourceIdentity(post,wordpressApi));
   const queries:Array<[string,(string|number)[]]>=[
     ["id",batch.map(post=>post.id)],["slug",batch.map(post=>post.slug)],
     ["source_key",identities.flatMap(identity=>identity.key?[identity.key]:[])],
     ["source_slug",identities.flatMap(identity=>identity.slug?[identity.slug]:[])],
     ["source_url",identities.flatMap(identity=>identity.url?[identity.url]:[])],
   ];
   const used=queries.filter(([,values])=>values.length);
   if(!used.length)continue;
   const where=used.map(([field,values])=>`${field} IN (${values.map(()=>"?").join(",")})`).join(" OR ");
   const result=await db.prepare(`SELECT ${fields} FROM portal_news_articles WHERE ${where}`).bind(...used.flatMap(([,values])=>values)).all<NewsRow>();
   for(const row of result.results||[])candidates.set(row.id,row);
 }
 const rows=[...candidates.values()];
 return posts.flatMap(post=>{
   const identity=sourceIdentity(post,wordpressApi);
   const matched=sourceRowFromSnapshot(rows,identity)||rows.find(row=>row.id===post.id&&!row.source_key&&row.source_slug===post.slug);
   if(matched){const current=visible(matched);return current?[current]:[];}
   // Never render an unknown remote article at a local/deleted reserved URL.
   if(rows.some(row=>row.slug===post.slug))return [];
   return [post];
 });
}
