import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {storePurchaseLink} from "../lib/store-purchase.ts";
test("classified store and missing external links generate no purchase action; affiliate links retain tracking query",()=>{
 assert.equal(storePurchaseLink("classified","https://shop.example.com/item?tag=affiliate"),"");
 assert.equal(storePurchaseLink("affiliate",null),"");
 assert.equal(storePurchaseLink("affiliate","https://shop.example.com/item?tag=affiliate"),"https://shop.example.com/item?tag=affiliate");
 for(const bad of ["http://example.com/item","https:example.com/item","https://example.com/a b","javascript:alert(1)","//example.com/item","https://user:pass@example.com/","https://localhost/path","https://127.0.0.1/","https://example.internal/item","https://example.com:8443/item"])assert.equal(storePurchaseLink("affiliate",bad),"");
 const api=readFileSync(new URL("../app/api/store-events/route.ts",import.meta.url),"utf8");
 assert.match(api,/storePurchaseLink\(store.purchaseMode,listing.externalUrl\)/);assert.doesNotMatch(api,/store.websiteUrl/);
});
