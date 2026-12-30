import test from 'node:test';
import assert from 'node:assert/strict';
import {nextHomeVideos} from '../lib/home-video-rotation.ts';
test('reloads cycle through every video without duplicates inside a row',()=>{
 for(const total of [0,1,3,4,5,8,17,101]){
  const ids=Array.from({length:total},(_,i)=>`video-${i}`);let state=null;const seen=new Set();let previous;
  for(let reload=0;reload<Math.max(total,1);reload++){
   const result=nextHomeVideos(ids,state,4,()=>0.5);state=result.state;
   assert.equal(new Set(result.visible).size,result.visible.length);
   assert.equal(result.visible.length,Math.min(total,4));
   if(total>1&&previous)assert.notDeepEqual(result.visible,previous);
   result.visible.forEach(id=>seen.add(id));previous=result.visible;
  }
  assert.deepEqual([...seen].sort(),ids.sort());
 }
});
test('new videos join the cycle and removed videos disappear',()=>{
 const first=nextHomeVideos(['a','b','c','d','e'],null,4,()=>0.5);
 const ids=['b','c','d','e','new'];let state=first.state;const seen=new Set();
 for(let i=0;i<5;i++){const next=nextHomeVideos(ids,state);state=next.state;assert.ok(!next.visible.includes('a'));next.visible.forEach(id=>seen.add(id));}
 assert.ok(seen.has('new'));
 assert.doesNotThrow(()=>nextHomeVideos(ids,{order:['b','b',null,4],cursor:-1}));
});
import fs from 'node:fs';
import ts from 'typescript';
import {DatabaseSync} from 'node:sqlite';
test('home video query includes older active videos beyond home limits and excludes inactive records',async()=>{
 const db=new DatabaseSync(':memory:');
 for(const file of fs.readdirSync(new URL('../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(fs.readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
 db.exec('DELETE FROM portal_listings');
 const insert=db.prepare("INSERT INTO portal_listings(id,user_id,title,description,negotiation_type,category,subcategory,price_cents,negotiable,address,display_name,whatsapp,attributes_json,features_json,images_json,cover_image,publication_type,status,created_at,updated_at) VALUES(?,0,'Vídeo','','Serviço','','',0,1,'','','',?,'[]','[]','/capa.png','video',?,'2026-01-01','2026-01-01')");
 for(let i=0;i<121;i++)insert.run('active-'+i,JSON.stringify({videoUrl:'https://example.com/video.mp4'}),'active');
 insert.run('inactive',JSON.stringify({videoUrl:'https://example.com/video.mp4'}),'inactive');
 insert.run('pending',JSON.stringify({videoUrl:'https://example.com/video.mp4'}),'pending');
 insert.run('empty',JSON.stringify({videoUrl:'  '}),'active');
 insert.run('ordinary','{}','active');
 globalThis.__homeVideoDb={prepare(sql){return {async all(){return {results:db.prepare(sql).all()};}};}};
 const source=fs.readFileSync(new URL('../db/listings.ts',import.meta.url),'utf8');
 const columns=source.slice(source.indexOf('function homeCardColumns()'),source.indexOf('export async function createListing('));
 const query=source.slice(source.indexOf('export async function listActiveVideoListings()'),source.indexOf('export async function listHomeStoredListings(')).replace('await import("cloudflare:workers")','({env:{DB:globalThis.__homeVideoDb}})');
 const js=ts.transpileModule(`const LISTING_IMAGE_PLACEHOLDER='/placeholder.png';async function ensureListingTables(){};${columns}\n${query}`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const module=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const rows=await module.listActiveVideoListings();assert.equal(rows.length,121);assert.ok(rows.every(row=>row.id.startsWith('active-')));
 db.close();delete globalThis.__homeVideoDb;
});

test('mobile reloads show two unique videos and cycle through the complete pool',()=>{
 for(const total of [0,1,2,3,4,5,8,17,101]){
  const ids=Array.from({length:total},(_,i)=>`mobile-${i}`);
  let state=null, previous=null;const seen=new Set();
  for(let reload=0;reload<Math.max(total,1);reload++){
   const result=nextHomeVideos(ids,state,2,()=>0.5);state=result.state;
   assert.equal(result.visible.length,Math.min(total,2));
   assert.equal(new Set(result.visible).size,result.visible.length);
   if(total>1&&previous)assert.notDeepEqual(result.visible,previous);
   result.visible.forEach(id=>seen.add(id));previous=result.visible;
  }
  assert.deepEqual([...seen].sort(),ids.sort());
 }
});
