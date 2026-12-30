import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const source=read("../app/admin/content-editor-workspace.tsx");
const jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const compiled=ts.transpileModule(source.replace('import "./content-editor-workspace.css";',''),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {ContentEditorHeader,ContentEditorFooter,ContentEditorCard}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));

test("dedicated content editors use associated submit controls and cancellable navigation",()=>{
 const props={form:"example",saveLabel:"Salvar página",title:"Editar conteúdo",description:"Descrição",backLabel:"Páginas",busy:false,onBack(){},onCancel(){}};
 const html=renderToStaticMarkup(createElement("section",null,createElement(ContentEditorHeader,props),createElement("form",{id:"example"},createElement(ContentEditorCard,{title:"Conteúdo"},createElement("input",{name:"title"})),createElement(ContentEditorFooter,props))));
 assert.match(html,/<h1>Editar conteúdo<\/h1>/);
 assert.match(html,/<button type="submit" form="example"/);
 assert.equal((html.match(/type="submit"/g)||[]).length,2);
 assert.equal((html.match(/>Cancelar<\/button>/g)||[]).length,2);
 assert.doesNotMatch(html,/<dialog|aria-modal/);
 assert.equal((renderToStaticMarkup(createElement(ContentEditorFooter,{...props,busy:true})).match(/disabled=""/g)||[]).length,2);
});

test("page, landing and call editors replace their lists with card-based workspaces without changing API endpoints",()=>{
 for(const [name,condition,formId,api,features] of [
  ["pages-manager","if (draft)","site-page-editor","/api/admin/site-pages",["pages: next","method: \"PUT\"","contact","Excluir página","Gerar conteúdo com IA"]],
  ["landing-pages-manager","if (draft)","landing-page-editor","/api/admin/landing-pages",["pages: next","facebookPixelId: nextPixel","savedPixel","Abrir versão publicada"]],
  ["call-campaigns-manager","if (editing)","call-builder-form","/api/admin/call-campaigns",["action: \"settings\"","action: \"generate\"","Gerar roteiro e áudio","Baixar áudio","Ligar agora"]],
 ]) {
   const s=read("../app/admin/"+name+".tsx");
   const editorStart=s.indexOf(condition),listStart=s.indexOf('className="admin-section cew-list"')>=0?s.indexOf('className="admin-section cew-list"'):s.indexOf('className="admin-section cew-list cew-call-list"');
   assert.ok(editorStart>0&&listStart>editorStart);
   const editor=s.slice(editorStart,listStart);
   assert.match(editor,/ContentEditorHeader/); assert.match(editor,/ContentEditorFooter/);
   assert.ok(editor.includes('id="'+formId+'"')); assert.match(editor,/ContentEditorCard/);
   assert.doesNotMatch(editor,/<dialog|aria-modal/);
   assert.ok(s.includes(api)); assert.ok(s.includes("scrollAdminTop()"));
   for(const feature of features)assert.ok(s.includes(feature),feature+" preserved");
 }
 const css=read("../app/admin/content-editor-workspace.css");
 assert.match(css,/@media\(max-width:640px\)/);
 assert.match(css,/\.cew-layout\{display:grid/);
 assert.match(css,/\.cew-page \.cew-card/);
});
