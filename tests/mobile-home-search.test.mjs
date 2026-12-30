import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fetchSearchPreview} from "../lib/public-search-client.ts";
import postcss from "postcss";
test("mobile search normalizes uppercase and accent, sends only public endpoint with same-origin cookies, retries failures",async()=>{
 const calls=[];
 const mock=async(url,options)=>{calls.push([url,options]);if(calls.length===1)throw new TypeError("Network error");return Response.json({data:Array.from({length:6},(_,i)=>({id:String(i),title:"Palio"}))});};
 const result=await fetchSearchPreview(" PÁLIO ",new AbortController().signal,mock);
 assert.equal(result.data.length,5);
 assert.equal(calls.length,2);
 assert.equal(calls[0][0],"/api/public-search?search=palio");
 assert.equal(calls[0][1].credentials,"same-origin");
 assert.equal(calls[0][1].cache,"no-store");
});
test("an aborted mobile search does not retry or show stale suggestions",async()=>{
 const controller=new AbortController();let calls=0;
 await assert.rejects(fetchSearchPreview("Palio",controller.signal,async()=>{calls++;controller.abort();throw new Error("abort");}));
 assert.equal(calls,1);
});
test("mobile sections use square thumbnail lists and publication date without address",()=>{
 const css=postcss.parse(readFileSync(new URL("../app/premium.css",import.meta.url),"utf8"));
 let list;
 css.walkRules(r=>{if(r.parent.type==="atrule"&&r.parent.params==="(max-width:760px)"&&r.selectors.includes(".market-home .home-deals-grid")&&r.selectors.includes(".market-home .latest-news .news-grid"))list=r;});
 assert.ok(list);
 const decl=Object.fromEntries(list.nodes.filter(x=>x.type==="decl").map(x=>[x.prop,x.value]));
 assert.equal(decl["grid-template-columns"],"minmax(0,1fr)");
 assert.equal(decl["grid-auto-flow"],"row");
 assert.equal(decl.overflow,"visible");
 const rows=readFileSync(new URL("../app/home-client.tsx",import.meta.url),"utf8").split("function MobileRows")[1].split("function CatalogPlaceholder")[0];
 assert.match(rows,/width="96" height="96"/);
 assert.match(rows,/<time dateTime=\{item.createdAt\}>\{item.age\}/);
 assert.doesNotMatch(rows,/item.location/);
 const deals=readFileSync(new URL("../app/home-deals.tsx",import.meta.url),"utf8");
 assert.match(deals,/Demonstração/);
 assert.doesNotMatch(deals,/Esta vitrine contém itens de teste/);
});
