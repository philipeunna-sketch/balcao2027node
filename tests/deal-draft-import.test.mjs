import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const mod=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=s=>mod(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const network=compile(read("lib/ai-provider-network.ts"));
const parse5=JSON.stringify(import.meta.resolve("parse5"));
const publication=compile(read("lib/news-publication.ts").replace('from "parse5"','from '+parse5).replace('import {SITE_URL} from "./site-url";','const SITE_URL="https://jornalbalcao.com.br";'));
const news=compile(read("lib/news-from-url.ts").replace('"parse5"',parse5).replace('"./ai-provider-network"',JSON.stringify(network)).replace('"./news-publication"',JSON.stringify(publication)));
const dealLib=compile(read("lib/deals.ts"));
const dealer=compile(read("lib/deals-from-url.ts").replace('"parse5"',parse5).replace('"./news-from-url"',JSON.stringify(news)).replace('"./ai-provider-network"',JSON.stringify(network)).replace('"./deals"',JSON.stringify(dealLib)));
const aiLib=compile(read("lib/deal-draft-ai.ts").replace('"./deals-from-url"',JSON.stringify(dealer)));
const {extractDealDraft,fetchDealDraft,robotsAllows}=await import(dealer);
const {validatedDealAiInput,buildDealAiRequest,finalizeDealAiDescription}=await import(aiLib);
const original=new URL("https://loja.publicsite.org/produto/caixa?campaign=abc");
const resolved=new URL("https://loja.publicsite.org/produto/caixa");
const product={"@context":"https://schema.org","@type":"Product",name:"Caixa organizadora 10 L",brand:{"@type":"Brand",name:"Marca ABC"},model:"Caixa 10",image:["/foto.jpg","https://cdn.publicsite.org/foto2.webp","https://private.publicsite.org/foto.jpg","https://127.0.0.1/foto.png"],offers:{"@type":"Offer",priceCurrency:"BRL",price:"49.90"},description:"TEXTO EXTERNO NÃO SOLICITADO",additionalProperty:[{name:"Capacidade",value:"10 L"}]};
const html=(p=product,meta="",body="<h1>Caixa organizadora 10 L</h1>")=>`<!doctype html><html><head><meta property="og:site_name" content="Loja Pública"><meta property="og:title" content="Caixa organizadora 10 L">${meta}<script type="application/ld+json">${JSON.stringify(p)}</script></head><body>${body}</body></html>`;
function simulate({dns,robots,web}={}){
 const calls=[];
 const performFetch=async(input,init)=>{
  const url=new URL(input);calls.push(url);
  assert.equal(init.redirect,"manual");assert.equal(init.credentials,"omit");
  if(url.hostname==="cloudflare-dns.com"){const h=url.searchParams.get("name"),type=Number(url.searchParams.get("type"));const values=dns?dns(h,type):type===1?[h==="private.publicsite.org"?"10.0.0.1":"8.8.8.8"]:[];return Response.json({Status:0,Answer:values.map(data=>({type,data}))});}
  if(url.pathname==="/robots.txt")return new Response(robots??"User-agent: *\nAllow: /",{headers:{"content-type":"text/plain; charset=utf-8"}});
  assert.match(new Headers(init.headers).get("user-agent"),/JornalBalcaoImporter/);
  return web?web(url):new Response(html(),{headers:{"content-type":"text/html"}});
 };
 return {calls,performFetch};
}
test("structured product facts and unambiguous BRL total price, without third-party content or auto-selected image",()=>{
 const result=extractDealDraft(html(),original,resolved);
 assert.equal(result.draft.title,"Caixa organizadora 10 L");
 assert.equal(result.draft.merchant,"Loja Pública");assert.equal(result.draft.sourceUrl,original.href);
 assert.equal(result.draft.priceCents,4990);assert.equal(result.draft.description,"");assert.equal(result.draft.imageUrl,"");assert.equal(result.draft.affiliateUrl,"");
 assert.deepEqual(result.facts,["Marca: Marca ABC","Modelo: Caixa 10","Capacidade: 10 L"]);
 assert.doesNotMatch(JSON.stringify(result),/TEXTO EXTERNO/);assert.equal(result.requiresImageAuthorization,true);
 assert.ok(!result.images.some(s=>s.includes("127.0.0.1")));
 assert.equal(extractDealDraft(html({...product,offers:{priceCurrency:"USD",price:"49.90"}}),original,resolved).draft.priceCents,null);
 assert.equal(extractDealDraft(html({...product,offers:[{priceCurrency:"BRL",price:50},{priceCurrency:"BRL",price:40}]}),original,resolved).draft.priceCents,null);
 assert.equal(extractDealDraft(html({...product,offers:{priceCurrency:"BRL",price:30}},'<meta property="product:price:amount" content="50"><meta property="product:price:currency" content="BRL">'),original,resolved).draft.priceCents,null);
 assert.equal(extractDealDraft(html({...product,offers:{priceCurrency:"BRL",price:30,priceValidUntil:"2000-01-01"}}),original,resolved).draft.priceCents,null);
 assert.equal(extractDealDraft(html({"@graph":[product,{...product,offers:{priceCurrency:"BRL",price:"60"}}]}),original,resolved).draft.priceCents,null);
 assert.equal(extractDealDraft(html({...product,offers:{"@type":"AggregateOffer",lowPrice:"49.90",highPrice:"59.90",priceCurrency:"BRL"}}),original,resolved).draft.priceCents,null);
 assert.throws(()=>extractDealDraft(html({type:"Article"}),original,resolved),/metadados/);
 assert.throws(()=>extractDealDraft(html(product,'<meta name="robots" content="noai">'),original,resolved),/consulta automática/);
 assert.throws(()=>extractDealDraft(html(product,"","<main>Faça login para continuar</main>"),original,resolved),/consulta automática/);
});
test("public DNS and robots on origin/redirect; refuse private hosts and inaccessible pages without image download",async()=>{
 let sim=simulate();
 const result=await fetchDealDraft(original.href,sim);
 assert.deepEqual(result.images,["https://loja.publicsite.org/foto.jpg","https://cdn.publicsite.org/foto2.webp"]);
 assert.equal(result.requiresImageAuthorization,true);assert.equal(result.draft.imageUrl,"");
 assert.equal(sim.calls.filter(url=>url.pathname.includes("foto")).length,0);
 sim=simulate({dns:(_host,type)=>type===1?["8.8.8.8","192.168.1.8"]:[]});
 await assert.rejects(fetchDealDraft(original.href,sim),/DNS/);
 assert.equal(sim.calls.filter(url=>url.hostname!=="cloudflare-dns.com").length,0);
 sim=simulate({robots:"User-agent: *\nDisallow: /produto/"});
 await assert.rejects(fetchDealDraft(original.href,sim),/consulta automática/);
 assert.equal(sim.calls.filter(url=>url.pathname.startsWith("/produto/")).length,0);
 sim=simulate({web:()=>new Response(null,{status:302,headers:{location:"https://169.254.169.254/"}})});
 await assert.rejects(fetchDealDraft(original.href,sim),/inválido/);
 sim=simulate({web:()=>new Response("Acesso negado",{status:403,headers:{"content-type":"text/html"}})});
 await assert.rejects(fetchDealDraft(original.href,sim),/acessível/);
 sim=simulate({web:()=>new Response(html(),{headers:{"content-type":"text/html","x-robots-tag":"nosnippet"}})});
 await assert.rejects(fetchDealDraft(original.href,sim),/consulta automática/);
 sim=simulate({web:()=>new Response("x".repeat(2_000_001),{headers:{"content-type":"text/html"}})});
 await assert.rejects(fetchDealDraft(original.href,sim),/tamanho/);
 assert.equal(robotsAllows("User-agent: *\nDisallow: /produto/*\nAllow: /produto/caixa$","/produto/caixa"),true);
 assert.equal(robotsAllows("User-agent: *\nDisallow: /produto/*\nAllow: /produto/caixa$","/produto/caixa?x=1"),false);
 assert.equal(robotsAllows("User-agent: *\nAllow: /\nUser-agent: JornalBalcaoImporter\nDisallow: /","/produto"),false);
});
test("AI draft is short with little evidence, validates scope and new numeric claims, rejects links and HTML",()=>{
 const titleOnly=validatedDealAiInput({title:"Caixa organizadora 10 L"});
 assert.equal(titleOnly.maxWords,65);assert.match(buildDealAiRequest(titleOnly).instructions,/Não invente/);
 const output=finalizeDealAiDescription(JSON.stringify({description:"Caixa organizadora 10 L. Consulte a loja para confirmar especificações e condições."}),titleOnly);
 assert.equal(output.wordCount,12);
 assert.throws(()=>finalizeDealAiDescription(JSON.stringify({description:"Caixa organizadora 10 L, com garantia de 24 meses."}),titleOnly),/UNSUPPORTED_NUMERIC/);
 assert.throws(()=>finalizeDealAiDescription(JSON.stringify({description:"Caixa organizadora 10 L <img src='https://evil.example/x'>"}),titleOnly),/INVALID_AI/);
 assert.throws(()=>finalizeDealAiDescription(JSON.stringify({description:"produto ".repeat(66)}),titleOnly),/LENGTH/);
 assert.throws(()=>validatedDealAiInput({title:"x",facts:["a".repeat(241)]}),/inválidos/);
});
test("new endpoints are admin same-origin, read-only drafts and AI uses configured principal",async()=>{
 const auth=mod("export async function getAdminFromRequest(req){return req.headers.get('x-admin')==='1'?{id:1}:null;}");
 const ai=mod("export async function requestAIText(body){globalThis.__dealAIRequest=body;return JSON.stringify({description:'Produto para consulta. Confirme as informações e condições na loja.'});}");
 const route=compile(read("app/api/admin/deals/ai/route.ts").replace('"../../../../../db/admin-auth"',JSON.stringify(auth)).replace('"../../../../../db/ai-text"',JSON.stringify(ai)).replace('"../../../../../lib/deals-from-url"',JSON.stringify(dealer)).replace('"../../../../../lib/deal-draft-ai"',JSON.stringify(aiLib)));
 const {POST}=await import(route);
 const req=(admin,origin)=>new Request("https://jornalbalcao.com.br/api/admin/deals/ai",{method:"POST",headers:{"content-type":"application/json","x-admin":admin?"1":"0",origin},body:JSON.stringify({title:"Produto"})});
 assert.equal((await POST(req(false,"https://jornalbalcao.com.br"))).status,401);
 assert.equal((await POST(req(true,"https://other.invalid"))).status,403);
 const ok=await POST(req(true,"https://jornalbalcao.com.br"));assert.equal(ok.status,200);assert.match((await ok.json()).description,/na loja/);assert.ok(globalThis.__dealAIRequest);
 delete globalThis.__dealAIRequest;
 for(const file of ["app/api/admin/deals/from-url/route.ts","app/api/admin/deals/ai/route.ts"]){
  const code=read(file);assert.match(code,/getAdminFromRequest\(request\)/);assert.match(code,/origin.*new URL\(request.url\).origin/);
  assert.doesNotMatch(code,/createDeal\(|updateDeal\(|importDeals\(|writePortalSettings\(|\.prepare\(|\.put\(/);
 }
 assert.match(read("app/api/admin/deals/from-url/route.ts"),/Cloudflare-Workers/);
});
