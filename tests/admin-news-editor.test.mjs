import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import ts from "typescript";

const dataUrl=(code)=>"data:text/javascript;base64,"+Buffer.from(code).toString("base64");
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const compile=code=>dataUrl(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const adminMock=dataUrl('export const getAdminFromRequest=async()=>globalThis.__newsTest.authorized?{id:1}:null;');
const settingsMock=dataUrl('export const readPortalSettings=async()=>structuredClone(globalThis.__newsTest.settings);export const writePortalSettings=async values=>{globalThis.__newsTest.writes++;Object.assign(globalThis.__newsTest.settings,structuredClone(values));};');
const aiMock=dataUrl('export const requestOpenAI=async body=>{globalThis.__newsTest.aiCalls.push(body);return JSON.stringify(globalThis.__newsTest.aiDraft);};');
const nextMock=dataUrl('export const NextResponse={json:(body,init)=>Response.json(body,init)};');
const sitemapMock=dataUrl('export const submitSitemapToGoogle=async(...args)=>{globalThis.__newsTest.sitemaps.push(args[2]);return {submittedAt:new Date().toISOString()};};');
const siteUrl=dataUrl('export const SITE_URL="https://example.com";');
const newsUrl=compile(read("lib/news-editor.ts"));
const pubUrl=compile(read("lib/news-publication.ts").replace('"parse5"',JSON.stringify(import.meta.resolve("parse5"))).replace('"./site-url"',JSON.stringify(siteUrl)));
const wpUrl=compile(read("lib/wordpress-news.ts").replace('"./news-publication"',JSON.stringify(pubUrl)));
const inputUrl=compile(read("lib/news-article-input.ts").replace('"./news-publication"',JSON.stringify(pubUrl)).replace('"./news-editor"',JSON.stringify(newsUrl)));
const wpFetchMock=dataUrl('export const normalizeWordPressBase=x=>x;export const fetchPublicWordPressPosts=async()=>globalThis.__newsTest.wpPosts || [];');
const workerMock=dataUrl('export const env={get DB(){return globalThis.__newsTest.db;}};');
const compileRoute=(path,dbUrl)=>compile(read(path)
 .replace(/"\.\.\/+(?:\.\.\/)*db\/news-articles"/g,JSON.stringify(dbUrl))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/news-article-input"/g,JSON.stringify(inputUrl))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/wordpress-news-fetch"/g,JSON.stringify(wpFetchMock))
 .replace('"next/server"',JSON.stringify(nextMock))
 .replace(/"\.\.\/+(?:\.\.\/)*db\/admin-auth"/g,JSON.stringify(adminMock))
 .replace(/"\.\.\/+(?:\.\.\/)*db\/settings"/g,JSON.stringify(settingsMock))
 .replace(/"\.\.\/+(?:\.\.\/)*db\/openai"/g,JSON.stringify(aiMock))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/wordpress-news"/g,JSON.stringify(wpUrl))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/news-editor"/g,JSON.stringify(newsUrl))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/news-publication"/g,JSON.stringify(pubUrl))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/google-search"/g,JSON.stringify(sitemapMock))
 .replace(/"\.\.\/+(?:\.\.\/)*lib\/site-url"/g,JSON.stringify(siteUrl)));
const news=await import(newsUrl);
const wp=await import(wpUrl);

const post=(id=1)=>({id,slug:"noticia-"+id,title:"Balcão News",subtitle:"Subtítulo original",excerpt:"Resumo",content:"<p>Fato original em 2026.</p>",image:"https://example.com/foto.jpg",imageAlt:"Imagem",date:"2026-12-20T10:00:00",modified:"2026-12-20T10:00:00",author:"Jornal",sourceLink:"https://wp.example.com/noticia-"+id,link:"/noticias/noticia-"+id});
const request=(body,method="POST")=>new Request("https://example.com",{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
let nonce=0;
async function setup(authorized=true,settings=null){
 const sqlite=new DatabaseSync(":memory:");
 const db={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async run(){const res=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(res.changes)}};},async all(){return {results:sqlite.prepare(sql).all(...args)};},async first(){return sqlite.prepare(sql).get(...args)||null;}};},async batch(stmts){const result=[];for(const stmt of stmts)result.push(await stmt.run());return result;}};
 globalThis.__newsTest={authorized,db,sqlite,settings:settings||{imported_news_posts:[post()],categories:[{name:"Imóveis"}]},writes:0,sitemaps:[],aiCalls:[],aiDraft:{subtitle:"Subtítulo factual",content:"<h1>Fatos</h1><p>Fato original.</p><script>malicioso()</script>"}};
 const dbUrl=compile(read("db/news-articles.ts").replace('"cloudflare:workers"',JSON.stringify(workerMock)).replace('"../lib/news-editor"',JSON.stringify(newsUrl)).replace('"../lib/news-publication"',JSON.stringify(pubUrl)).replace('"./settings"',JSON.stringify(settingsMock))+ `\nexport const nonce=${++nonce};`);
 const store=await import(dbUrl);
 return {store,route:await import(compileRoute("app/api/admin/news-settings/route.ts",dbUrl)),ai:await import(compileRoute("app/api/admin/news-settings/ai/route.ts",dbUrl)),articles:await import(compileRoute("app/api/admin/news-settings/articles/route.ts",dbUrl))};
}

