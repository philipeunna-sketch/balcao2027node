import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const dataUrl=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const source=readFileSync(new URL("../app/admin/reviews-manager.tsx",import.meta.url),"utf8");
const icons=dataUrl("export const Check=()=>null,X=()=>null,Star=()=>null,ExternalLink=()=>null,RefreshCw=()=>null,ChevronLeft=()=>null,ChevronRight=()=>null,Search=()=>null,Image=()=>null,Video=()=>null;");
const react=new URL("../node_modules/react/index.js",import.meta.url).href,jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const js=ts.transpileModule(source.replace('import "./reviews-manager.css";','').replace('from "react"','from '+JSON.stringify(react)).replace('from "lucide-react"','from '+JSON.stringify(icons)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {default:Manager,ReviewModerationCard,reviewListUrl,safeReviewTarget,reviewMediaUrl,formatReviewDate}=await import(dataUrl(js));
const review={id:"review-123456789",rating:4,comment:"Ótimo atendimento <script>alert(1)</script>",userId:22,userName:"Ana Teste",userEmail:"ana@example.test",targetKind:"listing",targetId:"listing-1",targetTitle:"Imóvel de teste",targetUrl:"/anuncio/imovel-de-teste",status:"pending",createdAt:"2026-12-30T15:00:00Z",moderatedAt:null,reason:null,revision:"opaque-revision-1",media:[{id:"image-123456789",url:"https://untrusted.example/image",type:"image",contentType:"image/jpeg",size:100},{id:"video-123456789",url:"https://untrusted.example/video",type:"video",contentType:"video/mp4",size:300}]};
const props={review,moderation:null,busy:false,onSelect(){},onCancel(){},onReason(){},onConfirm(){}};
test("default moderation queue is pending; supports server search/type/status and page",()=>{
 const initial=new URL(reviewListUrl(),"https://jornalbalcao.com.br");assert.equal(initial.searchParams.get("status"),"pending");assert.equal(initial.searchParams.get("page"),"1");assert.equal(initial.searchParams.get("limit"),"20");assert.equal(initial.searchParams.has("q"),false);
 const filtered=new URL(reviewListUrl("approved","deal"," Ana & oferta ",3),"https://jornalbalcao.com.br");assert.equal(filtered.searchParams.get("status"),"approved");assert.equal(filtered.searchParams.get("kind"),"deal");assert.equal(filtered.searchParams.get("q"),"Ana & oferta");assert.equal(filtered.searchParams.get("page"),"3");
 const html=renderToStaticMarkup(createElement(Manager));assert.match(html,/Avaliações e depoimentos/);assert.match(html,/Pendentes/);assert.match(html,/Carregando avaliações/);assert.match(html,/aria-pressed="true"/);
});
test("admin card escapes text, shows author contact, rating and protected media controls",()=>{
 const html=renderToStaticMarkup(createElement(ReviewModerationCard,props));
 assert.match(html,/Ana Teste/);assert.match(html,/ana@example.test/);assert.match(html,/somente administração/);
 assert.match(html,/4 de 5 estrelas/);assert.match(html,/\/anuncio\/imovel-de-teste/);assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.match(html,/\/api\/reviews\/media\/image-123456789/);assert.match(html,/\/api\/reviews\/media\/video-123456789/);assert.doesNotMatch(html,/untrusted\.example|autoplay|autoPlay/);assert.match(html,/controls=""/);assert.match(html,/preload="none"/);
 assert.equal(formatReviewDate("2026-12-30T15:00:00Z"),"30/12/2026, 12:00");assert.equal(formatReviewDate("invalid"),"—");
});
test("approval/rejection needs explicit confirmation, approved reviews can be withdrawn and reason remains internal",()=>{
 let html=renderToStaticMarkup(createElement(ReviewModerationCard,{...props,review:{...review,status:"approved",targetKind:"deal",targetUrl:"/promocoes/produto",moderatedAt:"2026-12-30T16:00:00Z"}}));
 assert.match(html,/Retirar aprovação/);assert.match(html,/Ver produto\/oferta/);assert.match(html,/Última moderação/);
 html=renderToStaticMarkup(createElement(ReviewModerationCard,{...props,moderation:{id:review.id,status:"rejected",reason:"Motivo de teste",expectedRevision:review.revision}}));
 assert.match(html,/Confirmar rejeição/);assert.match(html,/Motivo interno \(opcional\)/);assert.match(html,/O motivo não será publicado/);assert.match(html,/Motivo de teste/);
 html=renderToStaticMarkup(createElement(ReviewModerationCard,{...props,review:{...review,revision:""}}));assert.match(html,/Atualize a lista para confirmar a versão/);assert.match(html,/disabled=""/);
 assert.match(source,/expectedRevision:pending\.expectedRevision/);assert.match(source,/response\.status===409/);assert.match(source,/Confira a versão mais recente antes de decidir/);
 assert.match(source,/onClick=\{onConfirm\}/);assert.match(source,/method:"POST"/);
});
test("target and media links fail closed for external, private and malformed URLs",()=>{
 for(const url of ["javascript:alert(1)","//evil.example/path","https://evil.example/anuncio/a","/admin/users","/api/reviews/admin","https://user@jornalbalcao.com.br/anuncio/a","/anuncio/../admin/users"])assert.equal(safeReviewTarget(url),null,url);
 assert.equal(safeReviewTarget("https://www.jornalbalcao.com.br/promocoes/produto"),"/promocoes/produto");
 assert.equal(reviewMediaUrl("../media"),null);assert.equal(reviewMediaUrl("valid-123456"),"/api/reviews/media/valid-123456");
 const html=renderToStaticMarkup(createElement(ReviewModerationCard,{...props,review:{...review,targetUrl:"https://evil.example/anuncio/a",media:[{id:"../admin",url:"https://evil.example",type:"image"}]}}));
 assert.doesNotMatch(html,/evil\.example|\.\.\/admin/);
});
