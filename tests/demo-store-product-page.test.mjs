import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import ts from "typescript";
import {renderToStaticMarkup} from "react-dom/server";

const url=path=>new URL(path,import.meta.url);
const read=path=>readFileSync(url(path),"utf8");
const data=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const compile=(source,imports={})=>data(ts.transpileModule(Object.entries(imports).reduce((s,[k,v])=>s.replaceAll(JSON.stringify(k),JSON.stringify(v)),source),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(url("../node_modules/react/jsx-runtime.js").href)));
const dbModule=data(
  "export async function getPublicOrDemoStoreBySlug(slug){return globalThis.__demoDetailStores.find(row=>row.slug===slug)||null;}"+
  "export async function getPublicStorefrontListingBySegment(id,segment,legacy){return globalThis.__demoDetailListings.find(row=>row.storeId===id&&(row.slug===segment||legacy&&row.id===segment))||null;}"+
  "export async function listPublicStorefrontListings(id){return globalThis.__demoDetailListings.filter(row=>row.storeId===id);}"
);
const helper=compile(read("../lib/demo-store-item.ts"),{"./listing-url.ts":url("../lib/listing-url.ts").href});
const resolver=compile(read("../db/public-store-detail.ts"),{"./stores":dbModule,"../lib/demo-store-item":helper,"../lib/listing-url":url("../lib/listing-url.ts").href});
const {resolvePublicStoreDetail:resolve}=await import(resolver);
const navigation=data("export function notFound(){throw new Error('404');}export function permanentRedirect(path){throw new Error('redirect:'+path);}");
const oldRoute=compile(read("../app/shop/[slug]/anuncio/[id]/page.tsx"),{"../../../../../db/public-store-detail":resolver,"next/navigation":navigation});
const {default:OldPage}=await import(oldRoute);
const canonical=async (slug,id)=>{const result=await resolve(slug,id,true);if(!result)throw Error("404");return result;};

function seeded(){
  const db=new DatabaseSync(":memory:");
  try{
    for(const name of readdirSync(url("../drizzle/")).filter(n=>n.endsWith(".sql")&&n<"0049_").sort())db.exec(read("../drizzle/"+name));
    db.exec("INSERT INTO portal_users(id,account_type,tax_id,email,name,whatsapp,is_admin,password_salt,password_hash,status,plan_code,plan_name,ad_limit,active_ads,verified_at,created_at,updated_at) VALUES(7001,'empresa','IMPORTADO:demo-fixture','balcao-anuncios@jornalbalcao.invalid','Balcão Anúncios','',0,'fixture','fixture','active','free-10','Plano Gratuito',10,0,'','2026-01-01','2026-01-01')");
    db.exec(read("../drizzle/0049_demo_model_stores.sql"));
    const stores=db.prepare("SELECT id,slug,name,is_demo AS isDemo,active,access_enabled AS accessEnabled FROM portal_virtual_stores WHERE is_demo=1").all();
    const listings=db.prepare("SELECT id,store_id AS storeId,title,description,category,subcategory,source,status,cover_image AS coverImage FROM portal_store_listings").all();
    return {stores,listings};
  }finally{db.close();}
}
test("each of twenty demo cards resolves a title URL, old ID redirects, real item remains scoped",async()=>{
 const {stores,listings}=seeded();
 globalThis.__demoDetailStores=stores;globalThis.__demoDetailListings=listings;
 assert.equal(stores.length,2);assert.equal(listings.length,20);
 for(const item of listings){
  const store=stores.find(x=>x.id===item.storeId);
  const result=await canonical(store.slug,item.id);
  assert.match(result.path,new RegExp("^/shop/"+store.slug+"/[^/]+$"));
  assert.ok(existsSync(url("../public"+item.coverImage)));
  assert.equal((await resolve(store.slug,result.path.split("/").at(-1))).listing.id,item.id);
  await assert.rejects(()=>OldPage({params:Promise.resolve({slug:store.slug,id:item.id})}),err=>err.message==="redirect:"+result.path);
 }
});
test("Avenida Veículos Onix resolves title slug and legacy ID, rejects wrong store or draft",async()=>{
 const shop={id:"legacy-avenida",slug:"avenida-veiculos",name:"Avenida Veículos",isDemo:true,active:true,accessEnabled:true};
 const base={id:"demo-avenida-veiculos-01",storeId:shop.id,title:"Chevrolet Onix LT 2018/2018",description:"Exemplo de vitrine",category:"Veículos",subcategory:"Carros",source:"manual",status:"active",coverImage:"https://images.unsplash.com/photo-1492144534655-ae79c964c9d7",imagesJson:"[]"};
 globalThis.__demoDetailStores=[shop];globalThis.__demoDetailListings=[base,{...base,id:"generated-item-1",source:"demo",title:"Novo exemplo",coverImage:"/demo-stores/vehicle-hatch.svg"}];
 const result=await canonical(shop.slug,base.id);
 assert.equal(result.path,"/shop/avenida-veiculos/chevrolet-onix-lt-2018-2018");
 assert.equal((await resolve(shop.slug,"chevrolet-onix-lt-2018-2018")).listing.coverImage,base.coverImage);
 for(const candidate of [{...shop,active:false},{...shop,accessEnabled:false},{...shop,id:"other"}]){
  globalThis.__demoDetailStores=[candidate];assert.equal(await resolve(shop.slug,base.id,true),null);
 }
 globalThis.__demoDetailStores=[shop];assert.equal(await resolve("wrong-store",base.id,true),null);assert.equal(await resolve(shop.slug,"../other",true),null);
 for(const candidate of [{...base,id:"wrong-item"},{...base,status:"draft"},{...base,storeId:"different"}]){
   globalThis.__demoDetailListings=[candidate];assert.equal(await resolve(shop.slug,base.id,true),null);
 }
});
test("real listing uses its registered unique slug with legacy ID redirect, no cross-store collision",async()=>{
 const shop={id:"real",slug:"real-shop",name:"Real",isDemo:false,active:true,accessEnabled:true};
 globalThis.__demoDetailStores=[shop];
 globalThis.__demoDetailListings=[{id:"real-item",storeId:shop.id,slug:"onix-2",title:"Onix",status:"active",source:"manual"}];
 assert.equal((await resolve(shop.slug,"onix-2")).path,"/shop/real-shop/onix-2");
 assert.equal((await resolve(shop.slug,"real-item",true)).path,"/shop/real-shop/onix-2");
 assert.equal(await resolve(shop.slug,"onix"),null);
});
