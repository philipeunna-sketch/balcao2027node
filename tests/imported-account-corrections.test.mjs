import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import {DatabaseSync} from 'node:sqlite';
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const compile=source=>import(url(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
const avatarUrl=JSON.stringify(new URL("../lib/avatar-defaults.ts",import.meta.url).href);
const validationUrl=JSON.stringify(new URL('../lib/customer-import.ts',import.meta.url).href);
test('Incomplete imported user correction preserves active access and clears actual repaired fields',async()=>{
 const source=readFileSync(new URL('../app/api/admin/users/route.ts',import.meta.url),'utf8');
 const helpers=source.slice(source.indexOf('type CorrectionAccount='),source.indexOf('export async function GET'));
 const m=await compile("import {validateImportInput,pendingContactFields,isInternalDocument,internalImportDocument,hasImportEmail} from "+validationUrl+";const isValidCpf=s=>s==='52998224725',isValidCnpj=s=>s==='11222333000181';"+helpers+"export{contactPending,allowIncompleteCorrection,normalizeIncompleteInput};");
 const current={id:1,name:'',email:'user@example.org',whatsapp:'',taxId:'IMPORTADO:uuid',accountType:'particular',verifiedAt:'',isAdmin:0,status:'active'};
 assert.deepEqual(m.contactPending(current),['Nome','CPF/CNPJ','WhatsApp']);
 assert.equal(m.allowIncompleteCorrection(current),true);
 assert.equal(m.allowIncompleteCorrection({...current,verifiedAt:'2025-01-01'}),false);
 const partial=await m.normalizeIncompleteInput({name:'Ana',email:current.email,taxId:'',whatsapp:'',accountType:'particular'},current);
 assert.equal(partial.taxId,current.taxId);assert.equal(partial.name,'Ana');assert.deepEqual(m.contactPending({...current,...partial}),['CPF/CNPJ','WhatsApp']);
 const fixed=await m.normalizeIncompleteInput({name:'Ana',email:current.email,taxId:'529.982.247-25',whatsapp:'(31) 99999-3333',accountType:'particular'},current);
 assert.deepEqual(m.contactPending({...current,...fixed}),[]);
 assert.equal(m.allowIncompleteCorrection({...current,...fixed}),false);
 await assert.rejects(()=>m.normalizeIncompleteInput({email:'invalid'},current),/e-mail válido/);
 await assert.rejects(()=>m.normalizeIncompleteInput({email:current.email,isAdmin:true},current),/dados pendentes/);
});
test('Existing mixed-case email accounts are not modified to collide or silently merged by admin edits',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY, account_type TEXT,tax_id TEXT UNIQUE,email TEXT UNIQUE,name TEXT,whatsapp TEXT,profile_image_url TEXT,is_admin INTEGER,password_salt TEXT,password_hash TEXT,verified_at TEXT,updated_at TEXT); CREATE TABLE portal_admins(email TEXT UNIQUE); INSERT INTO portal_users(id,email,tax_id,name,password_salt,password_hash,verified_at) VALUES(1,'MiXeD@example.org','IMPORTADO:one','','salt','hash',''),(2,'mixed@example.org','doc2','Other','s','h','verified'),(3,'third@example.org','doc3','Third','s','h','verified');");
 const source=readFileSync(new URL('../db/customer-auth.ts',import.meta.url),'utf8');const fn=source.slice(source.indexOf('export async function updateCustomerFromAdmin('),source.indexOf('export const IMPORT_ACCOUNT_EMAIL'));
 globalThis.__correctionDb={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return db.prepare(query).get(...args)||null;},async run(){const result=db.prepare(query).run(...args);return{meta:{changes:result.changes}};}}}};
 try{
 const m=await compile("import {validatedAccountAvatar} from "+avatarUrl+";async function ensureCustomerTables(){};"+fn.replace('await import("cloudflare:workers")','({env:{DB:globalThis.__correctionDb}})'));
 const original={accountType:'particular',taxId:'IMPORTADO:one',email:'mixed@example.org',name:'Corrected',whatsapp:'',profileImageUrl:null,isAdmin:false};
 await m.updateCustomerFromAdmin(1,original);const saved=db.prepare('SELECT email,name,verified_at FROM portal_users WHERE id=1').get();assert.equal(saved.email,'MiXeD@example.org');assert.equal(saved.name,'Corrected');assert.equal(saved.verified_at,'');
 await assert.rejects(()=>m.updateCustomerFromAdmin(1,{...original,email:'THIRD@example.org'}),/E-mail já cadastrado/);
 assert.equal(db.prepare('SELECT count(*) n FROM portal_users').get().n,3);
 assert.equal(db.prepare('SELECT email FROM portal_users WHERE id=2').get().email,'mixed@example.org');
 }finally{db.close();delete globalThis.__correctionDb;}
});

