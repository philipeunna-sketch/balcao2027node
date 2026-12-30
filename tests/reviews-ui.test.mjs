import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const modUrl=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const react=new URL("../node_modules/react/index.js",import.meta.url).href;
const runtime=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const source=readFileSync(new URL("../app/reviews-section.tsx",import.meta.url),"utf8").replace(/import "\.\/reviews-section.css";/,"").replace('from "./use-near-viewport"','from '+JSON.stringify(modUrl('export function useNearViewport(){return {ref:null,near:false}}'))).replace('from "react"','from '+JSON.stringify(react));
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime));
const {default:ReviewsSection,ReviewStars,reviewMediaError,isReviewMediaUrl}=await import(modUrl(js));

test("review section provides a stable accessible anchor before deferred request",()=>{
 const html=renderToStaticMarkup(createElement(ReviewsSection,{kind:"listing",targetId:"id",targetTitle:"Veículo"}));
 assert.match(html,/id="avaliacoes"/);assert.match(html,/aria-label="Avaliações de Veículo"/);assert.match(html,/As avaliações serão carregadas/);
 assert.doesNotMatch(html,/compra verificada|type="file"/);
});
test("stars have a single numeric accessible rating and fractional visuals",()=>{
 const html=renderToStaticMarkup(createElement(ReviewStars,{rating:3.5}));
 assert.match(html,/aria-label="3,5 de 5 estrelas"/);assert.match(html,/width:70%/);
});
test("attachment validation enforces exclusive photo or video, size and types",()=>{
 const jpg={type:"image/jpeg",size:100},png={type:"image/png",size:100},video={type:"video/mp4",size:15*1024*1024};
 assert.equal(reviewMediaError([jpg,png,jpg,png,jpg]),null);
 assert.equal(reviewMediaError([video]),null);
 assert.match(reviewMediaError([jpg,video]),/não os dois/);
 assert.match(reviewMediaError(Array(6).fill(jpg)),/cinco/);
 assert.match(reviewMediaError([{type:"image/svg+xml",size:1}]),/apenas/);
 assert.match(reviewMediaError([{...video,size:video.size+1}]),/15 MB/);
 assert.match(reviewMediaError([{...jpg,size:5*1024*1024+1}]),/5 MB/);
 assert.equal(reviewMediaError(Array(5).fill({...jpg,size:5*1024*1024})),null);
});
test("review galleries only accept local media routes",()=>{
 assert.equal(isReviewMediaUrl("/api/reviews/media/123-ab"),true);
 for(const url of ["https://example.com/api/reviews/media/x","//example.com","/api/reviews/media/../x","/api/reviews/media/x?private=true","javascript:alert(1)"])assert.equal(isReviewMediaUrl(url),false);
});
