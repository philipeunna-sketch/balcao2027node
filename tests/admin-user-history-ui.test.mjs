import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const u=p=>new URL(p,import.meta.url).href,data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const source=readFileSync(new URL("../app/admin/user-history.tsx",import.meta.url),"utf8").replace('import "./user-history.css";','').replace('from "react"','from '+JSON.stringify(u("../node_modules/react/index.js"))).replace('from "./admin-navigation"','from '+JSON.stringify(data("export const markAdminEditorDirty=()=>{},clearAdminDirty=()=>{}")));
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(u("../node_modules/react/jsx-runtime.js")));
const {default:History,UserHistoryEventCard,historyDate}=await import(data(output));
test("manual note is private, append-only and dated by backend",()=>{
 const html=renderToStaticMarkup(createElement(History,{userId:1}));
 assert.match(html,/Histórico do anunciante/);assert.match(html,/Registro privado/);assert.match(html,/Não aparece no site público/);assert.match(html,/maxLength="4000"/);assert.match(html,/Data e autor são registrados automaticamente/);assert.match(html,/Registrar observação/);assert.doesNotMatch(html,/Excluir|Editar observação/);
});
test("timeline uses stored time and source, escapes note content and doesn't assume actor",()=>{
 let html=renderToStaticMarkup(createElement(UserHistoryEventCard,{event:{id:"1",createdAt:"2026-12-30",type:"invoice_issued",detail:"<img src=x onerror=alert(1)>",actor:null,source:"derived"}}));
 assert.match(html,/Fatura emitida/);assert.match(html,/30\/12\/2026/);assert.match(html,/Registro de origem/);assert.match(html,/Sistema \/ não registrado/);assert.doesNotMatch(html,/<img /);assert.match(html,/&lt;img/);
 html=renderToStaticMarkup(createElement(UserHistoryEventCard,{event:{id:"2",createdAt:"2026-12-30T03:00:00Z",detail:"Observação",actor:"Ana",type:"note",source:"recorded"}}));
 assert.match(html,/Observação administrativa/);assert.match(html,/Ana/);assert.match(html,/Registrado no histórico/);
 assert.equal(historyDate("2026-02-31"),"Data não registrada");assert.equal(historyDate(""),"Data não registrada");
});
