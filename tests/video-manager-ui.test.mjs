import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const u=p=>new URL(p,import.meta.url).href;
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
function compile(p,imports={}){
 let source=read(p).replace(/import ["'][^"']*\.css["'];/g,"");
 for(const [key,value] of Object.entries(imports))source=source.replaceAll(JSON.stringify(key),JSON.stringify(value)).replaceAll("'"+key+"'",JSON.stringify(value));
 return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(u("../node_modules/react/jsx-runtime.js"))));
}
const description=u("../lib/listing-description.ts"),react=u("../node_modules/react/index.js");
const editor=compile("../app/admin/video-description-editor.tsx",{"react":react,"../../lib/listing-description":description});
const input=compile("../lib/admin-video-input.ts",{"./listing-description":description,"./listing-images":u("../lib/listing-images.ts"),"./video-contacts":u("../lib/video-contacts.ts")});
const manager=compile("../app/admin/videos-manager.tsx",{"react":react,"./content-editor-page":data("export const ContentEditorHeader=()=>null,ContentEditorFooter=()=>null,scrollContentTop=()=>{}"),"./owner-select":data("export default ()=>null"),"../../lib/admin-video-upload":u("../lib/admin-video-upload.ts"),"../../lib/listing-url":u("../lib/listing-url.ts"),"../../lib/video-contacts":u("../lib/video-contacts.ts"),"../../lib/listing-description":description,"./video-description-editor":editor});

test("video editor toolbar exposes all formatting commands and editable length/accessibility",async()=>{
 const {default:Editor}=await import(editor);
 const html=renderToStaticMarkup(createElement(Editor,{value:"Descrição antiga",onChange(){}}));
 for(const label of ["Negrito","Itálico","Sublinhado","Alinhar à esquerda","Centralizar","Alinhar à direita","Lista com marcadores","Lista numerada"])assert.ok(html.includes('aria-label="'+label+'"'));
 assert.match(html,/role="textbox"/);assert.match(html,/aria-multiline="true"/);assert.match(html,/20\.000 caracteres/);assert.match(html,/apenas texto sem formatação/);
 const source=read("../app/admin/video-description-editor.tsx");
 assert.match(source,/getData\("text\/plain"\)/);assert.match(source,/cloneRange\(\)/);assert.match(source,/addRange\(saved\.current\)/);
});

test("server persists canonical safe HTML, not raw markup, and preserves legacy text",async()=>{
 const {normalizeAdminVideoInput}=await import(input);
 const base={title:"Vídeo de teste",userId:1,videoUrl:"https://example.com/video.mp4",status:"active"};
 const parse=description=>normalizeAdminVideoInput({...base,description},[]).description;
 assert.equal(parse("Uma descrição antiga\nSegunda linha"),"Uma descrição antiga\nSegunda linha");
 assert.equal(parse('<div style="text-align:right;color:red" onclick="alert(1)">Texto <b>bold</b><img src=x onerror=alert(1)></div><script>alert(1)</script>'),'<p style="text-align:right">Texto <strong>bold</strong></p>');
 assert.equal(parse('<script>alert(1)</script>'),"");
 assert.equal(parse('<p>'+("x".repeat(20000))+'</p>').length,20007);
 assert.throws(()=>parse("x".repeat(20001)),/20.000/);
});

test("video metrics distinguish zero, unavailable, localized amounts and expose all columns",async()=>{
 const {default:Manager,formatVideoMetric}=await import(manager);
 assert.equal(formatVideoMetric(0),"0");assert.equal(formatVideoMetric(10000),"10.000");for(const unavailable of [undefined,null,NaN,-1])assert.equal(formatVideoMetric(unavailable),"—");
 const html=renderToStaticMarkup(createElement(Manager,{}));
 for(const label of ["Sessões","Pageviews","Cliques"])assert.match(html,new RegExp('<th[^>]*>'+label+'</th>'));
 assert.match(html,/dados indisponíveis/);
});
