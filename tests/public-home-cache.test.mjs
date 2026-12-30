import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../lib/public-home-cache.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {isPublicHomeJsonRequest,normalizePublicHomeJsonVary}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const root="https://jornalbalcao.com.br";
test("exact anonymous initial public JSON cache allowlist, never campaign or refresh",()=>{
 for(const path of ["/api/home-catalog?view=initial","/api/home-deals","/api/home-videos?view=initial"])assert.equal(isPublicHomeJsonRequest(new Request(root+path)),true);
 for(const path of ["/","/api/banners","/api/home-deals?refresh=now","/api/home-catalog?view=more","/api/home-catalog?view=initial&v=1"])assert.equal(isPublicHomeJsonRequest(new Request(root+path)),false);
 for(const h of ["Cookie","Authorization","Range","Origin","If-None-Match","RSC","Next-Router-Prefetch"])assert.equal(isPublicHomeJsonRequest(new Request(root+"/api/home-deals",{headers:{[h]:"1"}})),false,h);
 assert.equal(isPublicHomeJsonRequest(new Request(root+"/api/home-deals",{headers:{"Cache-Control":"no-cache"}})),false);
});
test("only a public JSON success may remove known router Vary, never private, unknown, or Set-Cookie",()=>{
 const request=new Request(root+"/api/home-deals");
 const base={"Content-Type":"application/json","Cache-Control":"public, max-age=0, s-maxage=20","Vary":"RSC, Accept, Next-Router-State-Tree, Accept-Encoding"};
 const response=new Response("{}",{headers:base});
 const headers=new Headers(response.headers);normalizePublicHomeJsonVary(request,response,headers);assert.equal(headers.get("vary"),"Accept-Encoding");
 for(const extra of [{"Cache-Control":"private,no-store"},{"Vary":"RSC,Cookie"},{"Set-Cookie":"a=1"},{"Content-Type":"text/html"},{"Cache-Control":"public,s-maxage=300"}]){
  const r=new Response("{}",{headers:{...base,...extra}});const values=new Headers(r.headers);normalizePublicHomeJsonVary(request,r,values);assert.equal(values.get("vary"),r.headers.get("vary"));
 }
});
