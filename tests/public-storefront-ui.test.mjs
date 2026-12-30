import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const u=p=>new URL(p,import.meta.url).href;
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const runtime=u("../node_modules/react/jsx-runtime.js");
function compile(path,imports={}){
 let source=read(path).replace(/import ["'][^"']*\.css["'];/g,"");
 for(const [key,value] of Object.entries(imports))source=source.replaceAll(JSON.stringify(key),JSON.stringify(value)).replaceAll("'"+key+"'",JSON.stringify(value));
 return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime)));
}
const shared=data('export const PortalHeader=()=>null,PortalFooter=()=>null,OptimizedImage=()=>null;');
const listingUrl=u("../lib/listing-url.ts"),images=u("../lib/listing-images.ts");
const link=compile("../app/listing-detail-link.tsx",{"./listing-click-client":data("export function recordListingClick(){}")});
const storefront=compile("../app/storefront.tsx",{"./shared":shared,"./listing-detail-link":link,"../lib/listing-images":images,"../lib/listing-url":listingUrl,"../lib/demo-store-item":u("../lib/demo-store-item.ts")});
const db=data(`export async function getPublicOrDemoStoreBySlug(slug){return globalThis.__shops.find(s=>s.slug===slug&&s.active)||null;} export async function listPublicStorefrontListings(){return globalThis.__shopListings;} export async function listPublicStoreDirectory(){return globalThis.__shops.filter(s=>!s.isDemo);} export async function listModelStores(){return globalThis.__shops.filter(s=>s.isDemo);} export const virtualStorePlans={"store-free":{priceCents:0},"store-pro":{priceCents:9900},"store-unlimited":{priceCents:24900}}`);
const nav=data('export function notFound(){throw new Error("404")} export function permanentRedirect(href){throw new Error("redirect:"+href)}');
const contactComponent=compile("../app/shop/[slug]/store-profile-contacts.tsx",{"react":u("../node_modules/react/index.js"),"lucide-react":data("export const Globe=()=>null,MapPin=()=>null,MessageCircle=()=>null,Phone=()=>null,Mail=()=>null;")});
const shop=compile("../app/shop/[slug]/page.tsx",{"../../../db/stores":db,"../../shared":shared,"../../storefront":storefront,"../../../lib/site-url":u("../lib/site-url.ts"),"next/navigation":nav,"./store-profile-contacts":contactComponent});
const legacy=compile("../app/loja/[slug]/page.tsx",{"../../storefront":storefront,"next/navigation":nav});
const plans=compile("../app/lojas-virtuais/page.tsx",{"../../db/stores":db,"../storefront":storefront,"../shared":shared});
const base={id:"s1",slug:"loja-teste",name:"Loja Teste",type:"vehicle",description:"Vitrine",primaryColor:"#d71920",secondaryColor:"#17191e",address:"Rua Teste, 10",city:"BH",state:"MG",offerBannerUrl:"/banner-oferta.png",active:true,isDemo:false,listingCount:3,categories:["Veículos"],createdAt:"2020-01-01",email:"loja@example.com",phone:"3133334444",whatsapp:"31999998888",websiteUrl:"https://example.com/",socialLinks:{instagram:"https://instagram.com/teste"}};
const model={...base,id:"demo",slug:"modelo",name:"Loja Modelo",isDemo:true,accessEnabled:true};
const listing={id:"l1",storeId:"demo",source:"demo",status:"active",slug:"anuncio-teste",title:"Anúncio A",description:"Produto",category:"Veículos",subcategory:"Carros",priceCents:12345,address:"BH",coverImage:"/image.webp",imagesJson:"[]",featured:false,createdAt:"2020"};
globalThis.__shops=[base,model,{...base,id:"s2",slug:"inativa",name:"Inativa",active:false}];
globalThis.__shopListings=[listing,{...listing,id:"l2",slug:"destaque",title:"Destaque",featured:true,createdAt:"2019"}];

