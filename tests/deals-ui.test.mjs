import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const modUrl=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const reactRuntime=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const react=new URL("../node_modules/react/index.js",import.meta.url).href;
const icons=modUrl("export const ExternalLink=()=>null,ChevronRight=()=>null,ChevronLeft=()=>null,Tag=()=>null,ShoppingBag=()=>null,Star=()=>null;");
const img=modUrl("export default function DealImage(){return null;}");
const shared=modUrl("export const PortalHeader=()=>null,PortalFooter=()=>null;");
const access=modUrl("export function recordDealAccess(){}");
const filter=modUrl("export default function CatalogFilters(){return null;}");
const detail=modUrl('export const DealGallery=()=>null,DealDetailView=()=>null,DealBuyButton=()=>null;');
const reviews=modUrl(`import React from ${JSON.stringify(react)};export default function ReviewsSection({kind,targetId}){return React.createElement("section",{"data-review-kind":kind,"data-review-target":targetId},"Avaliações e depoimentos")}`);
const nav=modUrl('export function notFound(){throw Error("not-found")} export function redirect(href){throw Error("redirect:"+href)}');
const db=modUrl("export async function listPublicDeals(args){globalThis.__dealUi.args=args;return {deals:globalThis.__dealUi.list,total:globalThis.__dealUi.total??globalThis.__dealUi.list.length,page:args.page,limit:args.limit,totalPages:globalThis.__dealUi.totalPages??1};} export async function listDealCategories(){return [{id:'cat-1',name:'Eletrônicos',slug:'eletronicos'}];} export async function listDealBySlug(slug){return globalThis.__dealUi.detail??null;} ");
const publisher=modUrl("export async function readAchadinhosPublisher(){return {name:'Achadinhos Balcão',slug:'achadinhos-balcao-2'};} ");
const site=modUrl('export const SITE_URL="https://jornalbalcao.com.br";');
const dealLib=new URL("../lib/deals.ts",import.meta.url).href;
const instagramPosts=new URL("../lib/balcao-ofertas-posts.ts",import.meta.url).href;
function compile(file,imports){
 let source=readFileSync(new URL(file,import.meta.url),"utf8").replace(/import "[^"]*\.css";/g,"");
 for(const [path,url] of Object.entries(imports))source=source.replace('from "'+path+'"','from '+JSON.stringify(url));
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(reactRuntime));
 return modUrl(js);
}
const displayUrl=compile("../app/achadinhos/deal-display.ts",{"../../lib/deals":dealLib});
const countdownUrl=compile("../app/achadinhos/deal-countdown.tsx",{"react":react});
const queryUrl=compile("../app/promocoes/catalog-query.ts",{"../../lib/deals":dealLib});
const cardUrl=compile("../app/achadinhos/deal-offer.tsx",{"lucide-react":icons,"../../lib/deals":dealLib,"./deal-image":img,"./deal-display":displayUrl,"../deal-access-client":access,"./deal-countdown":countdownUrl});
const hookUrl=compile("../app/use-instagram-feed.ts",{"react":react,"../lib/balcao-ofertas-posts":instagramPosts,"../lib/home-random":new URL("../lib/home-random.ts",import.meta.url).href});
const instagramStripUrl=compile("../app/promocoes/instagram-strip.tsx",{"../../lib/balcao-ofertas-posts":instagramPosts,"../use-instagram-feed":hookUrl,"../use-near-viewport":modUrl("export const useNearViewport=()=>({ref:{current:null},near:false})")});
const storeCatalog=modUrl("export async function listStorePromoCatalog(){return globalThis.__dealUi.storeOffers||{items:[],total:0,totalPages:1,page:1}} export async function listStorePromoCategories(){return ['Veículos']}");
const storeCard=modUrl("export default function StorePromotionCard(){return null}");
const pageUrl=compile("../app/promocoes/page.tsx",{"lucide-react":icons,"../../lib/deals":dealLib,"../../db/deals":db,"../../db/achadinhos-profile":publisher,"../../lib/site-url":site,"../shared":shared,"../achadinhos/deal-offer":cardUrl,"./catalog-filters":filter,"./catalog-query":queryUrl,"./instagram-strip":instagramStripUrl,"../../db/store-promo-catalog":storeCatalog,"./store-promotions":storeCard});
const productUrl=compile("../app/promocoes/[slug]/page.tsx",{"lucide-react":icons,"../../../lib/deals":dealLib,"../../../db/deals":db,"../../../lib/site-url":site,"../../shared":shared,"../../achadinhos/deal-display":displayUrl,"./deal-detail-client":detail,"next/navigation":nav,"react":react,"../../achadinhos/deal-countdown":countdownUrl,"../../reviews-section":reviews});
const reviewPageUrl=compile("../app/promocoes/[slug]/avaliacoes/page.tsx",{"../../../../db/deals":db,"../../../../lib/deals":dealLib,"../../../shared":shared,"../../../achadinhos/deal-display":displayUrl,"../../../achadinhos/deal-image":img,"../../../reviews-section":reviews,"../deal-detail-client":detail,"next/navigation":nav});
const current=new Date().toISOString();
const example={id:"one",slug:"produto-interessante",title:"Produto interessante",merchant:"Amazon",sourceUrl:"https://amazon.com.br/produto",affiliateUrl:"https://amazon.com.br/produto?tag=affiliate",imageUrl:"https://example.com/foto.jpg",priceCents:1299,priceNote:"Preço observado",source:"Manual",foundAt:current,createdAt:current,updatedAt:current,publishedAt:current,status:"approved",publishMode:"direct",images:[],categoryId:"cat-1"};

