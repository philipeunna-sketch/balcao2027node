import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
function compile(source,imports={}){
 for(const [from,to] of Object.entries(imports))source=source.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(import.meta.resolve("react/jsx-runtime"))));
}
const responsive=compile(read("lib/responsive-image.ts"));
const galleryPlan=compile(read("lib/gallery-image.ts"),{"./responsive-image":responsive});
const {galleryImageRequest}=await import(galleryPlan);
const listingImages=compile(read("lib/listing-images.ts"));
const icons=data("export const ChevronLeft=()=>null,ChevronRight=()=>null,Images=()=>null,Maximize2=()=>null,X=()=>null;");
const source=read("app/anuncio/[slug]/listing-gallery.tsx");
const gallery=compile(source.replace('import "./listing-gallery.css";',""),{"react":import.meta.resolve("react"),"lucide-react":icons,"../../../lib/gallery-image":galleryPlan,"../../../lib/listing-images":listingImages});
const {ListingGallery}=await import(gallery);
test("R2 main, thumbnail and lightbox reuse one exact original URL; SVGs remain direct",()=>{
 const source="/api/media/listing-imports%2F123%2Fcover.jpg";
 for(const mode of ["main","thumb","lightbox"]){
   assert.deepEqual(galleryImageRequest(source,mode),{src:source});
   assert.equal(galleryImageRequest(source,mode,true),null);
   assert.deepEqual(galleryImageRequest("/demo-stores/vehicle-hatch.svg",mode),{src:"/demo-stores/vehicle-hatch.svg"});
 }
});
test("existing Unsplash image origin uses responsive srcset, ordinary public HTTPS direct with existing fallback",()=>{
 const photo="https://images.unsplash.com/photo-demo?fit=crop&w=1800";
 const main=galleryImageRequest(photo,"main"),thumb=galleryImageRequest(photo,"thumb");
 assert.match(main.webpSet,/480w.*640w.*800w.*960w.*1200w/);
 assert.match(main.avifSet,/fm=avif/);assert.match(main.sizes,/900px/);
 assert.match(thumb.webpSet,/160w.*240w/);
 assert.equal(galleryImageRequest(photo,"main",true).src,photo);
 const regular="https://media.example.com/legacy/photo.jpg";
 assert.deepEqual(galleryImageRequest(regular,"main"),{src:regular});
 assert.match(galleryImageRequest(regular,"main",true).src,/^\/api\/image\?/);
 const insecure="http://media.example.com/legacy/photo.jpg";
 assert.match(galleryImageRequest(insecure,"main").src,/^\/api\/image\?/);
 assert.equal(galleryImageRequest(insecure,"main",true).src,regular);
});
test("nine-photo listing SSR requests exactly one image; no backdrop, no hidden lightbox, thumbnails reserve controls",()=>{
 const photos=Array.from({length:9},(_,i)=>"/api/media/listing-imports%2F123%2Fphoto-"+i+".jpg");
 const html=renderToStaticMarkup(React.createElement(ListingGallery,{title:"Palio Fire",photos}));
 assert.equal((html.match(/<img\b/g)||[]).length,1);
 assert.ok(html.includes(photos[0]));
 for(const photo of photos.slice(1))assert.ok(!html.includes(photo),"other photo not requested initially");
 assert.match(html,/loading="eager"/);assert.match(html,/fetchPriority="high"/i);
 assert.doesNotMatch(html,/bx-gallery-backdrop|aria-modal="true"|[?&]format=/);
 assert.equal((html.match(/bx-gallery-thumb-placeholder/g)||[]).length,9);
 assert.match(html,/Exibir foto 9/);assert.match(html,/Tela cheia/);assert.match(html,/Foto anterior/);assert.match(html,/Próxima foto/);
});
test("responsive gallery SSR emits one portrait candidate selection and no extra thumb requests",()=>{
 const html=renderToStaticMarkup(React.createElement(ListingGallery,{title:"Modelo",photos:["https://images.unsplash.com/photo-model","/demo-stores/vehicle-hatch.svg"]}));
 assert.equal((html.match(/<img\b/g)||[]).length,1);
 assert.match(html,/srcSet=.*480w.*1200w/i);assert.match(html,/sizes="\(max-width: 900px\)/i);
 assert.doesNotMatch(html,/vehicle-hatch.svg/);
 const demo=renderToStaticMarkup(React.createElement(ListingGallery,{title:"Demo",photos:["/demo-stores/vehicle-hatch.svg"]}));
 assert.match(demo,/src="\/demo-stores\/vehicle-hatch.svg"/);assert.doesNotMatch(demo,/srcSet=/i);
});
test("thumb fetches are gated by the main load and viewport; expanded navigation, fallback and keyboard preserved",()=>{
 assert.match(source,/enabled&&visible\?<GalleryImage/);
 assert.match(source,/IntersectionObserver/);
 assert.match(source,/mainReadyKey===photosKey/);
 assert.match(source,/lightboxReadyKey===photosKey/);
 assert.match(source,/fetchPriority=\{thumb\?"low":"high"\}/);
 assert.match(source,/galleryIndex=lightboxOpen\?Math.min\(openedFrom/);
 assert.match(source,/event.key === "Escape"/);assert.match(source,/event.key === "ArrowLeft"/);assert.match(source,/event.key === "ArrowRight"/);
 assert.match(source,/fallbackSources/);assert.match(source,/LISTING_IMAGE_PLACEHOLDER/);
});
