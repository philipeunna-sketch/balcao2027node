import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import ts from "typescript";import {DatabaseSync} from "node:sqlite";
const moduleUrl=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
function compile(file,replacements={}){let s=fs.readFileSync(new URL(file,import.meta.url),"utf8").replaceAll('await import("cloudflare:workers")','({env:globalThis.__storeTestEnv})');for(const[a,b]of Object.entries(replacements))s=s.replaceAll(JSON.stringify(a),JSON.stringify(b));return moduleUrl(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);}
const storeUrl=compile("../db/stores.ts",{"../lib/store-purchase":compile("../lib/store-purchase.ts"),"./customer-auth":moduleUrl("export async function ensureCustomerTables(){}"),"./listing-slugs":moduleUrl("export async function ensureAllListingSlugs(){};export async function ensureListingSlugs(){};export function storeListingKey(a,b){return a+':'+b}")});
const invoiceUrl=compile("../db/invoices.ts"),payUrl=compile("../db/payments.ts");
const provider=moduleUrl(`export async function getMercadoPagoConfiguration(){return globalThis.__provider.config}
export async function createMercadoPagoPix(input){globalThis.__provider.calls++;globalThis.__provider.input=input;return {orderId:String(1000+globalThis.__provider.calls),qrCodeText:'local-fixture',expiresAt:'2099-01-01T00:00:00Z'}}
export async function createMercadoPagoCard(input){globalThis.__provider.calls++;return {orderId:String(1000+globalThis.__provider.calls),status:'APPROVED',cardBrand:'visa',cardLast4:'1234'}}
export async function verifyMercadoPagoPayment(){return globalThis.__provider.verified;}
export function mercadoPagoLocalStatus(s){return s==='APPROVED'?'paid':s==='EXPIRED'?'expired':['REFUNDED','REJECTED','CHARGED_BACK','CANCELLED'].includes(s)?'declined':'pending'}`);
const subUrl=compile("../db/store-subscriptions.ts",{"./stores":storeUrl,"./mercadopago":provider,"./payments":payUrl,"./invoices":invoiceUrl,"../lib/site-url":new URL("../lib/site-url.ts",import.meta.url).href});
const stores=await import(storeUrl),sub=await import(subUrl);
const financeUrl=compile("../db/admin-store-finance.ts",{"./stores":storeUrl,"./invoices":invoiceUrl,"./store-subscriptions":subUrl});
const finance=await import(financeUrl);
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const filename of fs.readdirSync(new URL("../drizzle/",import.meta.url)).filter(f=>f.endsWith(".sql")&&f<="0048_store_subscriptions.sql").sort())sql.exec(fs.readFileSync(new URL("../drizzle/"+filename,import.meta.url),"utf8"));
 sql.exec("INSERT INTO portal_users(id,name,email,password_salt,password_hash,status,created_at,updated_at,account_type,tax_id,whatsapp,verified_at) VALUES(100,'Cliente','customer@example.invalid','s','h','active','2026-01-01','2026-01-01','particular','52998224725','31999999999','')");
 const adapter={prepare(query){let args=[];const q={bind(...v){args=v;return q;},async first(){return sql.prepare(query).get(...args)||null;},async all(){return{results:sql.prepare(query).all(...args)};},async run(){const r=sql.prepare(query).run(...args);return{meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}}}};return q;},async batch(stmts){sql.exec("BEGIN");try{const a=[];for(const s of stmts)a.push(await s.run());sql.exec("COMMIT");return a;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 globalThis.__storeTestEnv={DB:adapter};globalThis.__provider={calls:0,config:{configured:true,enabled:true,mode:"production",accessToken:"APP_USR-test-fixture-not-real",pixEnabled:true,cardEnabled:true},verified:null};
 return sql;
}
const customer={id:100,name:"Cliente",email:"customer@example.invalid",taxId:"52998224725"};
const product={title:"Produto teste",description:"Descrição de teste do produto.",category:"Outros",subcategory:"Outros",priceCents:100,address:"BH",coverImage:"/assets/test.jpg",images:["/assets/test.jpg"],externalUrl:null,attributes:{}};
test("free quotas, pending paid access and multiple isolated models",async()=>{
 const sql=fixture();
 const free=await sub.beginStoreSubscription(customer,"store-free",{});assert.equal(free.store.planCode,"store-free");assert.equal(free.store.adLimit,50);assert.equal(free.planCurrent,true);assert.equal(globalThis.__provider.calls,0);
 await assert.rejects(stores.createManualStoreListing(free.store,product,true),/STORE_FEATURED_LIMIT/);
 for(let i=0;i<49;i++)sql.prepare("INSERT INTO portal_store_listings(id,store_id,title,description,category,subcategory,address,cover_image,created_at,updated_at,status) VALUES(?,?,?,?,?,?,?,?,?,?,'active')").run("p"+i,free.store.id,"Produto","","Outros","Outros","","/test.jpg","","");
 await stores.createManualStoreListing(free.store,product);await assert.rejects(stores.createManualStoreListing(free.store,product),/STORE_LIMIT_REACHED/);
 const pending=await sub.beginStoreSubscription(customer,"store-pro",{});assert.equal(pending.status,"pending");assert.equal(pending.store.planCode,"store-free");assert.equal(globalThis.__provider.calls,0);
 const m1=await stores.saveVirtualStoreFromAdmin({userId:100,email:customer.email,planCode:"store-unlimited",active:true,isDemo:true,name:"Modelo A"}),m2=await stores.saveVirtualStoreFromAdmin({userId:100,email:customer.email,planCode:"store-pro",active:true,isDemo:true,name:"Modelo B"});
 assert.notEqual(m1.id,m2.id);assert.equal((await stores.listModelStores()).length,2);assert.equal((await stores.listVirtualStores()).length,1);assert.equal((await stores.getVirtualStoreByUser(100)).id,free.store.id);
 sql.close();
});
test("payment verification, replay, monthly period, and refund never invent paid access",async()=>{
 const sql=fixture();const pending=await sub.beginStoreSubscription(customer,"store-pro",{});assert.equal(pending.planCurrent,false);assert.equal(pending.status,"pending");assert.equal((await stores.listVirtualStores()).length,0);
 globalThis.__provider.config.mode="test";await assert.rejects(sub.beginStoreSubscription(customer,"store-pro",{method:"PIX"}),/STORE_PAYMENTS_UNAVAILABLE/);assert.equal(globalThis.__provider.calls,0);
 globalThis.__provider.config.mode="production";const checkout=await sub.beginStoreSubscription(customer,"store-pro",{method:"PIX"});assert.equal(checkout.payment.qrCodeText,"local-fixture");assert.equal(checkout.payment.amountCents,9900);assert.equal(globalThis.__provider.calls,1);
 await sub.beginStoreSubscription(customer,"store-pro",{method:"PIX"});assert.equal(globalThis.__provider.calls,1);
 const ref="1001",verified={paid:true,reference:"store-renewal-"+checkout.requestId,status:"APPROVED",amountCents:9900,currency:"BRL",liveMode:true,providerId:ref,paidAt:new Date().toISOString(),paymentMethodId:"pix"};
 assert.equal(await sub.reconcileStorePayment(ref,{...verified,amountCents:1}),false);
 assert.equal(await sub.reconcileStorePayment(ref,{...verified,liveMode:false}),false);
 assert.equal((await stores.getVirtualStoreByUser(100)).planCurrent,false);
 assert.equal(await sub.reconcileStorePayment(ref,verified),true);
 const paid=await stores.getVirtualStoreByUser(100);assert.equal(paid.planCurrent,true);assert.equal(paid.adLimit,200);assert.equal(paid.paymentVerified,1);assert.equal(sql.prepare("SELECT status FROM portal_invoices WHERE listing_id=?").get("store-renewal:"+checkout.requestId).status,"paid");
 const end=paid.planEndsAt;await sub.reconcileStorePayment(ref,verified);assert.equal((await stores.getVirtualStoreByUser(100)).planEndsAt,end);
 const renewal=await sub.beginStoreSubscription(customer,"store-pro",{method:"PIX"});assert.equal(globalThis.__provider.calls,2);
 const verified2={...verified,reference:"store-renewal-"+renewal.requestId,providerId:"1002"};
 assert.equal(await sub.reconcileStorePayment("1002",verified2),true);
 const extended=await stores.getVirtualStoreByUser(100);assert.equal(extended.planEndsAt,sub.nextStoreMonth(end));assert.equal(extended.planStartedAt,paid.planStartedAt);
 await sub.reconcileStorePayment("1002",verified2);assert.equal((await stores.getVirtualStoreByUser(100)).planEndsAt,extended.planEndsAt);
 await sub.reconcileStorePayment("1002",{...verified2,status:"REFUNDED",paid:false});const reverted=await stores.getVirtualStoreByUser(100);assert.equal(reverted.planEndsAt,end);assert.equal(reverted.planCurrent,true);

 await assert.rejects(sub.beginStoreSubscription(customer,"store-free",{}),/STORE_PAID_CURRENT/);
 assert.equal(await sub.reconcileStorePayment(ref,{...verified,status:"REFUNDED",paid:false}),true);
 assert.equal((await stores.getVirtualStoreByUser(100)).planCurrent,false);
 assert.equal(sub.nextStoreMonth("2026-01-31T12:00:00.000Z"),"2026-02-28T12:00:00.000Z");sql.close();
});

test("integrated replacement respects combined quotas and keeps prior feed atomic",async()=>{
 const sql=fixture();const free=(await sub.beginStoreSubscription(customer,"store-free",{})).store;
 for(let i=0;i<49;i++)sql.prepare("INSERT INTO portal_store_listings(id,store_id,title,description,category,subcategory,address,cover_image,created_at,updated_at,status,source) VALUES(?,?,?,?,?,?,?,?,?,?,'active','manual')").run("m"+i,free.id,"Produto","","Outros","Outros","","/test.jpg","","");
 const n=await stores.replaceIntegratedListings(free,[{...product,title:"Feed A"},{...product,title:"Feed B"}]);assert.equal(n,1);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM portal_store_listings WHERE store_id=? AND status='active'").get(free.id).n,50);
 const previous=sql.prepare("SELECT id FROM portal_store_listings WHERE store_id=? AND source='integration'").get(free.id).id;
 sql.exec("CREATE TRIGGER test_feed_failure BEFORE INSERT ON portal_store_listings WHEN NEW.source='integration' BEGIN SELECT RAISE(ABORT,'rollback'); END;");
 await assert.rejects(stores.replaceIntegratedListings(free,[{...product,title:"New Feed"}]));
 assert.equal(sql.prepare("SELECT id FROM portal_store_listings WHERE store_id=? AND source='integration'").get(free.id).id,previous);
 sql.close();
});

test("migration and store writes preserve independent header/offers artwork and clear only on explicit removal",async()=>{
 const sql=fixture();
 // Existing store may predate offer art; migration applies without rewriting prior fields.
 sql.prepare("INSERT INTO portal_virtual_stores(id,user_id,slug,name,description,banner_url,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").run("legacy-banner",100,"legacy-banner","Loja publicada","Descrição anterior","/api/media/header.webp","2026-01-01","2026-01-02");
 const before=sql.prepare("SELECT banner_url,description,updated_at FROM portal_virtual_stores WHERE id=?").get("legacy-banner");
 sql.exec(fs.readFileSync(new URL("../drizzle/0050_store_offer_banner.sql",import.meta.url),"utf8"));
 assert.deepEqual(sql.prepare("SELECT banner_url,description,updated_at FROM portal_virtual_stores WHERE id=?").get("legacy-banner"),before);
 const base={userId:100,email:customer.email,planCode:"store-free",active:true,storeId:"legacy-banner"};
 let store=await stores.saveVirtualStoreFromAdmin({...base,offerBannerUrl:"/api/media/offer.webp"});
 assert.equal(store.bannerUrl,"/api/media/header.webp");assert.equal(store.offerBannerUrl,"/api/media/offer.webp");
 store=await stores.saveVirtualStoreFromAdmin({...base,name:"Nome editado"});assert.equal(store.offerBannerUrl,"/api/media/offer.webp");
 const metadata={slug:store.slug,name:store.name,type:store.type,logoUrl:store.logoUrl,bannerUrl:store.bannerUrl,primaryColor:store.primaryColor,secondaryColor:store.secondaryColor,description:store.description,integrationType:store.integrationType,feedUrl:store.feedUrl,partnerName:store.partnerName,websiteUrl:store.websiteUrl,email:store.email,phone:store.phone,whatsapp:store.whatsapp,socialLinks:store.socialLinks,address:store.address,city:store.city,state:store.state};
 store=await stores.saveVirtualStore(100,{...metadata,bannerUrl:"/api/media/header-new.webp"});
 assert.equal(store.offerBannerUrl,"/api/media/offer.webp");assert.equal(store.bannerUrl,"/api/media/header-new.webp");
 store=await stores.saveVirtualStore(100,{...metadata,bannerUrl:store.bannerUrl,offerBannerUrl:""});
 assert.equal(store.offerBannerUrl,null);assert.equal(store.bannerUrl,"/api/media/header-new.webp");
 store=await stores.saveVirtualStoreFromAdmin({...base,offerBannerUrl:"https://cdn.example.org/offer.png?v=1"});assert.equal(store.offerBannerUrl,"https://cdn.example.org/offer.png?v=1");
 store=await stores.saveVirtualStoreFromAdmin({...base,offerBannerUrl:null});assert.equal(store.offerBannerUrl,null);assert.equal(store.bannerUrl,"/api/media/header-new.webp");
 for(const value of ["javascript:alert(1)","data:text/html,bad","//example.org/a.png","/api/media/../private.png","/api/media/listing%2F..%2Fprivate.png","/api/media/_private_review_abc/x.png","/api/media/file.html","http://example.org/a.png","https://user:password@example.org/a.png"]){assert.throws(()=>stores.normalizeOfferBannerUrl(value));}
 assert.equal(stores.normalizeOfferBannerUrl("/api/media/listing-drafts%2F100%2Fx.webp"),"/api/media/listing-drafts%2F100%2Fx.webp");
 sql.close();
});

test("model store artwork may be local while real owner contact data never leaks",async()=>{
 const sql=fixture();const demo=await stores.saveVirtualStoreFromAdmin({userId:100,email:customer.email,planCode:"store-free",active:true,isDemo:true,name:"Modelo",offerBannerUrl:"/demo-stores/tech-banner.svg",phone:"3133330000",whatsapp:"31999999999",websiteUrl:"https://example.org",socialLinks:{instagram:"https://instagram.com/real"},address:"Endereço privado"});
 assert.equal(demo.offerBannerUrl,"/demo-stores/tech-banner.svg");assert.equal(demo.email,"");assert.equal(demo.whatsapp,"");assert.equal(demo.websiteUrl,null);assert.deepEqual(demo.socialLinks,{});
 sql.prepare("UPDATE portal_virtual_stores SET email=?,phone=?,website_url=? WHERE id=?").run(customer.email,"3133330000","https://example.org",demo.id);
 const publicDemo=await stores.getModelStoreBySlug(demo.slug);assert.equal(publicDemo.email,"");assert.equal(publicDemo.phone,"");assert.equal(publicDemo.websiteUrl,null);
 sql.close();
});

test("admin pending invoice is genuine, monthly, idempotent, owner scoped and never initiates provider payment",async()=>{
 const sql=fixture();
 const made=await sub.requestAdminStoreContract({action:"contract",userId:100,planCode:"store-pro"});assert.ok(made.requestId);assert.equal(globalThis.__provider.calls,0);
 const view=await finance.getAdminStoreFinance({storeId:made.storeId,userId:100});
 assert.equal(view.store.planCurrent,false);assert.equal(view.store.canReactivate,false);assert.equal(view.invoices.length,1);assert.equal(view.invoices[0].status,"pending");assert.equal(view.invoices[0].amountCents,9900);assert.equal(view.invoices[0].startsAt,null);assert.equal(view.renewals[0].requestId,made.requestId);
 assert.deepEqual(view.counts,{registered:1,active:0,pending:1,paymentPending:1});
 const repeat=await sub.requestAdminStoreContract({action:"renew",userId:100,storeId:made.storeId,planCode:"store-pro"});assert.equal(repeat.requestId,made.requestId);assert.equal((await finance.getAdminStoreFinance({storeId:made.storeId})).invoices.length,1);
 const revised=await sub.requestAdminStoreContract({action:"renew",userId:100,storeId:made.storeId,planCode:"store-unlimited"});assert.equal(revised.requestId,made.requestId);assert.equal((await finance.getAdminStoreFinance({storeId:made.storeId})).invoices[0].amountCents,24900);
 await assert.rejects(sub.setAdminStoreAccess({storeId:made.storeId,userId:100,active:true}),e=>e.status===409);
 await assert.rejects(finance.getAdminStoreFinance({storeId:made.storeId,userId:999}),e=>e.status===404);
 const free=await sub.requestAdminStoreContract({action:"contract",userId:100,storeId:made.storeId,planCode:"store-free"});
 assert.ok(free.ok);const switched=await finance.getAdminStoreFinance({storeId:made.storeId});assert.equal(switched.store.planCurrent,true);assert.equal(switched.invoices[0].status,"cancelled");assert.equal(switched.counts.paymentPending,0);assert.equal(globalThis.__provider.calls,0);
 await sub.setAdminStoreAccess({storeId:made.storeId,userId:100,active:false});let suspended=await finance.getAdminStoreFinance({storeId:made.storeId});assert.equal(suspended.store.planCurrent,false);assert.equal(suspended.store.entitlementCurrent,true);assert.equal(suspended.store.canReactivate,true);
 await sub.setAdminStoreAccess({storeId:made.storeId,userId:100,active:true});assert.equal((await finance.getAdminStoreFinance({storeId:made.storeId})).store.planCurrent,true);
 sql.close();
});
test("admin store metrics combine storefront paths and stable product keys without double sessions; model excluded",async()=>{
 const sql=fixture();const store=(await sub.beginStoreSubscription(customer,"store-free",{})).store;
 const demo=await stores.saveVirtualStoreFromAdmin({userId:100,email:customer.email,planCode:"store-free",active:true,isDemo:true,name:"Modelo"});
 const listing=await stores.createManualStoreListing(store,product);
 sql.prepare("UPDATE portal_store_listings SET slug=? WHERE id=?").run("loja-produto",listing);
 sql.prepare("INSERT OR IGNORE INTO portal_listing_slugs(source_key,slug,created_at) VALUES(?,?,?)").run("store:"+store.id+":"+listing,"loja-produto","2026");
 const put=sql.prepare("INSERT INTO portal_analytics_pageviews(id,session_id,path,listing_id,occurred_at) VALUES(?,?,?,?,?)");
 put.run("view-a","session-a","/shop/"+store.slug+"?utm=test",null,"2026");
 put.run("view-b","session-a","/anuncio/loja-produto","store:"+store.id+":"+listing,"2026");
 put.run("view-c","session-b","/loja/"+store.slug+"/anuncio/"+listing,null,"2026");
 put.run("view-d","session-b","/anuncio/loja-produto?ref=test",null,"2026");
 put.run("demo-view","session-c","/shop/"+demo.slug,null,"2026");
 const dto=await finance.listAdminStoresWithMetrics();const actual=dto.stores.find(s=>s.id===store.id),model=dto.stores.find(s=>s.id===demo.id);
 assert.equal(actual.sessions,2);assert.equal(actual.pageviews,4);assert.equal(model.sessions,null);assert.equal(dto.counts.registered,1);
 const selected=await finance.getAdminStoreFinance({storeId:store.id});assert.deepEqual(selected.metrics,{sessions:2,pageviews:4});
 sql.close();
});

test("admin store finance HTTP auth and actor history are real and idempotent",async()=>{
 const sql=fixture();
 const historyUrl=compile("../db/user-history.ts");
 const auth=moduleUrl("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:7,email:'admin@example.invalid'}:null;}");
 const route=await import(compile("../app/api/admin/store-finance/route.ts",{"next/server":new URL("../node_modules/next/server.js",import.meta.url).href,"../../../../db/admin-auth":auth,"../../../../db/admin-store-finance":financeUrl,"../../../../db/store-subscriptions":subUrl,"../../../../db/stores":storeUrl,"../../../../db/user-history":historyUrl,"../../../../lib/site-url":new URL("../lib/site-url.ts",import.meta.url).href}));
 const url="https://jornalbalcao.com.br/api/admin/store-finance";
 const req=(data,authorized=true,origin="https://jornalbalcao.com.br")=>new Request(url,{method:"POST",headers:{origin,"content-type":"application/json",...(authorized?{"x-admin":"1"}:{})},body:JSON.stringify(data)});
 assert.equal((await route.GET(new Request(url))).status,401);
 assert.equal((await route.POST(req({action:"contract",userId:100,planCode:"store-pro"},false))).status,401);
 assert.equal((await route.POST(req({action:"contract",userId:100,planCode:"store-pro"},true,"https://evil.example"))).status,403);
 assert.equal((await route.POST(req({action:"contract",userId:100,planCode:"constructor"}))).status,400);
 const created=await route.POST(req({action:"contract",userId:100,planCode:"store-pro"}));assert.equal(created.status,200);assert.equal(created.headers.get("Cache-Control"),"no-store");const value=await created.json();assert.ok(value.requestId);assert.equal(value.store.planCurrent,false);
 const repeat=await route.POST(req({action:"contract",userId:100,storeId:value.store.id,planCode:"store-pro"}));assert.equal(repeat.status,200);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM portal_user_history WHERE user_id=100").get().n,1);
 const note=sql.prepare("SELECT event_type,detail,actor FROM portal_user_history WHERE user_id=100").get();assert.equal(note.event_type,"store_contract_requested");assert.match(note.actor,/Administrador #7/);assert.match(note.detail,/fatura pendente/);assert.doesNotMatch(note.detail,/example\.invalid/);
 assert.equal(globalThis.__provider.calls,0);
 assert.equal((await route.POST(req({action:"set-access",userId:100,storeId:value.store.id,active:true}))).status,409);
 const financeResponse=await route.GET(new Request(url+"?storeId="+value.store.id+"&userId=999",{headers:{"x-admin":"1"}}));assert.equal(financeResponse.status,404);
 sql.close();
});

test("purchase mode migration preserves old URLs and future classified listings never acquire links",async()=>{
 const sql=fixture(),base={userId:100,email:customer.email,planCode:"store-free",active:true};
 // Start with the old schema, seed actual pre-migration legacy links, then run runtime upgrade.
 sql.exec("INSERT INTO portal_virtual_stores(id,user_id,slug,name,created_at,updated_at) VALUES('legacy',100,'legacy','Legacy','2020','2020')");
 sql.exec("INSERT INTO portal_store_listings(id,store_id,title,description,category,subcategory,address,cover_image,external_url,created_at,updated_at) VALUES('old','legacy','Produto','','Outros','Outros','','/test.jpg','https://example.com/old','2020','2020')");
 let store=await stores.getVirtualStoreByUser(100);assert.equal(store.purchaseMode,"affiliate");
 assert.equal(sql.prepare("SELECT updated_at FROM portal_virtual_stores WHERE id='legacy'").get().updated_at,"2020");
 store=await stores.saveVirtualStoreFromAdmin({...base,storeId:store.id,purchaseMode:"classified"});assert.equal(store.purchaseMode,"classified");
 assert.equal((await stores.getVirtualStoreByUser(100)).purchaseMode,"classified");
 assert.equal(sql.prepare("SELECT external_url FROM portal_store_listings WHERE id='old'").get().external_url,"https://example.com/old");
 const id=await stores.createManualStoreListing(store,{...product,externalUrl:"https://example.com/new"});assert.equal(sql.prepare("SELECT external_url FROM portal_store_listings WHERE id=?").get(id).external_url,null);
 store=await stores.saveVirtualStoreFromAdmin({...base,storeId:store.id,purchaseMode:"affiliate"});
 const direct=await stores.createManualStoreListing(store,{...product,externalUrl:"https://example.com/offer?ref=1"});assert.equal(sql.prepare("SELECT external_url FROM portal_store_listings WHERE id=?").get(direct).external_url,"https://example.com/offer?ref=1");
 assert.equal(stores.safeStorePurchaseUrl("https://user:pass@example.com"),null);assert.throws(()=>stores.normalizeStorePurchaseMode("unknown"),/Modo de compra/);
 await stores.replaceIntegratedListings(store,[{...product,title:"Feed",externalUrl:"https://example.com/feed"}]);
 store=await stores.saveVirtualStoreFromAdmin({...base,storeId:store.id,purchaseMode:"classified"});
 await stores.replaceIntegratedListings(store,[{...product,title:"Feed",externalUrl:"https://example.com/changed"},{...product,title:"New feed",coverImage:"/different.jpg",externalUrl:"https://example.com/new"}]);
 assert.equal(sql.prepare("SELECT external_url FROM portal_store_listings WHERE title='Feed'").get().external_url,"https://example.com/feed");
 assert.equal(sql.prepare("SELECT external_url FROM portal_store_listings WHERE title='New feed'").get().external_url,null);
 const after=await stores.saveVirtualStoreFromAdmin({...base,storeId:store.id,name:"Updated"});assert.equal(after.purchaseMode,"classified");
 sql.close();
});
