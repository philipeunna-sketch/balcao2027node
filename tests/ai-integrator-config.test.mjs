import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const dataUrl=value=>"data:text/javascript;base64,"+Buffer.from(value).toString("base64");
const compile=value=>dataUrl(ts.transpileModule(value,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const cryptoUrl=compile(read("lib/ai-key-crypto.ts"));
const networkUrl=compile(read("lib/ai-provider-network.ts"));
const settingsUrl=dataUrl("export const readPortalSettings=async()=>structuredClone(globalThis.__aiSettings);export const writePortalSettings=async values=>{globalThis.__aiWrites++;Object.assign(globalThis.__aiSettings,structuredClone(values));};");
const configUrl=compile(read("db/ai-integrator-config.ts").replace('"./settings"',JSON.stringify(settingsUrl)).replace('"../lib/ai-key-crypto"',JSON.stringify(cryptoUrl)).replace('"../lib/ai-provider-network"',JSON.stringify(networkUrl)));
const config=await import(configUrl),network=await import(networkUrl),cryptoModule=await import(cryptoUrl);
const legacy="sk-test-only-legacy-123456789",gemini="gemini-test-only-123456789",token="token-test-only-123456789";
function setup(settings={}) {
  const oldFetch=globalThis.fetch,oldEnv=Object.fromEntries(["AI_INTEGRATOR_ENCRYPTION_KEY","SEO_ENCRYPTION_KEY","BALCAO_R2_ENCRYPTION_KEY"].map(k=>[k,process.env[k]]));
  process.env.AI_INTEGRATOR_ENCRYPTION_KEY="mock-test-key-not-production-123456789";
  delete process.env.SEO_ENCRYPTION_KEY;delete process.env.BALCAO_R2_ENCRYPTION_KEY;
  globalThis.__aiSettings=structuredClone(settings);globalThis.__aiWrites=0;
  let providerCalls=0;
  globalThis.fetch=async(url,init)=>{
    if(String(url).startsWith("https://cloudflare-dns.com/")){
      const type=Number(new URL(url).searchParams.get("type"));
      return Response.json({Status:0,Answer:type===1?[{type:1,data:"8.8.8.8"}]:[]});
    }
    providerCalls++;
    assert.equal(init.redirect,"error");
    assert.ok(init.headers.get("Authorization")||init.headers.get("x-goog-api-key"));
    return Response.json({data:[{id:"model-a"},{id:token}]});
  };
  return {get providerCalls(){return providerCalls},close(){globalThis.fetch=oldFetch;for(const [k,v] of Object.entries(oldEnv))if(v===undefined)delete process.env[k];else process.env[k]=v;delete globalThis.__aiSettings;delete globalThis.__aiWrites;}};
}
test("legacy OpenAI is read-only until authorized save, AES-GCM migration and provider-bound ciphertext",async()=>{
  const t=setup({openai_api_key:legacy});
  try{
    const state=await config.getAiIntegratorState();
    assert.equal(state.primary,"openai");assert.equal(state.providers[0].legacy,true);
    assert.equal(globalThis.__aiWrites,0);assert.doesNotMatch(JSON.stringify(state),/sk-test|fingerprint|enc:ai/);
    assert.deepEqual(await config.getAiProviderConnection(),{provider:"openai",model:"gpt-5.2",apiKey:legacy,baseUrl:"https://api.openai.com/v1"});
    await config.saveAiProvider("gemini",{apiKey:gemini,model:"gemini-test",allowedModels:["gemini-test"]});
    assert.match(globalThis.__aiSettings.openai_api_key,/^enc:ai:v1:/);
    assert.doesNotMatch(JSON.stringify(globalThis.__aiSettings),/sk-test-only|gemini-test-only/);
    assert.equal(await cryptoModule.decryptAiKey(globalThis.__aiSettings.openai_api_key,"openai"),legacy);
    await assert.rejects(cryptoModule.decryptAiKey(globalThis.__aiSettings.openai_api_key,"gemini"));
    assert.notEqual(await cryptoModule.encryptAiKey(legacy,"openai"),globalThis.__aiSettings.openai_api_key);
    assert.equal((await config.getAiProviderConnection()).apiKey,legacy);
  }finally{t.close();}
});
test("only successfully tested exact saved provider credentials, base and allowed model can become primary",async()=>{
  const t=setup();
  try{
    await config.saveAiProvider("tokenshop",{apiKey:token,baseUrl:"https://api.provider.net/v1/",model:"model-a",allowedModels:["model-a","model-b"]});
    await assert.rejects(config.selectAiPrimary("tokenshop","model-a"),/teste/);
    const unsaved=await config.connectionForAiAction("tokenshop",{apiKey:"another-test-key",model:"model-a"});
    assert.equal(unsaved.fingerprint,null);
    assert.equal(await config.recordAiProviderTest("tokenshop","model-a",unsaved.fingerprint),false);
    const saved=await config.connectionForAiAction("tokenshop",{model:"model-a"});
    assert.equal(saved.saved,true);
    assert.equal(await config.recordAiProviderTest("tokenshop","model-a",saved.fingerprint),true);
    await assert.rejects(config.selectAiPrimary("tokenshop","model-b"),/teste/);
    await config.selectAiPrimary("tokenshop","model-a");
    assert.equal((await config.getAiProviderConnection()).model,"model-a");
    const state=await config.getAiIntegratorState();
    assert.deepEqual(state.providers[2].testedModels.map(v=>v.model),["model-a"]);
    assert.doesNotMatch(JSON.stringify(state),/token-test|fingerprint|enc:ai/);
    await assert.rejects(config.saveAiProvider("tokenshop",{baseUrl:"https://different.provider.net/v1",model:"model-a"}),/nova chave/);
    await config.saveAiProvider("tokenshop",{apiKey:"new-secret-test-12345",model:"model-a"});
    assert.equal((await config.getAiIntegratorState()).providers[2].testedAt,null);
    assert.equal(await config.recordAiProviderTest("tokenshop","model-a",saved.fingerprint),false);
    assert.equal(await config.hasAiProvider(),false);
    assert.equal((await config.getAiIntegratorState()).primaryReady,false);
    await assert.rejects(config.getAiProviderConnection(),/AI_PROVIDER_NOT_CONFIGURED/);
  }finally{t.close();}
});
test("encryption key missing fails closed for new writes; clear Gemini does not re-use dedicated TTS credential",async()=>{
  const t=setup({gemini_api_key:"legacy-dedicated-gemini"});
  try{
    delete process.env.AI_INTEGRATOR_ENCRYPTION_KEY;
    assert.equal((await config.getAiIntegratorState()).encryptionReady,false);
    await assert.rejects(config.saveAiProvider("openai",{apiKey:legacy,model:"gpt-5.2"}),/ENCRYPTION_KEY/);
    assert.equal(globalThis.__aiWrites,0);
    process.env.AI_INTEGRATOR_ENCRYPTION_KEY="mock-test-key-not-production-123456789";
    await config.saveAiProvider("gemini",{apiKey:gemini,model:"gemini-test"});
    await config.saveAiProvider("gemini",{clearKey:true});
    assert.equal((await config.getAiIntegratorState()).providers[1].configured,false);
    assert.equal(globalThis.__aiSettings.gemini_api_key,"legacy-dedicated-gemini");
  }finally{t.close();}
});
test("TokenShop rejects internal addresses, non HTTPS, userinfo, redirects and private DNS; model responses cannot echo secrets",async()=>{
  const t=setup();
  try{
    for(const value of ["http://api.provider.net/v1","https://127.0.0.1","https://2130706433","https://[::1]","https://localhost","https://server.internal","https://user:pass@api.provider.net","https://api.provider.net:444","https://api.provider.net/v1?key=x","https://api.provider.net/%2e%2e/"])assert.throws(()=>network.normalizeTokenShopBase(value),/HTTPS/);
    for(const ip of ["169.254.169.254","192.168.0.1","100.64.1.2","::1","fd00::1","::ffff:127.0.0.1","2001:db8::1"])assert.equal(network.publicDnsAddress(ip),false,ip);
    assert.equal(network.publicDnsAddress("2606:4700:4700::1111"),true);
    const conn={provider:"tokenshop",apiKey:token,model:"model-a",baseUrl:"https://api.provider.net/v1"};
    assert.deepEqual(await config.listAiProviderModels(conn),[{id:"model-a",name:"model-a"}]);
    assert.equal(t.providerCalls,1);
    globalThis.fetch=async()=>Response.json({Status:0,Answer:[{type:1,data:"10.0.0.2"}]});
    await assert.rejects(config.fetchAiProvider(conn,"/models"),/endereços públicos/);
    globalThis.fetch=async(url,init)=>{assert.equal(init.redirect,"error");return new Response("upstream echoed "+legacy,{status:401});};
    await assert.rejects(config.fetchAiProvider({provider:"openai",apiKey:legacy,model:"gpt-5.2",baseUrl:"https://evil.net"},"/models"),e=>/HTTP 401/.test(e.message)&&!e.message.includes(legacy));
  }finally{t.close();}
});
test("admin-only API, same-origin writes, no-store and masked result",async()=>{
  const t=setup({openai_api_key:legacy});
  try{
    const stubAuth=dataUrl("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1}:null}");
    const stubText=dataUrl("export async function testTextAIIntegration(){return {ok:true}}");
    const route=await import(compile(read("app/api/admin/ai-integrator/route.ts")
      .replace('"next/server"',JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href))
      .replace('"../../../../db/admin-auth"',JSON.stringify(stubAuth))
      .replace('"../../../../db/ai-integrator-config"',JSON.stringify(configUrl))
      .replace('"../../../../lib/ai-provider-network"',JSON.stringify(networkUrl))
      .replace('"../../../../db/ai-text"',JSON.stringify(stubText))));
    const req=(method,body,admin=true,origin="https://balcao.test")=>new Request("https://balcao.test/api/admin/ai-integrator",{method,headers:{origin,...admin?{"x-admin":"1"}:{}, "content-type":"application/json"},...body?{body:JSON.stringify(body)}:{}});
    assert.equal((await route.GET(req("GET",null,false))).status,401);
    assert.equal((await route.POST(req("POST",{action:"save",provider:"openai",apiKey:token},true,"https://evil.test"))).status,403);
    assert.equal(globalThis.__aiWrites,0);
    const saved=await route.POST(req("POST",{action:"save",provider:"openai",apiKey:token,model:"gpt-5.2"}));
    assert.equal(saved.status,200);assert.equal(saved.headers.get("cache-control"),"no-store");assert.doesNotMatch(await saved.text(),/token-test-only|sk-test-only|enc:ai/);
    assert.equal((await route.POST(req("POST",{action:"primary",provider:"openai",model:"gpt-5.2"}))).status,400);
    const tested=await route.POST(req("POST",{action:"test",provider:"openai",model:"gpt-5.2"}));assert.deepEqual(await tested.json(),{ok:true,provider:"openai",model:"gpt-5.2",saved:true});
    assert.equal((await route.POST(req("POST",{action:"primary",provider:"openai",model:"gpt-5.2"}))).status,200);
  }finally{t.close();}
});

test("Gemini models are paginated with fixed native endpoint and bounded tokens",async()=>{
 const t=setup();
 try{
   const calls=[];
   globalThis.fetch=async(url,init)=>{
     calls.push(String(url));assert.equal(init.headers.get("x-goog-api-key"),gemini);assert.equal(init.redirect,"error");
     const page=new URL(url).searchParams.get("pageToken");
     return Response.json({models:[{name:"models/"+(page?"gemini-b":"gemini-a"),supportedGenerationMethods:["generateContent"]},{name:"models/tts-only",supportedGenerationMethods:["embedContent"]}],nextPageToken:page?"next-token":"next-token"});
   };
   const models=await config.listAiProviderModels({provider:"gemini",apiKey:gemini,model:"",baseUrl:"https://ignored.evil.net"});
   assert.deepEqual(models.map(m=>m.id),["gemini-a","gemini-b"]);assert.equal(calls.length,2);
   assert.ok(calls.every(u=>u.startsWith("https://generativelanguage.googleapis.com/v1beta/models?")));
 }finally{t.close();}
});
