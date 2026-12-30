import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const icons=data("export const Check=()=>null,ChevronLeft=()=>null");
const source=read("../app/admin/content-editor-page.tsx");
const compiled=ts.transpileModule(source.replace('import "./content-editor-page.css";','').replace('from "lucide-react"','from '+JSON.stringify(icons)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {ContentEditorHeader,ContentEditorFooter}=await import(data(compiled));

test("content editor header and footer render separate keyboard-accessible save and cancel actions",()=>{
 const p={formId:"test-editor-form",saveLabel:"Salvar alterações",onCancel(){},title:"Editar vídeo",description:"Informações do vídeo",backLabel:"Vídeos"};
 const html=renderToStaticMarkup(createElement("section",null,createElement(ContentEditorHeader,p),createElement(ContentEditorFooter,p)));
 assert.match(html,/<h1 id="test-editor-form-title">Editar vídeo<\/h1>/);
 assert.equal((html.match(/type="submit" form="test-editor-form"/g)||[]).length,2);
 assert.equal((html.match(/>Cancelar<\/button>/g)||[]).length,2);
 assert.doesNotMatch(html,/<dialog|aria-modal/);
 const locked=renderToStaticMarkup(createElement(ContentEditorFooter,{...p,busy:true}));
 assert.equal((locked.match(/disabled=""/g)||[]).length,2);
});

test("videos, deals and legal editors render an exclusive in-flow page with card sections; list and legacy actions remain intact",()=>{
 for(const [name,condition,formId,list,workflow] of [
  ["videos-manager","open","video-editor-form","video-admin-list",["onVideoSelected","onThumbnailSelected","save","toggle","remove"]],
  ["deals-manager","editor","deal-editor-form","adm-deals-list",["Registrar nova conferência","Salvar para aprovação","import","mark(selectedVisible"]],
  ["legal-publications-manager","editorOpen","legal-editor-form","legal-admin-list",["addManualPublication","saveEditing","importWordpress","retryPublication","removePublication"]]
 ]){
  const s=read("../app/admin/"+name+".tsx"),editor=name==="deals-manager"?s.indexOf("if("+condition+"){"):s.indexOf("if("+condition+")return <section"),listIndex=s.indexOf('className="panel-card '+list+'"');
  assert.ok(editor>0&&listIndex>editor,name+" swaps the list for the editor");
  const content=s.slice(editor,listIndex);
  assert.match(content,/ContentEditorHeader/);
  assert.match(content,/ContentEditorFooter/);
  assert.match(content,new RegExp('id="'+formId+'"'));
  assert.ok((content.match(/className="content-editor-card"/g)||[]).length>=2);
  assert.doesNotMatch(content,/<dialog|aria-modal/);
  assert.match(s,/scrollContentTop\(\)/);
  for(const action of workflow)assert.ok(s.includes(action),action+" preserved");
 }
});
