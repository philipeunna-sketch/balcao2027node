import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const src=readFileSync(new URL("../app/admin/banner-editor-page.tsx",import.meta.url),"utf8");
const encoded=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const react=new URL("../node_modules/react/index.js",import.meta.url).href;
const jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const lib=new URL("../lib/banner-pro.ts",import.meta.url).href;
const icons=encoded("export const ChevronDown=()=>null,ChevronLeft=()=>null,Check=()=>null,Image=()=>null,Code=()=>null,Monitor=()=>null,Smartphone=()=>null,UploadCloud=()=>null,X=()=>null;");
const js=ts.transpileModule(src.replace('import "./banner-editor.css";','').replace('from "react"','from '+JSON.stringify(react)).replace('from "lucide-react"','from '+JSON.stringify(icons)).replace('from "../../lib/banner-pro"','from '+JSON.stringify(lib)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {default:Page,BannerLocationSelect}=await import(encoded(js));
const base={name:"Campanha teste",description:"",type:"image",placements:["HOME_TOP","DETALHE_RODAPE_MOBILE"],userId:42,imageUrl:"/imagem.png",targetUrl:"https://example.com",width:900,height:100,scriptCode:"",allowedOrigins:[],adsenseClient:"",adsenseSlot:"",customCss:"",startAt:"2026-12-30T10:00",endAt:"",status:"active"};
const props={editing:false,busy:false,notice:"",onChange(){},onSave(){},onCancel(){},onUpload(){}};
test("banner creation is a real page with placement dropdown before type and advertiser",()=>{
 const html=renderToStaticMarkup(createElement(Page,{...props,form:base}));
 assert.doesNotMatch(html,/<dialog|aria-modal/);
 assert.match(html,/<h1 id="banner-editor-title">Novo banner<\/h1>/);
 const locations=html.indexOf("Locais de exibição"),type=html.indexOf("Tipo de banner"),owner=html.indexOf("Anunciante responsável");
 assert.ok(locations>0&&locations<type&&type<owner);
 assert.match(html,/<details class="bp-editor-dropdown"/);
 assert.match(html,/2 locais selecionados/);
 assert.equal((html.match(/type="checkbox"/g)||[]).length,25);
 assert.equal((html.match(/checked=""/g)||[]).length,2);
 assert.match(html,/name=|banner-editor-form/);
 assert.match(html,/900 × 100 px/);
 assert.match(html,/src="\/imagem.png"/);
});
test("script page and AdSense use their own fields without executing ad code in preview",()=>{
 const script=renderToStaticMarkup(createElement(Page,{...props,editing:true,form:{...base,type:"script",scriptCode:"<script>alert(1)</script>"}}));
 assert.match(script,/Editar banner/);assert.match(script,/Código do banner/);assert.match(script,/não é executado na prévia/);assert.doesNotMatch(script,/<iframe|type="file"|<script>alert/);
 const adsense=renderToStaticMarkup(createElement(Page,{...props,form:{...base,type:"adsense",adsenseClient:"ca-pub-1234567890123456",adsenseSlot:"1234567890"}}));
 assert.match(adsense,/Código fornecido pelo Google AdSense/);assert.match(adsense,/Identificador da conta/);assert.match(adsense,/Identificador da unidade/);
});
test("all thirteen positions support selectable device placements except middle mobile",()=>{
 const html=renderToStaticMarkup(createElement(BannerLocationSelect,{value:["HOME_MOBILE_MEIO"],disabled:false,onChange(){}}));
 assert.equal((html.match(/type="checkbox"/g)||[]).length,25);assert.doesNotMatch(html,/Celular Meio \(histórico\)|Home Celular Meio/);
 assert.match(html,/Home topo — Desktop/);assert.match(html,/Banner anúncios — Desktop/);assert.match(html,/Banner anúncios — Celular/);assert.match(html,/Categorias/);assert.match(html,/Detalhe do anúncio/);assert.match(html,/Matérias topo/);assert.match(html,/Matérias antes dos comentários/);
});
test("manager swaps list for the page; bookmark and browser Back use a banner query",()=>{
 const m=readFileSync(new URL("../app/admin/banners-manager.tsx",import.meta.url),"utf8");
 assert.match(m,/if\(form\)return <BannerEditorPage/);
 assert.doesNotMatch(m,/form\?<Modal title=\{editId/);
 assert.match(m,/navigateAdmin\(\{section:"banners",banner:item\?\.id\|\|"novo"\}\)/);
 assert.match(m,/route\.banner/); const navigation=readFileSync(new URL("../lib/admin-history.ts",import.meta.url),"utf8");assert.match(navigation,/addEventListener\("popstate"/);
});
