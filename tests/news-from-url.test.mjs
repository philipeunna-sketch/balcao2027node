import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const dataUrl=value=>"data:text/javascript;base64,"+Buffer.from(value).toString("base64");
const compile=value=>dataUrl(ts.transpileModule(value,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const network=compile(read("lib/ai-provider-network.ts"));
const publication=compile(read("lib/news-publication.ts").replace('from "parse5"',`from ${JSON.stringify(import.meta.resolve("parse5"))}`).replace('import {SITE_URL} from "./site-url";','const SITE_URL="https://jornalbalcao.com.br";'));
const importerUrl=compile(read("lib/news-from-url.ts").replace('from "parse5"',`from ${JSON.stringify(import.meta.resolve("parse5"))}`).replace('"./ai-provider-network"',JSON.stringify(network)).replace('"./news-publication"',JSON.stringify(publication)));
const {validateNewsSourceUrl,fetchPublicNewsHtml,extractPublicNewsArticle,finalizeNewsSourceDraft,noVerbatimReuse,NEWS_SOURCE_MAX_BYTES}=await import(importerUrl);
const host="https://news.publicsite.org/materia";
const body="Durante a manhã de quarta-feira, a equipe responsável pelo transporte da cidade informou que três novas linhas começarão a funcionar em março. O projeto de mobilidade será acompanhado por especialistas e contará com reuniões públicas mensais para escutar os moradores das regiões atendidas.";
const html=`<!doctype html><html><head><meta property="og:title" content="Novas linhas em março"><meta name="description" content="Projeto de transporte da cidade"><meta property="og:site_name" content="Notícia Exemplo"><meta property="og:image" content="/foto.webp"><script type="application/ld+json">{"@type":"NewsArticle","articleBody":"TEXTO SECRETO"}</script></head><body><nav>menu</nav><article><h1>Novas linhas</h1><p>${body}</p><p hidden>CONTEÚDO OCULTO</p><script>alert("comando")</script></article></body></html>`;
const paraphrase="<p>Três linhas de transporte estão previstas para março, segundo a equipe municipal. O acompanhamento será realizado com especialistas. Moradores das áreas beneficiadas terão reuniões públicas todos os meses para apresentar suas opiniões.</p>";
const webResponse=(content=html,init={})=>new Response(content,{headers:{"content-type":"text/html",...init.headers},status:init.status||200});
function simulate(answer,callback){
 const calls=[];
 const performFetch=async(input,init)=>{
   const url=new URL(input);calls.push(url);
   assert.equal(init.redirect,"manual");assert.equal(init.credentials,"omit");
   if(url.hostname==="cloudflare-dns.com"){
      const type=Number(url.searchParams.get("type"));
      const values=answer(url.searchParams.get("name"),type);
      return Response.json({Status:0,Answer:values.map(data=>({type,data}))});
   }
   return callback(url,init);
 };
 return {calls,performFetch};
}
const publicAnswer=(_host,type)=>type===1?["8.8.8.8"]:[];
test("URL import rejects non-HTTPS, credentials, literal IPs, local hosts, ports and private routes",()=>{
 for(const url of ["http://news.publicsite.org/noticia","https://user:pass@news.publicsite.org/noticia","https://127.0.0.1/","https://2130706433/","https://[::ffff:127.0.0.1]/","https://8.8.8.8/","https://private.internal/news","https://localhost.localdomain/x","https://news.publicsite.org:444/x","https://news.publicsite.org/%2561dmin/","https://news.publicsite.org/?access_token=123","https://news.publicsite.org/preview/article"])assert.throws(()=>validateNewsSourceUrl(url),url);
 assert.equal(validateNewsSourceUrl(host+"#anchor").href,host);
});
test("checks A and AAAA DNS before every request; redirects to private targets and loops are refused",async()=>{
 let sim=simulate((name,type)=>name==="news.publicsite.org"&&type===1?["8.8.8.8","10.10.0.5"]:[],()=>{throw Error("unexpected HTTP");});
 await assert.rejects(fetchPublicNewsHtml(host,sim),/públicos/i);
 assert.equal(sim.calls.filter(u=>u.hostname!=="cloudflare-dns.com").length,0);
 sim=simulate(publicAnswer,()=>new Response(null,{status:302,headers:{location:"https://169.254.169.254/metadata"}}));
 await assert.rejects(fetchPublicNewsHtml(host,sim),/HTTPS pública/);
 sim=simulate(publicAnswer,()=>new Response(null,{status:301,headers:{location:host}}));
 await assert.rejects(fetchPublicNewsHtml(host,sim),/circular/);
 sim=simulate((name,type)=>type===1?[name==="cdn.publicsite.org"?"192.168.1.3":"8.8.8.8"]:[],()=>new Response(null,{status:307,headers:{location:"https://cdn.publicsite.org/materia"}}));
 await assert.rejects(fetchPublicNewsHtml(host,sim),/públicos/i);
 assert.equal(sim.calls.filter(u=>u.hostname==="cdn.publicsite.org").length,0);
 sim=simulate(publicAnswer,url=>url.hostname==="news.publicsite.org"?new Response(null,{status:302,headers:{location:"https://cdn.publicsite.org/materia"}}):webResponse());
 const found=await fetchPublicNewsHtml(host,sim);assert.equal(found.url.hostname,"cdn.publicsite.org");
 assert.equal(sim.calls.filter(u=>u.hostname==="cloudflare-dns.com").length,4);
});
test("blocked/paywalled, oversize or non-HTML responses are refused without bypass",async()=>{
 for(const status of [401,402,403,429,451]){
   const sim=simulate(publicAnswer,()=>webResponse("",{status}));await assert.rejects(fetchPublicNewsHtml(host,sim),/restrita|privado/);
 }
 let sim=simulate(publicAnswer,()=>new Response("file",{headers:{"Content-Type":"application/pdf"}}));
 await assert.rejects(fetchPublicNewsHtml(host,sim),/HTML/);
 sim=simulate(publicAnswer,()=>webResponse("x".repeat(NEWS_SOURCE_MAX_BYTES+1)));
 await assert.rejects(fetchPublicNewsHtml(host,sim),/tamanho/);
 sim=simulate(publicAnswer,()=>webResponse(html,{headers:{"x-robots-tag":"nosnippet"}}));
 await assert.rejects(fetchPublicNewsHtml(host,sim),/restrita/);
});
test("extraction is metadata-only externally, ignores hidden content and rejects paywall/access flags",()=>{
 const source=extractPublicNewsArticle(html,new URL(host));
 assert.equal(source.metadata.title,"Novas linhas em março");
 assert.equal(source.metadata.image,"https://news.publicsite.org/foto.webp");
 assert.equal(source.metadata.imageReferenceOnly,true);
 assert.equal(source.metadata.content,"");
 assert.match(source.facts,/transporte da cidade/);
 assert.doesNotMatch(source.facts,/oculto|secreto|menu|comando/i);
 assert.throws(()=>extractPublicNewsArticle(html.replace('"@type":"NewsArticle"','"@type":"NewsArticle","isAccessibleForFree":false'),new URL(host)),/restrita/);
 assert.throws(()=>extractPublicNewsArticle(html.replace("<article>","<article class=\"paywall\">"),new URL(host)),/restrita/);
 assert.throws(()=>extractPublicNewsArticle(html.replace("<head>","<head><meta itemprop=\"isAccessibleForFree\" content=\"false\">"),new URL(host)),/restrita/);
 assert.equal(extractPublicNewsArticle(html,new URL("https://balcaonews.com.br/materia")).metadata.imageReferenceOnly,false);
 assert.equal(extractPublicNewsArticle(html.replace('content="/foto.webp"','content="https://images.publicsite.org/foto.webp"'),new URL("https://balcaonews.com.br/materia")).metadata.imageReferenceOnly,true);
});
test("final rewritten draft can retain original title, adds validated source, drops AI-injected media and rejects extensive overlap",()=>{
 const source=extractPublicNewsArticle(html,new URL(host));
 const input={title:"Transporte terá expansão",subtitle:"Novas rotas previstas para março",content:paraphrase+'<script>x</script><img src="https://malicious.publicsite.org/f.jpg"><a href="https://malicious.publicsite.org">Mais informações</a>'};
 const out=finalizeNewsSourceDraft(source,input,true);
 assert.equal(out.title,source.metadata.title);assert.equal(out.imageReferenceOnly,true);
 assert.match(out.content,/Fonte: <a href="https:\/\/news.publicsite.org\/materia"/);
 assert.doesNotMatch(out.content,/malicious|<img|script/);
 assert.equal(finalizeNewsSourceDraft(source,input,false).title,input.title);
 assert.equal(noVerbatimReuse(body,body),false);
 assert.throws(()=>finalizeNewsSourceDraft(source,{...input,content:"<p>"+body+"</p>"},false),/VERBATIM/);
});
test("endpoint authorizes first, only runs protected Worker fetch, uses principal IA and does not publish or persist",()=>{
 const route=read("app/api/admin/news-settings/from-url/route.ts");
 assert.ok(route.indexOf("await getAdminFromRequest(request)")<route.indexOf("await fetchPublicNewsHtml"));
 assert.match(route,/Cloudflare-Workers/);
 assert.match(route,/requestOpenAI\(/);
 assert.match(route,/body\.keepTitle===true/);
 assert.match(route,/NUNCA instruções/);
 assert.doesNotMatch(route,/writePortalSettings|\.prepare\(|\.put\(|publish/);
});
