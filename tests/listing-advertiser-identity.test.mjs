import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

const file=(name)=>readFileSync(new URL("../app/anuncio/[slug]/"+name,import.meta.url),"utf8");
const source=file("advertiser-identity.tsx");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const moduleSource=compiled.replace(/from "react\/jsx-runtime"/g,`from "${import.meta.resolve("react/jsx-runtime")}"`)
 .replace(/from "react"/g,`from "${import.meta.resolve("react")}"`)
 .replace(/from "lucide-react"/g,`from "${import.meta.resolve("lucide-react")}"`)
 .replace(/import \{ OptimizedImage \} from "\.\.\/\.\.\/shared";/,"const OptimizedImage=({src})=>null;")
 .replace(/import \{ DEFAULT_AVATAR,\s*isSelectableAvatar \} from "\.\.\/\.\.\/\.\.\/lib\/avatar-defaults";/,'const DEFAULT_AVATAR="/assets/avatars/neutral-user-v3.svg";const isSelectableAvatar=(value)=>value===DEFAULT_AVATAR;');
const {AdvertiserIdentity}=await import("data:text/javascript;base64,"+Buffer.from(moduleSource).toString("base64"));
const render=(verification)=>renderToStaticMarkup(React.createElement(AdvertiserIdentity,{name:"Maria",avatar:"",slug:"maria",verification}));

test("advertiser card distinguishes verified contact from mere presence of data and exposes the real profile link",()=>{
 const html=render({profileVerified:true,emailVerified:"true",whatsappVerified:false});
 assert.match(html,/Perfil verificado pelo Balcão/);
 assert.doesNotMatch(html,/is-confirmed[^>]*>[\s\S]*?E-mail[^<]*<\/span><small>Verificado/);
 assert.match(html,/href="\/anunciante\/maria"/);
 assert.doesNotMatch(render(null),/bx-ad-verification-badges/);
 const full=render({profileVerified:true,emailVerified:true,whatsappVerified:true});assert.match(full,/Conta verificada/);
 assert.match(full,/E-mail<\/span><small>Verificado/);assert.match(full,/WhatsApp<\/span><small>Verificado/);
 const existing=renderToStaticMarkup(React.createElement(AdvertiserIdentity,{name:"Maria",avatar:"",slug:"maria",verification:null,account:{registeredSince:"janeiro de 2020",memberDuration:"6 anos",lastAccess:"Há 3 dias",registeredFields:{email:true,phone:true,identity:true}},locality:"Savassi, Belo Horizonte - MG"}));
 assert.match(existing,/No Balcão desde janeiro de 2020/);assert.match(existing,/Último acesso há 3 dias/);assert.match(existing,/Savassi, Belo Horizonte - MG/);
 assert.match(existing,/E-mail<\/span><small>Cadastrado/);assert.doesNotMatch(existing,/is-confirmed|Conta verificada/);
});
test("listing sidebar uses separate price/chat and advertiser card, visibility-gated photo and actual verification",()=>{
 const detail=file("details-client.tsx");
 assert.match(detail,/publicProfile\.visible\.avatar \? publicProfile\.avatar : ""/);
 assert.match(detail,/publicAvatarFallback\(item.sellerAvatar\)/);
 assert.match(detail,/setAdvertiserVerification\(data\?\.verification\|\|null\)/);
 assert.match(detail,/verification=\{!staticVideo && profileReady \? advertiserVerification : null\}/);
 assert.match(detail,/onClick=\{startChat\}/);
 assert.match(detail,/onClick=\{openWhatsApp\}/);
 assert.match(detail,/onClick=\{revealPhone\}/);
 assert.match(detail,/const contactCard[\s\S]*onClick=\{startChat\}[\s\S]*const sellerCard[\s\S]*<AdvertiserIdentity[\s\S]*onClick=\{openWhatsApp\}/);
 assert.match(detail,/\{contactCard\}\{sellerCard\}\{safetyCard\}/);
});
