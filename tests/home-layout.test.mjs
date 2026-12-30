import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import postcss from "postcss";

const css=postcss.parse(readFileSync(new URL("../app/premium.css",import.meta.url),"utf8"));
function lastRule(selector,query){
  const matches=[];
  css.walkRules(rule=>{
    if(!rule.selectors.includes(selector))return;
    if(query&&rule.parent?.type==="atrule"&&rule.parent.params===query)matches.push(rule);
    else if(!query&&rule.parent?.type==="root")matches.push(rule);
  });
  return matches.length?{nodes:matches.flatMap(rule=>rule.nodes)}:undefined;
}
const declarations=rule=>Object.fromEntries(rule.nodes.filter(node=>node.type==="decl").map(node=>[node.prop,node.value]));

test("government banner contains vendor stacking and desktop menu has a continuous hover path",()=>{
  const banner=declarations(lastRule(".fixed-top-banner"));
  assert.equal(banner.position,"relative");
  assert.equal(banner.isolation,"isolate");
  assert.equal(banner["z-index"],"0");
  assert.ok(Number(declarations(lastRule(".bx-header"))["z-index"])>Number(banner["z-index"]));
  for (const menu of [".bx-header .bx-mega",".bx-header .bx-cat-sub"]) {
    const rule=lastRule(menu,"(min-width:901px)");
    assert.equal(declarations(rule).top,"100%");
  }
  const source=readFileSync(new URL("../app/fixed-top-banner.tsx",import.meta.url),"utf8");
  assert.match(source,/className="fixed-top-banner managed-top-banner"/);
  assert.match(source,/placement=\{locations.desktop\} mobilePlacement=\{locations.mobile\}/);
  assert.doesNotMatch(source,/campaignActive|balcao-top-v2\.js/);
  const header=readFileSync(new URL("../app/shared.tsx",import.meta.url),"utf8");
  assert.match(header,/className="bx-mega"/);
  assert.match(header,/onMouseEnter=\{\(\) => setAllOpen\(true\)\}/);
  assert.match(header,/onMouseLeave=\{\(\) => setAllOpen\(false\)\}/);
});

test("compact home cards have no outline and red featured badge with white text",()=>{
  const rule=lastRule(".market-home .home-desktop.home-rails .bx-card--home-compact");
  assert.equal(declarations(rule).border,"0");
  const badge=declarations(lastRule(".market-home .home-rails .bx-card--home-compact .bx-badge--featured"));
  assert.equal(badge.color,"#fff");assert.equal(badge.background,"var(--bx-brand)");
  assert.equal(declarations(lastRule(":root"))["--bx-brand"],"#d71920");
  const source=readFileSync(new URL("../app/home-client.tsx",import.meta.url),"utf8");
  assert.match(source,/className="home-desktop home-rails"/);
  assert.match(source,/title="Anúncios de Imóveis"/);
  assert.match(source,/title="Anúncios de Veículos"/);
  assert.match(source,/className="home-video-wrapper"/);
});

