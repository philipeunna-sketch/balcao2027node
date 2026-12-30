import test from "node:test";
import assert from "node:assert/strict";
import { imageVariant, responsiveImageSet } from "../lib/responsive-image.ts";
import { build } from "esbuild";

test("card image variants use bounded responsive widths and preserve a source query", () => {
  assert.equal(imageVariant("/api/media/cover.jpg?existing=1", "webp", 96), "/api/media/cover.jpg?existing=1&format=webp&w=160");
  assert.equal(imageVariant("/api/media/cover.jpg?format=avif&w=900", "webp", 320), "/api/media/cover.jpg?format=webp&w=320");
  const src = "https://example.com/large.jpg?x=1&y=2";
  const set = responsiveImageSet(src, "avif", [320,160,320,240,2000]);
  assert.deepEqual(set.split(", ").map(candidate => Number(candidate.split(" ").at(-1).slice(0,-1))), [160,240,320]);
  assert.ok(set.includes(encodeURIComponent(src)));
  assert.equal(responsiveImageSet("/category-icons/0.webp", "webp", [160,320]), undefined);
  assert.equal(new URL(imageVariant("https://images.unsplash.com/photo-x?w=2000&auto=format", "webp", 240)).searchParams.get("w"), "240");
});

test("home renders a bounded first catalog selection with stable IDs and category rails", async () => {
  const result = await build({entryPoints:["lib/home-presentation.ts"], bundle:true, write:false, platform:"node", format:"esm"});
  const {latestHomeListings, selectHomeCatalog,compactHomeCatalog} = await import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
  const rows = Array.from({length:60}, (_,i) => ({
    id:String(i), slug:"item-"+i, url:"/anuncio/item-"+i, title:"Anúncio "+i, category:i%2?"Veículos":"Imóveis",
    price:100, formattedPrice:"R$ 100,00", locationLabel:"Belo Horizonte", createdAt:new Date(1700000000000+i*10000).toISOString(),
    images:["/api/media/"+i+".jpg"], coverImage:"/api/media/"+i+".jpg", status:"active", attributes:{}, seller:{},
  }));
  rows.push({...rows[0]}, {...rows[1], id:"no-photo",images:[],coverImage:null});
  const initial = selectHomeCatalog(rows);
  assert.equal(initial.total,60);
  assert.equal(initial.mobile.length,20);
  assert.equal(new Set(initial.mobile.map(x=>x.id)).size,20);
  assert.equal(initial.realEstate.length,6);
  assert.equal(initial.vehicles.length,6);
  assert.ok(initial.realEstate.every(x=>x.category==="Imóveis"));
  assert.ok(initial.vehicles.every(x=>x.category==="Veículos"));
  assert.equal(latestHomeListings(rows)[0].id,"59");
  const first=selectHomeCatalog(rows,6,()=>0);
  const second=selectHomeCatalog(rows,6,()=>0.99);
  assert.notDeepEqual(first.realEstate.map(x=>x.id),second.realEstate.map(x=>x.id));
  assert.notDeepEqual(first.vehicles.map(x=>x.id),second.vehicles.map(x=>x.id));
  const compact=compactHomeCatalog(rows.map(row=>({...row,description:"large text",seller:{email:"private@example.org"}})));
  assert.equal(compact.realEstate.length,18);
  assert.equal(compact.vehicles.length,18);
  assert.equal(compact.mobile.length,20);
  assert.ok(compact.realEstate.every(item=>item.description===""&&!item.sellerEmail));

});

import {shouldLoadNearViewport} from "../lib/near-viewport.ts";
import {readFileSync} from "node:fs";
test("progressive viewport gate doesn't prefetch below-fold content before scrolling",()=>{
 assert.equal(shouldLoadNearViewport({top:900,bottom:1300},800,0,450),false);
 assert.equal(shouldLoadNearViewport({top:900,bottom:1300},800,10,450),true);
 assert.equal(shouldLoadNearViewport({top:1251,bottom:1500},800,10,450),false);
 assert.equal(shouldLoadNearViewport({top:600,bottom:900},800,0,450),true);
 assert.equal(shouldLoadNearViewport({top:-400,bottom:-1},800,100,450),false);
 assert.equal(shouldLoadNearViewport({top:0,bottom:0},800,100,450),false);
});
test("home server entry has no catalog/video DB calls; loads independent compact views near viewport",()=>{
 const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
 const home=readFileSync(new URL("../app/home-client.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(page,/getHomeCatalog|getHomeVideoListings/);
 assert.match(page,/<HomeClient \/>/);
 assert.match(home,/if\(!video.near\)return/);
 assert.match(home,/if\(!listings.near\)return/);
 assert.match(home,/home-videos\?view=initial/);
 assert.match(home,/home-catalog\?view=initial/);
 assert.match(home,/banner.near\?<BannerSlot/);
 assert.match(home,/shuffleHome<PortalListing>\(initial.realEstate\)/);
 assert.match(home,/shuffleHome<PortalListing>\(initial.vehicles\)/);
});

test("additional classifieds ad is deferred and device-exclusive",()=>{const src=readFileSync(new URL("../app/home-client.tsx",import.meta.url),"utf8");assert.match(src,/ad.near&&layoutMatches\?<BannerSlot/);assert.match(src,/deviceOverride=\{mobileLayout\?"mobile":"desktop"\}/);assert.match(src,/MobileRows items=\{mobile.slice\(0,10\)\}.*HomeClassifiedsBanner mobileLayout=\{true\}/s);assert.match(src,/Anúncios de Imóveis.*<HomeClassifiedsBanner mobileLayout=\{false\}\/>.*Anúncios de Veículos/s);});
