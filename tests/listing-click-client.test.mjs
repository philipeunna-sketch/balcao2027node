import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {recordListingClick,isListingDetailHref} from "../app/listing-click-client.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("intentional detail click sends one UUID event only after analytics consent, never pageview or external navigation",()=>{
 const fetchBefore=globalThis.fetch;const original=Object.getOwnPropertyDescriptor(globalThis,"localStorage");let consent=null;const calls=[];
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:key=>{assert.equal(key,"balcao-cookie-consent-v1");return consent;}}});globalThis.fetch=(url,init)=>{calls.push({url,init});return Promise.resolve(new Response(null,{status:204}));};
 try{recordListingClick("listing-1","/anuncio/produto");consent='{"analytics":false}';recordListingClick("listing-1","/anuncio/produto");assert.equal(calls.length,0);
 consent='{"analytics":true}';recordListingClick("listing-1","https://example.org");recordListingClick("store:store-1:product-1","/shop/loja");assert.equal(calls.length,0);
 recordListingClick("store:store-1:product-1","/shop/loja/produto");assert.equal(calls.length,1);const {url,init}=calls[0],body=JSON.parse(init.body);assert.equal(url,"/api/listing-click");assert.equal(init.keepalive,true);assert.equal(body.listingId,"store:store-1:product-1");assert.equal(body.consent,true);assert.match(body.eventId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.deepEqual(Object.keys(body).sort(),["consent","eventId","listingId"]);recordListingClick("listing-1","/anuncio/produto");assert.equal(calls.length,2);assert.notEqual(JSON.parse(calls[1].init.body).eventId,body.eventId);
 assert.equal(isListingDetailHref("/shop/loja"),false);assert.equal(isListingDetailHref("/anuncio/teste"),true);
 }finally{globalThis.fetch=fetchBefore;if(original)Object.defineProperty(globalThis,"localStorage",original);else delete globalThis.localStorage;}
});
test("links preserve native mouse/keyboard/modifier navigation; offers and demonstrations remain separate",()=>{
 const component=read("app/listing-detail-link.tsx");assert.match(component,/event.nativeEvent.isTrusted/);assert.match(component,/!event.defaultPrevented/);assert.match(component,/activate\(event,0\)/);assert.match(component,/activate\(event,1\)/);assert.doesNotMatch(component,/preventDefault\(|window.location|router.push/);
 assert.match(read("app/shared.tsx"),/track=\{result.item.kind!=="deal"&&result.item.kind!=="demo"\}/);assert.match(read("app/storefront.tsx"),/track=\{!store.isDemo\}/);assert.match(read("app/loja/[slug]/anuncio/[listingId]/store-related-offers.tsx"),/listingId=\{item.listingKey\} track=\{!item.demo\}/);
 assert.match(read("app/home-client.tsx"),/ListingDetailLink className="home-mobile-row"/);assert.match(read("app/busca/page.tsx"),/ListingDetailLink key=\{item.id\} className="global-search-card"/);assert.match(read("app/anunciante/[slug]/page.tsx"),/ListingDetailLink href=\{store&&item.id.startsWith\("store:"\)/);
 assert.match(read("app/anuncios/search-offer-card.tsx"),/recordDealAccess/);assert.match(read("app/promocoes/store-promotions.tsx"),/Ver loja/);
});