test("direct external opens affiliate in a new tab, internal listing opens locally, product opens dedicated page",async()=>{
 const {default:Card}=await import(cardUrl);
 let html=renderToStaticMarkup(createElement(Card,{deal:example}));
 assert.match(html,/href="https:\/\/amazon\.com\.br\/produto\?tag=affiliate"/);
 assert.match(html,/target="_blank"/);
 assert.match(html,/rel="noopener noreferrer sponsored"/);
 assert.match(html,/Ver promoção/);
 assert.doesNotMatch(html,/achadinhos-review-link|Avaliações e depoimentos/);
 assert.match(html,/class="achadinhos-price"/);
 html=renderToStaticMarkup(createElement(Card,{deal:{...example,merchant:"Jornal Balcão",sourceUrl:"https://jornalbalcao.com.br/anuncio/telefone",affiliateUrl:example.affiliateUrl}}));
 assert.match(html,/href="\/anuncio\/telefone"/);
 assert.match(html,/Ver promoção/);
 assert.doesNotMatch(html,/target="_blank"|sponsored|tag=affiliate/);
 html=renderToStaticMarkup(createElement(Card,{deal:{...example,publishMode:"product"}}));
 assert.match(html,/href="\/promocoes\/produto-interessante"/);
 assert.match(html,/Ver promoção/);
 assert.doesNotMatch(html,/#avaliacoes|achadinhos-review-link/);
 assert.doesNotMatch(html,/target="_blank"|rel=".*sponsored/);
});

test("demo and stale offer do not display price or price note as a live quote",async()=>{
 const {default:Card}=await import(cardUrl);
 const demo=renderToStaticMarkup(createElement(Card,{deal:{...example,isDemo:1}}));
 assert.match(demo,/Exemplo demonstrativo/);
 assert.match(demo,/R\$ —/);assert.match(demo,/Preço não informado/);assert.doesNotMatch(demo,/Preço observado|12,99/);
 const stale=renderToStaticMarkup(createElement(Card,{deal:{...example,slug:"oferta-one",foundAt:new Date(Date.now()-25*60*60*1000).toISOString()}}));
 assert.match(stale,/Consulte o preço atualizado/);
 assert.match(stale,/R\$ —/);assert.match(stale,/Preço não informado/);assert.doesNotMatch(stale,/Preço observado|12,99/);
 const recentCatalog=renderToStaticMarkup(createElement(Card,{deal:{...example,foundAt:"2020-01-01T00:00:00Z"}}));
 assert.match(recentCatalog,/Preço cadastrado/);assert.match(recentCatalog,/class="achadinhos-price"/);
});

test("catalog requests selected partner, search/category/sort/pagination, empty state and official profile",async()=>{
 const {default:Page,generateMetadata}=await import(pageUrl);
 globalThis.__dealUi={list:[example],total:42,totalPages:2};
 try{
  let html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({loja:"amazon",q:"telefone",categoria:"eletronicos",ordem:"popular",page:"2"})}));
  assert.deepEqual(globalThis.__dealUi.args,{q:"telefone",category:"eletronicos",sort:"popular",placement:"catalog",page:2,limit:24,partnerKey:"amazon"});
  assert.match(html,/href="\/promocoes\?categoria=eletronicos&amp;q=telefone&amp;ordem=popular&amp;loja=amazon"/);
  assert.match(html,/href="\/anunciante\/achadinhos-balcao-2"/);
  assert.match(html,/Ofertas de Amazon/);
  assert.match(html,/42 ofertas/);
  assert.doesNotMatch(html,/Ofertas das lojas virtuais/);
  assert.doesNotMatch(html,/Boas descobertas para o seu dia a dia|achadinhos-kicker/);
  const expected=["DgfUBzfPWFO","DgaMtt5PIB4","DgX0e6EBOml","DgS9I5EvQGv","DgP8ZWeBwC8"];
  assert.deepEqual([...html.matchAll(/class="achadinhos-instagram-card" href="https:\/\/www\.instagram\.com\/p\/([^/]+)\/"/g)].map(match=>match[1]),expected);
  for(const id of expected){assert.ok(html.includes("/balcao-ofertas/"+id+".webp"));assert.ok(readFileSync(new URL("../public/balcao-ofertas/"+id+".webp",import.meta.url)).length>0);}
  assert.ok(html.indexOf("achadinhos-instagram-strip")<html.indexOf("achadinhos-partners"));
  assert.doesNotMatch(html,/achadinhos-review-link/);
  assert.match(html,/aria-label="Páginas de promoções"/);
  globalThis.__dealUi.storeOffers={items:[{id:"s"}],total:1,totalPages:1,page:1};
  html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));assert.match(html,/Ofertas das lojas virtuais/);
  globalThis.__dealUi.list=[];globalThis.__dealUi.total=0;globalThis.__dealUi.totalPages=1;
  html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({loja:"shopee"})}));
  assert.match(html,/Nenhuma oferta de Shopee no momento/);
  assert.match(html,/Ver todas as ofertas/);
  await Page({searchParams:Promise.resolve({loja:"desconhecida"})});
  assert.equal(globalThis.__dealUi.args.partnerKey,undefined);
  assert.equal((await generateMetadata({searchParams:Promise.resolve({q:"telefone"})})).robots.index,false);
 }finally{delete globalThis.__dealUi;}
});

