import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const read=(file)=>readFileSync(new URL(file,import.meta.url),"utf8");
const data=(source)=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const mock={
 "../../../lib/advertiser-card":new URL("../lib/advertiser-card.ts",import.meta.url).href,
 "../../video-click-client":data("export function recordVideoClick(){}"),
 "../../reviews-section":data(`import React from ${JSON.stringify(import.meta.resolve("react"))};export default function ReviewsSection({kind,targetId}){return React.createElement("section",{"data-reviews-kind":kind,"data-reviews-target":targetId})}`),
 "../../public-profile-links":data("export const PublicContactLinks=()=>null"),
 "./video-contact-links":data(`import React from ${JSON.stringify(import.meta.resolve("react"))};export default function VideoContactLinks(){return React.createElement("div",{"data-video-contacts":true})}`),
 "../../../lib/public-profile":data("export const hasPublicContacts=()=>false;export const publicAvatarFallback=()=>'/assets/avatars/neutral-user-v3.svg'"),
 "../../banner-slot":data(`import React from ${JSON.stringify(import.meta.resolve("react"))}; export default function BannerSlot({placement,className}){return React.createElement("aside",{"data-placement":placement,className})}`),
 "react":import.meta.resolve("react"),
 "lucide-react":data("export const Bath=()=>null,BedDouble=()=>null,CalendarDays=()=>null,Car=()=>null,Check=()=>null,ChevronRight=()=>null,Clock=()=>null,Fuel=()=>null,Gauge=()=>null,Heart=()=>null,MapPin=()=>null,MessageCircle=()=>null,Phone=()=>null,Ruler=()=>null,Send=()=>null,Settings2=()=>null,Share2=()=>null,ShieldCheck=()=>null,Sparkles=()=>null,Star=()=>null,Store=()=>null;"),
 "../../../lib/listing-url":data("export const categoryPath=c=>'/categoria/'+c,listingPath=s=>'/anuncio/'+s"),
 "../../shared":data(`import React from ${JSON.stringify(import.meta.resolve("react"))}; export const useImportedListings=()=>({items:globalThis.__videoTestItems||[],loading:false}); export const PortalHeader=({hideTopBanner})=>React.createElement("header",{"data-hide-top":String(Boolean(hideTopBanner))}); export const PortalFooter=()=>null;export const LatestNews=({limit})=>React.createElement("section",{"data-news-limit":limit||10});`),
 "../../home-sections":data(`import React from ${JSON.stringify(import.meta.resolve("react"))};export const ListingRail=({title})=>React.createElement("div",null,title);export const ListingCard=({item,hideLocation})=>React.createElement("article",{"data-related":item.id,"data-hide-location":String(hideLocation)},item.title);`),
 "../../listing-description":data(`export const ListingDescription=({value})=>value`),
 "./listing-gallery":data("export const ListingGallery=()=>null"),
 "./listing-share":data("export const ListingShare=()=>null"),
 "./advertiser-identity":data("export const AdvertiserIdentity=()=>null"),
 "../../use-near-viewport":data("export const useNearViewport=()=>({ref:{current:null},near:false})"),
 "../../placement-deals":data("export default function PlacementDeals(){return null}"),
};
let source=read("../app/anuncio/[slug]/details-client.tsx").replace('import "./advertiser-identity.css";',"").replace('import "./photo-detail.css";',"");
for(const [path,url] of Object.entries(mock))source=source.replaceAll('from "'+path+'"','from '+JSON.stringify(url));
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('from "react/jsx-runtime"','from '+JSON.stringify(import.meta.resolve("react/jsx-runtime")));
const {default:Details,RelatedCards}=await import(data(compiled));
const item={id:"video-one",slug:"video-one",title:"Anúncio em vídeo",category:"Veículos",subcategory:"Carros",location:"Belo Horizonte",price:0,priceLabel:"Valor a combinar",image:"/foto.jpg",images:["/foto.jpg"],age:"30/12/2026",description:"Descrição original do anunciante",videoUrl:"/video.mp4",features:["Diferencial"],createdAt:"2026-12-30"};
test("real video layout places player above both columns, safety right and proposal full width, banners moved and 12 news loaded",()=>{
 globalThis.__videoTestItems=[item];
 const html=renderToStaticMarkup(createElement(Details,{slug:item.id,publicSlug:item.slug}));
 assert.match(html,/data-hide-top="true"/);
 const hero=html.indexOf('class="bx-ad-video-hero"'),columns=html.indexOf('class="bx-ad-video-columns"'),side=html.indexOf('class="bx-ad-video-sidebar"'),proposal=html.indexOf("Envie uma proposta"),safety=html.indexOf("Negocie com segurança");
 assert.ok(hero>=0&&hero<columns&&columns<side&&side<safety&&safety<proposal);
 assert.ok(html.indexOf("Descrição original do anunciante")<html.indexOf('data-placement="DETALHE_TOPO_DESKTOP"'));
 assert.ok(html.indexOf('data-placement="DETALHE_TOPO_DESKTOP"')>proposal);
 assert.ok(html.indexOf('class="bx-ad-video-proposal-row"')>safety);
 assert.ok(html.indexOf('data-placement="DETALHE_LATERAL_DESKTOP"')>safety);
 assert.ok(html.indexOf('data-reviews-target="video-one"')<html.indexOf('data-placement="DETALHE_LATERAL_DESKTOP"'));
 assert.match(html,/data-news-limit="12"/);assert.ok(html.indexOf('data-placement="DETALHE_RECOMENDADOS_DESKTOP"')<html.indexOf('data-news-limit="12"'));assert.ok(html.indexOf("Descrição original do anunciante")<html.indexOf("data-video-contacts"));assert.match(html,/data-placement="DETALHE_RODAPE_DESKTOP"/);
 assert.doesNotMatch(html,/Opcionais e diferenciais|Valor a combinar|bx-ad-map|bx-ad-layout/);
});
test("ordinary photo listing retains SSR content and prioritizes contact, deferring lower sections",()=>{
 globalThis.__videoTestItems=[{...item,videoUrl:undefined}];
 const html=renderToStaticMarkup(createElement(Details,{slug:item.id,publicSlug:item.slug,deferRelated:true}));
 assert.match(html,/data-hide-top="false"/);assert.match(html,/class="bx-ad-layout"/);assert.match(html,/Opcionais e diferenciais/);assert.match(html,/Valor a combinar/);
 assert.match(html,/data-reviews-kind="listing"/);assert.doesNotMatch(html,/bx-ad-video-hero/);assert.match(html,/data-news-limit="10"/);
 assert.match(html,/Descrição original do anunciante/);
 const side=html.indexOf('class="bx-ad-side"'),safety=html.indexOf("Negocie com segurança"),proposal=html.indexOf('class="bx-ad-photo-proposal-row"');
 assert.ok(side>=0&&side<safety&&safety<proposal);
 assert.match(html,/bx-photo-related-skeleton/);assert.match(html,/Anúncios semelhantes/);
 assert.doesNotMatch(html,/data-placement="DETALHE_LATERAL_DESKTOP"|data-placement="DETALHE_RODAPE_DESKTOP"/);
});
test("video related cards remain in their category, twelve only, without visible heading or address",()=>{
 globalThis.__videoTestItems=[item,...Array.from({length:15},(_,i)=>({...item,id:"related-"+i,title:"Anúncio "+i})),{...item,id:"other-category",category:"Imóveis"}];
 const html=renderToStaticMarkup(createElement(RelatedCards,{item,video:true}));
 assert.equal((html.match(/data-related=/g)||[]).length,12);assert.equal((html.match(/data-hide-location="true"/g)||[]).length,12);
 assert.doesNotMatch(html,/other-category|Anúncios semelhantes|Mais opções/);
 const css=read("../app/premium.css");assert.match(css,/bx-video-related-grid[^\n]+repeat\(6,minmax\(0,1fr\)\)/);
});
