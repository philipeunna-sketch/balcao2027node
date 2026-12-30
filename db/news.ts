import type { WordPressNewsPost } from "../lib/wordpress-news";
import { fetchPublicWordPressPosts } from "../lib/wordpress-news-fetch";
import { readPortalSettings, writePortalSettings } from "./settings";
import { listNewsArticles, persistWordPressArticles, resolvePublicWordPressArticles } from "./news-articles";
import { newsCategoryKey, resolveNewsCategory } from "../lib/news-editor";
import { categoriesFromSettings } from "../lib/news-article-input";
import { plainNewsText, validatedNewsDate } from "../lib/news-publication";

const DEFAULT_WORDPRESS_API = "https://balcaonews.com.br";
const AUTO_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
let activeSync: Promise<WordPressNewsPost[]> | null = null;

function searchable(value: unknown) {
  return plainNewsText(String(value || ""))
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function newestFirst(posts: WordPressNewsPost[]) {
  return posts.slice().sort((a,b)=>(Date.parse(validatedNewsDate(b.date)||"")||0)-(Date.parse(validatedNewsDate(a.date)||"")||0));
}

export async function getSynchronizedNews(options: { search?: string; category?:string; limit?: number; force?: boolean } = {}) {
  const settings = await readPortalSettings();
  const base = typeof settings.wordpress_api_url === "string" && settings.wordpress_api_url.trim() ? settings.wordpress_api_url.trim() : DEFAULT_WORDPRESS_API;
  const categories=categoriesFromSettings(settings);
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit || 10)));
  const query = String(options.search || "").trim().slice(0, 120);
  const category=newsCategoryKey(String(options.category||"").slice(0,120));
  const isInCategory=(post:WordPressNewsPost)=>!category||newsCategoryKey(post.category||"")===category;
  const normalizeCategory=(post:WordPressNewsPost)=>({...post,category:resolveNewsCategory(post.category||"",categories)});
  let imported = await listNewsArticles({limit:query?undefined:limit,category});
  const lastSync = typeof settings.imported_news_last_synced_at === "string" ? Date.parse(settings.imported_news_last_synced_at) : 0;
  const stale = options.force === true || !Number.isFinite(lastSync) || Date.now() - lastSync >= AUTO_SYNC_INTERVAL_MS;
  let syncPromise: Promise<WordPressNewsPost[]> | null = null;
  if (stale) {
    if (!activeSync) {
      activeSync = fetchPublicWordPressPosts(base, {limit:20})
        .then(async posts=>{
          await persistWordPressArticles(posts.map(normalizeCategory),base);
          await writePortalSettings({imported_news_last_synced_at:new Date().toISOString()});
          return [] as WordPressNewsPost[];
        }).finally(()=>{activeSync=null;});
    }
    syncPromise=activeSync;
    if(!query){await syncPromise.catch(()=>undefined);imported=await listNewsArticles({limit,category});}
  }
  if(!query)return {posts:newestFirst(imported.filter(isInCategory)).slice(0,limit),configured:true};

  const terms=searchable(query).split(/\s+/).filter(Boolean);
  const matches=(post:WordPressNewsPost)=>isInCategory(post)&&terms.every(term=>searchable(`${post.title} ${post.subtitle} ${post.excerpt} ${post.content} ${post.author} ${post.category||""} ${post.sourceName||""}`).includes(term));
  const [local,remote]=await Promise.all([
    syncPromise?syncPromise.catch(()=>undefined).then(()=>listNewsArticles({category})):listNewsArticles({category}),
    // A configured category means local editorial classification. Remote
    // search is still allowed, but only visible records satisfying it survive.
    fetchPublicWordPressPosts(base,{limit,search:query}).catch(()=>[]),
  ]);
  const resolved=await resolvePublicWordPressArticles(remote.map(normalizeCategory),base);
  const posts=newestFirst([...new Map([...resolved,...local].filter(matches).map(post=>[post.slug,post])).values()]).slice(0,limit);
  return {posts,configured:true};
}
