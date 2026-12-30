import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {normalizeDealInput, canPublishDeal, dealSourceKey, internalListingPath,dealPartnerKey,partnerStores,dealDestination,homeShowcaseDeadline,highlightDeadlines,dealSlug,dealExternalDestination} from "../lib/deals.ts";
const data=JSON.parse(readFileSync(new URL("../db/data/achadinhos-seed.json",import.meta.url),"utf8"));
const sqlText=readFileSync(new URL("../drizzle/0037_smiling_black_crow.sql",import.meta.url),"utf8")+"\n"+readFileSync(new URL("../drizzle/0039_achadinhos_publisher.sql",import.meta.url),"utf8")+"\n"+readFileSync(new URL("../drizzle/0040_deal_highlight_deadlines.sql",import.meta.url),"utf8");
import {shuffleHome} from "../lib/home-random.ts";
import {listingSearchTerms,normalizeListingSearch} from "../lib/public-listing-search.ts";
test("30 researched offers contain distinct direct product and image links and no invented affiliate codes",()=>{
  assert.equal(data.length,30);
  assert.equal(new Set(data.map(x=>dealSourceKey(x.sourceUrl))).size,30);
  assert.equal(new Set(data.map(x=>x.merchant)).size,2);
  for(const x of data){const d=normalizeDealInput(x,"Pesquisa inicial");assert.ok(canPublishDeal(d));assert.ok(d.priceCents>0);assert.equal(d.affiliateUrl,"");}
});
test("unsafe URLs, invalid prices and missing publication photo are rejected",()=>{
  const d={title:"Produto",merchant:"Loja",sourceUrl:"https://store.example.com/item?a=1",priceCents:100};
  for(const url of ["javascript:alert(1)","http://example.com/p","https://localhost/p","https://127.0.0.1/p","https://x:y@example.com/p"]){assert.throws(()=>normalizeDealInput({...d,sourceUrl:url}));}
  assert.throws(()=>normalizeDealInput({...d,priceCents:-1}));
  assert.equal(canPublishDeal(normalizeDealInput(d)),false);
  assert.equal(normalizeDealInput({...d,affiliateUrl:"https://store.example.com/ref?tag=abc"}).affiliateUrl,"https://store.example.com/ref?tag=abc");
});
test("initial import, deduplication, approval, direct affiliate, 20 item limit and withdrawal using isolated SQLite",async t=>{
  const sql=new DatabaseSync(":memory:");
  sql.exec(sqlText.replaceAll("--> statement-breakpoint",""));
  const db={prepare(query){let args=[];return{bind(...v){args=v;return this},first(){return sql.prepare(query).get(...args)},all(){return{results:sql.prepare(query).all(...args)}},run(){return{meta:{changes:Number(sql.prepare(query).run(...args).changes)}}},query}},async batch(statements){return statements.map(s=>/^SELECT/i.test(s.query)?s.all():s.run())}};
  globalThis.__deals_test={DB:db,data,normalizeDealInput,canPublishDeal,dealSourceKey,internalListingPath,dealPartnerKey,partnerStores,shuffleHome,highlightDeadlines,dealSlug,listingSearchTerms,normalizeListingSearch,reviewedDemos:[]};
  t.after(()=>{delete globalThis.__deals_test;sql.close()});
  let source=readFileSync(new URL("../db/deals.ts",import.meta.url),"utf8")
    .replaceAll('await import("cloudflare:workers")','({env:globalThis.__deals_test})')
    .replace(/import \{ canPublishDeal[^;]+;/,'const {canPublishDeal,dealSourceKey,normalizeDealInput,internalListingPath,dealPartnerKey,partnerStores,highlightDeadlines,dealSlug}=globalThis.__deals_test;')
    .replace('import initialDeals from "./data/achadinhos-seed.json";','const initialDeals=globalThis.__deals_test.data;')
    .replace('import { readPortalSettings } from "./settings";','async function readPortalSettings(){return {categories:[{name:"Veículos"}]}}')
    .replace('import {listingSearchTerms,normalizeListingSearch} from "../lib/public-listing-search";','const {listingSearchTerms,normalizeListingSearch}=globalThis.__deals_test;')
    .replace('import {storeCurrentSql} from "./stores";','const storeCurrentSql=(prefix="")=>prefix+"active=1 AND "+prefix+"is_demo=0 AND "+prefix+"access_enabled=1";')
    .replace('import reviewedDemos from "./achadinhos-review-data.json";','const reviewedDemos=globalThis.__deals_test.reviewedDemos;')
    .replace('import {ensureAchadinhosProfile} from "./achadinhos-profile";','async function ensureAchadinhosProfile(){return {id:42,name:"Achadinhos Balcão",slug:"achadinhos-balcao"}}')
    .replace('import {shuffleHome} from "../lib/home-random";','const {shuffleHome}=globalThis.__deals_test;');
  const mod=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
  assert.equal(await mod.importInitialDeals(),30);
  assert.equal(await mod.importInitialDeals(),0);
  const all=await mod.listDeals();assert.equal(all.length,30);assert.ok(all.every(x=>x.status==="pending"&&x.userId===42));assert.equal((await mod.listDeals(true)).length,0);
  const setup=await mod.bootstrapAchadinhos();assert.equal(setup.total,12);assert.equal(setup.demonstrations,12);assert.equal((await mod.listDealsForAdvertiser(42)).length,12);const highlights=await mod.listHomeDeals();assert.equal(highlights.length,12);assert.equal(new Set(highlights.map(d=>d.highlightUntil)).size,12);assert.equal((await mod.bootstrapAchadinhos()).demonstrations,0);
  const bad=sql.prepare("SELECT id,image_url AS img FROM portal_deals WHERE is_demo=1 LIMIT 1").get(),good=sql.prepare("SELECT id,image_url AS img FROM portal_deals WHERE status='pending' LIMIT 1").get();
  globalThis.__deals_test.reviewedDemos.push({badId:bad.id,badImage:bad.img,goodId:good.id,goodImage:good.img});
  await mod.repairAchadinhosShowcase();assert.equal(sql.prepare("SELECT status FROM portal_deals WHERE id=?").get(bad.id).status,"pending");
  assert.equal(sql.prepare("SELECT is_demo FROM portal_deals WHERE id=?").get(good.id).is_demo,1);
  assert.equal((await mod.listHomeDeals()).length,12);await mod.repairAchadinhosShowcase();assert.equal((await mod.listHomeDeals()).length,12);
  await mod.setDealStatus(all.map(x=>x.id),"approved");
  assert.equal((await mod.listDeals(true)).length,20);
  const d=all[0];await mod.updateDeal(d.id,{...d,affiliateUrl:"https://example.com/affiliate?tag=reviewed"});
  let updated=(await mod.listDeals()).find(x=>x.id===d.id);assert.equal(updated.status,"pending");assert.equal(updated.affiliateUrl,"https://example.com/affiliate?tag=reviewed");
  await mod.setDealStatus([d.id],"approved");
  assert.equal((await mod.listDeals()).find(x=>x.id===d.id).status,"approved");
  sql.prepare("UPDATE portal_deals SET highlight_until=? WHERE id=?").run("2000-01-01T00:00:00.000Z",d.id);assert.ok(!(await mod.listHomeDeals()).some(x=>x.id===d.id));
  await mod.setDealStatus([d.id],"rejected");assert.equal((await mod.listDeals(true)).some(x=>x.id===d.id),false);
  assert.equal(await mod.importInitialDeals(),0);
  await mod.saveDealCategory("Eletrônicos");
  const category=(await mod.listDealCategories())[0];assert.equal(category.slug,"eletronicos");
  await mod.createDeal({title:"Celular novo",merchant:"Loja",sourceUrl:"https://example.com/celular-novo",affiliateUrl:"https://example.com/ref",imageUrl:"/api/media/photo.jpg",images:["/api/media/photo.jpg","/api/media/photo2.jpg"],description:"Resumo",productDescription:"<b>Detalhes do produto</b>",categoryId:category.id,portalCategories:["Veículos"],showHome:true,showCategory:true,showDetail:true,countdownEnabled:false,publishMode:"product"});
  const product=(await mod.listDeals()).find(d=>d.title==="Celular novo");
  assert.match(product.slug,/^celular-novo-/);assert.equal(product.images.length,2);assert.equal(product.productDescription,"Detalhes do produto");assert.equal(product.countdownEnabled,false);
  assert.equal(dealDestination(product).href,"/promocoes/"+product.slug);assert.equal(dealExternalDestination(product).href,"https://example.com/ref");
  await mod.setDealStatus([product.id],"approved");
  assert.equal((await mod.listDealBySlug(product.slug)).status,"approved");
  assert.ok((await mod.listPublicDeals({placement:"home",limit:100})).deals.some(d=>d.id===product.id));
  assert.equal((await mod.listPublicDeals({placement:"category",portalCategory:"Veículos",affiliateOnly:true})).total,1);
  assert.equal((await mod.listPublicDeals({placement:"detail",portalCategory:"Imóveis"})).total,0);
  assert.equal((await mod.listPublicDeals({category:category.slug,q:"celular"})).total,1);
  assert.ok((await mod.listPublishedProductDeals()).some(d=>d.id===product.id));
  assert.ok((await mod.searchPublishedDealMatches("CELÚLAR novo")).some(d=>d.id===product.id));
  assert.ok((await mod.searchPublishedDealMatches("novo celular")).some(d=>d.id===product.id));
  assert.ok((await mod.searchPublishedDealMatches("celular")).every(d=>!d.isDemo&&d.status==="approved"));
  const event=crypto.randomUUID(),session=crypto.randomUUID(),click=crypto.randomUUID();
  await mod.recordDealAccess(product.id,event,session,"view");await mod.recordDealAccess(product.id,event,session,"view");await mod.recordDealAccess(product.id,click,session,"click");
  let current=await mod.listDealBySlug(product.slug);assert.equal(current.accessCount,2);assert.equal(current.sessions,1);assert.equal(current.pageviews,1);assert.equal(current.clicks,1);
  assert.equal(await mod.recordDealAccess(all.find(x=>x.id!==d.id).id,crypto.randomUUID(),session,"view"),false);
  await mod.deleteDealCategory(category.id);current=await mod.listDealBySlug(product.slug);assert.equal(current.categoryId,"");assert.equal(current.accessCount,2);
  await mod.deleteDeal(product.id);assert.equal(await mod.listDealBySlug(product.slug),null);assert.ok(!(await mod.listDeals()).some(d=>d.id===product.id));assert.ok(!(await mod.searchPublishedDealMatches("celular novo")).some(d=>d.id===product.id));assert.equal(await mod.recordDealAccess(product.id,crypto.randomUUID(),session,"click"),false);
});
test("production build serves public page and protects admin API",async ()=>{
  const {default:worker}=await import("../dist/server/index.js");
  const env={ASSETS:{fetch:async()=>new Response("Not found",{status:404})}};
  const ctx={waitUntil(){},passThroughOnException(){}};
  const response=await worker.fetch(new Request("http://localhost/achadinhos",{headers:{accept:"text/html"}}),env,ctx);
  assert.equal(response.status,200);const html=await response.text();assert.match(html,/Achadinhos Balcão/);assert.match(html,/href="\/promocoes"/);assert.match(html,/rel="canonical" href="https:\/\/jornalbalcao\.com\.br\/promocoes"/);
  const canonical=await worker.fetch(new Request("http://localhost/promocoes",{headers:{accept:"text/html"}}),env,ctx);assert.equal(canonical.status,200);assert.match(await canonical.text(),/Achadinhos Balcão/);
  const api=await worker.fetch(new Request("http://localhost/api/admin/deals"),env,ctx);assert.equal(api.status,401);
});

test("publisher links and genuine 24h daily showcase cycle",()=>{
 const local=normalizeDealInput({title:"Anúncio",merchant:"",sourceUrl:"/anuncio/apartamento-bh",imageUrl:"/api/media/photo.jpg",affiliateUrl:"https://example.org/ref",destinationType:"listing"});
 assert.equal(local.merchant,"Jornal Balcão");assert.equal(local.affiliateUrl,"");assert.equal(local.imageUrl,"https://jornalbalcao.com.br/api/media/photo.jpg");assert.equal(dealDestination(local).href,"/anuncio/apartamento-bh");assert.equal(dealDestination(local).external,false);
 const partner=normalizeDealInput({title:"Oferta",merchant:"AliExpress",sourceUrl:"https://aliexpress.com/item/xyz",affiliateUrl:"https://example.org/ref",imageUrl:"https://example.org/photo.jpg"});assert.equal(dealDestination(partner).href,"https://example.org/ref");assert.equal(dealPartnerKey(partner),"aliexpress");assert.equal(dealDestination(partner).affiliate,true);
 assert.throws(()=>normalizeDealInput({title:"Falso",merchant:"Loja",destinationType:"listing",sourceUrl:"https://notjornalbalcao.com.br/anuncio/foo"}),/link válido/);
 assert.equal(homeShowcaseDeadline(Date.parse("2026-12-30T08:00:00Z")),"2026-12-31T03:00:00.000Z");
 assert.equal(homeShowcaseDeadline(Date.parse("2026-12-30T20:00:00Z")),"2026-12-31T03:00:00.000Z");
});

test("approved highlights have distinct bounded actual deadlines",()=>{
 const now=Date.parse("2026-12-30T10:00:00Z"),deadlines=highlightDeadlines(12,now);
 assert.equal(new Set(deadlines).size,12);assert.ok(deadlines.every(d=>Date.parse(d)>now&&Date.parse(d)<=now+24*3600000));
 const row=normalizeDealInput({title:"Oferta",merchant:"Loja",sourceUrl:"https://example.org/product",highlightUntil:"2026-12-30T19:00:00-03:00"});
 assert.equal(row.highlightUntil,"2026-12-30T22:00:00.000Z");
 assert.throws(()=>normalizeDealInput({title:"Oferta",merchant:"Loja",sourceUrl:"https://example.org/product",highlightUntil:"bad"}),/data e hora/);
});
