import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const js=(s)=>data(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
const mockSettings=data("export async function readCachedPortalSettings(){return globalThis.__authImages.settings};export async function readPortalSettings(){return globalThis.__authImages.settings};export async function writePortalSettings(v){Object.assign(globalThis.__authImages.settings,v)}");
const moduleSrc=read("db/auth-image.ts").replace('"./settings"',JSON.stringify(mockSettings));
const moduleUrl=js(moduleSrc);
const service=await import(moduleUrl);
test("each authentication page loads the correct saved image from first render; missing images inherit login without rewriting data",async()=>{
 const login="/api/media/discover-notebook.jpg",registration="/api/media/registration.jpg",admin="/api/media/admin.jpg",store="/api/media/store.jpg";
 globalThis.__authImages={settings:{login_image_url:login,registration_image_url:registration,admin_login_image_url:admin,store_login_image_url:store}};
 try{
  assert.deepEqual(await Promise.all(["login","registration","admin","store"].map(service.readAuthImage)),[login,registration,admin,store]);
  delete globalThis.__authImages.settings.registration_image_url;
  assert.equal(await service.readAuthImage("registration"),login);
  assert.equal(service.authImageFromSettings(globalThis.__authImages.settings,"registration").configured,false);
  assert.equal(await service.readAuthImage("admin"),admin);
  assert.equal(service.publicAuthImage("javascript:alert(1)"),service.DEFAULT_AUTH_IMAGE);
  assert.equal(service.publicAuthImage("/api/media/../hidden"),service.DEFAULT_AUTH_IMAGE);
  for(const [route,kind] of [["entrar","login"],["cadastro","registration"],["cadastro-social","registration"],["admin/login","admin"],["lojista/login","store"]]){
   const layout=read("app/"+route+"/layout.tsx");assert.match(layout,new RegExp("readAuthImage\\([\"']"+kind+"[\"']\\)"));
  }
 }finally{delete globalThis.__authImages;}
});
test("authentication image uploads and save are admin only, independently scoped and reject unsafe formats",async()=>{
 const good="/api/media/auth-image-login-12345678-1234-1234-1234-123456789abc.jpg";
 assert.equal(service.managedAuthImageKey(good,"login"),good.split("/").at(-1));
 assert.equal(service.managedAuthImageKey(good,"admin"),null);
 assert.equal(service.managedAuthImageKey("https://external.test/pic.jpg","login"),null);
 assert.equal(service.publicAuthImageFormat(Uint8Array.from([255,216,255,...Array(20).fill(0)])).mime,"image/jpeg");
 assert.equal(service.publicAuthImageFormat(new TextEncoder().encode("<svg onload='x'></svg>")),null);
 const route=read("app/api/admin/auth-images/route.ts"),ui=read("app/admin/auth-images-settings.tsx");
 assert.match(route,/getAdminFromRequest\(request\)/);assert.match(route,/allowedOrigin\(request\)/);assert.match(route,/managedAuthImageKey\(body.url,body.kind\)/);
 assert.match(route,/writePortalSettings\(\{\[AUTH_IMAGE_KEYS\[body.kind\]\]:body.url\}\)/);
 for(const label of ["Acesso do anunciante","Cadastro grátis","Acesso administrativo","Acesso lojista"])assert.ok(ui.includes(label));
 assert.match(read("app/admin/dashboard-client.tsx"),/<AuthImagesSettings\s*\/>/);
});
