import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const source=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const encoded=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");

test("retired JSON synchronization is absent from general settings and no longer requested on dashboard load",()=>{
  const dashboard=source("app/admin/dashboard-client.tsx");
  assert.doesNotMatch(dashboard,/Sincronização rápida de anúncios|Link do endereço para importar os anúncios|Sincronizar anúncios existentes|listingImport|\/api\/admin\/listing-import/);
  assert.match(dashboard,/AiIntegrator|ai-integrator/);
  assert.match(dashboard,/CustomerImport/);
  assert.match(dashboard,/\/anunciar\?admin=1/);
  assert.match(dashboard,/Sincronizar FIPE/);
});

test("cached admin clients cannot start, process or synchronize old external JSON imports",async()=>{
  const routeCode=source("app/api/admin/listing-import/route.ts");
  assert.doesNotMatch(routeCode,/cloudflare:workers|db\/listing-import|writePortalSettings|\.prepare\(/);
  const js=ts.transpileModule(routeCode.replace('from "next/server"','from '+JSON.stringify(new URL("../node_modules/next/server.js",import.meta.url).href)).replace('from "../../../../db/admin-auth"','from '+JSON.stringify(encoded("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1}:null;}"))),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const route=await import(encoded(js));
  const base="https://example.invalid/api/admin/listing-import";
  assert.equal((await route.GET(new Request(base))).status,401);
  assert.equal((await route.GET(new Request(base,{headers:{"x-admin":"1"}}))).status,410);
  for(const action of ["start","process","synchronize"]){
    const request=new Request(base,{method:"POST",headers:{"x-admin":"1","Content-Type":"application/json"},body:JSON.stringify({action,sourceUrl:"https://example.invalid/ads.json",jobId:"old"})});
    const response=await route.POST(request);
    assert.equal(response.status,410);assert.equal(response.headers.get("Cache-Control"),"no-store");
    assert.match((await response.json()).error,/sincronização de anúncios por link JSON foi desativada/);
  }
});

test("public catalogue and AI review use persisted listings, never a remote JSON catalogue",()=>{
  const publicListing=source("db/public-listings.ts");
  const aiReview=source("db/ai-review.ts");
  const dashboard=source("app/admin/dashboard-client.tsx");
  for(const runtime of [publicListing,aiReview,dashboard]){
    assert.doesNotMatch(runtime,/listing_import_url|ow7hfhirtmiiw\.kimi\.page|DEFAULT_LISTINGS_API_URL|startListingImport|synchronizeImportedListings/);
  }
  assert.doesNotMatch(publicListing,/from ["']\.\/listing-import["']/);
  assert.doesNotMatch(aiReview,/fetch\s*\(/);
  assert.match(publicListing,/listStoredListings\(includePending\)/);
  assert.match(publicListing,/listActiveStoreListingsForPortal\(\)/);
  assert.match(publicListing,/listStoredListings\(false,undefined,true\)/);
  assert.match(publicListing,/listActiveStoreListingsForPortal\(3000,true\)/);
  assert.match(publicListing,/searchPublicIndex\(index,query,options\)/);
  assert.match(aiReview,/listStoredListings\(true\)/);
  assert.match(source("db/listings.ts"),/FROM portal_listings/);
  assert.match(source("db/stores.ts"),/FROM portal_store_listings/);
  assert.throws(()=>source("db/listing-import.ts"),{code:"ENOENT"});
});
