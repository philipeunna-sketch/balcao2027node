import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {BING_SITE,BING_XML_URL,BING_SITEMAPS,validateBingXml,verifiedBingSite,bingTraffic,bingApi} from "../lib/bing-webmaster.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("Bing accepts only a verification file with expected XML structure; rejects markup, HTML, entities, malformed codes",()=>{
 const xml='<?xml version="1.0" encoding="utf-8"?>\n<users><user>258CAD36B9EEE22F1CFDEB4C239D26BB</user></users>';
 assert.equal(validateBingXml(xml),xml);assert.equal(BING_XML_URL,"https://jornalbalcao.com.br/BingSiteAuth.xml");
 for(const bad of ["<html>hello</html>","<!DOCTYPE foo [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><users><user>&x;</user></users>","<users><user>short</user><script/></users>","<users><user>abc</user></users>"])assert.throws(()=>validateBingXml(bad));
});
test("Bing property verification checks only the canonical domain, not other accounts",()=>{
 assert.equal(verifiedBingSite({d:[{Url:"https://elsewhere.example/",IsVerified:true},{Url:BING_SITE,IsVerified:false}]}),false);
 assert.equal(verifiedBingSite({d:[{Url:"https://jornalbalcao.com.br",IsVerified:true}]}),true);
 assert.equal(verifiedBingSite({d:[{Url:"https://www.jornalbalcao.com.br/",IsVerified:true}]}),false);
 assert.throws(()=>verifiedBingSite({error:"bad"}));
});
test("official WCF traffic dates and counts, no fabricated rows from empty or invalid response",()=>{
 assert.deepEqual(bingTraffic({d:[{Date:"/Date(1316156400000-0700)/",Clicks:15,Impressions:100}]}),[{date:new Date(1316156400000).toISOString().slice(0,10),clicks:15,impressions:100}]);
 assert.deepEqual(bingTraffic({d:[]}),[]);
 assert.throws(()=>bingTraffic({d:[{Date:"invalid",Clicks:1,Impressions:2}]}));
});
test("Bing API uses official fixed host, does not disclose other properties, submits only approved sitemaps",async()=>{
 const fixture="fixture-bing-key-123",calls=[];
 const fake=async(url,init)=>{calls.push([new URL(url),init]);return Response.json(init.method==="POST"?{d:null}:{d:[]});};
 await bingApi("GetUserSites",fixture,{},fake);await bingApi("GetRankAndTrafficStats",fixture,{},fake);await bingApi("SubmitFeed",fixture,{feedUrl:BING_SITEMAPS[0]},fake);
 assert.equal(calls[0][0].origin,"https://ssl.bing.com");assert.equal(calls[0][0].searchParams.get("apikey"),fixture);
 assert.equal(calls[1][0].searchParams.get("siteUrl"),BING_SITE);assert.deepEqual(JSON.parse(calls[2][1].body),{siteUrl:BING_SITE,feedUrl:BING_SITEMAPS[0]});assert.equal(calls[2][1].redirect,"error");
 await assert.rejects(()=>bingApi("SubmitFeed",fixture,{feedUrl:"https://other.example/sitemap.xml"},fake),/Sitemap inválido/);
 await assert.rejects(()=>bingApi("GetUserSites",fixture,{},async()=>{throw Error(fixture)}),e=>!e.message.includes(fixture));
});
test("Bing XML serves exact public filename, admin configuration protected and key encrypted",()=>{
 const route=read("app/api/admin/bing-webmaster/route.ts"),data=read("db/bing-webmaster.ts"),publicRoute=read("app/BingSiteAuth.xml/route.ts");
 assert.match(route,/getAdminFromRequest\(request\)/);assert.match(route,/Origem não autorizada/);assert.match(route,/confirmation==="ENVIAR"/);
 assert.match(data,/encryptAiKey\(value.trim\(\),CONTEXT\)/);assert.match(data,/_private_bing_webmaster_key/);
 assert.match(publicRoute,/application\/xml/);assert.match(publicRoute,/xml\?200:404/);
 assert.match(read("app/robots.txt/route.ts"),/sitemap.xml/);assert.match(read("app/admin/dashboard-client.tsx"),/<BingWebmasterSettings\s*\/>/);
});
