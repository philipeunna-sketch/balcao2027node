import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const source=readFileSync(new URL("../app/default-avatar-picker.tsx",import.meta.url),"utf8").replace('import "./default-avatar-picker.css";',"");
const avatarLib=new URL("../lib/avatar-defaults.ts",import.meta.url).href;
const runtime=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "../lib/avatar-defaults"','from '+JSON.stringify(avatarLib)).replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime));
const {default:Picker}=await import("data:text/javascript;base64,"+Buffer.from(result).toString("base64"));
const render=(value,disabled=false)=>renderToStaticMarkup(createElement(Picker,{value,disabled,onChange:()=>{}}));

test("three explicit avatar choices, unknown style neutral, uploaded photo not selected",()=>{
 let html=render("");
 assert.match(html,/aria-pressed="true"[^>]*><img[^>]*neutral-user-v3\.svg/);
 assert.match(html,/Masculino/);assert.match(html,/Feminino/);assert.match(html,/Neutro/);
 assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
 assert.doesNotMatch(render("/api/media/myphoto.webp"),/aria-pressed="true"/);
 html=render("/assets/avatars/female.svg");
 assert.match(html,/aria-pressed="true"[^>]*><img[^>]*female-polo-v2\.webp/);
 assert.match(render("",true),/fieldset[^>]*disabled/);
});
test("profile choice is explicit and separate from account photograph visibility",()=>{
 const editor=readFileSync(new URL("../app/public-profile-editor.tsx",import.meta.url),"utf8");
 assert.match(editor,/DefaultAvatarPicker/);
 assert.match(editor,/avatar:url,visible:\{\.\.\.profile\.visible,avatar:true\}/);
 assert.match(editor,/se desmarcado, será exibido o avatar padrão/);
 const account=readFileSync(new URL("../app/account-shell.tsx",import.meta.url),"utf8");
 assert.match(account,/A foto cadastral é separada da imagem pública/);
});
