import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {listingPurchaseUrlFields,storePurchaseMode,storePurchaseModeLabels} from "../lib/store-purchase-ui.ts";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("classified mode omits links without erasing previously stored affiliate links; affiliate mode optional",()=>{
 const old="https://example.org/produto?ref=abc";
 assert.equal(storePurchaseMode(undefined),"classified");assert.equal(storePurchaseMode("affiliate"),"affiliate");
 assert.deepEqual(listingPurchaseUrlFields("classified",old,old),{});
 assert.deepEqual(listingPurchaseUrlFields("classified","javascript:alert(1)"),{});
 assert.deepEqual(listingPurchaseUrlFields("affiliate",old,old),{});
 assert.deepEqual(listingPurchaseUrlFields("affiliate","http://old.example.org/item","http://old.example.org/item"),{});
 assert.deepEqual(listingPurchaseUrlFields("affiliate","",old),{externalUrl:null});
 assert.deepEqual(listingPurchaseUrlFields("affiliate",""),{externalUrl:null});
 assert.deepEqual(listingPurchaseUrlFields("affiliate",old),{externalUrl:old});
 for(const value of ["javascript:alert(1)","http://example.org","https:example.org","https://user:secret@example.org","https://exa mple.com","https://127.0.0.1/", "https://localhost/", "//example.org"]){assert.throws(()=>listingPurchaseUrlFields("affiliate",value),/HTTPS válido/);}
});
test("customer/admin settings and all listing forms use persisted mode; listing cards link to detail",()=>{
 const customer=read("app/account-shell.tsx"),admin=read("app/admin/store-manager.tsx"),listings=read("app/admin/store-listings-panel.tsx");
 assert.equal((customer.match(/name="purchaseMode"/g)||[]).length,2);
 assert.match(customer,/purchaseMode:storePurchaseMode\(data.get\("purchaseMode"\)\?\?store\?\.purchaseMode\)/);
 assert.match(customer,/storePurchaseMode\(store\?\.purchaseMode\)==="affiliate"&&/);
 assert.match(customer,/\.\.\.purchaseFields/);
 assert.match(customer,/storeListingPath\(store.slug,storeItemSlug\(item\)\)/);
 assert.match(admin,/storePurchaseModeLabels/);assert.match(listings,/purchaseMode==="affiliate"&&/);
 assert.match(listings,/listingPurchaseUrlFields\(isDemo\?"classified":purchaseMode/);
 assert.match(listings,/batch.map\(item=>listingPayload\(item\)\)/);
 assert.match(listings,/storeListingPath\(store.slug,storeItemSlug\(item\)\)/);
 assert.equal(storePurchaseModeLabels.classified,"Somente anúncios");assert.match(storePurchaseModeLabels.affiliate,/botão Comprar/);
});
