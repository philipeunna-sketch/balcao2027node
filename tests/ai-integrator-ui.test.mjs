import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const icons=data("export const Bot=()=>null,CheckCircle2=()=>null,KeyRound=()=>null,Layers=()=>null,RefreshCw=()=>null,ShieldCheck=()=>null;");
const editor=data("export const ContentEditorHeader=()=>null,ContentEditorFooter=()=>null,scrollContentTop=()=>{};");
const realState={primary:"openai",primaryModel:"gpt-test",explicitPrimary:true,encryptionReady:true,chatEnabled:true,chatPrompt:"Atenda com cordialidade.",providers:[
 {id:"openai",configured:true,keyHint:"••••",model:"gpt-test",allowedModels:["gpt-test"],testedModels:[{model:"gpt-test",testedAt:"2026-12-30T10:00:00Z"}]},
 {id:"gemini",configured:true,keyHint:"••••",model:"gemini-test",allowedModels:["gemini-test"],testedModels:[]},
 {id:"tokenshop",configured:false,model:"",allowedModels:[],testedModels:[],baseUrl:"https://api.example.com/v1"}
]};
const reactMock=data("let count=0;export const reset=()=>{count=0};export const useState=initial=>[globalThis.__aiIntegratorUiInitial[count++],()=>{}];export const useEffect=()=>{};export const useMemo=f=>f();");
const mocks=await import(reactMock);
const source=read("../app/admin/ai-integrator.tsx");
const code=ts.transpileModule(source.replace('import "./ai-integrator.css";','').replace('from "react"','from '+JSON.stringify(reactMock)).replace('from "lucide-react"','from '+JSON.stringify(icons)).replace('from "./content-editor-page"','from '+JSON.stringify(editor)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {default:AIIntegrator,aiChatIsReady}=await import(data(code));
function render(state=realState,selected="openai",draft={apiKey:"",baseUrl:"",model:"gpt-test",allowedModels:["gpt-test"]}){
 globalThis.__aiIntegratorUiInitial=[state,selected,draft,[{id:"gpt-test",name:"GPT teste"},{id:"gpt-other",name:"Outro"}],true,"","","","",true,state.chatPrompt];
 mocks.reset();
 try{return renderToStaticMarkup(React.createElement(AIIntegrator,{onBack(){}}));}
 finally{delete globalThis.__aiIntegratorUiInitial;}
}
test("AI Integrator shows provider choices, allowed models, default, test and masked credential in a normal page",()=>{
 const html=render();
 assert.match(html,/OpenAI/);assert.match(html,/Google Gemini/);assert.match(html,/Token Shop/);
 assert.match(html,/type="password"/);assert.match(html,/Chave configurada/);
 assert.match(html,/Modelos permitidos/);assert.match(html,/GPT teste/);assert.match(html,/Outro/);
 assert.ok((html.match(/type="checkbox"/g)||[]).length>=3);
 assert.match(html,/Modelo padrão do provedor/);assert.match(html,/Modelo principal atual/);
 assert.match(html,/Texto testado em/);assert.match(html,/Instruções do atendente com IA/);
 assert.match(html,/Atenda com cordialidade/);
 assert.doesNotMatch(html,/<dialog|aria-modal/);
});
test("Token Shop requires a custom HTTPS URL, shows untested status and never claims native capabilities",()=>{
 const html=render(realState,"tokenshop",{apiKey:"",baseUrl:"https://api.example.com/v1",model:"",allowedModels:[]});
 assert.match(html,/URL base da API HTTPS/);assert.match(html,/type="url"/);
 assert.match(html,/Não testado/);assert.match(html,/compatibilidade de texto não garante pesquisa na web/);
 assert.match(html,/disabled=""[^>]*>\s*Definir como principal/);
});
test("chat readiness requires a configured and tested model unless legacy integration is preserved",()=>{
 assert.equal(aiChatIsReady(realState),true);
 assert.equal(aiChatIsReady({...realState,primary:"gemini",primaryModel:"gemini-test"}),false);
 assert.equal(aiChatIsReady({...realState,chatEnabled:false}),false);
 assert.equal(aiChatIsReady({...realState,explicitPrimary:false,providers:realState.providers.map(p=>p.id==="openai"?{...p,testedModels:[],legacy:true}:p)}),true);
});
test("UI sends allowed models and saved test/primary actions and provides menu access without exposing the old key form",()=>{
 assert.match(source,/action:"save".*allowedModels:draft.allowedModels/);
 assert.match(source,/action:"test",provider:selected,model:draft.model/);
 assert.match(source,/action:"primary",provider:selected,model:draft.model/);
 assert.doesNotMatch(source,/localStorage|sessionStorage|type="text"[^>]*apiKey/);
 const dashboard=read("../app/admin/dashboard-client.tsx");
 assert.match(dashboard,/id: "ai-integrator", label: "AI Integrador"/);
 assert.match(dashboard,/section === "ai-integrator" && <AIIntegrator/);
 assert.doesNotMatch(dashboard,/value="gpt-5.2" readOnly/);
});

test("call campaign retains its legacy Gemini script only until an explicit primary selection",()=>{const route=readFileSync(new URL("../app/api/admin/call-campaigns/route.ts",import.meta.url),"utf8");assert.ok(route.includes("aiState.explicitPrimary?requestAIText(body):requestAITextWithConfig"));assert.ok(route.includes("aiState.explicitPrimary&&!await hasAiProvider()"));});
