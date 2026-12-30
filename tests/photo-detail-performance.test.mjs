import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');

test('canonical and historical listing routes resolve with one indexed SELECT and no backfill',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE portal_listing_slugs(source_key TEXT PRIMARY KEY,slug TEXT UNIQUE,created_at TEXT);
 CREATE TABLE portal_listing_slug_history(slug TEXT PRIMARY KEY,source_key TEXT,created_at TEXT);
 INSERT INTO portal_listing_slugs VALUES('listing:a','palio-fire','2026-01-01'),('store:b:c','produto','2026-01-01');
 INSERT INTO portal_listing_slug_history VALUES('palio-antigo','listing:a','2026-01-01'),('former-product','store:b:c','2026-01-01');`);
 const statements=[];
 globalThis.__photoSlugDb={prepare(sql){statements.push(sql);return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)}}}}};
 const source=read('db/listing-slugs.ts').replace('"../lib/listing-url"',JSON.stringify(data('export const listingTitleSlug=x=>x'))).replaceAll('"cloudflare:workers"',JSON.stringify(data('export const env={DB:globalThis.__photoSlugDb}')));
 const {lookupListingRoute}=await import(data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
 assert.deepEqual(await lookupListingRoute('palio-fire'),{sourceKey:'listing:a',alias:null});
 assert.deepEqual(await lookupListingRoute('palio-antigo'),{sourceKey:null,alias:'palio-fire'});
 assert.deepEqual(await lookupListingRoute('former-product'),{sourceKey:null,alias:'produto'});
 assert.deepEqual(await lookupListingRoute('unknown'),{sourceKey:null,alias:null});
 assert.equal(statements.length,4);assert.ok(statements.every(sql=>/^SELECT\s/i.test(sql)));
 const plan=db.prepare('EXPLAIN QUERY PLAN '+statements[0]).all('palio-fire','palio-fire','palio-fire');
 assert.equal(plan.filter(row=>/SCAN (?:portal_listing|history|current)/i.test(row.detail)).length,0);
 assert.match(read('worker/index.ts'),/lookupListingRoute\(segment\);\s*if\(!route.sourceKey&&!route.alias\)\{await ensureAllListingSlugs\(\)/);
 db.close();delete globalThis.__photoSlugDb;
});

test('photo details preserve SEO and defer only lower network work',()=>{
 const page=read('app/anuncio/[slug]/page.tsx');
 const client=read('app/anuncio/[slug]/details-client.tsx');
 const css=read('app/anuncio/[slug]/photo-detail.css');
 const related=read('app/api/listing-detail-related/route.ts');
 assert.match(page,/deferRelated=\{!videoUrl\}/);
 assert.match(client,/if\(!near\)return;\s*const controller=new AbortController\(\);setFailed\(false\);\s*void fetch\("\/api\/listing-detail-related/);
 assert.match(client,/<LatestNews limit=\{videoPlayer\?12:10\} deferUntilNear/);
 assert.match(css,/content-visibility:\s*auto/);
 assert.match(related,/item\.slug!==slug\|\|item\.status!=="active"/);
 assert.match(related,/private, no-store/);
});