test("Instagram is followed by the middle banner, category icon strip is hidden",()=>{
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
  assert.match(page,/<FixedTopBanner \/>[\s\S]*<HomeDeals \/>\s*<Instagram \/>\s*<HomeClient \/>/);
  assert.doesNotMatch(page,/<CategoryTiles/);
  const client=readFileSync(new URL("../app/home-client.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(client,/<CategoryTiles|home-categories-between/);
  assert.match(client,/<ListingRail title="Anúncios de Imóveis"[^>]*compact[^>]*\/>\s*<HomeClassifiedsBanner mobileLayout=\{false\}\/>\s*<ListingRail title="Anúncios de Veículos"[^>]*compact/);
  const compact=declarations(lastRule(".market-home .home-second-banner:not([data-empty=true])"));
  assert.equal(compact["min-height"],"0");
  assert.equal(compact["margin-block"],"0");
  assert.equal(declarations(lastRule(".market-home .home-banner-observer"))["margin-block"],"-12px");
  assert.equal(declarations(lastRule(".market-home .home-banner-observer:has(.home-second-banner:not([data-empty=true]))"))["margin-block"],"6px");
  assert.equal(declarations(lastRule(".market-home .fixed-top-banner"))["min-height"],"282px");
});

test("offer countdown uses individual highlight deadline and filters/refills on expiry",()=>{
  const source=readFileSync(new URL("../app/home-deals.tsx",import.meta.url),"utf8");
  assert.match(source,/highlightUntil:string/);
  assert.match(source,/<OfferCountdown deadline=\{offer.highlightUntil\} now=\{now\}/);
  assert.match(source,/const eligible=homeDealEligible/);
  const eligibility=readFileSync(new URL("../lib/home-deals-carousel.ts",import.meta.url),"utf8");
  assert.match(eligibility,/countdownEnabled===false/);
  assert.match(eligibility,/deadline>at/);
  assert.match(source,/visibleOffers=data\?\.offers.filter\(offer=>eligible\(offer,now\)\).slice\(0,HOME_DEALS_LIMIT\)/);
  assert.match(source,/setRefreshDeadline\(new Date\(next\).toISOString\(\)\)/);
  assert.doesNotMatch(source,/showcaseEndsAt|A contagem regressiva é da vitrine diária/);
  assert.match(source,/Links de afiliados podem gerar comissão/);
});

test("Instagram keeps five real posts (four at reduced width) and fills the preview without side bands",()=>{
  const source=readFileSync(new URL("../app/home-instagram.tsx",import.meta.url),"utf8");
  assert.match(source,/useInstagramFeed\(near,true\)/);
  const hook=readFileSync(new URL("../app/use-instagram-feed.ts",import.meta.url),"utf8");assert.match(hook,/shuffleHome\(localInstagramPosts\)/);assert.match(hook,/posts.slice\(0,5\)/);assert.match(hook,/\/api\/instagram-feed/);
  assert.match(source,/visiblePosts.map/);
  assert.match(source,/width=\{576\} height=\{1024\}/);
  const image=declarations(lastRule(".market-home .home-instagram .bx-offers img"));
  assert.equal(image["object-fit"],"contain");
  assert.equal(image["object-position"],"center");
  assert.equal(image["aspect-ratio"],"4/3");
  const preview=declarations(lastRule(".market-home .home-instagram .home-instagram-preview"));
  const inner=declarations(lastRule(".market-home .home-instagram .home-instagram-preview img"));
  assert.equal(preview["aspect-ratio"],"4/3");assert.equal(inner.width,"100%");assert.equal(inner["object-position"],"center 20%");assert.equal(inner["object-fit"],"cover");
  assert.doesNotMatch(source,/--ig-preview/);
  assert.match(source,/<div className="home-follow-title"><a className="home-instagram-icon"/);
  assert.match(source,/<div className="home-follow-copy"><strong>Balcão Ofertas<\/strong><span>@balcao.ofertas<\/span>/);
  assert.equal(declarations(lastRule(".market-home .home-instagram .home-follow"))["grid-column"],"auto");
});


test("Achadinhos uses one headline, no partner strip or per-card demo badges and presents a navigable carousel",()=>{
 const source=readFileSync(new URL("../app/home-deals.tsx",import.meta.url),"utf8");
 assert.match(source,/<h2 id="home-deals-title">Achadinhos Balcão<\/h2>/);
 assert.doesNotMatch(source,/Cupons de suas lojas favoritas|home-deals-brand-strip|Seleção de|className="home-deals-demo"/);
 assert.match(source,/home-deals-sample-note">Demonstração/);
 assert.doesNotMatch(source,/Esta vitrine contém itens de teste/);
 assert.match(source,/aria-label="Próximas ofertas"/);
 assert.match(source,/aria-label="Ofertas anteriores"/);
 const rail=declarations(lastRule(".market-home .home-deals-grid"));
 assert.equal(rail["grid-auto-flow"],"column");
 assert.equal(rail["scroll-snap-type"],"x mandatory");
 assert.match(rail["grid-auto-columns"],/6/);
});

test("Balcão News loads twelve latest stories in six columns, and home cards use flat edges",()=>{
 const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
 const shared=readFileSync(new URL("../app/shared.tsx",import.meta.url),"utf8");
 assert.ok(page.includes('<LatestNews title="Balcão News" deferUntilNear limit={12} />'));
 assert.match(shared,/fetch\(`\/api\/news\?limit=\$\{limit\}`/);
 assert.match(shared,/posts.slice\(0, limit\).map/);
 const news=declarations(lastRule(".market-home .latest-news .news-grid"));
 assert.match(news["grid-template-columns"],/repeat\(6,/);
 for(const selector of [".market-home .home-deals-card",".market-home .bx-video-card",".market-home .home-instagram-post",".market-home .latest-news .news-grid > a"]){
  const rules=declarations(lastRule(selector));assert.equal(rules.border,"0",selector);assert.equal(rules["border-radius"],"0",selector);
 }
});
