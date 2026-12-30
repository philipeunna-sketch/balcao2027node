import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
const esm = path => JSON.stringify(new URL(path, import.meta.url).href);
const source = read("../app/admin/project-settings-tabs.tsx");
const compiled = ts.transpileModule(source.replace(/import "[^"]+\.css";/, ""), {
  compilerOptions: {module: ts.ModuleKind.ESNext, jsx:ts.JsxEmit.ReactJSX, target:ts.ScriptTarget.ES2022}
}).outputText.replace('"react"', esm("../node_modules/react/index.js")).replace('"react/jsx-runtime"',esm("../node_modules/react/jsx-runtime.js"));
const {default:Tabs,PROJECT_SETTINGS_TABS}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));
test("settings layout renders every form once, with one selected accessible panel and keyboard navigation",()=>{
 const panels=Object.fromEntries(PROJECT_SETTINGS_TABS.map(({id})=>[id,createElement("form",{id:"form-"+id},createElement("input",{defaultValue:id}))]));
 const html=renderToStaticMarkup(createElement(Tabs,{panels}));
 assert.equal((html.match(/role="tab"/g)||[]).length,7);
 assert.equal((html.match(/role="tabpanel"/g)||[]).length,7);
 assert.equal((html.match(/aria-selected="true"/g)||[]).length,1);
 assert.equal((html.match(/hidden=""/g)||[]).length,6);
 for(const {id} of PROJECT_SETTINGS_TABS){
   assert.equal((html.match(new RegExp('id="form-'+id+'"','g'))||[]).length,1);
   assert.match(html,new RegExp('aria-controls="project-settings-panel-'+id+'"'));
   assert.match(html,new RegExp('aria-labelledby="project-settings-tab-'+id+'"'));
 }
 assert.match(source,/case "ArrowRight"/);assert.match(source,/case "ArrowLeft"/);assert.match(source,/case "Home"/);assert.match(source,/case "End"/);
 assert.match(source,/hidden=\{active !== id\}/);assert.match(source,/\{panels\[id\]\}/);
 const css=read("../app/admin/project-settings-tabs.css");
 assert.match(css,/panel\[hidden\]\s*\{\s*display: none !important/);
});
test("all existing independent settings actions remain available and Bing has a dedicated tab",()=>{
 const dashboard=read("../app/admin/dashboard-client.tsx");
 const cfg=dashboard.slice(dashboard.indexOf("<h1>Configurações do projeto"),dashboard.indexOf('{section === "paginas"'));
 for(const needle of ["saveSettings","AuthImagesSettings","SiteIconSettings","SocialAuthSettings","TransactionalEmailSettings","NewsWordPressSettings","InstagramFeedSettings","VimeoSettings","HeadTagsSettings","BingWebmasterSettings","/api/admin/map-settings","/api/admin/mercadopago-settings","/api/admin/verification-settings","/api/admin/password","/api/admin/mercadopago-test-payment",'setSection("ai-integrator")']) assert.ok(cfg.includes(needle),needle);
 assert.match(cfg,/seo: <>\s*<HeadTagsSettings \/>\s*<BingWebmasterSettings \/>/);
 const css=read("../app/premium.css");assert.match(css,/background: #000 !important/);assert.match(css,/bx-side-item \{ color: #fff !important; \}/);assert.match(css,/overflow-y:auto!important/);
});
