import test from "node:test";
import assert from "node:assert/strict";
import {carouselTarget,HOME_DEALS_LIMIT,homeDealEligible} from "../lib/home-deals-carousel.ts";
test("twelve offers paginate as six desktop cards, then wrap both directions",()=>{
 assert.equal(HOME_DEALS_LIMIT,12);
 assert.equal(carouselTarget(0,1200,2412,202,1),1212);
 assert.equal(carouselTarget(1212,1200,2412,202,1),0);
 assert.equal(carouselTarget(0,1200,2412,202,-1),1212);
 assert.equal(carouselTarget(1212,1200,2412,202,-1),0);
});
test("mobile advances two cards per click and stops at the actual last edge",()=>{
 assert.equal(carouselTarget(0,360,2220,186,1),372);
 assert.equal(carouselTarget(1800,360,2220,186,1),1860);
 assert.equal(carouselTarget(1860,360,2220,186,1),0);
 assert.equal(carouselTarget(0,360,360,186,1),0);
});

test("a disabled countdown does not silently remove an offer, but real legacy expiry still does",()=>{
 const t=Date.parse("2027-01-01T12:00:00Z");
 assert.equal(homeDealEligible({countdownEnabled:false,highlightUntil:null},t),true);
 assert.equal(homeDealEligible({countdownEnabled:false,highlightUntil:"2000-01-01T00:00:00Z"},t),true);
 assert.equal(homeDealEligible({highlightUntil:"2027-01-01T11:59:59Z"},t),false);
 assert.equal(homeDealEligible({countdownEnabled:true,highlightUntil:"2027-01-01T13:00:00Z"},t),true);
 assert.equal(homeDealEligible({countdownEnabled:true,highlightUntil:null},t),false);
});

test('home carousel samples storefront items and preserves at least one in its first row',async()=>{
 const {mixHomeOffers}=await import('../lib/home-deals-carousel.ts');
 const deals=Array.from({length:20},(_,n)=>({id:'deal-'+n,publishMode:'direct'})),shops=Array.from({length:20},(_,n)=>({id:'store-'+n,publishMode:'store'}));
 for(const random of [()=>0.01,()=>0.5,()=>0.99]){const result=mixHomeOffers([...deals,...shops],12,random);assert.equal(result.length,12);assert.equal(new Set(result.map(x=>x.id)).size,12);assert.ok(result.slice(0,6).some(x=>x.publishMode==='store'));assert.equal(result.filter(x=>x.publishMode==='store').length,4);}
 assert.equal(mixHomeOffers(deals,12).length,12);assert.deepEqual(mixHomeOffers([...deals,...shops],0),[]);
});
