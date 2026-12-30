import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const u=p=>new URL(p,import.meta.url).href,data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const react=u("../node_modules/react/index.js"),runtime=u("../node_modules/react/jsx-runtime.js");
function compile(path,imports={}){
 let source=readFileSync(new URL(path,import.meta.url),"utf8").replace(/import "[^"]+\.css";/g,"");
 for(const [key,value] of Object.entries(imports))source=source.replaceAll('"'+key+'"',JSON.stringify(value));
 return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(runtime)));
}
const icon=data("export const BadgeCheck=()=>null,Eye=()=>null,EyeOff=()=>null,MessageCircle=()=>null,ShieldCheck=()=>null,Sparkles=()=>null,ArrowRight=()=>null,Loader2=()=>null;");
const shared=data(`import React from ${JSON.stringify(react)};export function MiniLogo(){return React.createElement('a',{className:'logo'},'LOGO')};export function OptimizedImage({className,src}){return React.createElement('img',{className,src})}`);
const shell=compile("../app/auth-shell.tsx",{react,"lucide-react":icon,"./shared":shared});
const social=compile("../app/entrar/social-login.tsx",{react});
const page=compile("../app/entrar/page.tsx",{react,"lucide-react":icon,"../auth-shell":shell,"./social-login":social});
const {default:Choices,safeCustomerReturnTo,socialLoginMessage}=await import(social);

