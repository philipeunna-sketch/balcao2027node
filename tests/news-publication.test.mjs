import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const src=readFileSync(new URL("../lib/news-publication.ts",import.meta.url),"utf8").replace('from "parse5"',`from ${JSON.stringify(import.meta.resolve("parse5"))}`).replace('import {SITE_URL} from "./site-url";','const SITE_URL="https://jornalbalcao.com.br";');
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {plainNewsText,sanitizeNewsArticleHtml,newsPublication,newsSitemapXml,newsRssXml}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const base={id:1,slug:"tarifas",title:"Tarifas &amp; ônibus",subtitle:"Mudança anunciada&amp;hellip;",excerpt:"",content:'<h1>Tarifas</h1><p>Texto <b>principal</b></p>',image:"/api/media/cover.jpg",imageAlt:"Ônibus",date:"2026-12-29T18:00:00",modified:"2026-12-30T07:00:00Z",author:"Maria da Silva",sourceLink:"https://balcaonews.com.br/tarifas",link:"/noticias/tarifas"};
test("decodes imported entities, preserves article headline and original publication date, and creates absolute sharing URLs",()=>{
 const p=newsPublication(base);
 assert.equal(p.headline,"Tarifas & ônibus");assert.equal(p.subtitle,"Mudança anunciada…");
 assert.equal(p.canonical,"https://jornalbalcao.com.br/noticias/tarifas");
 assert.equal(p.image,"https://jornalbalcao.com.br/api/media/cover.jpg");
 assert.equal(p.datePublished,"2026-12-29T21:00:00.000Z");
 assert.equal(p.schema.author.name,"Maria da Silva");assert.equal(p.schema["@type"],"NewsArticle");
 assert.match(p.content,/<h2>Tarifas<\/h2>/);assert.doesNotMatch(p.content,/<h1>/);
});
test("cleans HTML and unsafe URLs, keeps editorial markup",()=>{
 const html=sanitizeNewsArticleHtml('<p onclick="alert(1)">Olá <strong>mundo</strong><script>alert(2)</script><a href="javascript:alert(1)">clique</a><img src="/api/media/foto.jpg" onerror="alert(3)"><svg><script>alert(4)</script></svg></p>');
 assert.match(html,/<strong>mundo<\/strong>/);assert.match(html,/src="\/api\/media\/foto.jpg"/);
 assert.doesNotMatch(html,/script|alert\(|onclick|onerror|javascript:|svg/);
 assert.equal(plainNewsText("Texto &amp;nbsp; &amp;hellip;"),"Texto …");
});
test("news sitemap only includes two-day published articles, unique, with unchanged dates and escaping",()=>{
 const xml=newsSitemapXml([base,base,{...base,slug:"old",date:"2026-12-21T00:00:00Z"},{...base,slug:"future",date:"2027-01-02T00:00:00Z"}],Date.parse("2026-12-30T09:00:00Z"));
 assert.equal((xml.match(/<news:news>/g)||[]).length,1);assert.match(xml,/Tarifas &amp; ônibus/);assert.match(xml,/2026-12-29T21:00:00.000Z/);assert.doesNotMatch(xml,/noticias\/(?:old|future)/);
 const rss=newsRssXml([base]);assert.match(rss,/<media:content medium="image" url="https:\/\/jornalbalcao.com.br\/api\/media\/cover.jpg"/);
});
test("article detail includes image before title, correct sharing metadata, banner placements and mobile typography",()=>{
 const page=readFileSync(new URL("../app/noticias/[slug]/page.tsx",import.meta.url),"utf8");
 assert.ok(page.indexOf('placement="NOTICIA_TOPO_DESKTOP"')<page.indexOf('className="news-editorial-cover"'));
 assert.ok(page.indexOf('className="news-editorial-cover"')<page.indexOf('<h1>'));
 assert.ok(page.indexOf('placement="NOTICIA_COMENTARIOS_DESKTOP"')<page.indexOf('<NewsCommentForm'));
 assert.match(page,/openGraph:\{type:"article"/);assert.match(page,/max-image-preview":"large"/);
 const robots=readFileSync(new URL("../app/robots.txt/route.ts",import.meta.url),"utf8");assert.match(robots,/news-sitemap.xml/);
});
