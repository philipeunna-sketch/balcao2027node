import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement,createRef} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import postcss from "postcss";

const modUrl=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const source=readFileSync(new URL("../app/admin/admin-user-editor-page.tsx",import.meta.url),"utf8")
  .replace('import "./admin-users.css";',"")
  .replace('from "lucide-react"','from '+JSON.stringify(modUrl("export const Check=()=>null,ChevronLeft=()=>null;")));
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
 .replace('from "react/jsx-runtime"','from '+JSON.stringify(new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href));
const {default:Page}=await import(modUrl(js));
const props={
 pageRef:createRef(),editing:false,busy:false,error:"",identity:createElement("label",null,"E-mail",createElement("input",{type:"email",required:true})),
 credentials:createElement("input",{type:"password",required:true}),access:createElement("label",null,createElement("input",{type:"checkbox"}),"Administrador do site"),
 photo:createElement("input",{type:"file"}),summary:createElement("p",null,"Resumo"),newPublicProfile:createElement("input",{name:"public-name"}),onSave(){},onCancel(){}
};
test("user editor is a dedicated page with structured account/access cards and one save form",()=>{
 const html=renderToStaticMarkup(createElement(Page,props));
 assert.match(html,/class="au-editor-page"/);
 assert.match(html,/Central de Usuários/);
 for(const title of ["Dados da conta","Credenciais de acesso","Permissões e comunicação","Avatar e foto do perfil","Resumo da conta","Informações públicas"])assert.ok(html.includes(title),title);
 assert.match(html,/type="submit" form="admin-user-editor-form"/);
 assert.equal((html.match(/<form\b/g)||[]).length,1);
 assert.doesNotMatch(html,/role="dialog"|aria-modal=/);
 assert.match(html,/Administrador do site/);
});
test("editing shows pending/error feedback; save and navigation are blocked during writes, public profile remains independently editable",()=>{
 const html=renderToStaticMarkup(createElement(Page,{...props,editing:true,busy:true,error:"Erro no cadastro",pendingFields:["CPF/CNPJ"],newPublicProfile:undefined,existingPublicProfile:createElement("button",{type:"button"},"Salvar perfil público")}));
 assert.match(html,/Editar usuário/);
 assert.match(html,/role="status">Dados pendentes: CPF\/CNPJ/);
 assert.match(html,/role="alert">Erro no cadastro/);
 assert.match(html,/<fieldset[^>]+disabled/);
 assert.match(html,/Salvar perfil público/);
 assert.match(html,/<\/form><div class="au-profile-existing">/);
 assert.doesNotMatch(html,/Informações públicas/);
});
test("users page retains a hidden list while editing, named cards, and responsive table layouts",()=>{
 const css=postcss.parse(readFileSync(new URL("../app/admin/admin-users.css",import.meta.url),"utf8"));
 const find=(selector)=>{const rows=[];css.walkRules(rule=>{if(rule.selectors.includes(selector))rows.push(rule);});return rows;};
 assert.ok(find(".au-users-list-page[hidden]").some(rule=>rule.nodes.some(node=>node.prop==="display"&&node.value==="none")));
 const editor=find(".au-editor-layout");
 assert.ok(editor.some(rule=>rule.nodes.some(node=>node.prop==="grid-template-columns"&&node.value.includes("1.65fr"))));
 assert.ok(editor.some(rule=>rule.parent.type==="atrule"&&rule.nodes.some(node=>node.prop==="grid-template-columns"&&node.value==="minmax(0,1fr)")));
 assert.ok(find(".au-table tr").some(rule=>rule.parent.type==="atrule"&&rule.nodes.some(node=>node.prop==="display"&&node.value==="grid")));
 assert.ok(find(".au-row-actions").some(rule=>rule.nodes.some(node=>node.prop==="flex-wrap"&&node.value==="wrap")));
});

test("dashboard user create/edit shows selectable avatar thumbnails before the upload and saves selected value",()=>{
 const dashboard=readFileSync(new URL("../app/admin/dashboard-client.tsx",import.meta.url),"utf8");
 const photo=dashboard.slice(dashboard.indexOf("photo={<><DefaultAvatarPicker"),dashboard.indexOf("summary={<dl>",dashboard.indexOf("photo={<><DefaultAvatarPicker")));
 assert.ok(photo.indexOf("<DefaultAvatarPicker")>=0&&photo.indexOf("<DefaultAvatarPicker")<photo.indexOf('type="file"'));
 assert.match(photo,/setUserPhotoFile\(null\)/);assert.match(photo,/setUserPhotoPreview\(url\)/);assert.match(photo,/profileImageUrl:url/);
 assert.match(dashboard,/let profileImageUrl = userDraft.profileImageUrl/);assert.match(dashboard,/method: customerId \? "PUT" : "POST"/);assert.match(dashboard,/JSON.stringify\(\{ \.\.\.userDraft, profileImageUrl/);
});