test("public login uses full split and compact form, no eyebrow/professional links, social before submit",async()=>{
 const {default:Page}=await import(page);
 const html=renderToStaticMarkup(createElement(Page));
 assert.match(html,/class="bx-auth" data-public-login="true"/);assert.match(html,/LOGO/);assert.match(html,/Bem-vindo de volta/);
 assert.doesNotMatch(html,/Área do anunciante|Acesso profissional|\/admin\/login|\/lojista\/login/);
 assert.match(html,/name="email"/);assert.match(html,/name="password"/);assert.match(html,/Manter conectado/);assert.match(html,/Esqueci minha senha/);
 assert.ok(html.indexOf("bx-social-options")<html.indexOf("bx-auth-submit"));assert.match(html,/bx-social-google/);assert.match(html,/bx-social-facebook/);
 assert.match(html,/bx-auth-brand-image/);
 const css=readFileSync(new URL("../app/premium-forms.css",import.meta.url),"utf8");
 assert.match(css,/grid-template-areas:"form image"/);assert.match(css,/grid-template-columns:clamp\(390px,26vw,480px\) minmax\(0,1fr\)/);assert.match(css,/min-height:100svh/);assert.match(css,/\.bx-auth \.bx-social-options\{display:grid;grid-template-columns:repeat\(2/);
});
test("ordinary shared shell retains eyebrow and professional layout when scoped flag absent",async()=>{
 const {AuthShell}=await import(shell);
 const html=renderToStaticMarkup(createElement(AuthShell,{eyebrow:"Área administrativa",title:"Acesso",subtitle:"Texto",titleId:"title",staff:true,footer:"Rodapé"}));
 assert.match(html,/class="bx-auth"/);assert.doesNotMatch(html,/data-public-login/);assert.match(html,/bx-auth-eyebrow/);assert.match(html,/Área administrativa/);
 assert.match(html,/Acesso profissional/);
});
test("providers become real start links only when their own status is true",()=>{
 const html=renderToStaticMarkup(createElement(Choices,{status:{google:true,facebook:false},returnTo:"/anuncio/abc?origem=home"}));
 assert.match(html,/href="https:\/\/jornalbalcao\.com\.br\/api\/customer\/social\/google\/start\?returnTo=%2Fanuncio%2Fabc%3Forigem%3Dhome"/);
 assert.doesNotMatch(html,/href="https:\/\/jornalbalcao\.com\.br\/api\/customer\/social\/facebook/);assert.match(html,/disabled="" class="bx-social-button bx-social-facebook"/);assert.match(html,/Indisponível/);
 const loading=renderToStaticMarkup(createElement(Choices,{status:null,returnTo:"/"}));assert.doesNotMatch(loading,/href=/);assert.match(loading,/Verificando opções/);
});
test("return paths and social errors are validated without exposing arbitrary provider text",()=>{
 for(const unsafe of ["https://evil.example","//evil.example","/\\evil.example","/%5c%5cevil.example","/%2f%2fevil.example"])assert.equal(safeCustomerReturnTo(unsafe),"/minha-conta");
 assert.equal(safeCustomerReturnTo("/anuncio/abc?origem=home#dados"),"/anuncio/abc?origem=home#dados");
 assert.match(socialLoginMessage("cancelled"),/cancelada/);assert.doesNotMatch(socialLoginMessage("<img onerror=alert(1)>"),/img|alert/);
});

test("registration social start uses same provider route without changing ordinary signup shell",()=>{
 const html=renderToStaticMarkup(createElement(Choices,{status:{google:true,facebook:true},returnTo:"/lojista/contratar/store-pro",mode:"register"}));
 assert.match(html,/Cadastrar com Google/);assert.match(html,/Cadastrar com Facebook/);assert.match(html,/https:\/\/jornalbalcao\.com\.br\/api\/customer\/social\/google\/start\?returnTo=%2Flojista%2Fcontratar%2Fstore-pro/);
 const source=readFileSync(new URL("../app/cadastro/page.tsx",import.meta.url),"utf8");assert.match(source,/mode="register"/);assert.doesNotMatch(source,/publicLogin/);assert.match(source,/publicRegistration/);assert.doesNotMatch(source,/eyebrow="Plano gratuito/);
});

test("registration has a separate mirror split with photo left and fields right, mobile form-first",async()=>{
 const {AuthShell}=await import(shell);const html=renderToStaticMarkup(createElement(AuthShell,{publicRegistration:true,eyebrow:"Plano gratuito",title:"Crie sua conta",subtitle:"Cadastro",titleId:"cadastro",footer:"Rodapé"}));
 assert.match(html,/data-public-registration="true"/);assert.doesNotMatch(html,/data-public-login|bx-auth-brand-content/);assert.match(html,/bx-auth-brand-image/);assert.match(html,/Crie sua conta/);
 const css=readFileSync(new URL("../app/premium-forms.css",import.meta.url),"utf8");assert.match(css,/grid-template-areas:"image form"/);assert.match(css,/data-public-registration=true\] \.bx-auth-brand\{display:none\}/);
});


test("configured public authentication image is already rendered on login and registration; no fallback flash",async()=>{
 const {AuthImageProvider,AuthShell}=await import(shell);
 const selected="/api/media/configured-notebook.jpg";
 for(const mode of [{publicLogin:true},{publicRegistration:true}]){
  const html=renderToStaticMarkup(createElement(AuthImageProvider,{image:selected},createElement(AuthShell,{...mode,eyebrow:"Login",title:"Acesso",subtitle:"Texto",titleId:"title",footer:"Rodapé"})));
  assert.match(html,/src="\/api\/media\/configured-notebook.jpg"/);assert.doesNotMatch(html,/banner-home-classificados/);
 }
 const shellSource=readFileSync(new URL("../app/auth-shell.tsx",import.meta.url),"utf8");
 assert.match(shellSource,/if \(configuredImage !== null\) return/);
 for(const [route,kind] of [["entrar","login"],["cadastro","registration"],["cadastro-social","registration"],["admin/login","admin"],["lojista/login","store"]]){
  const layout=readFileSync(new URL("../app/"+route+"/layout.tsx",import.meta.url),"utf8");
  assert.ok(layout.includes('await readAuthImage("'+kind+'")'));assert.match(layout,/<AuthImageProvider image=\{image\}>/);
 }
 const css=readFileSync(new URL("../app/premium-forms.css",import.meta.url),"utf8");
 assert.match(css,/data-public-registration=true\] \.bx-auth-form\{gap:11px;padding-inline:10px\}/);
});

test("admin and retailer login use the same split without social buttons and retain specialized authentication", async()=>{
 for(const [route,title,formField,api,required] of [
  ["admin/login","Acesso administrativo","admin_user","/api/admin/login","Comercial e Telemarketing"],
  ["lojista/login","Bem-vindo à sua loja","email","/api/customer/login","Conheça os planos de loja"]
 ]){
  const file="../app/"+route+"/page.tsx";
  const {default:Page}=await import(compile(file,{react,"lucide-react":icon,"../../auth-shell":shell}));
  const html=renderToStaticMarkup(createElement(Page));
  assert.match(html,/data-public-login="true"/);
  assert.doesNotMatch(html,/bx-auth-brand-content|bx-social-options/);
  assert.ok(html.includes(title));assert.ok(html.includes(required));assert.ok(html.includes('name="'+formField+'"'));
  assert.ok(readFileSync(new URL(file,import.meta.url),"utf8").includes(api));
 }
});