test("directory shows active category filters and explicit separate model cards, not inactive stores",async()=>{
 const {StoreDirectorySection}=await import(storefront);
 const html=renderToStaticMarkup(createElement(StoreDirectorySection,{stores:globalThis.__shops,models:[model],counts:{s1:3},options:{category:"Veículos"}}));
 assert.match(html,/\/shop\/loja-teste/);assert.match(html,/Categorias dos anúncios/);
 assert.match(html,/Modelo demonstrativo/);assert.match(html,/\/shop\/modelo/);assert.doesNotMatch(html,/\/shop\/inativa/);
 assert.match(html,/3 anúncio\(s\)/);
});
test("canonical storefront masks WhatsApp before reveal, shows configured media and real location, models have safe clickable products",async()=>{
 const {default:Page,generateMetadata}=await import(shop);
 let html=renderToStaticMarkup(await Page({params:Promise.resolve({slug:base.slug}),searchParams:Promise.resolve({})}));
 assert.ok(html.indexOf("store-profile-contacts")<html.indexOf('id="estoque"'));
 assert.match(html,/\(31\) 9999•••••/);assert.match(html,/Mostrar número de WhatsApp/);assert.doesNotMatch(html,/5531999998888|31999998888/);
 assert.match(html,/google\.com\/maps\/search/);assert.match(html,/Ver no mapa/);assert.match(html,/Rua Teste, 10/);assert.match(html,/example\.com/);assert.ok(html.indexOf("store-offer-banner")<html.indexOf("public-store-filters"));assert.match(html,/src="\/banner-oferta\.png"/);
 assert.match(html,/mailto:loja@example\.com/);assert.match(html,/https:\/\/instagram\.com\/teste/);
 assert.ok(html.indexOf('href="/shop/loja-teste/destaque"')<html.indexOf('href="/shop/loja-teste/anuncio-teste"'));
 assert.equal((await generateMetadata({params:Promise.resolve({slug:base.slug})})).alternates.canonical.endsWith("/shop/loja-teste"),true);
 html=renderToStaticMarkup(await Page({params:Promise.resolve({slug:model.slug}),searchParams:Promise.resolve({})}));
 assert.match(html,/Modelo demonstrativo/);assert.doesNotMatch(html,/wa\.me|loja@example|instagram\.com\/teste|href="\/anuncio\/|Ver no mapa|Exemplo de catálogo|Produtos demonstrativos/);assert.match(html,/href="\/shop\/modelo\/anuncio-teste"/);
 assert.equal((await generateMetadata({params:Promise.resolve({slug:model.slug})})).robots.index,false);
});
test("legacy /loja redirects with query preserved; plan links use real checkout route",async()=>{
 const {default:Legacy}=await import(legacy);
 await assert.rejects(()=>Legacy({params:Promise.resolve({slug:"loja-teste"}),searchParams:Promise.resolve({q:"carro"})}),/redirect:\/shop\/loja-teste\?q=carro/);
 const {default:Plans}=await import(plans);
 const html=renderToStaticMarkup(await Plans({searchParams:Promise.resolve({})}));
 for(const code of ["store-free","store-pro","store-unlimited"])assert.match(html,new RegExp('/lojista/contratar/'+code));
 assert.match(html,/diretorio-lojas/);assert.doesNotMatch(html,/Mais escolhido|para sempre/);
});

test("WhatsApp masks only first four subscriber digits while retaining exact country/area in deliberate reveal",async()=>{
 const {brazilWhatsapp}=await import(contactComponent);
 assert.deepEqual(brazilWhatsapp("+55 (31) 99999-8888"),{formatted:"(31) 99999-8888",masked:"(31) 9999•••••",href:"https://wa.me/5531999998888"});
 assert.equal(brazilWhatsapp("(31) 3333-4444").masked,"(31) 3333••••");
 assert.equal(brazilWhatsapp("123"),null);
 const css=read("../app/public-storefront.css");assert.match(css,/store-profile-hero\{background:#f1f2f4!important/);assert.match(css,/store-offer-banner img\{[^}]*height:auto;object-fit:contain/);
});

test("demo card serves its local SVG directly and opens its canonical demo detail route",async()=>{
 const {StoreListingCard}=await import(storefront);
 const asset="/demo-stores/tech-notebook.svg";
 assert.ok(readFileSync(new URL("../public"+asset,import.meta.url),"utf8").includes("<svg"));
 const html=renderToStaticMarkup(createElement(StoreListingCard,{store:model,listing:{...listing,id:"demo-balcao-tech-notebook",coverImage:asset}}));
 assert.match(html,/src="\/demo-stores\/tech-notebook\.svg"/);assert.match(html,/href="\/shop\/modelo\/anuncio-teste"/);assert.match(html,/Exemplo demonstrativo/);assert.doesNotMatch(html,/R\$/);
});