test('new admin account cannot duplicate a legacy mixed-case customer or staff email',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,account_type TEXT,tax_id TEXT UNIQUE,email TEXT UNIQUE,name TEXT,whatsapp TEXT,profile_image_url TEXT,is_admin INTEGER,password_salt TEXT,password_hash TEXT,status TEXT,plan_code TEXT,plan_name TEXT,ad_limit INTEGER,active_ads INTEGER,verified_at TEXT,created_at TEXT,updated_at TEXT); CREATE TABLE portal_admins(email TEXT UNIQUE); INSERT INTO portal_users(id,email,tax_id) VALUES(1,'Existing@Example.org','old'); INSERT INTO portal_admins(email) VALUES('STAFF@example.org');");
 const source=readFileSync(new URL('../db/customer-auth.ts',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf('export async function createCustomerFromAdmin('),source.indexOf('export async function updateCustomerFromAdmin('));
 globalThis.__creationDb={prepare(query){let args=[];return{bind(...v){args=v;return this},async run(){const result=db.prepare(query).run(...args);return{meta:{changes:result.changes,last_row_id:result.lastInsertRowid}};}}}};
 try{
  const m=await compile("import {validatedAccountAvatar} from "+avatarUrl+";async function ensureCustomerTables(){};const bytesToBase64=b=>Buffer.from(b).toString('base64');async function derivePassword(){return new Uint8Array(32)};"+fn.replace('await import("cloudflare:workers")','({env:{DB:globalThis.__creationDb}})'));
  const input={accountType:'particular',taxId:'new',email:'existing@example.org',name:'New',whatsapp:'31999999999',isAdmin:false,password:'password-example'};
  await assert.rejects(()=>m.createCustomerFromAdmin(input),/E-mail já cadastrado/);
  await assert.rejects(()=>m.createCustomerFromAdmin({...input,email:'staff@example.org'}),/E-mail já cadastrado/);
  await m.createCustomerFromAdmin({...input,email:'unique@example.org'});
  assert.equal(db.prepare('SELECT COUNT(*) n FROM portal_users').get().n,2);
 }finally{db.close();delete globalThis.__creationDb;}
});

test("admin create and edit persist selected branded avatars; omitted field preserves custom and password",async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,account_type TEXT,tax_id TEXT UNIQUE,email TEXT UNIQUE,name TEXT,whatsapp TEXT,profile_image_url TEXT,is_admin INTEGER,password_salt TEXT,password_hash TEXT,status TEXT,plan_code TEXT,plan_name TEXT,ad_limit INTEGER,active_ads INTEGER,verified_at TEXT,created_at TEXT,updated_at TEXT); CREATE TABLE portal_admins(email TEXT UNIQUE);");
 const source=readFileSync(new URL('../db/customer-auth.ts',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf('export async function createCustomerFromAdmin('),source.indexOf('export const IMPORT_ACCOUNT_EMAIL'));
 globalThis.__avatarAdminDb={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return db.prepare(query).get(...args)||null},async run(){const result=db.prepare(query).run(...args);return{meta:{changes:result.changes,last_row_id:result.lastInsertRowid}}}}}};
 try{
  const m=await compile("import {validatedAccountAvatar} from "+avatarUrl+";async function ensureCustomerTables(){};const bytesToBase64=b=>Buffer.from(b).toString('base64');async function derivePassword(){return new Uint8Array(32)};"+fn.replaceAll('await import("cloudflare:workers")','({env:{DB:globalThis.__avatarAdminDb}})'));
  const input={accountType:'particular',taxId:'new',email:'new@example.org',name:'Example',whatsapp:'31999999999',isAdmin:false,password:'fixture-password'};
  const male='/assets/avatars/male-polo-v2.webp',female='/assets/avatars/female-polo-v2.webp';
  const {id}=await m.createCustomerFromAdmin({...input,profileImageUrl:male});
  const read=()=>db.prepare('SELECT profile_image_url,password_hash,password_salt,verified_at FROM portal_users WHERE id=?').get(id);
  const original=read();assert.equal(original.profile_image_url,male);
  await m.updateCustomerFromAdmin(id,{...input,password:'',profileImageUrl:female});
  assert.deepEqual({...read()},{...original,profile_image_url:female});
  const custom='/api/media/profile-images%2Fcustomer-1%2Freal.webp';
  await m.updateCustomerFromAdmin(id,{...input,password:'',profileImageUrl:custom});
  await m.updateCustomerFromAdmin(id,{...input,password:'',profileImageUrl:undefined});assert.equal(read().profile_image_url,custom);
  await assert.rejects(()=>m.updateCustomerFromAdmin(id,{...input,password:'',profileImageUrl:'https://untrusted.example.org/avatar.webp'}),/foto do perfil é inválida/);
  assert.equal(read().profile_image_url,custom);
 }finally{db.close();delete globalThis.__avatarAdminDb;}
});