test("local edit and stable identity survive automatic import, including edited posts outside latest window",()=>{
 const edited={...post(),title:"Editada",content:"<p>Texto revisado</p>",editorEditedAt:"2026-12-30T00:00:00Z"};
 const sameId={...post(),slug:"alterada-na-fonte",link:"/noticias/alterada-na-fonte",date:"2026-12-29T00:00:00Z",title:"Versão remota"};
 const results=news.mergeImportedNewsPosts([edited], [sameId,post(2)]);
 assert.deepEqual(results[0],edited);
 assert.deepEqual(news.mergeImportedNewsPosts([edited],[post(2)]),[post(2),edited]);
 assert.equal(news.mergeImportedNewsPosts([post()],[sameId])[0].slug,"noticia-1");
 assert.equal(news.mergeImportedNewsPosts([post()],[sameId])[0].date,post().date);
 assert.equal(news.validNewsImage("https://example.com/x.jpg"),true);
 assert.equal(news.validNewsImage("/api/media/image.webp"),true);
 for(const value of ["http://example.com/x","javascript:alert(1)","//example.com/x","https://user:pass@example.com/x","/\\evil.example/x"])assert.equal(news.validNewsImage(value),false);
});

test("PUT requires admin, saves sanitized fields for same id without changing source date or slug",async()=>{
 const {route,store}=await setup(false);
 assert.equal((await route.PUT(request({post:{id:1,title:"Alterada"}},"PUT"))).status,401);
 assert.equal(globalThis.__newsTest.writes,0);
 globalThis.__newsTest.authorized=true;
 assert.equal((await route.PUT(request({post:{id:2}},"PUT"))).status,404);
 assert.equal((await route.PUT(request({post:{id:1,image:"javascript:alert(1)"}},"PUT"))).status,400);
 const response=await route.PUT(request({post:{id:1,title:"<b>Matéria editada</b>",subtitle:"Novo subtítulo",content:"<h1>Capítulo</h1><p>Fatos</p><script>alert(1)</script>",image:"/api/media/imagem.webp",imageAlt:"Imagem da matéria",slug:"mudou",date:"2030-01-01"}},"PUT"));
 assert.equal(response.status,200);
 const saved=await store.readNewsArticleById(1);
 assert.equal(saved.title,"Matéria editada");assert.equal(saved.subtitle,"Novo subtítulo");assert.match(saved.content,/<h2>Capítulo<\/h2>/);assert.doesNotMatch(saved.content,/script|alert/);
 assert.equal(saved.id,1);assert.equal(saved.slug,post().slug);assert.equal(saved.link,post().link);assert.equal(saved.date,post().date);assert.equal(saved.sourceLink,post().sourceLink);
 assert.equal(saved.image,"/api/media/imagem.webp");assert.equal(saved.imageAlt,"Imagem da matéria");assert.ok(saved.editorEditedAt);assert.equal(saved.modified,saved.editorEditedAt);
});

test("IA drafts are admin-only, grounded in an existing imported article and never automatically persisted",async()=>{
 const {ai,store}=await setup(false);
 const body={id:1,mode:"rewrite",content:"<p>Fato</p>"};
 assert.equal((await ai.POST(request(body))).status,401);assert.equal(globalThis.__newsTest.aiCalls.length,0);
 globalThis.__newsTest.authorized=true;
 await store.listNewsArticles();const writes=globalThis.__newsTest.writes;
 assert.equal((await ai.POST(request({...body,id:999}))).status,404);
 assert.equal((await ai.POST(request({...body,mode:"external"}))).status,400);
 for(const mode of ["generate","rewrite"]){
  const response=await ai.POST(request({...body,mode,context:"Dado complementar"}));
  assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.subtitle,"Subtítulo factual");assert.match(result.content,/<h2>Fatos<\/h2>/);assert.doesNotMatch(result.content,/script|malicioso/);assert.ok(result.wordCount>0);
 }
 assert.equal(globalThis.__newsTest.writes,writes);
 const first=globalThis.__newsTest.aiCalls[0];
 assert.match(first.instructions,/1\.000 a 1\.500 palavras/);assert.match(first.instructions,/Não invente/);assert.match(first.input,/Fato original em 2026/);assert.match(first.input,/Dado complementar/);
});