test("dedicated detail includes canonical and explicit approved non-demo product price schema",async()=>{
 const {default:Page,generateMetadata}=await import(productUrl);
 globalThis.__dealUi={detail:{...example,publishMode:"product",description:"Resumo curto",productDescription:"Produto com detalhes reais",images:["https://example.com/extra.jpg"]}};
 const props={params:Promise.resolve({slug:example.slug})};
 try{
  const meta=await generateMetadata(props);
  assert.match(meta.alternates.canonical,/\/promocoes\/produto-interessante$/);
  assert.equal(meta.robots.index,true);
  let html=renderToStaticMarkup(await Page(props));
  assert.match(html,/Resumo curto/);assert.match(html,/Produto com detalhes reais/);
  assert.match(html,/"@type":"Product"/);assert.match(html,/"price":"12\.99"/);
  assert.doesNotMatch(html,/AggregateRating|"review":|availability|priceValidUntil/);
  assert.match(html,/data-review-kind="deal"/);assert.match(html,/data-review-target="one"/);
  globalThis.__dealUi.detail={...globalThis.__dealUi.detail,isDemo:1};
  html=renderToStaticMarkup(await Page(props));assert.doesNotMatch(html,/"@type":"Product"|Preço consultado recentemente/);assert.match(html,/Exemplo demonstrativo/);
  assert.equal((await generateMetadata(props)).robots.index,false);
  globalThis.__dealUi.detail={...globalThis.__dealUi.detail,isDemo:0,foundAt:"2020-01-01T00:00:00Z"};
  html=renderToStaticMarkup(await Page(props));assert.match(html,/"@type":"Product"/);assert.match(html,/Preço cadastrado/);
  globalThis.__dealUi.detail={...globalThis.__dealUi.detail,priceCents:null};
  html=renderToStaticMarkup(await Page(props));assert.match(html,/"@type":"Product"/);assert.doesNotMatch(html,/"@type":"Offer"/);
  globalThis.__dealUi.detail={...example};
  assert.equal((await generateMetadata(props)).robots.index,false);
  await assert.rejects(()=>Page(props),/redirect:https:\/\/amazon\.com\.br/);
 }finally{delete globalThis.__dealUi;}
});

