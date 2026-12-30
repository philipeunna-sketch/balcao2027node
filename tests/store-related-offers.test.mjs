import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const u=p=>new URL(p,import.meta.url).href,data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const runtime=u("../node_modules/react/jsx-runtime.js"),react=u("../node_modules/react/index.js");
function compile(path,imports={}){
 let source=readFileSync(new URL(path,import.meta.url),"utf8");
 for(const [key,value] of Object.entries(imports))source=source.replaceAll('"'+key+'"',JSON.stringify(value));
 return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime)));
}
const stores=data("export async function listPublicStorefrontListings(){return globalThis.__relatedSame||[]}");
const promo=data("export async function listStorePromoCatalog(){return {items:globalThis.__relatedFallback||[]}}");
const server=compile("../db/store-related-offers.ts",{"./stores":stores,"./store-promo-catalog":promo,"./public-listings":data("export async function getHomeListings(){return globalThis.__relatedRegular||[];}"),"../lib/demo-store-item":u("../lib/demo-store-item.ts"),"../lib/listing-url":u("../lib/listing-url.ts"),"../lib/listing-images":u("../lib/listing-images.ts")});
const {relatedStoreItems,listRelatedStoreOffers}=await import(server);
const store={id:"store-1",slug:"loja",name:"Loja",isDemo:false,active:true,accessEnabled:true};
const listing={id:"current",storeId:store.id,slug:"current",title:"Atual",category:"Tecnologia",subcategory:"Celulares",status:"active",createdAt:"2026-01-01",source:"manual",coverImage:"/foto.webp",imagesJson:"[]",priceCents:100,featured:false};
const samples=Array.from({length:9},(_,i)=>({...listing,id:"item-"+i,slug:"item-"+i,title:"Produto "+i,category:i%2===0?"Tecnologia":"Outro",subcategory:i%2===0?"Celulares":"Outros",createdAt:"2026-01-0"+i}));
test("related store items exclude current and unpublished, prioritize same category and cap six",()=>{
 const rows=relatedStoreItems(store,listing,[listing,...samples,{...samples[0],id:"inativo",slug:"inativo",status:"inactive"}],[]);
 assert.equal(rows.length,6);assert.equal(rows[0].category,"Celulares");assert.equal(rows[0].listingKey,`store:${store.id}:${rows[0].id}`);
 assert.ok(rows.slice(0,5).every(row=>row.category==="Celulares"));assert.ok(rows.every(row=>!row.href.includes("current")&&!row.href.includes("inativo")));
});
test("demo gets six own valid items and never borrows genuine commerce or invents a price",()=>{
 const model={...store,isDemo:true},items=samples.map(x=>({...x,source:"demo",priceCents:null,coverImage:"/demo-stores/tech-notebook.svg"}));
 const rows=relatedStoreItems(model,{...listing,source:"demo"},items,[{...samples[0],storeSlug:"real",storeName:"Real"}]);
 assert.equal(rows.length,6);assert.ok(rows.every(row=>row.demo&&row.priceCents===null&&row.href.startsWith("/shop/loja/")));
});
test("when same shop has too few listings, supply other active store categories through public query",async()=>{
 globalThis.__relatedSame=[listing,samples[0]];
 globalThis.__relatedFallback=Array.from({length:8},(_,i)=>({...samples[i],id:"other"+i,slug:"other"+i,storeId:"store-2",storeSlug:"outra",storeName:"Outra"}));
 try{const rows=await listRelatedStoreOffers(store,listing);assert.equal(rows.length,6);assert.equal(rows[0].storeName,"Loja");assert.ok(rows.slice(1).every(row=>row.storeName==="Outra"&&row.listingKey.startsWith("store:store-2:")));}finally{delete globalThis.__relatedSame;delete globalThis.__relatedFallback;}
});
test("related client waits for viewport, uses placeholders, footer banner does not mount on initial SSR",async()=>{
 const component=compile("../app/loja/[slug]/anuncio/[listingId]/store-related-offers.tsx",{react,"../../../../shared":data("export const OptimizedImage=()=>null;"),"../../../../use-near-viewport":data("export const useNearViewport=()=>({ref:null,near:false});"),"../../../../banner-slot":data("export default function Banner(){return 'BANNER-MOUNTED'}"),"../../../../listing-detail-link":data("export default function Link(){return null}")});
 const {default:Related,StoreFooterBanner}=await import(component);
 const html=renderToStaticMarkup(createElement(Related,{storeSlug:"loja",itemSlug:"current"}));
 assert.match(html,/Anúncios semelhantes/);assert.equal((html.match(/bx-store-related-placeholder/g)||[]).length,6);assert.match(html,/aria-busy="true"/);
 assert.doesNotMatch(renderToStaticMarkup(createElement(StoreFooterBanner)),/BANNER-MOUNTED/);
});

test("regular fallback fills only remaining real same-category and active unexpired ads",async()=>{
 globalThis.__relatedSame=[listing,samples[0]];globalThis.__relatedFallback=[];
 const make=(id,extra={})=>({id,slug:id,title:id,category:"Tecnologia",subcategory:"Celulares",status:"active",createdAt:"2026-01-01",images:["/foto.webp"],coverImage:"/foto.webp",price:99,formattedPrice:"R$ 99,00/mês",...extra});
 globalThis.__relatedRegular=[make("reg1"),make("reg2"),make("demo",{status:"demo"}),make("expired",{expiresAt:"2000-01-01"}),make("store",{storeListing:true}),make("unrelated",{category:"Imóveis"})];
 try{const rows=await listRelatedStoreOffers(store,listing);assert.equal(rows.length,3);assert.deepEqual(rows.slice(1).map(x=>x.href),["/anuncio/reg1","/anuncio/reg2"]);assert.equal(rows[1].priceLabel,"R$ 99,00/mês");}finally{delete globalThis.__relatedSame;delete globalThis.__relatedFallback;delete globalThis.__relatedRegular;}
});

test("related endpoint denies missing or inactive canonical store/listing and returns only public DTO after resolve",async()=>{
 const route=compile("../app/api/store-related/route.ts",{
  "next/server":u("../node_modules/next/server.js"),
  "../../../db/public-store-detail":data("export async function resolvePublicStoreDetail(store,item){if(store==='error')throw Error('failed');return store==='valid'&&item==='current'?globalThis.__fixture:null;}"),
  "../../../db/store-related-offers":data("export async function listRelatedStoreOffers(){return [{id:'related',href:'/anuncio/related'}];}")
 });
 const {GET}=await import(route);globalThis.__fixture={store,listing};
 try{
  const missing=await GET(new Request("https://jornalbalcao.com.br/api/store-related?store=inactive&item=current"));assert.equal(missing.status,404);assert.deepEqual(await missing.json(),{items:[]});
  const error=await GET(new Request("https://jornalbalcao.com.br/api/store-related?store=error&item=current"));assert.equal(error.status,503);
  const valid=await GET(new Request("https://jornalbalcao.com.br/api/store-related?store=valid&item=current"));assert.equal(valid.status,200);assert.equal(valid.headers.get("Cache-Control"),"no-store");assert.deepEqual(await valid.json(),{items:[{id:"related",href:"/anuncio/related"}]});
 }finally{delete globalThis.__fixture;}
});
