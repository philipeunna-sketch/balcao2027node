import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
function compile(id,map={}){let source=read(id);for(const [k,v] of Object.entries(map))source=source.replaceAll(JSON.stringify(k),JSON.stringify(v));return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);}
function png(size){const chunk=(type,b)=>{const h=Buffer.alloc(8);h.writeUInt32BE(b.length);h.write(type,4);const footer=Buffer.alloc(4);footer.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),b])));return Buffer.concat([h,b,footer]);};const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=6;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc(size*(1+size*4)))),chunk('IEND',Buffer.alloc(0))]);}
const db=compile('db/site-icon.ts'),validation=compile('lib/site-icon.ts');
const {validSiteIcon}=await import(validation);
const {publicSiteIcon,SITE_ICON_SIZES}=await import(db);
const version='12345678-1234-1234-1234-123456789abc';
test('custom icon settings accept only generated immutable same-origin names and exact real PNG sizes',()=>{assert.equal(publicSiteIcon({site_icon_set:'https://evil.example/a.png'}),null);assert.equal(publicSiteIcon({site_icon_set:{version}}),null);assert.match(publicSiteIcon({site_icon_set:version}).icons[48],/^\/api\/media\/site-icon-/);for(const size of SITE_ICON_SIZES){const image=png(size);const bytes=image.buffer.slice(image.byteOffset,image.byteOffset+image.length);assert.equal(validSiteIcon(bytes,size),true);assert.equal(validSiteIcon(bytes,size===48?180:48),false);const bad=Buffer.from(image);bad[30]^=1;assert.equal(validSiteIcon(bad.buffer.slice(bad.byteOffset,bad.byteOffset+bad.length),size),false);}});
test('admin upload validates all four images before storing, publishes once, and preserves previous icon on failure',async()=>{
 const state={admin:true,setting:version,puts:[],writes:0,fail:false};globalThis.__siteIconFixture=state;
 const route=await import(compile('app/api/admin/site-icon/route.ts',{
  '../../../../db/admin-auth':data('export const getAdminFromRequest=async()=>globalThis.__siteIconFixture.admin'),
  '../../../../db/settings':data('export const readPortalSettings=async()=>({site_icon_set:globalThis.__siteIconFixture.setting});export const writePortalSettings=async x=>{globalThis.__siteIconFixture.setting=x.site_icon_set;globalThis.__siteIconFixture.writes++}'),
  '../../../../db/site-icon':db,'../../../../lib/site-icon':validation,
  '../../../../lib/site-url':data('export const SITE_URL="https://jornalbalcao.com.br"'),
  '../../../../lib/r2-external':data('export const mediaBucket=async()=>({put:async(key,bytes,meta)=>{if(globalThis.__siteIconFixture.fail)throw Error("failed");globalThis.__siteIconFixture.puts.push({key,meta})}})'),
  'cloudflare:workers':data('export const env={BUCKET:{}}'),
 }));
 const request=(origin='https://jornalbalcao.com.br',invalid=false)=>{const form=new FormData();for(const size of SITE_ICON_SIZES)form.append(`icon${size}`,new Blob([png(invalid&&size===48?180:size)],{type:'image/png'}),`icon-${size}.png`);return new Request('https://portal.example/api/admin/site-icon',{method:'POST',headers:{Origin:origin},body:form});};
 state.admin=false;assert.equal((await route.POST(request())).status,401);state.admin=true;
 assert.equal((await route.POST(request('https://elsewhere.example'))).status,403);
 assert.equal((await route.POST(request(undefined,true))).status,400);assert.equal(state.puts.length,0);
 state.fail=true;assert.equal((await route.POST(request())).status,503);assert.equal(state.setting,version);assert.equal(state.writes,0);
 state.fail=false;const response=await route.POST(request());assert.equal(response.status,200);const result=await response.json();assert.equal(state.writes,1);assert.equal(state.puts.length,4);assert.equal(state.setting,result.icon.version);assert.notEqual(state.setting,version);
 const get=await route.GET(new Request('https://portal.example/api/admin/site-icon'));assert.deepEqual((await get.json()).icon,result.icon);assert.match(get.headers.get('cache-control'),/no-store/);delete globalThis.__siteIconFixture;
});
