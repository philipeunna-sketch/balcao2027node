import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const source=readFileSync(new URL("../app/admin/deals-manager.tsx",import.meta.url),"utf8");
const helpers=source.slice(source.indexOf("function highlightLocal("),source.indexOf("const emptyDraft"));
const js=ts.transpileModule(helpers+"\nexport {highlightLocal,highlightIso,highlightState};",{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {highlightLocal,highlightIso,highlightState}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));

test("individual highlight stores the selected local deadline in UTC, preserves unchanged precision and supports automatic default",()=>{
 const before=process.env.TZ;process.env.TZ="America/Sao_Paulo";
 try{
  const original="2027-01-12T18:25:32.123Z";
  assert.equal(highlightLocal(original),"2027-01-12T15:25:32");
  assert.equal(highlightIso("2027-01-12T15:25:32",original),original);
  assert.equal(highlightIso("2027-01-13T08:10"),"2027-01-13T11:10:00.000Z");
  assert.equal(highlightIso("",original),null);
  assert.throws(()=>highlightIso("2027-02-31T10:00"),/data e horário válidos/);
 }finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
});

test("approved offers use their own actual active or expired deadline and pending offers are not represented as active",()=>{
 const now=Date.parse("2027-01-12T12:00:00Z"),a="2027-01-12T13:00:00.000Z",b="2027-01-12T19:30:00.000Z";
 assert.equal(highlightState({status:"approved",highlightUntil:a},now).kind,"active");
 assert.equal(highlightState({status:"approved",highlightUntil:b},now).kind,"active");
 assert.notEqual(highlightState({status:"approved",highlightUntil:a},now).label,highlightState({status:"approved",highlightUntil:b},now).label);
 assert.equal(highlightState({status:"approved",highlightUntil:a},Date.parse(a)).kind,"expired");
 assert.equal(highlightState({status:"pending",highlightUntil:b},now).kind,"scheduled");
 assert.equal(highlightState({status:"pending",highlightUntil:null},now).kind,"default");
 assert.equal(highlightState({status:"approved",highlightUntil:a,countdownEnabled:false},now).kind,"disabled");
 assert.match(source,/type="datetime-local"/);
 assert.match(source,/24 horas a partir de agora/);
 assert.match(source,/Usar prazo automático/);
 assert.match(source,/deal:\{\.\.\.draft,highlightUntil/);
 const publicPage=readFileSync(new URL("../app/promocoes/page.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(publicPage,/vitrine diária/i);
 assert.match(publicPage,/prazo de destaque de cada oferta/);
});

const draftHelpers=source.slice(source.indexOf("const emptyDraft"),source.indexOf("type Publisher"));
const url="data:text/javascript;base64,"+Buffer.from(ts.transpileModule('import {internalListingPath} from '+JSON.stringify(new URL("../lib/deals.ts",import.meta.url).href)+';\n'+helpers+draftHelpers+"\nexport {emptyDraft,draftOf,uniquePhotos,priceInCents,formatPriceField,maskPriceInput,safePhoto,metric};",{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64");
const {emptyDraft,draftOf,uniquePhotos,priceInCents,formatPriceField,maskPriceInput,safePhoto,metric}=await import(url);
test("new product defaults and legacy direct offers preserve optional data",()=>{
 const empty=emptyDraft();assert.equal(empty.publishMode,"product");assert.equal(empty.showHome,true);assert.equal(empty.showDetail,false);assert.equal(empty.showCategory,false);assert.equal(empty.countdownEnabled,false);
 const base={title:"Oferta",merchant:"Loja",sourceUrl:"https://shop.example.com/p",affiliateUrl:"",imageUrl:"https://shop.example.com/1.jpg",priceCents:1000,priceNote:"",source:"Manual",foundAt:"2027-01-01T12:00:00Z"};
 const legacy=draftOf(base);assert.equal(legacy.publishMode,"direct");assert.deepEqual(legacy.images,[base.imageUrl]);assert.equal(legacy.countdownEnabled,true);
 const revised=draftOf({...base,publishMode:"product",countdownEnabled:false,showHome:false,showDetail:true,showCategory:true,categoryId:"c1",portalCategories:["Imóveis"],description:"Resumo",productDescription:"Descrição completa",images:[base.imageUrl,"https://shop.example.com/2.jpg"]});
 assert.equal(revised.publishMode,"product");assert.equal(revised.countdownEnabled,false);assert.equal(revised.showHome,false);assert.equal(revised.showDetail,true);assert.equal(revised.showCategory,true);assert.deepEqual(revised.portalCategories,["Imóveis"]);assert.equal(revised.productDescription,"Descrição completa");assert.equal(revised.images.length,2);
});
test("six photo limit, safe gallery URLs, real BRL decimal prices and metric absence",()=>{
 const photos=Array.from({length:8},(_,i)=>"https://shop.example.com/"+i+".jpg");
 assert.deepEqual(uniquePhotos([photos[0],...photos]),photos.slice(0,6));assert.equal(safePhoto("/api/media/discover-photo.webp"),true);assert.equal(safePhoto(photos[0]),true);assert.equal(safePhoto("javascript:alert(1)"),false);assert.equal(safePhoto("https://127.0.0.1/photo"),false);
 assert.equal(priceInCents("1.234,56"),123456);assert.equal(priceInCents("1234.56"),123456);assert.equal(priceInCents("99,90"),9990);assert.equal(priceInCents(""),null);assert.throws(()=>priceInCents("1.2,34"));assert.throws(()=>priceInCents("-10"));
 assert.equal(metric(0),"0");assert.equal(metric(undefined),"—");
});
test("admin has a dedicated editor, category CRUD, reviewed drafts, placement validation and all real metric columns",()=>{
 assert.match(source,/ContentEditorHeader/);assert.match(source,/ContentEditorFooter/);
 assert.match(source,/\/api\/admin\/deals\/from-url/);assert.match(source,/Aplicar dados ao rascunho/);assert.match(source,/Tenho autorização para utilizar as imagens selecionadas/);assert.match(source,/imagePermission\?sourceImages/);
 assert.match(source,/\/api\/admin\/deals\/ai/);assert.match(source,/Aplicar texto revisado/);assert.match(source,/disabled=\{!aiReviewed\}/);
 assert.match(source,/\/api\/uploads/);assert.match(source,/name="publishMode"/);assert.match(source,/Página própria de produto/);assert.match(source,/Acesso direto ao produto/);
 assert.match(source,/draft\.showDetail\|\|draft\.showCategory/);assert.match(source,/draft\.sourceUrl\.trim\(\)\|\|draft\.affiliateUrl\.trim\(\)/);
 for(const text of ["category-create","category-update","category-delete","Total de acessos","Sessões","Pageviews","Cliques","Salvar para aprovação","Aprovar selecionadas"])assert.ok(source.includes(text),text);
 assert.match(source,/métricas|Indicadores desde o início da coleta/i);assert.match(source,/metric\(d\.accessCount\)/);assert.match(source,/metric\(d\.sessions\)/);assert.match(source,/metric\(d\.pageviews\)/);assert.match(source,/metric\(d\.clicks\)/);
});


test("Achadinhos price field masks Brazilian reais during typing and editing without changing cents",()=>{
 assert.equal(maskPriceInput("1"),"R$ 0,01");
 assert.equal(maskPriceInput("123456"),"R$ 1.234,56");
 assert.equal(maskPriceInput("R$ 1.234,56"),"R$ 1.234,56");
 assert.equal(maskPriceInput(""),"");
 assert.equal(maskPriceInput("R$ 0,0"),"");
 for(const cents of [0,1,99,1299,123456,100000000])assert.equal(priceInCents(formatPriceField(cents)),cents);
 assert.equal(formatPriceField(null),"");
 assert.throws(()=>priceInCents(maskPriceInput("9999999999")));
 assert.match(source,/updateDraft\("price",maskPriceInput\(e.target.value\)\)/);
 assert.match(source,/price:formatPriceField\(d.priceCents\)/);
 assert.match(source,/price:formatPriceField\(imported.priceCents\)/);
});
