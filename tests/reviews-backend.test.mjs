import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {DatabaseSync} from 'node:sqlite';
const compile=(source)=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const load=async(source)=>import('data:text/javascript;base64,'+Buffer.from(compile(source)).toString('base64'));
const text=fs.readFileSync(new URL('../db/reviews.ts',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replaceAll('await import("cloudflare:workers")','({env:globalThis.__reviewTest.env})');
globalThis.__reviewMocks={
 listingPath:slug=>"/anuncio/"+slug,storeListingPath:(store,slug)=>"/shop/"+store+"/"+slug,
 getItatiaiaVideoListing:id=>id==="itatiaia-sport-e-cia"?{id,title:"Sport & Cia"}:null,
 videoListingKey:id=>"video:"+id,slugForSourceKey:async key=>key==="video:itatiaia-sport-e-cia"?"sport-e-cia":null,
 listDealById:async id=>id==="demo"?{id,slug:"demo",title:"Demo",isDemo:true,userId:99}:id==="deal1"?{id,slug:"offer",title:"Oferta",publishMode:"direct",userId:99}:null,
 storeReviewMedia:async(bucket,id,files)=>files.map((f)=>{const mid=crypto.randomUUID(),objectKey="_private_review_"+id+"/"+mid+".png";bucket.add(objectKey);return {id:mid,objectKey,contentType:"image/png",size:f.size,kind:"image"};}),
 deleteReviewMedia:async(bucket,files)=>files.forEach(f=>bucket.delete(f.objectKey))
};
const db=await load('const {storeReviewMedia,deleteReviewMedia,getItatiaiaVideoListing,listingPath,storeListingPath,slugForSourceKey,videoListingKey,listDealById}=globalThis.__reviewMocks;\n'+text);
function setup(){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec(`CREATE TABLE portal_users(id INTEGER PRIMARY KEY,name TEXT,email TEXT);
 INSERT INTO portal_users VALUES(1,'Ana da Silva','ana@example.com'),(2,'Loja','loja@example.com'),(3,'Bruno','bruno@example.com');
 CREATE TABLE portal_listings(id TEXT PRIMARY KEY,title TEXT,slug TEXT,user_id INTEGER,status TEXT,expires_at TEXT);
 INSERT INTO portal_listings VALUES('listing1','Carro','carro',2,'active',NULL),('expired','Expired','expired',2,'active','2020-01-01'),('pending','Pendente','pendente',2,'pending',NULL);
 CREATE TABLE portal_virtual_stores(id TEXT PRIMARY KEY,slug TEXT,user_id INTEGER,active INTEGER,is_demo INTEGER,plan_started_at TEXT,plan_ends_at TEXT);
 INSERT INTO portal_virtual_stores VALUES('s1','loja-teste',2,1,0,NULL,NULL);
 CREATE TABLE portal_store_listings(id TEXT,slug TEXT,title TEXT,store_id TEXT,status TEXT);
 INSERT INTO portal_store_listings VALUES('l1','store-car','Loja carro','s1','active');`);
 sqlite.exec(fs.readFileSync(new URL('../drizzle/0045_reviews.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
 const adapter={prepare(sql){let args=[];let stmt={bind(...a){args=a;return stmt},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){return{meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}}};return stmt},async batch(statements){sqlite.exec("BEGIN");try{const results=[];for(const stmt of statements)results.push(await stmt.run());sqlite.exec("COMMIT");return results}catch(e){sqlite.exec("ROLLBACK");throw e}}};
 const BUCKET=new Set();globalThis.__reviewTest={env:{DB:adapter,BUCKET}};return {sqlite,BUCKET};
}
const customer={id:1,name:"Ana da Silva",status:"active"};
const input={kind:"listing",targetId:"listing1",rating:5,comment:"Ótima experiência.",files:[]};
test("moderation, self-review, duplicate protection, public safe DTO, private media, and resubmission",async()=>{
 const {sqlite,BUCKET}=setup();
 const before=await db.getPublicReviews("listing","listing1",customer);
 assert.equal(before.canReview,true);assert.equal(before.summary.count,0);
 assert.equal((await db.getPublicReviews("listing","listing1",{id:2,name:"Loja",status:"active"})).canReview,false);
 await assert.rejects(db.submitReview(input,{id:2,name:"Loja",status:"active"}),e=>e.status===403);
 assert.equal((await db.getPublicReviews("listing","expired",customer)).canReview,true); // still publicly active under the real listing resolver
 for(const targetId of ["pending","nonexistent"])await assert.rejects(db.submitReview({...input,targetId},customer),e=>e.status===404);
 await assert.rejects(db.submitReview({...input,kind:"deal",targetId:"demo"},customer),e=>e.status===404);
 await assert.rejects(db.submitReview({...input,comment:"Me ligue 31999999999"},customer),e=>e.status===400);
 const file=new File([new Uint8Array([1,2])],"foto.png",{type:"image/png"});
 const created=await db.submitReview({...input,files:[file]},customer);assert.equal(created.status,"pending");
 const my=await db.getPublicReviews("listing","listing1",customer);assert.equal(my.reviews.length,0);assert.equal(my.myReview.status,"pending");assert.equal(my.summary.count,0);assert.equal(BUCKET.size,1);
 const mediaId=my.myReview.media[0].id;assert.equal((await db.getReviewMediaForAccess(mediaId)).status,"pending");
 await assert.rejects(db.submitReview(input,customer),e=>e.status===409);
 const admin=await db.listAdminReviews({status:"pending",q:"ana@example.com"});
 assert.equal(admin.total,1);assert.equal(admin.reviews[0].userEmail,"ana@example.com");assert.equal(admin.reviews[0].targetUrl,"/anuncio/carro");
 await db.moderateReview(created.reviewId,"rejected","conteúdo inadequado",7,admin.reviews[0].revision);
 assert.equal((await db.getReviewMediaForAccess(mediaId)).status,"rejected");
 const again=await db.submitReview({...input,resubmit:true,rating:4,files:[file]},customer);
 assert.equal(again.reviewId,created.reviewId);assert.equal(BUCKET.size,1);assert.equal(await db.getReviewMediaForAccess(mediaId),null);
 await assert.rejects(db.moderateReview(created.reviewId,"approved","stale",7,admin.reviews[0].revision),e=>e.status===409);
 const fresh=(await db.listAdminReviews({status:"pending"})).reviews[0];await db.moderateReview(created.reviewId,"approved","private note",7,fresh.revision);
 const published=await db.getPublicReviews("listing","listing1",customer);assert.equal(published.summary.count,1);assert.equal(published.summary.average,4);assert.equal(published.summary.distribution[4],1);assert.equal(published.reviews[0].authorName,"Ana");assert.equal(published.canReview,false);
 assert.ok(!JSON.stringify(published).includes("example.com"));assert.ok(!JSON.stringify(published).includes("private note"));
 assert.equal((await db.getReviewMediaForAccess(published.reviews[0].media[0].id)).status,"approved");
 await assert.rejects(db.submitReview({...input,resubmit:true},customer),e=>e.status===409);
 const reviewed=(await db.listAdminReviews({status:"approved"})).reviews[0];await db.moderateReview(created.reviewId,"rejected","withdrawn",8,reviewed.revision);assert.equal((await db.getPublicReviews("listing","listing1",null)).summary.count,0);
 assert.equal((await db.resolveReviewTarget("listing","store:s1:l1")).ownerUserId,2);assert.equal((await db.resolveReviewTarget("listing","itatiaia-sport-e-cia")).url,"/anuncio/sport-e-cia");assert.equal((await db.resolveReviewTarget("deal","deal1")).url,"/promocoes/offer/avaliacoes");
 sqlite.close();
});
test("failed writes remove stored media and never publish an incomplete review",async()=>{
 const {sqlite,BUCKET}=setup();
 sqlite.exec("CREATE TRIGGER reject_media BEFORE INSERT ON portal_review_media BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
 await assert.rejects(db.submitReview({...input,files:[new File(["image"],"foto.png",{type:"image/png"})]},customer));
 assert.equal(BUCKET.size,0);assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM portal_reviews").get().n,0);
 sqlite.close();
});
