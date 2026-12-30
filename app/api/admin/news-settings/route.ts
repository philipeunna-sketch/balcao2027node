import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { readPortalSettings, writePortalSettings } from "../../../../db/settings";
import { listNewsArticles, persistWordPressArticles, readNewsArticleById, updateNewsArticle } from "../../../../db/news-articles";
import type { WordPressNewsPost } from "../../../../lib/wordpress-news";
import { fetchPublicWordPressPosts, normalizeWordPressBase } from "../../../../lib/wordpress-news-fetch";
import { resolveNewsCategory } from "../../../../lib/news-editor";
import { editableNewsFields, categoriesFromSettings } from "../../../../lib/news-article-input";
import { submitSitemapToGoogle } from "../../../../lib/google-search";
import { SITE_URL } from "../../../../lib/site-url";

const DEFAULT_WORDPRESS_API = "https://balcaonews.com.br";
const headers = { "Cache-Control": "no-store" };
const wordpressBase=(settings:Record<string,unknown>)=>typeof settings.wordpress_api_url==="string"&&settings.wordpress_api_url.trim()?settings.wordpress_api_url:DEFAULT_WORDPRESS_API;

async function authorized(request: Request) {
  return Boolean(await getAdminFromRequest(request));
}

export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  const settings = await readPortalSettings();
  return NextResponse.json({ wordpressApi: wordpressBase(settings), posts: await listNewsArticles(), categories:categoriesFromSettings(settings) }, {headers});
}

export async function POST(request: Request) {
  const origin=request.headers.get("origin");
  if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  const payload = await request.json().catch(() => ({})) as { wordpressApi?: string };
  let wordpressApi:string,incoming:WordPressNewsPost[];
  try{
    wordpressApi=normalizeWordPressBase(payload.wordpressApi||"");
    incoming=await fetchPublicWordPressPosts(wordpressApi,{limit:20});
  }catch{return NextResponse.json({error:"Informe uma URL HTTPS pública e válida do WordPress. Não foi possível importar as matérias."},{status:400});}
  const settings = await readPortalSettings();
  const categories = categoriesFromSettings(settings);
  incoming=incoming.map(post=>({...post,category:resolveNewsCategory(post.category||"",categories)}));
  await persistWordPressArticles(incoming,wordpressApi);
  const posts=await listNewsArticles();
  await writePortalSettings({ wordpress_api_url: wordpressApi, imported_news_last_synced_at: new Date().toISOString() });
  let googleSubmitted = false;
  let googleNewsSubmitted = false;
  if (settings.google_search_enabled === true && typeof settings.google_search_service_account === "string" && settings.google_search_service_account) {
    const credentials = settings.google_search_service_account;
    const [general, news] = await Promise.all([
      submitSitemapToGoogle(credentials, SITE_URL, `${SITE_URL}/sitemap.xml`).catch(() => null),
      submitSitemapToGoogle(credentials, SITE_URL, `${SITE_URL}/news-sitemap.xml`).catch(() => null),
    ]);
    googleSubmitted = Boolean(general);
    googleNewsSubmitted = Boolean(news);
    const submittedAt = general?.submittedAt || news?.submittedAt;
    if (submittedAt) await writePortalSettings({ google_search_last_submitted_at: submittedAt }).catch(() => undefined);
  }
  return NextResponse.json({ ok: true, wordpressApi, posts, categories, googleSubmitted, googleNewsSubmitted }, {headers});
}

export async function PUT(request: Request) {
  const origin=request.headers.get("origin");
  if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  const payload = await request.json().catch(() => ({})) as { post?: Partial<WordPressNewsPost> };
  const id = Number(payload.post?.id || 0);
  const previous = Number.isSafeInteger(id)&&id ? await readNewsArticleById(id) : null;
  if (!previous) return NextResponse.json({ error: "Matéria não encontrada." }, { status: 404 });
  let fields;
  try { fields=editableNewsFields(payload.post||{},categoriesFromSettings(await readPortalSettings()),previous); }
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Matéria inválida."},{status:400});}
  const post=await updateNewsArticle(id,fields);
  if(!post)return NextResponse.json({error:"Matéria não encontrada."},{status:404});
  return NextResponse.json({ ok: true, post, posts: await listNewsArticles() }, {headers});
}
