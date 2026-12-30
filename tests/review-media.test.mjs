import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const mod=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=s=>mod(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const library=compile(read("lib/review-media.ts"));
const {storeReviewMedia,deleteReviewMedia,validateReviewMediaBytes}=await import(library);
// Locally generated solid-color, 2×2 image fixtures.
const jpg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAHCf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ADoDFU3/2Q==","base64");
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACAQMAAABIeJ9nAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGUExURQAA/////3vcmSwAAAABYktHRAH/Ai3eAAAAB3RJTUUH6gweCCQ5rsNn/wAAAAxJREFUCNdjYGBgAAAABAABJzQnCgAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyNi0xMi0zMFQwODozNjo1NyswMDowMH+cr4AAAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjYtMTItMzBUMDg6MzY6NTcrMDA6MDAOwRc8AAAAKHRFWHRkYXRlOnRpbWVzdGFtcAAyMDI2LTEyLTMwVDA4OjM2OjU3KzAwOjAwWdQ24wAAAABJRU5ErkJggg==","base64");
const webp=Buffer.from("UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoCAAIAAgA0JaACdLoB+AADsAD+8Oj3/yC5YXXI1/5sCua5+agAAA==","base64");
// Locally generated silent one-frame H.264 video, not a third-party recording.
const mp4=Buffer.from("AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMUbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAj90cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAG3bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABYm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASJzdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAAg8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABZYAAAAAAAAABhzdHRzAAAAAAAAAAEAAAABAABAAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALLAAAAAQAAABRzdGNvAAAAAAAAAAEAAANEAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMwAAAAhmcmVlAAAC021kYXQAAAKtBgX//6ncRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY0IHIzMTA4IDMxZTE5ZjkgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDIzIC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAABZliIQAFf/+7M9+BTZo5i/D8UVzjn2B","base64");
const file=(bytes,type)=>new File([bytes],"fixture",{type});
test("real static image bytes validated and metadata removed; fake and truncated media rejected",()=>{
 const app1=Buffer.from([0xff,0xe1,0,8,69,120,105,102,0,0]);
 const tagged=Buffer.concat([jpg.subarray(0,2),app1,jpg.subarray(2)]);
 const safe=validateReviewMediaBytes(tagged,"image/jpeg");
 assert.ok(!Buffer.from(safe).includes(Buffer.from("Exif")));
 assert.ok(safe.length<tagged.length);
 assert.ok(validateReviewMediaBytes(png,"image/png").length<png.length);
 assert.ok(!Buffer.from(validateReviewMediaBytes(png,"image/png")).includes(Buffer.from("date:create")));
 assert.ok(validateReviewMediaBytes(webp,"image/webp").length>0);
 for(const [data,type] of [[Buffer.from("<svg></svg>"),"image/png"],[png,"image/jpeg"],[jpg.subarray(0,-2),"image/jpeg"],[png.subarray(0,-5),"image/png"],[webp.subarray(0,-1),"image/webp"],[Buffer.from("GIF89a"),"image/gif"]])assert.throws(()=>validateReviewMediaBytes(data,type));
});
test("valid MP4 accepted, sample/track durations and invalid structure rejected",()=>{
 const clean=validateReviewMediaBytes(new Uint8Array(mp4),"video/mp4");
 assert.equal(clean.length,mp4.length);assert.ok(!Buffer.from(clean).includes(Buffer.from("udta")));
 let invalid=Buffer.from(mp4);const mvhd=invalid.indexOf("mvhd");invalid.writeUInt32BE(31_000,mvhd+20);
 assert.throws(()=>validateReviewMediaBytes(invalid,"video/mp4"),/30 segundos/);
 invalid=Buffer.from(mp4);const mdhd=invalid.indexOf("mdhd");invalid.writeUInt32BE(31*16_384,mdhd+20);
 assert.throws(()=>validateReviewMediaBytes(invalid,"video/mp4"),/30 segundos/);
 invalid=Buffer.from(mp4);const stts=invalid.indexOf("stts");invalid.writeUInt32BE(31*16_384,stts+16);
 assert.throws(()=>validateReviewMediaBytes(invalid,"video/mp4"),/30 segundos/);
 assert.throws(()=>validateReviewMediaBytes(mp4.subarray(0,80),"video/mp4"));
});
function fakeBucket(){
 const values=new Map(),reads=[];
 return {values,reads,async put(key,bytes,opts){values.set(key,{bytes:Buffer.from(bytes),type:opts.httpMetadata.contentType});return {};},
 async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])values.delete(key);},
 async get(key,options){reads.push({key,options});const item=values.get(key);if(!item)return null;
 const bytes=options?.range?item.bytes.subarray(options.range.offset,options.range.offset+options.range.length):item.bytes;
 return {size:item.bytes.length,body:new Blob([bytes]).stream(),writeHttpMetadata(headers){headers.set("content-type",item.type);}};}};
}
test("private bucket keys, image/video exclusivity, and cleanup of partial failed submissions",async()=>{
 const bucket=fakeBucket();
 const media=await storeReviewMedia(bucket,"review-id",[file(jpg,"image/jpeg"),file(png,"image/png")]);
 assert.equal(media.length,2);assert.ok(media.every(m=>m.objectKey.startsWith("_private_review_review-id/")&&m.kind==="image"));
 await deleteReviewMedia(bucket,media);assert.equal(bucket.values.size,0);
 await assert.rejects(storeReviewMedia(bucket,"review-id",[file(jpg,"image/jpeg"),file(Buffer.from("fake"),"image/png")]));
 assert.equal(bucket.values.size,0);
 await assert.rejects(storeReviewMedia(bucket,"review-id",[file(jpg,"image/jpeg"),file(mp4,"video/mp4")]),/misturar/);
 await assert.rejects(storeReviewMedia(bucket,"review-id",Array(6).fill(file(jpg,"image/jpeg"))));
 assert.equal(bucket.values.size,0);
});
test("media GET authorizes owner/admin or approved, never exposes object keys, ranges and withdrawal are uncached",async()=>{
 const auth=mod("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='yes'?{id:1}:null;}");
 const customer=mod("export function readCustomerCookie(r){return r.headers.get('x-customer')} export async function getCustomerBySessionToken(v){return v?{id:Number(v)}:null}");
 const db=mod("export async function getReviewMediaForAccess(id){return globalThis.__reviewMedia?.id===id?globalThis.__reviewMedia:null}");
 const ranges=compile(read("lib/media-range.ts"));
 const route=compile(read("app/api/reviews/media/[id]/route.ts").replace('"../../../../../db/admin-auth"',JSON.stringify(auth)).replace('"../../../../../db/customer-auth"',JSON.stringify(customer)).replace('"../../../../../db/reviews"',JSON.stringify(db)).replace('"../../../../../lib/review-media"',JSON.stringify(library)).replace('"../../../../../lib/media-range"',JSON.stringify(ranges)).replace('await import("cloudflare:workers")','({env:{BUCKET:globalThis.__reviewBucket}})'));
 const {GET}=await import(route);
 const bucket=fakeBucket();globalThis.__reviewBucket=bucket;
 const [stored]=await storeReviewMedia(bucket,"review-1",[file(mp4,"video/mp4")]);
 globalThis.__reviewMedia={...stored,reviewId:"review-1",authorUserId:12,status:"pending"};
 const get=headers=>GET(new Request("https://jornalbalcao.com.br/api/reviews/media/"+stored.id,{headers}),{params:Promise.resolve({id:stored.id})});
 try{
  let response=await get({});assert.equal(response.status,404);assert.match(response.headers.get("cache-control"),/no-store/);assert.equal(bucket.reads.length,0);
  assert.equal((await get({"x-customer":"13"})).status,404);
  response=await get({"x-customer":"12"});assert.equal(response.status,200);assert.equal(response.headers.get("content-type"),"video/mp4");await response.body.cancel();
  response=await get({"x-admin":"yes",range:"bytes=1-5"});assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,5);assert.equal(response.headers.get("content-range"),"bytes 1-5/"+stored.size);
  globalThis.__reviewMedia.status="approved";
  response=await get({range:"bytes=-10"});assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,10);assert.match(response.headers.get("cache-control"),/no-store/);assert.equal(response.headers.get("cross-origin-resource-policy"),"same-origin");
  assert.equal((await get({range:"bytes=999999-"})).status,416);
  globalThis.__reviewMedia.status="rejected";assert.equal((await get({})).status,404);assert.equal((await get({"x-customer":"13"})).status,404);
  globalThis.__reviewMedia.objectKey="public-file.mp4";assert.equal((await get({"x-admin":"yes"})).status,404);
  assert.ok(bucket.reads.every(r=>r.key===stored.objectKey));
  assert.match(read("app/api/media/[key]/route.ts"),/decodedKey\.startsWith\("_private_"\)/);
 }finally{delete globalThis.__reviewBucket;delete globalThis.__reviewMedia;}
});
