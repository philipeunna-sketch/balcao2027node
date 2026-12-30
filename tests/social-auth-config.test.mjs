import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
test("social configuration encrypts credentials separately, preserves secrets only for same client, public state excludes secrets",async()=>{
 const original=process.env.AI_INTEGRATOR_ENCRYPTION_KEY;
 process.env.AI_INTEGRATOR_ENCRYPTION_KEY="fixture-only-private-test-key-long-enough";
 const saved=new Map();
 globalThis.__socialConfigFixture={read:key=>saved.get(key)||"",write:values=>{for(const [k,v] of Object.entries(values))saved.set(k,v);}};
 try{
  const settings=data("export const readPrivateSetting=key=>globalThis.__socialConfigFixture.read(key); export const writePortalSettings=values=>globalThis.__socialConfigFixture.write(values);");
  const cryptoUrl=new URL("../lib/ai-key-crypto.ts",import.meta.url).href;
  const input=read("db/social-auth-config.ts").replace('"../lib/ai-key-crypto"',JSON.stringify(cryptoUrl)).replace('"./settings"',JSON.stringify(settings));
  const api=await import(data(ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText));
  const id="fixture-google.apps.googleusercontent.com",secret="fixture-secret_google-123";
  assert.equal((await api.readSocialAuthConfig()).google.enabled,false);
  let view=await api.saveSocialAuthProvider("google",{enabled:true,clientId:id,clientSecret:secret});
  assert.equal(view.providers.google.enabled,true);assert.equal(view.providers.google.callbackUrl,"https://jornalbalcao.com.br/api/customer/social/google/callback");assert.ok(!JSON.stringify(view).includes(secret));
  assert.ok(saved.get("_private_social_auth_google").startsWith("enc:ai:v1:"));assert.ok(!saved.get("_private_social_auth_google").includes(secret));
  assert.equal((await api.readSocialAuthConfig()).google.clientSecret,secret);
  await api.saveSocialAuthProvider("google",{enabled:false,clientId:id,clientSecret:""});
  assert.equal((await api.readSocialAuthConfig()).google.clientSecret,secret);
  await assert.rejects(()=>api.saveSocialAuthProvider("google",{enabled:true,clientId:"other-client.apps.googleusercontent.com",clientSecret:""}));
  await api.saveSocialAuthProvider("facebook",{enabled:true,clientId:"123456789",clientSecret:"fixture-meta-12345"});
  assert.equal((await api.readSocialAuthConfig()).facebook.enabled,true);
  saved.set("_private_social_auth_google",saved.get("_private_social_auth_facebook"));
  assert.equal((await api.readSocialAuthConfig()).google.enabled,false);
  assert.equal((await api.readSocialAuthConfig()).facebook.enabled,true);
  view=await api.readSocialAuthAdminState();assert.equal(view.providers.google.unavailable,true);
  await api.removeSocialAuthProvider("facebook");
  assert.equal((await api.readSocialAuthConfig()).facebook.enabled,false);
 }finally{delete globalThis.__socialConfigFixture;if(original===undefined)delete process.env.AI_INTEGRATOR_ENCRYPTION_KEY;else process.env.AI_INTEGRATOR_ENCRYPTION_KEY=original;}
});
test("configuration interface requires authenticated admin, same-origin and never displays saved secrets",()=>{
 const api=read("app/api/admin/social-auth-settings/route.ts"),ui=read("app/admin/social-auth-settings.tsx");
 assert.match(api,/getAdminFromRequest\(request\)/);assert.match(api,/Origem não autorizada/);assert.match(api,/private, no-store/);
 assert.match(ui,/type="password"/);assert.match(ui,/Copiar URI/);assert.match(ui,/setSecret\(""\)/);
 assert.match(read("app/admin/dashboard-client.tsx"),/<SocialAuthSettings\s*\/>/);
 assert.match(read("app/api/settings/route.ts"),/key.startsWith\("_private_"\)/);
});