test("admin editor offers formatting, image upload, AI modes and explicit review before publishing",()=>{
 const editor=read("app/admin/news-article-editor.tsx"), dashboard=read("app/admin/dashboard-client.tsx");
 assert.match(dashboard,/section === "noticias" && <NewsManager/);assert.match(read("app/admin/news-manager.tsx"),/if\(editing\)return <NewsArticleEditor/);
 for(const action of ["bold","italic","formatBlock","insertUnorderedList","insertOrderedList"]) assert.ok(editor.includes(action));
 assert.match(editor,/contentEditable/);assert.match(editor,/fetch\("\/api\/uploads"/);
 assert.match(editor,/Gerar conteúdo com IA/);assert.match(editor,/Reescrever conteúdo com IA/);
 assert.match(editor,/if \(aiApplied && !reviewed\)/);
 assert.match(editor,/Revisei o rascunho gerado/);
 assert.match(editor,/onSaved\(result.posts\)/);
});


test("WordPress REST requests GMT dates and imports decoded entities",()=>{
 const endpoint=new URL(wp.wordpressPostsEndpoint("https://wp.example.com"));
 assert.match(endpoint.searchParams.get("_fields"),/date_gmt/);assert.match(endpoint.searchParams.get("_fields"),/modified_gmt/);
 const normalized=wp.normalizeWordPressPost({id:3,slug:"teste",title:{rendered:"Notícia &amp; reportagem&hellip;"},excerpt:{rendered:"<p>Resumo &amp; dados&hellip;</p>"},content:{rendered:"<p>Texto.</p>"},date:"2026-12-20T10:00:00",date_gmt:"2026-12-20T13:00:00",modified:"2026-12-20T11:00:00",modified_gmt:"2026-12-20T14:00:00"});
 assert.equal(normalized.title,"Notícia & reportagem…");assert.equal(normalized.subtitle,"Resumo & dados…");assert.equal(normalized.excerpt,"Resumo & dados…");
 assert.equal(normalized.date,"2026-12-20T13:00:00.000Z");assert.equal(normalized.modified,"2026-12-20T14:00:00.000Z");
 assert.equal(wp.normalizeWordPressPost({date:"2026-12-20T10:00:00",date_gmt:"inválida"}).date,"2026-12-20T10:00:00");
});

test("authorized manual import retains edited article and submits both configured sitemaps without claiming indexing",async()=>{
 const prior={...post(),title:"Editada",editorEditedAt:"2026-12-30T00:00:00Z"};
 const {route}=await setup(true,{imported_news_posts:[prior],google_search_enabled:true,google_search_service_account:"test-key"});
 globalThis.__newsTest.wpPosts=[{...post(),slug:"alterada",title:"Remota"}];
 const response=await route.POST(request({wordpressApi:"https://wp.example.com"}));assert.equal(response.status,200);const data=await response.json();
 assert.equal(data.posts[0].title,prior.title);assert.equal(data.posts[0].slug,prior.slug);assert.equal(data.googleSubmitted,true);assert.equal(data.googleNewsSubmitted,true);
 assert.deepEqual(globalThis.__newsTest.sitemaps.sort(),["https://example.com/news-sitemap.xml","https://example.com/sitemap.xml"]);
});


test("dedicated archive creates unique manual IDs/slugs, validates category and source, preserves migrated rows and deletion tombstones",async()=>{
 const {route,articles,store}=await setup(true);
 assert.equal((await route.GET(new Request("https://example.com"))).status,200);
 const original=await store.readNewsArticleById(1);assert.equal(original.slug,"noticia-1");
 const draft={title:"Mercado Imobiliário",subtitle:"Notícia",content:"<p>Conteúdo factual.</p>",category:"imoveis",sourceName:"Agência",sourceLink:"https://source.example.com/materia"};
 const first=await articles.POST(request({post:draft}));assert.equal(first.status,201);const created=(await first.json()).post;
 assert.ok(created.id<0);assert.equal(created.slug,"mercado-imobiliario");assert.equal(created.category,"Imóveis");assert.equal(created.sourceName,"Agência");
 assert.equal((await articles.POST(request({post:draft}))).status,409);
 const second=await articles.POST(request({post:{...draft,sourceLink:""}}));assert.equal(second.status,201);const other=(await second.json()).post;
 assert.notEqual(other.id,created.id);assert.equal(other.slug,"mercado-imobiliario-2");
 assert.equal((await articles.POST(request({post:{...draft,category:"não cadastrada",sourceLink:""}}))).status,400);
 const changed=await route.PUT(request({post:{id:created.id,title:"Novo",category:"",sourceName:"Nova fonte",sourceLink:"https://nova.example.com/origem"}},"PUT"));
 assert.equal(changed.status,200);const edited=(await changed.json()).post;
 assert.equal(edited.category,"");assert.equal(edited.sourceName,"Nova fonte");assert.equal(edited.slug,created.slug);assert.equal(edited.date,created.date);
 assert.equal((await store.listNewsArticles({limit:1,category:"imoveis"})).length,1);
 const del=await articles.DELETE(new Request("https://example.com/api/admin/news-settings/articles?id=1",{method:"DELETE"}));assert.equal(del.status,200);
 assert.deepEqual(await store.lookupNewsArticleSlug("noticia-1"),{found:true,post:null});
 const remote={...post(),slug:"alias-da-fonte",title:"Atualização remota"};
 await store.persistWordPressArticles([remote,post(2)],"https://wp.example.com");
 assert.equal(await store.readNewsArticleById(1),null);
 assert.deepEqual(await store.resolvePublicWordPressArticles([remote],"https://wp.example.com"),[]);
 assert.equal((await store.listNewsArticles()).length,3);
 assert.equal(globalThis.__newsTest.settings.imported_news_posts[0].id,1);
 assert.equal(globalThis.__newsTest.sqlite.prepare("SELECT COUNT(*) AS n FROM portal_news_articles WHERE deleted_at IS NOT NULL").get().n,1);
 assert.equal((await articles.DELETE(new Request("https://example.com/api/admin/news-settings/articles?id="+created.id,{method:"DELETE",headers:{origin:"https://evil.example.com"}}))).status,403);
 globalThis.__newsTest.authorized=false;
 assert.equal((await articles.POST(request({post:draft}))).status,401);
 assert.equal((await articles.DELETE(new Request("https://example.com/?id=2",{method:"DELETE"}))).status,401);
});

test("new manual AI draft requires title plus source facts, and never creates a persisted article",async()=>{
 const {ai,store}=await setup(true);const before=await store.listNewsArticles();
 assert.equal((await ai.POST(request({id:0,mode:"generate",title:"Tema"}))).status,400);
 const result=await ai.POST(request({id:0,mode:"generate",title:"Tema",context:"Fatos confirmados"}));
 assert.equal(result.status,200);assert.deepEqual(await store.listNewsArticles(),before);
});

test("public detail, feed and search use authoritative article store and no stale news cache",()=>{
 const detail=read("app/noticias/[slug]/page.tsx"),feed=read("lib/news-public-feed.ts"),search=read("db/news.ts"),api=read("app/api/news/route.ts");
 assert.match(detail,/if\(stored.found\)return stored.post/);assert.match(detail,/resolvePublicWordPressArticles/);
 assert.match(feed,/listNewsArticles/);assert.match(search,/resolvePublicWordPressArticles/);
 assert.match(api,/searchParams.get\("category"\)/);assert.match(api,/no-store/);
});

test("WordPress HTTPS endpoint rejects local addresses, credentials and redirects to private hosts",async()=>{
 const dnsMock=dataUrl('export const assertPublicProviderDns=async()=>{};');
 const fetchUrl=compile(read("lib/wordpress-news-fetch.ts").replace('"./ai-provider-network"',JSON.stringify(dnsMock)).replace('"./wordpress-news"',JSON.stringify(wpUrl)));
 const network=await import(fetchUrl);
 for(const url of ["http://example.com","https://localhost","https://127.0.0.1","https://192.168.1.1","https://user:pass@example.com","https://example.com:444","https://test.internal"])assert.throws(()=>network.normalizeWordPressBase(url));
 const oldFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(null,{status:302,headers:{location:"https://127.0.0.1/private"}});};
 try{await assert.rejects(network.fetchPublicWordPressPosts("https://wp.example.com",{limit:1}));assert.equal(calls,1);}
 finally{globalThis.fetch=oldFetch;}
});