test("countdown uses deterministic SSR deadline, excludes demos/disabled, and shows real durations",async()=>{
 const {default:Timer,formatEditorialTime}=await import(countdownUrl);
 const until="2027-01-01T04:00:00.000Z";
 assert.match(renderToStaticMarkup(createElement(Timer,{until})),/Destaque até/);
 assert.match(renderToStaticMarkup(createElement(Timer,{until})),/não indica a validade do preço/);
 assert.equal(renderToStaticMarkup(createElement(Timer,{until,enabled:false})),"");
 assert.equal(renderToStaticMarkup(createElement(Timer,{until,demo:true})),"");
 assert.equal(renderToStaticMarkup(createElement(Timer,{until:"invalid"})),"");
 assert.equal(formatEditorialTime(3600999),"01:00:01");
 assert.equal(formatEditorialTime(25*3600*1000),"1d 01:00:00");
 assert.equal(formatEditorialTime(-1000),"00:00:00");
});


test("direct-link offer has a separate noindex review page; demo cannot receive reviews",async()=>{
 const {default:Page,metadata}=await import(reviewPageUrl);
 const props={params:Promise.resolve({slug:example.slug})};
 assert.equal(metadata.robots.index,false);
 globalThis.__dealUi={detail:example};
 try{
  const html=renderToStaticMarkup(await Page(props));
  assert.match(html,/data-review-target="one"/);
  globalThis.__dealUi.detail={...example,isDemo:true};
  const demo=renderToStaticMarkup(await Page(props));assert.match(demo,/não recebe avaliações/);assert.doesNotMatch(demo,/data-review-target/);
  globalThis.__dealUi.detail={...example,publishMode:"product"};
  await assert.rejects(()=>Page(props),/redirect:\/promocoes\/produto-interessante#avaliacoes/);
 }finally{delete globalThis.__dealUi;}
});

test("official Instagram response orders only genuine safe newest posts and preserves intentional emptiness",async()=>{
 const {normalizeInstagramFeedResponse,localInstagramPosts}=await import(hookUrl);
 assert.equal(localInstagramPosts.length,5);
 const row=(id,timestamp,imageUrl="https://scontent.cdninstagram.com/cover.jpg",permalink="https://www.instagram.com/p/ABC123/")=>({id,title:"Publicação "+id,imageUrl,permalink,timestamp});
 const incoming=[row("older","2026-12-01T12:00:00Z"),row("new","2026-12-30T12:00:00Z"),row("bad-host","2026-12-31T12:00:00Z","https://evil.invalid/cover.jpg"),row("bad-link","2026-12-31T12:00:00Z","https://scontent.cdninstagram.com/cover.jpg","https://evil.invalid/"),row("new","2026-12-30T12:00:00Z")];
 const official=normalizeInstagramFeedResponse({source:"official",posts:incoming,stale:false,updatedAt:"2026-12-30"});
 assert.deepEqual(official.posts.map(p=>p.id),["new","older"]);
 assert.deepEqual(normalizeInstagramFeedResponse({source:"official",posts:[]}).posts,[]);
 assert.equal(normalizeInstagramFeedResponse({source:"fallback",posts:[]}).source,"fallback");
 assert.equal(normalizeInstagramFeedResponse({posts:[]}),null);
});
