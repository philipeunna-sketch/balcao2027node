import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {NodeMediaBucket} from '../lib/node-media-bucket.ts';
test('media bytes, metadata, range, listing, overwrite guard and path traversal',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'balcao-media-test-'));process.env.MEDIA_STORAGE_DIR=dir;
 try{const bucket=new NodeMediaBucket();await bucket.put('public/example.txt','abcdef',{httpMetadata:{contentType:'text/plain'}});
 const obj=await bucket.get('public/example.txt');assert.equal(await new Response(obj.body).text(),'abcdef');assert.equal(obj.size,6);
 const range=await bucket.get('public/example.txt',{range:{offset:1,length:3}});assert.equal(await new Response(range.body).text(),'bcd');
 const headers=new Headers();range.writeHttpMetadata(headers);assert.equal(headers.get('content-type'),'text/plain');
 assert.equal(await bucket.put('public/example.txt','evil',{onlyIf:{etagDoesNotMatch:'*'}}),null);
 assert.equal((await bucket.list({prefix:'public/'})).objects.length,1);
 await assert.rejects(bucket.put('../bad','x'));await bucket.delete('public/example.txt');assert.equal(await bucket.get('public/example.txt'),null);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('schema includes full original portal groups',async()=>{const schema=await readFile(new URL('../database/001-schema.sql',import.meta.url),'utf8');for(const t of ['portal_users','portal_listings','portal_virtual_stores','portal_store_listings','portal_payments','portal_invoices','portal_reviews','portal_news_articles','portal_chat_messages','portal_admin_profiles','portal_leads'])assert.match(schema,new RegExp('CREATE TABLE[^\\n]*'+t));assert.equal((schema.match(/CREATE TABLE /g)||[]).length,81);assert.doesNotMatch(schema,/INSERT INTO/);});
