import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const react=new URL("../node_modules/react/index.js",import.meta.url).href;
const jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const icons=url("export const ArrowUpRight=()=>null,ChevronRight=()=>null,Clock=()=>null,Heart=()=>null,MapPin=()=>null,Megaphone=()=>null,Play=()=>null,Search=()=>null,Sparkles=()=>null,Star=()=>null,Store=()=>null;");
const shared=url('import {createElement} from '+JSON.stringify(react)+';export const InstantSearch=()=>null;export const OptimizedImage=({src,alt})=>createElement("img",{src,alt});');
const tracker=url("export function recordListingClick(){};");
const linkCode=ts.transpileModule(readFileSync(new URL("../app/listing-detail-link.tsx",import.meta.url),"utf8").replace('from "./listing-click-client"','from '+JSON.stringify(tracker)),{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const link=url(linkCode);
const listingUrl=new URL("../lib/listing-url.ts",import.meta.url).href;
let src=readFileSync(new URL("../app/home-sections.tsx",import.meta.url),"utf8").replace('from "lucide-react"','from '+JSON.stringify(icons)).replaceAll('from "../lib/listing-url"','from '+JSON.stringify(listingUrl)).replace('from "./shared"','from '+JSON.stringify(shared)).replace('from "./listing-detail-link"','from '+JSON.stringify(link));
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {ListingCard}=await import(url(js));
const item={id:"v",slug:"veiculo-teste",url:"/anuncio/veiculo-teste",title:"Carro de teste",category:"Veículos",subcategory:"Carros",image:"/foto.webp",images:[],price:35000,priceLabel:"R$ 35.000",location:"Rua de teste, Belo Horizonte",age:"12/08/2019",vehicle:{year:2022},attributes:{mileage:"1000",transmission:"Manual"},featured:true};
const props={item,favorite:false,onToggleFavorite(){}};
test("home vehicle compact card shows image category title and price, not year/location/date",()=>{
 const html=renderToStaticMarkup(createElement(ListingCard,{...props,compact:true}));
 for(const part of ["foto.webp","Carros","Carro de teste","R$ 35.000","Destaque","bx-card--home-compact"])assert.ok(html.includes(part),part);
 for(const part of ["2022","12/08/2019","Rua de teste","1000 km","Manual","bx-card-meta"])assert.ok(!html.includes(part),part);
});
test("compact real estate hides attributes and location/date while retaining negotiable price",()=>{
 const html=renderToStaticMarkup(createElement(ListingCard,{...props,item:{...item,title:"Apartamento de teste",category:"Imóveis",subcategory:"Apartamento",price:0,priceLabel:"",attributes:{bedrooms:3,area:50,parkingSpaces:2}},compact:true}));
 assert.match(html,/Valor a combinar/);assert.doesNotMatch(html,/3 quartos|50 m²|2 vagas|Rua de teste|12\/08\/2019/);
});
test("other listing surfaces keep their full metadata",()=>{
 const html=renderToStaticMarkup(createElement(ListingCard,props));assert.match(html,/Rua de teste/);assert.match(html,/2022/);assert.match(html,/12\/08\/2019/);
});

test("home photo, category and title are actual links and favorites stay a separate button",()=>{
 const html=renderToStaticMarkup(createElement(ListingCard,{...props,compact:true}));
 assert.equal((html.match(/href="\/anuncio\/veiculo-teste"/g)||[]).length,3);
 assert.match(html,/<a class="bx-card-media"[^>]*href="\/anuncio\/veiculo-teste"/);assert.match(html,/<a class="bx-card-cat"[^>]*>Carros<\/a>/);
 assert.match(html,/<button class="bx-fav"[^>]*>/);assert.doesNotMatch(html,/<a[^>]*>[^<]*<button/);
});
