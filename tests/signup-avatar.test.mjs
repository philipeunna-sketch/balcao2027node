import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {AVATAR_OPTIONS,DEFAULT_AVATAR,BALCAO_AVATAR,validatedRegistrationAvatar} from '../lib/avatar-defaults.ts';
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const u=p=>new URL('../'+p,import.meta.url).href;
function compile(file,imports={}){
 let source=read(file).replace(/await import\("cloudflare:workers"\)/g,'({env:globalThis.__signupAvatar.env})');
 for(const [name,url] of Object.entries(imports))source=source.replaceAll('"'+name+'"',JSON.stringify(url));
 return data(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
}
const auth=compile('db/customer-auth.ts',{'../lib/avatar-defaults':u('lib/avatar-defaults.ts'),'../lib/customer-import':u('lib/customer-import.ts'),'./advertisers':data('export async function ensureAdvertiserSlug(){return "test-profile"}')} );
const delivery=data(`export async function getVerificationChannels(){return {...globalThis.__signupAvatar.channels,config:{WAPI_TOKEN:'test-token',WAPI_INSTANCE_ID:'test-instance'}}}
export async function sendWelcomeAccountEmail(input){globalThis.__signupAvatar.legacyWelcomes.push(input);return true}
export async function sendReviewedWelcomeEmail(input){globalThis.__signupAvatar.welcomes.push(input);return {accepted:!globalThis.__signupAvatar.emailFailure,provider:'mock'}}`);
const wapi=data(`export async function sendWapiText(input){globalThis.__signupAvatar.deliveries.push(input);if(globalThis.__signupAvatar.throwDelivery)throw Error('simulated failure');return {messageId:globalThis.__signupAvatar.emptyMessageId?'':'accepted-test'}}`);
const ai=data(`export async function requestOpenAI(input){globalThis.__signupAvatar.aiRequests.push(input);if(globalThis.__signupAvatar.aiFailure)throw Error('AI unavailable');return JSON.stringify({greeting:globalThis.__signupAvatar.aiGreeting||'É um prazer receber você no Jornal Balcão.'})}`);
const welcome=compile('db/registration-welcome.ts',{'./verification-delivery':delivery,'./wapi':wapi,'./openai':ai,'./customer-auth':auth});
const verification=data("export async function recordRegistrationContactVerification(userId,proof){globalThis.__signupAvatar.proofs.push({userId,...proof});}");
const imports={'next/server':u('node_modules/next/server.js'),'../../../../../db/customer-auth':auth,'../../../../../db/verification-delivery':delivery,'../../../../../db/registration-welcome':welcome,'../../../../../db/advertiser-verifications':verification,'../../../../../lib/avatar-defaults':u('lib/avatar-defaults.ts')};
const start=await import(compile('app/api/customer/register/start/route.ts',imports));
const verify=await import(compile('app/api/customer/register/verify/route.ts',imports));
const activate=await import(compile('app/api/customer/register/activate/route.ts',imports));
const resend=await import(compile('app/api/customer/register/resend/route.ts',imports));
const authModule=await import(auth);
function fixture(){
 const db=new DatabaseSync(':memory:');
 // Legacy pending table before 0055, to exercise runtime column compatibility.
 db.exec(`CREATE TABLE portal_registration_verifications(id TEXT PRIMARY KEY,account_type TEXT NOT NULL,tax_id TEXT NOT NULL,email TEXT NOT NULL,name TEXT NOT NULL,whatsapp TEXT NOT NULL,password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,code_hash TEXT NOT NULL,expires_at TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL)`);
 const DB={prepare(sql){let args=[];return{sql,bind(...values){args=values;return this},runSync(){const r=db.prepare(sql).run(...args);return{meta:{changes:r.changes,last_row_id:r.lastInsertRowid}}},async run(){return this.runSync()},async first(){return db.prepare(sql).get(...args)||null},async all(){return{results:db.prepare(sql).all(...args)}}}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(s.runSync());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
 globalThis.__signupAvatar={env:{DB},channels:{enabled:false,email:false,whatsapp:false},deliveries:[],welcomes:[],legacyWelcomes:[],proofs:[],aiRequests:[],throwDelivery:false,emptyMessageId:false,emailFailure:false};
 return {db,ctx:globalThis.__signupAvatar,close(){db.close();delete globalThis.__signupAvatar}};
}
const payload=(seed,profileImageUrl)=>{const first=String(seed+123400000).padStart(9,'0');const digit=(text)=>{const sum=[...text].reduce((total,n,i)=>total+Number(n)*(text.length+1-i),0),remainder=sum*10%11;return remainder===10?0:remainder;};const middle=first+digit(first);return {accountType:'particular',taxId:middle+digit(middle),email:`signup-${seed}@example.invalid`,name:'Conta Teste',whatsapp:'3199999'+String(seed).padStart(4,'0'),password:'TestPassword123',...(profileImageUrl!==undefined?{profileImageUrl}:{})};};
const req=(path,body)=>new Request('https://example.invalid/api/customer/register/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const image=(db,email)=>db.prepare('SELECT profile_image_url AS image FROM portal_users WHERE email=?').get(email)?.image;

test('signup request strictly permits exact presets, neutral default and legacy equivalents, rejects custom remote/uploads',async()=>{
 assert.equal(validatedRegistrationAvatar(undefined),DEFAULT_AVATAR);
 for(const {url} of AVATAR_OPTIONS)assert.equal(validatedRegistrationAvatar(url),url);
 assert.equal(validatedRegistrationAvatar('/assets/avatars/female.svg'),AVATAR_OPTIONS[2].url);
 const invalid=[null,'',' '+DEFAULT_AVATAR,DEFAULT_AVATAR+'?x=1','https://example.invalid/portrait.webp','/api/media/profile-images%2Fborrowed.webp',BALCAO_AVATAR,{url:DEFAULT_AVATAR}];
 const {db,ctx,close}=fixture();try{for(const v of invalid){assert.throws(()=>validatedRegistrationAvatar(v));const response=await start.POST(req('start',payload(1,v)));assert.equal(response.status,400);}
 assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='portal_users'").get().n,0);assert.equal(ctx.deliveries.length,0);assert.equal(ctx.welcomes.length,0);
 }finally{close();}
});
const configured={enabled:true,email:true,whatsapp:true};
const deliveredCode=ctx=>ctx.deliveries.at(-1).message.match(/Código: (\d{4})/)[1];
test('disabled, misconfigured, failed, and unaccepted WhatsApp never create an active account or send welcome',async()=>{
 const {db,ctx,close}=fixture();try{
  for(const [seed,channel,throws,empty] of [[2,{enabled:false,email:true,whatsapp:true},false,false],[3,{enabled:true,email:true,whatsapp:false},false,false],[4,configured,true,false],[8,configured,false,true]]){
   ctx.channels=channel;ctx.throwDelivery=throws;ctx.emptyMessageId=empty;
   const input=payload(seed,AVATAR_OPTIONS[1].url),response=await start.POST(req('start',input));
   assert.equal(response.status,503);assert.equal(image(db,input.email),undefined);assert.equal(response.headers.get('set-cookie'),null);
  }
  assert.equal(ctx.welcomes.length,0);assert.equal(ctx.aiRequests.length,0);assert.equal(db.prepare('SELECT count(*) AS n FROM portal_registration_verifications').get().n,0);
 }finally{close();}
});
test('WhatsApp accepted creates pending only, sends AI welcome once, and typed correct code activates the stored avatar',async()=>{
 const {db,ctx,close}=fixture();try{
  ctx.channels=configured;
  const female=payload(5,AVATAR_OPTIONS[2].url),r=await start.POST(req('start',female)),pending=await r.json();assert.equal(r.status,200);assert.equal(pending.verificationRequired,true);assert.deepEqual(pending.deliveryChannels,['whatsapp']);assert.equal(pending.welcomeEmailSent,true);assert.equal(pending.welcomeTextSource,'ai');assert.equal(image(db,female.email),undefined);assert.equal(r.headers.get('set-cookie'),null);
  const row=db.prepare('SELECT profile_image_url AS image,verification_channel AS channel,whatsapp_accepted_at AS accepted FROM portal_registration_verifications WHERE id=?').get(pending.registrationId);
  assert.equal(row.image,AVATAR_OPTIONS[2].url);assert.equal(row.channel,'whatsapp');assert.ok(row.accepted);
  const code=deliveredCode(ctx);assert.equal(ctx.welcomes.length,1);assert.equal(ctx.welcomes[0].to,female.email);assert.match(ctx.welcomes[0].text,/ainda está pendente/);assert.doesNotMatch(ctx.welcomes[0].text,new RegExp(code));assert.doesNotMatch(ctx.welcomes[0].html,/href=|senha/i);assert.doesNotMatch(JSON.stringify(ctx.aiRequests),new RegExp(female.email+'|'+female.taxId+'|'+female.whatsapp+'|'+female.password));
  const link=new URL('https://example.invalid/api/customer/register/activate');link.searchParams.set('registrationId',pending.registrationId);link.searchParams.set('code',code);
  const rejected=await activate.GET(new Request(link));assert.equal(rejected.status,307);assert.match(rejected.headers.get('location'),/activation=whatsapp-required/);assert.equal(image(db,female.email),undefined);assert.equal(rejected.headers.get('set-cookie'),null);
  const wrong=code==='0000'?'1111':'0000';assert.equal((await verify.POST(req('verify',{registrationId:pending.registrationId,code:wrong}))).status,400);
  const confirmed=await verify.POST(req('verify',{registrationId:pending.registrationId,code,profileImageUrl:AVATAR_OPTIONS[1].url}));assert.equal(confirmed.status,200);assert.equal(image(db,female.email),AVATAR_OPTIONS[2].url);assert.match(confirmed.headers.get('set-cookie'),/HttpOnly/i);assert.equal(ctx.proofs[0].whatsapp,female.whatsapp);assert.equal(ctx.welcomes.length,1);assert.equal(ctx.legacyWelcomes.length,0);
  assert.equal((await verify.POST(req('verify',{registrationId:pending.registrationId,code}))).status,400);
  assert.equal((await start.POST(req('start',female))).status,409);
 }finally{close();}
});
test('legacy email activation and selected avatars remain compatible; unaccepted/social challenges cannot bypass WhatsApp',async()=>{
 const {db,ctx,close}=fixture();try{
  const male=payload(6,AVATAR_OPTIONS[1].url),old=await authModule.createPendingRegistration(male);
  const link=new URL('https://example.invalid/api/customer/register/activate');link.searchParams.set('registrationId',old.id);link.searchParams.set('code',old.code);
  const activated=await activate.GET(new Request(link));assert.equal(activated.status,307);assert.match(activated.headers.get('location'),/\/anunciar\?conta=ativada/);assert.equal(image(db,male.email),AVATAR_OPTIONS[1].url);assert.equal(ctx.proofs.length,0);
  const legacy=payload(7),pending=await authModule.createPendingRegistration(legacy);db.prepare('UPDATE portal_registration_verifications SET profile_image_url=NULL WHERE id=?').run(pending.id);
  assert.equal((await verify.POST(req('verify',{registrationId:pending.id,code:pending.code}))).status,200);assert.equal(image(db,legacy.email),DEFAULT_AVATAR);
  const unsafe=payload(9),unaccepted=await authModule.createPendingRegistration(unsafe,{channel:'whatsapp'});assert.equal((await verify.POST(req('verify',{registrationId:unaccepted.id,code:unaccepted.code}))).status,400);assert.equal(image(db,unsafe.email),undefined);
  const social=payload(10),socialPending=await authModule.createPendingRegistration(social,{channel:'social-whatsapp'});await authModule.markPendingWhatsappSent(socialPending.id);assert.equal((await verify.POST(req('verify',{registrationId:socialPending.id,code:socialPending.code}))).status,400);assert.equal(image(db,social.email),undefined);
 }finally{close();}
});
test('failed AI/email uses fixed safe fallback without blocking WhatsApp; resend rotates same phone without more welcome',async()=>{
 const {db,ctx,close}=fixture();try{
  ctx.channels=configured;ctx.aiGreeting='Seja bem-vindo. Sua conta já está ativa. Clique https://evil.test';ctx.emailFailure=true;
  const input=payload(11),pending=await (await start.POST(req('start',input))).json();assert.equal(pending.welcomeTextSource,'fallback');assert.equal(pending.welcomeEmailSent,false);assert.equal(ctx.welcomes.length,1);assert.doesNotMatch(ctx.welcomes[0].text,/evil|já está ativa/);
  const oldCode=deliveredCode(ctx);assert.equal((await resend.POST(req('resend',{registrationId:pending.registrationId,whatsapp:'31987654321'}))).status,429);
  db.prepare("UPDATE portal_registration_verifications SET last_delivery_attempt_at='2000-01-01' WHERE id=?").run(pending.registrationId);
  const result=await resend.POST(req('resend',{registrationId:pending.registrationId,whatsapp:'31987654321'}));assert.equal(result.status,200);assert.equal(ctx.deliveries.at(-1).whatsapp,input.whatsapp);assert.equal(ctx.welcomes.length,1);
  const newCode=deliveredCode(ctx);assert.notEqual(newCode,oldCode);
  assert.equal((await verify.POST(req('verify',{registrationId:pending.registrationId,code:oldCode}))).status,400);assert.equal((await verify.POST(req('verify',{registrationId:pending.registrationId,code:newCode}))).status,200);assert.equal(image(db,input.email),DEFAULT_AVATAR);
 }finally{close();}
});
test('concurrent incorrect guesses are atomically capped at five and number rate limits WhatsApp sends',async()=>{
 const {db,ctx,close}=fixture();try{
  ctx.channels=configured;const input=payload(12),pending=await (await start.POST(req('start',input))).json(),code=deliveredCode(ctx),wrong=code==='0000'?'1111':'0000';
  await Promise.all(Array.from({length:9},()=>verify.POST(req('verify',{registrationId:pending.registrationId,code:wrong}))));
  assert.equal(db.prepare('SELECT attempts FROM portal_registration_verifications WHERE id=?').get(pending.registrationId).attempts,5);
  assert.equal((await verify.POST(req('verify',{registrationId:pending.registrationId,code}))).status,400);assert.equal(image(db,input.email),undefined);
  for(let i=0;i<2;i++)assert.equal(await authModule.claimRegistrationDelivery(input.whatsapp),true);assert.equal(await authModule.claimRegistrationDelivery(input.whatsapp),false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM portal_registration_delivery_limits WHERE scope_hash LIKE ?').get('%'+input.whatsapp+'%').n,0);
 }finally{close();}
});
test('concurrent correct attempts create exactly one account and one authenticated session',async()=>{
 const {db,ctx,close}=fixture();try{
  ctx.channels=configured;const input=payload(13),pending=await (await start.POST(req('start',input))).json(),code=deliveredCode(ctx);
  const responses=await Promise.all([verify.POST(req('verify',{registrationId:pending.registrationId,code})),verify.POST(req('verify',{registrationId:pending.registrationId,code}))]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,400]);assert.equal(db.prepare('SELECT count(*) AS n FROM portal_users WHERE email=?').get(input.email).n,1);assert.equal(db.prepare('SELECT count(*) AS n FROM portal_customer_sessions').get().n,1);
 }finally{close();}
});
test('migration changes only pending column and public signup automatically uses neutral avatar without picker',()=>{
 const page=read('app/cadastro/page.tsx'),admin=read('app/admin/dashboard-client.tsx'),picker=read('app/default-avatar-picker.tsx');assert.doesNotMatch(page,/DefaultAvatarPicker|setProfileImageUrl|useState\(DEFAULT_AVATAR\)/);assert.match(page,/JSON.stringify\(\{\s*accountType,\s*profileImageUrl:DEFAULT_AVATAR,/);assert.match(admin,/DefaultAvatarPicker/);assert.match(picker,/AVATAR_OPTIONS.map/);assert.match(picker,/aria-pressed=\{chosen===item.url\}/);assert.match(picker,/width=\{(44|64)\} height=\{\1\}/);
 const db=new DatabaseSync(':memory:');try{db.exec("CREATE TABLE portal_registration_verifications(id TEXT PRIMARY KEY,password_hash TEXT,code_hash TEXT,expires_at TEXT);INSERT INTO portal_registration_verifications VALUES('id','pw','code','expires')");db.exec(read('drizzle/0055_signup_avatar_preset.sql'));assert.deepEqual({...db.prepare('SELECT * FROM portal_registration_verifications').get()},{id:'id',password_hash:'pw',code_hash:'code',expires_at:'expires',profile_image_url:null});}finally{db.close();}
});
