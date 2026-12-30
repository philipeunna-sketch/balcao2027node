import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const mod=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=s=>mod(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('"react/jsx-runtime"',JSON.stringify(import.meta.resolve("react/jsx-runtime"))));
const dealLib=compile(read("lib/deals.ts"));
const display=compile(read("app/achadinhos/deal-display.ts").replace('"../../lib/deals"',JSON.stringify(dealLib)));
const listingSearch=compile(read("lib/public-listing-search.ts"));
const listingSource=mod("export async function searchPublicListingMatches(){return globalThis.__globalListings;}");
const dealSource=mod("export async function searchPublishedDealMatches(){return globalThis.__globalDeals;}");
const demoHelper=compile(read("lib/demo-store-item.ts").replace('"./listing-url.ts"',JSON.stringify(new URL("../lib/listing-url.ts",import.meta.url).href)));
const demoSearch=compile(read("db/demo-store-search.ts").replace('"../lib/demo-store-item"',JSON.stringify(demoHelper)).replace('"../lib/public-listing-search"',JSON.stringify(listingSearch)));
const {matchDemoStoreRows}=await import(demoSearch);
const demoSource=mod("export async function searchDemoStoreMatches(){return globalThis.__globalDemos||[];}");
const presentation=mod("export function fromApi(v){return {...v,priceLabel:v.formattedPrice,image:v.coverImage};}");
const globalSearch=compile(read("db/public-global-search.ts").replace('"./public-listings"',JSON.stringify(listingSource)).replace('"./deals"',JSON.stringify(dealSource)).replace('"./demo-store-search"',JSON.stringify(demoSource)).replaceAll('"../lib/deals"',JSON.stringify(dealLib)).replace('"../lib/public-listing-search"',JSON.stringify(listingSearch)).replace('"../app/listing-presentation"',JSON.stringify(presentation)).replace('"../app/achadinhos/deal-display"',JSON.stringify(display)));
const {mergeGlobalSearchMatches,globalSearchPreview,searchPublicGlobal}=await import(globalSearch);
const listing=(id,date,other={})=>({id,title:"Granola",url:"/anuncio/"+id,slug:id,createdAt:date,price:20,formattedPrice:"R$ 20,00",coverImage:"/image.jpg",images:[],status:"active",...other});
const deal=(id,date,other={})=>({id,title:"Granola sem açúcar",merchant:"Parceiro",sourceUrl:"https://example.com/food",affiliateUrl:"https://example.com/ref?tag=1",imageUrl:"https://example.com/granola.jpg",priceCents:1599,priceNote:"",source:"Manual",foundAt:date,status:"approved",createdAt:date,publishedAt:date,updatedAt:date,isDemo:false,slug:"granola-"+id,publishMode:"product",...other});
test("real approved offers merge with store/regular listings, pagination and latest order preserved",async()=>{
 const listings=[listing("regular","2026-11-01"),listing("store:1:2","2026-11-03",{storeListing:true})];
 const deals=[deal("new","2026-11-04"),deal("old","2026-11-02",{publishMode:"direct"}),deal("demo","2026-11-05",{isDemo:true}),deal("rejected","2026-11-06",{status:"rejected"})];
 const res=mergeGlobalSearchMatches(listings,deals,{limit:2,offset:0});
 assert.equal(res.total,4);assert.equal(res.listingTotal,2);assert.equal(res.dealTotal,2);
 assert.deepEqual(res.data.map(r=>r.item.id),["new","store:1:2"]);
 assert.deepEqual(mergeGlobalSearchMatches(listings,deals,{limit:2,offset:2}).data.map(r=>r.item.id),["old","regular"]);
 const product=globalSearchPreview(res.data[0]);assert.equal(product.url,"/promocoes/granola-new");assert.equal(product.external,false);assert.equal(product.priceLabel,"R$ 15,99");
 const direct=globalSearchPreview({kind:"deal",item:deals[1]});assert.equal(direct.url,"https://example.com/ref?tag=1");assert.equal(direct.external,true);assert.equal(direct.affiliate,true);
 assert.equal(globalSearchPreview(res.data[1]).storeListing,true);
 globalThis.__globalListings=listings;globalThis.__globalDeals=deals;
 try{
  assert.equal((await searchPublicGlobal("GRÂNOLA",{limit:5})).total,4);
  const endpoint=await import(compile(read("app/api/public-search/route.ts").replace('"../../../db/public-global-search"',JSON.stringify(globalSearch))));
  const response=await endpoint.GET(new Request("https://jornalbalcao.com.br/api/public-search?search=granola"));
  const payload=await response.json();assert.equal(payload.data.length,4);assert.equal(payload.dealTotal,2);assert.ok(payload.data.some(x=>x.kind==="deal"&&x.url.startsWith("/promocoes/")));
 }finally{delete globalThis.__globalListings;delete globalThis.__globalDeals;}
});
test("global Onix title search includes the exact legacy storefront demonstration without real price, address or tracking",async()=>{
 const row={id:"demo-avenida-veiculos-01",storeId:"a",shopId:"a",shopSlug:"avenida-veiculos",shopName:"Avenida Veículos",title:"Chevrolet Onix LT 2018/2018",source:"manual",status:"active",coverImage:"https://images.unsplash.com/photo-1492144534655-ae79c964c9d7",imagesJson:"[]",createdAt:"2026-12-01",isDemo:1,active:1,accessEnabled:1};
 const rows=[row,{...row,isDemo:0},{...row,accessEnabled:0},{...row,status:"draft"},{...row,id:"wrong-item"},{...row,storeId:"other"}];
 const matches=matchDemoStoreRows(rows,"CHEVRÔLET ÔNIX LT");assert.equal(matches.length,1);
 assert.equal(matches[0].url,"/shop/avenida-veiculos/chevrolet-onix-lt-2018-2018");
 const result=mergeGlobalSearchMatches([listing("actual","2026-12-02")],[deal("offer","2026-12-03")],{limit:5},matches);
 assert.equal(result.total,3);assert.equal(result.demoTotal,1);assert.equal(result.listingTotal,1);assert.equal(result.dealTotal,1);
 const preview=globalSearchPreview(result.data.find(x=>x.kind==="demo"));assert.equal(preview.kind,"demo");assert.equal(preview.price,0);assert.match(preview.priceLabel,/Demonstração/);assert.equal(preview.dealId,undefined);assert.equal(preview.external,undefined);assert.equal(preview.affiliate,undefined);assert.equal(preview.locationLabel,undefined);
 globalThis.__globalListings=[];globalThis.__globalDeals=[];globalThis.__globalDemos=matches;
 try{const endpoint=await import(compile(read("app/api/public-search/route.ts").replace('"../../../db/public-global-search"',JSON.stringify(globalSearch))));const response=await endpoint.GET(new Request("https://jornalbalcao.com.br/api/public-search?search=chevrolet%20onix%20lt"));const payload=await response.json();assert.equal(payload.demoTotal,1);assert.equal(payload.data[0].url,matches[0].url);}
 finally{delete globalThis.__globalListings;delete globalThis.__globalDeals;delete globalThis.__globalDemos;}
});
test("search offer card retains affiliate target/disclosure and product canonical navigation",async()=>{
 const image=mod("export default function DealImage(){return null}");
 const access=mod("export function recordDealAccess(){}");
 const {default:Card}=await import(compile(read("app/anuncios/search-offer-card.tsx").replace('import "./search-offer-card.css";',"").replace('"../achadinhos/deal-image"',JSON.stringify(image)).replace('"../deal-access-client"',JSON.stringify(access))));
 const direct=globalSearchPreview({kind:"deal",item:deal("d","2026-11-02",{publishMode:"direct"})});
 const html=renderToStaticMarkup(createElement(Card,{offer:direct}));
 assert.match(html,/href="https:\/\/example.com\/ref\?tag=1"/);assert.match(html,/target="_blank"/);assert.match(html,/rel="noopener noreferrer sponsored"/);assert.match(html,/Oferta Balcão/);
 const product=globalSearchPreview({kind:"deal",item:deal("p","2026-11-02")});
 const local=renderToStaticMarkup(createElement(Card,{offer:product,variant:"list"}));
 assert.match(local,/href="\/promocoes\/granola-p"/);assert.doesNotMatch(local,/target="_blank"/);
 assert.match(read("app/shared.tsx"),/result.item.kind==="deal"[\s\S]*?recordDealAccess\(result.item.dealId,"click"\)/);
 assert.match(read("app/busca/page.tsx"),/searchPublicGlobal\(query/);
});
