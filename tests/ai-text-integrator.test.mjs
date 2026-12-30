import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const encoded=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const mock=encoded(`export async function getAiProviderConnection(){if(!globalThis.__aiText.connection)throw new Error("AI_PROVIDER_NOT_CONFIGURED");return globalThis.__aiText.connection;}
export async function fetchAiProvider(conn,path,init){const e=globalThis.__aiText;e.calls.push({conn,path,payload:JSON.parse(init.body)});if(e.fail)throw Error("Provider error");return Response.json(e.response);}`);
const compiled=ts.transpileModule(source("db/ai-text.ts").replace('from "./ai-integrator-config"','from '+JSON.stringify(mock)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {requestAIText,requestAITextWithConfig,requestAIWebSearch,testTextAIIntegration}=await import(encoded(compiled));
const connection=(provider)=>({provider,model:provider==="openai"?"gpt-5.2":provider==="gemini"?"gemini-test-model":"selected/model",apiKey:"dummy-test-"+provider,baseUrl:"https://example.com/v1"});
const schema={type:"object",properties:{status:{type:"string",enum:["ok"]},title:{type:"string",minLength:3,maxLength:10},price:{type:["integer","null"],minimum:0},tags:{type:"array",maxItems:2,items:{type:"string",maxLength:4}}},required:["status","title","price","tags"],additionalProperties:false};
const request={instructions:"Use apenas os dados fornecidos.",input:"Crie um rascunho",reasoning:{effort:"low"},max_output_tokens:600,text:{format:{type:"json_schema",name:"draft",strict:true,schema}}};
const sample={status:"ok",title:"Teste",price:null,tags:["a"]};
const response=(provider,result,finish)=>provider==="openai"?{status:finish||"completed",output:[{content:[{type:"output_text",text:JSON.stringify(result)}]}]}:provider==="gemini"?{candidates:[{finishReason:finish||"STOP",content:{parts:[{thought:true,text:"não incluir pensamento"},{text:JSON.stringify(result)}]}}]}:{choices:[{finish_reason:finish||"stop",message:{content:JSON.stringify(result)}}]};
function reset(provider,result=sample){const conn=connection(provider);globalThis.__aiText={connection:conn,calls:[],response:response(provider,result)};return globalThis.__aiText;}

test("primary model routes to exactly its native endpoint and never another provider",async()=>{
 for(const provider of ["openai","gemini","tokenshop"]){
  const env=reset(provider);
  assert.deepEqual(JSON.parse(await requestAIText(request)),sample);
  assert.equal(env.calls.length,1);
  const call=env.calls[0];assert.equal(call.conn.provider,provider);assert.equal(call.conn.model,connection(provider).model);
  assert.equal(call.conn.apiKey,"dummy-test-"+provider);
  if(provider==="openai"){assert.equal(call.path,"/responses");assert.equal(call.payload.model,"gpt-5.2");assert.equal(call.payload.store,false);assert.deepEqual(call.payload.text.format.schema,schema);assert.equal(call.payload.max_output_tokens,600);}
  if(provider==="gemini"){assert.equal(call.path,"/models/gemini-test-model:generateContent");assert.equal(call.payload.generationConfig.responseMimeType,"application/json");assert.equal(call.payload.generationConfig.responseJsonSchema.properties.title.maxLength,undefined);assert.match(call.payload.systemInstruction.parts[0].text,/maxLength/);assert.equal(call.payload.contents[0].parts[0].text,"Crie um rascunho");}
  if(provider==="tokenshop"){assert.equal(call.path,"/chat/completions");assert.equal(call.payload.model,"selected/model");assert.equal(call.payload.messages[0].role,"system");assert.match(call.payload.messages[0].content,/Esquema JSON/);assert.equal(call.payload.messages[1].content,"Crie um rascunho");}
 }
 const env=reset("gemini");env.fail=true;
 await assert.rejects(requestAIText(request),/Provider error/);assert.equal(env.calls.length,1);assert.equal(env.calls[0].conn.provider,"gemini");
 env.connection=null;await assert.rejects(requestAIText(request),/AI_PROVIDER_NOT_CONFIGURED/);assert.equal(env.calls.length,1);
});

test("all providers reject missing fields, schema violations, partial content and refusals",async()=>{
 for(const provider of ["openai","gemini","tokenshop"]){
  const env=reset(provider,{...sample,price:-14});
  await assert.rejects(requestAIText(request),/fora do formato/);
  env.response=response(provider,{...sample,tags:["a","b","c"]});await assert.rejects(requestAIText(request),/fora do formato/);
  env.response=response(provider,{...sample,extra:1});await assert.rejects(requestAIText(request),/fora do formato/);
  env.response=response(provider,{status:"ok"});await assert.rejects(requestAIText(request),/fora do formato/);
  env.response=response(provider,sample,provider==="openai"?"incomplete":provider==="gemini"?"MAX_TOKENS":"length");await assert.rejects(requestAIText(request),/incompleta|interrompeu|não concluiu/);
 }
 const env=reset("openai");env.response={output:[{content:[{type:"refusal",refusal:"provider refusal"}]}]};await assert.rejects(requestAIText(request),/recusou/);
 const token=reset("tokenshop");token.response={choices:[{finish_reason:"stop",message:{content:"```json\n"+JSON.stringify(sample)+"\n```"}}]};assert.deepEqual(JSON.parse(await requestAIText(request)),sample);
});

test("vision and web research never omit image or fabricate sourced results",async()=>{
 const imageBody={instructions:"Analise foto real",input:[{role:"user",content:[{type:"input_text",text:"Foto"},{type:"input_image",image_url:"https://media.example.com/image.webp",detail:"high"}]}]};
 let env=reset("gemini","análise");
 env.response={candidates:[{finishReason:"STOP",content:{parts:[{text:"análise"}]}}]};assert.equal(await requestAIText(imageBody),"análise");assert.equal(env.calls[0].payload.contents[0].parts[1].fileData.fileUri,"https://media.example.com/image.webp");
 env=reset("tokenshop");await assert.rejects(requestAIText(imageBody),/analisar imagens/);assert.equal(env.calls.length,0);
 const search={input:"Pesquisar produtos",instructions:"Use fontes",tools:[{type:"web_search"}],tool_choice:"required",include:["web_search_call.action.sources"]};
 env=reset("tokenshop");await assert.rejects(requestAIWebSearch(search),/busca web com fontes verificáveis/);assert.equal(env.calls.length,0);
 env=reset("openai");await assert.rejects(requestAIWebSearch(search),/não executou uma pesquisa/);
 env.response={status:"completed",output:[{type:"web_search_call",action:{sources:[{url:"https://shop.example.com/product"}]}},{content:[{type:"output_text",text:"oferta"}]}]};
 assert.deepEqual(await requestAIWebSearch(search),{text:"oferta",sources:["https://shop.example.com/product"],provider:"openai"});
 env=reset("gemini");await assert.rejects(requestAIWebSearch(search),/fontes verificáveis/);
 env.response={candidates:[{finishReason:"STOP",content:{parts:[{text:"oferta"}]},groundingMetadata:{groundingChunks:[{web:{uri:"https://shop.example.com/product"}}]}}]};
 assert.deepEqual(await requestAIWebSearch(search),{text:"oferta",sources:["https://shop.example.com/product"],provider:"gemini"});assert.deepEqual(env.calls.at(-1).payload.tools,[{googleSearch:{}}]);
 env=reset("openai");await assert.rejects(requestAIText({...imageBody,input:[{role:"user",content:[{type:"input_image",image_url:"http://127.0.0.1/image"}]}]}),/HTTPS pública/);assert.equal(env.calls.length,0);
});

test("integrator tests validate selected model with no mutation or alternate routing",async()=>{
 const env=reset("tokenshop",{status:"ok",message:"Integração confirmada"});
 const result=await testTextAIIntegration(connection("tokenshop"));
 assert.equal(result.ok,true);assert.equal(result.provider,"tokenshop");assert.equal(result.model,"selected/model");assert.equal(env.calls.length,1);
 await assert.rejects(requestAITextWithConfig({...connection("openai"),apiKey:""},request),/AI_PROVIDER_NOT_CONFIGURED/);assert.equal(env.calls.length,1);
});

test("existing text flows use the primary and specialty endpoints remain segregated",()=>{
 const openai=source("db/openai.ts"),discover=source("app/api/discover/generate/route.ts"),listings=source("app/api/listings/route.ts"),deals=source("db/deals-search.ts"),calls=source("app/api/admin/call-campaigns/route.ts"),newsletter=source("app/api/admin/newsletter/campaigns/route.ts");
 assert.match(openai,/return requestAIText\(body\)/);
 assert.match(openai,/getAiProviderConnection\("openai"\)/);
 assert.match(openai,/fetchAiProvider\(connection,"\/images\/edits"/);
 assert.match(discover,/requestAIText/);assert.doesNotMatch(discover,/api\.openai\.com/);
 assert.match(listings,/if \(await hasAiProvider\(\)\)/);
 assert.match(deals,/requestAIWebSearch/);assert.match(deals,/!keys\.has\(key\)/);
 assert.match(calls,/aiState\.explicitPrimary\?requestAIText\(body\):requestAITextWithConfig/);assert.match(calls,/geminiTtsRequest\(tts/);
 assert.doesNotMatch(calls,/generateContent\?key=/);
 assert.match(newsletter,/Nenhum rascunho foi criado/);
});
