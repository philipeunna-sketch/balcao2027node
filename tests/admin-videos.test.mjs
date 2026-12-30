import {resolveR2Fixture} from './r2-local-adapter-fixture.mjs';
import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';import ts from 'typescript';
import {videoUploadMetadata,validateVideoUploadSignature,MAX_VIDEO_BYTES} from '../lib/admin-video-upload.ts';
import {mediaByteRange} from '../lib/media-range.ts';
test('video uploads accept MIME fallbacks and reject empty, oversized or mismatched files',()=>{
 assert.equal(videoUploadMetadata('CLIP.MP4','',1024).contentType,'video/mp4');assert.equal(videoUploadMetadata('clip.webm','application/octet-stream',1024).kind,'video');
 assert.throws(()=>videoUploadMetadata('clip.mov','video/quicktime',1024));assert.throws(()=>videoUploadMetadata('clip.mp4','video/mp4',0));assert.throws(()=>videoUploadMetadata('clip.mp4','video/mp4',MAX_VIDEO_BYTES+1));
 validateVideoUploadSignature('video/mp4',Buffer.from('000000186674797069736f6d00000000','hex'));validateVideoUploadSignature('video/webm',Buffer.from('1a45dfa3','hex'));assert.throws(()=>validateVideoUploadSignature('video/mp4',Buffer.from('not a video')));
});
test('video ranges handle seeking, suffix and invalid ranges',()=>{assert.deepEqual(mediaByteRange('bytes=10-19',100),{offset:10,length:10});assert.deepEqual(mediaByteRange('bytes=10-',100),{offset:10,length:90});assert.deepEqual(mediaByteRange('bytes=-10',100),{offset:90,length:10});assert.deepEqual(mediaByteRange('bytes=0-999',100),{offset:0,length:100});for(const range of ['bytes=100-','bytes=20-10','bytes=-0','bytes=0-1,4-5','broken'])assert.equal(mediaByteRange(range,100),null);});
const dataModule=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
function compile(path,replacements={}){let source=fs.readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('await import("cloudflare:workers")','({env:globalThis.__videoTestEnv})').replaceAll("await import('cloudflare:workers')",'({env:globalThis.__videoTestEnv})');source=resolveR2Fixture(source);for(const[a,b]of Object.entries(replacements))source=source.replaceAll(JSON.stringify(a),JSON.stringify(b)).replaceAll("'"+a+"'",JSON.stringify(b));return dataModule(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);}
test('authenticated upload → stored video → admin record → slug → range playback',async()=>{
 const sqlite=new DatabaseSync(':memory:');for(const path of fs.readdirSync(new URL('../drizzle/',import.meta.url)).filter(p=>p.endsWith('.sql')).sort())sqlite.exec(fs.readFileSync(new URL('../drizzle/'+path,import.meta.url),'utf8'));
 const db={prepare(sql){let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){const r=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};}};return s;},async batch(statements){sqlite.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const objects=new Map();globalThis.__videoTestEnv={DB:db,BUCKET:{async createMultipartUpload(){throw new Error("Unexpected multipart in small fixture");},async put(key,body,options){assert.ok(!(body instanceof ReadableStream),"R2 needs a known-length value");const bytes=Buffer.from(await new Response(body).arrayBuffer());objects.set(key,{bytes,options});},async get(key,options){const item=objects.get(key);if(!item)return null;const bytes=options?.range?item.bytes.subarray(options.range.offset,options.range.offset+options.range.length):item.bytes;return {body:new Blob([bytes]).stream(),size:item.bytes.length,httpEtag:'"video-test"',writeHttpMetadata(h){h.set('content-type',item.options.httpMetadata.contentType);}};}}};
 const fileUrl=p=>new URL(p,import.meta.url).href;
 const next=fileUrl('../node_modules/next/server.js'),images=fileUrl('../lib/listing-images.ts'),urlHelper=fileUrl('../lib/listing-url.ts');
 const videos=compile('../app/itatiaia-videos.ts',{'../lib/listing-url':urlHelper});
 const slugs=compile('../db/listing-slugs.ts',{'../app/itatiaia-videos':videos,'../lib/listing-url':urlHelper});
 const listingReader=dataModule(`export async function ensureListingTables(){};export async function findStoredListingById(id){return globalThis.__videoTestEnv.DB.prepare('SELECT *,cover_image AS coverImage,attributes_json AS attributesJson,created_at AS createdAt FROM portal_listings WHERE id=?').bind(id).first();}`);
 sqlite.exec("INSERT INTO portal_users(id,name,email,password_salt,password_hash,status,created_at,updated_at,account_type,tax_id,whatsapp,verified_at) VALUES(1,'Owner','owner@test.com','s','h','active','2026-01-01','2026-01-01','individual','11111111111','','2026-01-01')");
 const profiles=compile('../db/public-profiles.ts',{'../lib/public-profile':fileUrl('../lib/public-profile.ts')});
 const metrics=compile('../db/video-metrics.ts',{'../lib/video-contacts':fileUrl('../lib/video-contacts.ts')});
 const service=compile('../db/admin-videos.ts',{'./video-metrics':metrics,'./invoices':compile('../db/invoices.ts'),'./public-profiles':profiles,'./listings':listingReader,'./listing-slugs':slugs,'../lib/listing-images':images,'../lib/video-contacts':fileUrl('../lib/video-contacts.ts')});
 const authUrl=compile('../db/admin-auth.ts'),auth=await import(authUrl);await auth.ensureAdminTables();sqlite.prepare("INSERT INTO portal_admins(id,email,password_salt,password_hash,role,status,created_at,updated_at) VALUES(1,'video@example.com','unused','unused','admin','active','2026-01-01','2026-01-01')").run();
 const token='local-video-test-token',hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('base64');sqlite.prepare('INSERT INTO portal_admin_sessions VALUES(?,?,?,?)').run(hash,1,'2099-01-01','2026-01-01');
 const input=compile('../lib/admin-video-input.ts',{'./listing-images':images,'./video-contacts':fileUrl('../lib/video-contacts.ts'),'./listing-description':fileUrl('../lib/listing-description.ts')});
 const settings=dataModule('export async function readPortalSettings(){return {categories:[{name:"Veículos",subs:["Carros"]}]};}');
 const invalidate=dataModule('export function invalidatePublicListingsCache(){}');const categories=fileUrl('../app/categories.ts');
 const upload=await import(compile('../app/api/admin/video-upload/route.ts',{'next/server':next,'../../../../db/admin-auth':authUrl,'../../../../lib/admin-video-upload':fileUrl('../lib/admin-video-upload.ts'),'../../../../lib/store-video-stream':fileUrl('../lib/store-video-stream.ts')}));
 const route=await import(compile('../app/api/admin/videos/route.ts',{'../../../../db/public-profiles':profiles,'next/server':next,'../../../../db/admin-auth':authUrl,'../../../../db/admin-videos':service,'../../../../db/settings':settings,'../../../../db/public-listings':invalidate,'../../../categories':categories,'../../../itatiaia-videos':videos,'../../../../lib/listing-url':urlHelper,'../../../../lib/admin-video-input':input}));
 const media=await import(compile('../app/api/media/[key]/route.ts',{'../../../../lib/media-range':fileUrl('../lib/media-range.ts')}));
 const origin='https://jornalbalcao.com.br',headers={origin,cookie:`balcao_admin_session=${token}`};
 const request=(path,method='GET',body,extra={})=>new Request(origin+path,{method,headers:{...headers,...extra},body});
 const bytes=fs.readFileSync(new URL('./fixtures/admin-upload.mp4',import.meta.url));
 const form=()=>{const f=new FormData();f.set('file',new File([bytes],'Teste.MP4',{type:'application/octet-stream'}));return f;};
 assert.equal((await upload.POST(new Request(origin+'/api/admin/video-upload',{method:'POST',body:form()}))).status,401);
 assert.equal((await upload.POST(request('/api/admin/video-upload','POST',form(),{origin:'https://evil.com'}))).status,403);
 const uploaded=await upload.POST(request('/api/admin/video-upload','POST',form()));assert.equal(uploaded.status,200);const result=await uploaded.json();assert.equal(result.kind,'video');assert.match(result.url,/\.mp4$/);
 const rawUpload=await upload.POST(request('/api/admin/video-upload','POST',bytes,{'content-type':'video/mp4','x-video-file-name':'camera.MP4','x-video-file-size':String(bytes.length)}));assert.equal(rawUpload.status,200);assert.match((await rawUpload.json()).url,/\.mp4$/);
 const empty=new FormData();empty.set('file',new File([],'empty.mp4',{type:'video/mp4'}));assert.equal((await upload.POST(request('/api/admin/video-upload','POST',empty))).status,400);
 const body={userId:1,title:'Vídeo de teste de cadastro',description:'Descrição preservada',category:'Veículos',subcategory:'Carros',videoUrl:result.url,videoType:'upload',thumbnailUrl:'',status:'active',videoContacts:{phone:'(31) 3333-2222',whatsapp:'+55 (31) 99876-5432',website:'example.com',instagram:'https://instagram.com/teste',facebook:'https://facebook.com/teste',telegram:'https://t.me/teste'}};
 const save=b=>route.POST(request('/api/admin/videos','POST',JSON.stringify(b),{'content-type':'application/json'}));
 assert.equal((await save({...body,videoUrl:'/api/media/video-00000000-0000-0000-0000-000000000000.mp4'})).status,400);
 assert.equal((await save({...body,videoUrl:'javascript:/api/media/bad'})).status,400);
 assert.equal((await save({...body,userId:0})).status,400);assert.equal((await save({...body,userId:9999})).status,400);
 const saved=await save(body);assert.equal(saved.status,201);const video=(await saved.json()).video;assert.equal(video.videoUrl,result.url);assert.ok(video.slug);assert.equal(video.title,body.title);
 const persisted=sqlite.prepare('SELECT * FROM portal_listings WHERE id=?').get(video.id);assert.equal(persisted.status,'active');assert.equal(persisted.user_id,1);assert.equal(JSON.parse(persisted.attributes_json).videoUrl,result.url);assert.equal(JSON.parse(persisted.attributes_json).videoContactWhatsapp,'31998765432');assert.equal(persisted.whatsapp,'');assert.equal(video.videoContacts.whatsapp,'31998765432');
 sqlite.prepare("INSERT INTO portal_analytics_pageviews(id,session_id,path,listing_id,occurred_at) VALUES(?,?,?,?,?)").run("video-test-view","video-test-session","/anuncio/"+video.slug,video.id,"2026-01-01");
 sqlite.prepare("INSERT INTO portal_listing_contact_events(id,listing_id,owner_user_id,actor_key,event_type,created_at) VALUES(?,?,?,?,?,?)").run("video-test-contact",video.id,1,"anonymous-video-test","phone_reveal","2026-01-01");
 const listed=await route.GET(request('/api/admin/videos'));assert.equal(listed.status,200);const listedVideo=(await listed.json()).videos.find(v=>v.id===video.id);assert.equal(listedVideo.videoUrl,result.url);assert.equal(listedVideo.videoContacts.telegram,'https://t.me/teste');assert.deepEqual(listedVideo.analytics,{sessions:1,pageviews:1,clicks:1,contactClicks:1,videoClicks:0});
 assert.equal((await save({...body,videoContacts:{whatsapp:'123'}})).status,400);
 const params={params:Promise.resolve({key:result.url.split('/').pop()})};
 const playback=await media.GET(request(result.url),params);assert.equal(playback.status,200);assert.equal(playback.headers.get('content-type'),'video/mp4');assert.deepEqual(Buffer.from(await playback.arrayBuffer()),bytes);
 const seek=await media.GET(request(result.url,'GET',undefined,{range:'bytes=8-15'}),params);assert.equal(seek.status,206);assert.equal(seek.headers.get('content-range'),`bytes 8-15/${bytes.length}`);assert.deepEqual(Buffer.from(await seek.arrayBuffer()),bytes.subarray(8,16));
 const invalid=await media.GET(request(result.url,'GET',undefined,{range:'bytes=999999-'}),params);assert.equal(invalid.status,416);

 const webmBytes=fs.readFileSync(new URL('./fixtures/admin-upload.webm',import.meta.url));const webmForm=new FormData();webmForm.set('file',new File([webmBytes],'clip.webm',{type:''}));
 const webmUploaded=await upload.POST(request('/api/admin/video-upload','POST',webmForm));assert.equal(webmUploaded.status,200);const webmUrl=(await webmUploaded.json()).url;assert.match(webmUrl,/\.webm$/);
 const webmSaved=await save({...body,title:'Novo vídeo WebM',videoUrl:webmUrl});assert.equal(webmSaved.status,201);
 const webmResponse=await media.GET(request(webmUrl),{params:Promise.resolve({key:webmUrl.split('/').pop()})});assert.equal(webmResponse.headers.get('content-type'),'video/webm');assert.deepEqual(Buffer.from(await webmResponse.arrayBuffer()),webmBytes);

 // The formerly fixed entries are normal persisted videos with the same IDs.
 const serviceApi=await import(service),slugApi=await import(slugs);
 const {videoContacts:ignored,...oldPatch}=body;const kept=await serviceApi.updateAdminVideo(video.id,oldPatch);assert.equal(kept.videoContacts.whatsapp,'31998765432');
 const cleared=await serviceApi.updateAdminVideo(video.id,{...oldPatch,videoContacts:{phone:'',whatsapp:'',website:'',facebook:'',instagram:'',telegram:''}});assert.equal(cleared.videoContacts.whatsapp,'');
 const originals=sqlite.prepare("SELECT id FROM portal_listings WHERE id LIKE 'itatiaia-%'").all();assert.equal(originals.length,4);
 for(const {id} of originals){
  const before=await serviceApi.listAdminVideos().then(rows=>rows.find(r=>r.id===id));
  const patch={userId:1,title:before.title+' atualizado',description:'Descrição editada',category:before.category,subcategory:before.subcategory,videoUrl:before.videoUrl,videoType:before.videoType,thumbnailUrl:before.thumbnailUrl,status:'active'};
  const after=await serviceApi.updateAdminVideo(id,patch);
  assert.equal(after.id,id);assert.equal(after.title,patch.title);assert.equal(after.description,patch.description);assert.equal(after.videoUrl,before.videoUrl);
  assert.equal(await slugApi.canonicalSlugForAlias(before.slug),after.slug);
  const unchanged=await serviceApi.updateAdminVideo(id,{...patch,description:'Outra descrição'});assert.equal(unchanged.slug,after.slug);
  const final=await serviceApi.updateAdminVideo(id,{...patch,title:'Título único com acentuação!'});
  assert.match(final.slug,/^titulo-unico-com-acentuacao(?:-[2-9])?$/);
  assert.equal(await slugApi.canonicalSlugForAlias(before.slug),final.slug);
  assert.equal(await slugApi.canonicalSlugForAlias(after.slug),final.slug);
 }
 assert.equal(new Set(sqlite.prepare("SELECT slug FROM portal_listings WHERE id LIKE 'itatiaia-%'").all().map(r=>r.slug)).size,4);
 const rollbackId=originals[0].id,beforeFailure=sqlite.prepare('SELECT title,slug FROM portal_listings WHERE id=?').get(rollbackId);
 await assert.rejects(()=>slugApi.saveListingWithSlug({key:'listing:'+rollbackId,id:rollbackId,title:beforeFailure.title,storedSlug:beforeFailure.slug,table:'portal_listings'},'Falha atômica',db.prepare('UPDATE missing_table SET title=1')));
 assert.deepEqual(sqlite.prepare('SELECT title,slug FROM portal_listings WHERE id=?').get(rollbackId),beforeFailure);
 const worker=await import(compile('../worker/index.ts',{
  'vinext/server/image-optimization':dataModule('export const DEFAULT_DEVICE_SIZES=[],DEFAULT_IMAGE_SIZES=[];export function handleImageOptimization(){}'),
  'vinext/server/app-router-entry':dataModule('export default {fetch:async()=>new Response("ok")};'),
  '../db/listing-slugs':slugs,'../db/public-listings':dataModule('export async function getPublicListing(){return null;}'),
  '../lib/listing-url':urlHelper,'../lib/site-url':fileUrl('../lib/site-url.ts'),'../lib/public-home-cache':fileUrl('../lib/public-home-cache.ts'),
  '../lib/backup-service':dataModule('export async function cleanupBackups(){}')
 }));
 const historical=sqlite.prepare('SELECT h.slug,c.slug AS canonical FROM portal_listing_slug_history h JOIN portal_listing_slugs c ON c.source_key=h.source_key WHERE h.slug<>c.slug LIMIT 1').get();
 const redirect=await worker.default.fetch(request('/anuncio/'+historical.slug),globalThis.__videoTestEnv,{waitUntil(){},passThroughOnException(){}});
 assert.equal(redirect.status,301);assert.equal(redirect.headers.get('location'),origin+'/anuncio/'+historical.canonical);
 const currentPage=await worker.default.fetch(request('/anuncio/'+historical.canonical),globalThis.__videoTestEnv,{waitUntil(){},passThroughOnException(){}});assert.equal(currentPage.status,200);
 sqlite.close();delete globalThis.__videoTestEnv;
});

import {storeVideoStream} from '../lib/store-video-stream.ts';
test('R2 large uploads use known-length multipart blocks and abort incomplete uploads',async()=>{
 const size=12*1024*1024+7,bytes=new Uint8Array(size);for(let i=0;i<size;i++)bytes[i]=i%251;
 const received=[];let completed=false,aborted=false;
 const bucket={async createMultipartUpload(){return {async uploadPart(partNumber,value){assert.ok(value instanceof Uint8Array);received.push(value.slice());return {partNumber,etag:String(partNumber)};},async complete(parts){assert.equal(parts.length,3);completed=true;},async abort(){aborted=true;}};}};
 await storeVideoStream(bucket,'video.mp4',new Blob([bytes]).stream(),size,'video/mp4');
 assert.equal(completed,true);assert.deepEqual(Buffer.concat(received),Buffer.from(bytes));assert.equal(received[0].length,5*1024*1024);
 completed=false;await assert.rejects(()=>storeVideoStream(bucket,'broken.mp4',new Blob([bytes.subarray(0,100)]).stream(),size,'video/mp4'),/incompleto/);assert.equal(aborted,true);assert.equal(completed,false);
});
