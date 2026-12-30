import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {renderToStaticMarkup} from "react-dom/server";
const u=p=>new URL(p,import.meta.url).href;
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const runtime=u("../node_modules/react/jsx-runtime.js");
const react=u("../node_modules/react/index.js");
const source=readFileSync(new URL("../app/loja/[slug]/anuncio/[listingId]/store-details.tsx",import.meta.url),"utf8").replace('import "./store-details.css";',"");
const contactSrc=readFileSync(new URL("../app/lojista/store-contact-actions.tsx",import.meta.url),"utf8").replace('from "react"','from '+JSON.stringify(react));
const contactModule=data(ts.transpileModule(contactSrc,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime)));
const fixtures={
 "lucide-react":data("export const ChevronRight=()=>null,MapPin=()=>null,Clock=()=>null,Store=()=>null,Star=()=>null,ShieldCheck=()=>null;"),
 "../../../../reviews-section":data("export default function ReviewsSection({targetId}){return 'REVIEWS:'+targetId}"),
 "../../../../shared":data("export const PortalHeader=()=>null,PortalFooter=()=>'RODAPÉ',LatestNews=({limit})=>'NEWS:'+limit;"),
 "./store-related-offers":data("export function StoreFooterBanner(){return 'DETALHE_RODAPE_DESKTOP'}"),
 "../../../../storefront":data("export const StoreLogo=()=>null;export const storefrontPath=slug=>'/shop/'+slug;export const safeStoreLink=value=>value?.startsWith('https://')?value:''"),
 "../../../../lojista/store-outbound-link":data(`import React from ${JSON.stringify(react)};export default function Link({href,children}){return React.createElement("a",{href},children)}`),
 "../../../../lojista/store-contact-actions":contactModule,
 "../../../../anuncio/[slug]/listing-gallery":data(`import React from ${JSON.stringify(react)};export function ListingGallery({photos}){return React.createElement("div",{"data-gallery":photos.join(",")},"GALLERY")}`),
 "../../../../../lib/listing-images":u("../lib/listing-images.ts"),
 "../../../../../lib/site-url":u("../lib/site-url.ts"),
 "../../../../../lib/store-purchase":u("../lib/store-purchase.ts"),
 "../../../../../lib/demo-store-item":u("../lib/demo-store-item.ts"),
 "../../../../../lib/listing-url":u("../lib/listing-url.ts"),
 "../../../../../lib/listing-description":u("../lib/listing-description.ts"),
 "../../../../listing-description":data("export function ListingDescription({value}){return value}"),
 "../../../../../db/public-profiles":data("export async function profileForListing(){return null;}"),
 "../../../../../lib/public-profile":data("export const hasPublicContacts=()=>false"),
 "../../../../public-profile-links":data("export const PublicContactDirectLinks=()=>null")
};
let input=source;for(const [key,value] of Object.entries(fixtures))input=input.replaceAll('"'+key+'"',JSON.stringify(value));
const output=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime));
const {StoreListingView:View}=await import(data(output));
const store={id:"s1",slug:"loja-balcao",name:"Loja Balcão",whatsapp:"31999998888",email:"loja@example.org",phone:"3133334444",websiteUrl:"https://example.org",address:"Rua Teste",city:"BH",state:"MG",isDemo:false,purchaseMode:"affiliate"};
const item={id:"l1",slug:"produto",title:"Produto loja",category:"Tecnologia",subcategory:"Eletrônicos",coverImage:"/foto1.webp",imagesJson:'["/foto2.webp","/foto1.webp"]',description:"Descrição do produto",attributesJson:'{"marca":"Exemplo"}',priceCents:12345,address:"BH",createdAt:"2026-12-20T00:00:00Z",externalUrl:"https://example.org/produto",featured:true};
test("real store listing uses ordinary gallery layout and preserves exact canonical commerce and review target",async()=>{
 const html=renderToStaticMarkup(await View({store,listing:item,canonicalPath:"/shop/loja-balcao/produto",relatedCards:"SEIS RELACIONADOS"}));
 assert.match(html,/class="bx-ad-layout"/);assert.match(html,/class="bx-ad-head"/);assert.match(html,/class="bx-ad-side"/);assert.match(html,/class="bx-ad-body"/);
 assert.match(html,/data-gallery="\/foto1.webp,\/foto2.webp"/);
 assert.match(html,/Vendido por/);assert.match(html,/Ver loja/);assert.match(html,/Produto loja/);assert.match(html,/Descrição do produto/);
 assert.match(html,/>Comprar<\/a>/);assert.match(html,/Chamar no WhatsApp/);assert.match(html,/Conversar no chat/);assert.match(html,/<form class="store-proposal-form"/);assert.match(html,/REVIEWS:store:s1:l1/);
 assert.match(html,/SEIS RELACIONADOS/);assert.ok(html.indexOf("SEIS RELACIONADOS")<html.indexOf("NEWS:12"));assert.ok(html.indexOf("NEWS:12")<html.indexOf("DETALHE_RODAPE_DESKTOP"));assert.ok(html.indexOf("DETALHE_RODAPE_DESKTOP")<html.indexOf("RODAPÉ"));assert.match(html,/https:\/\/jornalbalcao\.com\.br\/shop\/loja-balcao\/produto/);
 assert.match(html,/shop%2Floja-balcao%2Fproduto/);
});
test("demo has identical ordinary layout with labelled illustrative stored price and disabled proposal, no real commerce",async()=>{
 const html=renderToStaticMarkup(await View({store:{...store,isDemo:true},listing:{...item,slug:null,coverImage:"/demo-stores/tech-notebook.svg",imagesJson:"[]"},promotions:"SHOULD NOT RENDER",relatedCards:"SEIS DEMO"}));
 assert.match(html,/class="bx-ad-layout"/);assert.match(html,/class="bx-ad-side"/);assert.match(html,/data-gallery="\/demo-stores\/tech-notebook\.svg"/);assert.match(html,/Anúncio demonstrativo/);assert.match(html,/Não representa uma oferta comercial/);assert.match(html,/href="\/shop\/loja-balcao"/);
 assert.match(html,/Preço ilustrativo \(demonstração\)/);assert.match(html,/R\$[^<]+123,45/);assert.match(html,/Formulário demonstrativo/);assert.match(html,/<fieldset disabled/);assert.doesNotMatch(html,/>Comprar<\/a>|Chamar no WhatsApp|Conversar no chat|REVIEWS:|loja@example|application\/ld\+json|SHOULD NOT RENDER|<form/);assert.match(html,/SEIS DEMO/);assert.match(html,/NEWS:12/);
});

test("Comprar appears only for an affiliate store and its valid product URL, never the institutional site",async()=>{
 for(const [purchaseMode,externalUrl] of [["classified",item.externalUrl],["affiliate",null],["affiliate","https://127.0.0.1/test"],["affiliate","http://example.org/produto"]]){
  const html=renderToStaticMarkup(await View({store:{...store,purchaseMode},listing:{...item,externalUrl}}));
  assert.doesNotMatch(html,/>Comprar<\/a>/);
  assert.match(html,/Chamar no WhatsApp/);assert.match(html,/store-proposal-form/);
 }
 const noPrice=renderToStaticMarkup(await View({store:{...store,isDemo:true},listing:{...item,priceCents:null}}));
 assert.match(noPrice,/Sem valor cadastrado/);assert.doesNotMatch(noPrice,/R\$/);
});
