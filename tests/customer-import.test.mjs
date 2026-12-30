import test from 'node:test';
import assert from 'node:assert/strict';
import {collectImportRecords,parseImportSource,mapImportRow,validateImportInput,headersFor,extractImportPassword,usableImportPassword,runImportBatches,isInternalDocument,usableImportEmail} from '../lib/customer-import.ts';
const cpf=s=>s==='52998224725',cnpj=s=>s==='11222333000181';
test('JSON and nested contact fields map without fabricating values',()=>{
 const rows=parseImportSource(JSON.stringify({data:{clientes:[{nome:'Ana',contato:{email:'ANA@example.org',telefone:'+55 (31) 99999-3333'},cpf:'529.982.247-25'},{nome:'Bia',cpf:'1234'}]}}),'json');
 assert.equal(rows.length,2);
 const valid=validateImportInput(mapImportRow(rows[0]),cpf,cnpj);
 assert.equal(valid.email,'ana@example.org');assert.equal(valid.whatsapp,'31999993333');assert.deepEqual(valid.missing,[]);assert.deepEqual(valid.invalid,[]);
 const missing=validateImportInput(mapImportRow(rows[1]),cpf,cnpj);
 assert.deepEqual(missing.missing,['E-mail','WhatsApp']);assert.deepEqual(missing.invalid,['CPF/CNPJ']);
});
test('XML supports attributes, CDATA, namespaces and entity escapes, refuses DTD',()=>{
 const xml='<registros xmlns:a="urn:example"><a:cliente nome="João &amp; Maria"><a:cpf>52998224725</a:cpf><email><![CDATA[j@example.org]]></email><whatsapp>31999993333</whatsapp></a:cliente><a:cliente nome="Empresa"><cnpj>11.222.333/0001-81</cnpj><email>e@example.org</email><whatsapp>31988883333</whatsapp></a:cliente></registros>';
 const mapped=parseImportSource(xml,'xml').map(r=>validateImportInput(mapImportRow(r),cpf,cnpj));
 assert.equal(mapped.length,2);assert.equal(mapped[0].name,'João & Maria');assert.equal(mapped[1].name,'Empresa');assert.equal(mapped[1].accountType,'empresa');assert.deepEqual(mapped[1].invalid,[]);
 assert.throws(()=>parseImportSource('<!DOCTYPE x [<!ENTITY y SYSTEM "file:///etc/passwd">]><x>&y;</x>','xml'),/DTD/);
 assert.throws(()=>parseImportSource('<users><user></users>','xml'),/XML/);
});
test('AI mapping uses only exact headers and never passwords',()=>{
 const record={display:'Alice',customerMail:'alice@example.org',pwd:'unauthorized',doc:'52998224725'};
 assert.deepEqual(headersFor([record]),['display','customerMail','pwd','doc']);
 const selected=mapImportRow(record,{name:'display',email:'customerMail',taxId:'doc'});
 assert.equal(selected.name,'Alice');assert.equal(selected.email,'alice@example.org');assert.equal(selected.taxId,'52998224725');assert.equal(Object.prototype.hasOwnProperty.call(selected,'pwd'),false);
 assert.equal(collectImportRecords({usuarios:[{nome:'a'},{nome:'b'}]}).length,2);
});

import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const moduleUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('Admin route activates valid-email accounts, stages only invalid emails and preserves duplicates',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY AUTOINCREMENT,account_type TEXT,tax_id TEXT UNIQUE,email TEXT UNIQUE,name TEXT,whatsapp TEXT,password_salt TEXT,password_hash TEXT,status TEXT,plan_code TEXT,plan_name TEXT,ad_limit INTEGER,active_ads INTEGER,verified_at TEXT,created_at TEXT,updated_at TEXT,is_admin INTEGER,profile_image_url TEXT); CREATE TABLE portal_admins(email TEXT UNIQUE); INSERT INTO portal_admins(email) VALUES('admin@example.org'); INSERT INTO portal_users(tax_id,email,name,status,password_hash) VALUES('legacy-existing','MiXeD@example.org','Existing','blocked','original');");
 const DB={prepare(query){let args=[];return {query,bind(...v){args=v;return this},async run(){const r=db.prepare(query).run(...args);return{meta:{changes:r.changes,last_row_id:r.lastInsertRowid}}},async first(){return db.prepare(query).get(...args)||null;},async all(){return{results:db.prepare(query).all(...args)}}}},async batch(stmts){return Promise.all(stmts.map(s=>s.query.startsWith('SELECT')?s.all():s.run()))}};
 globalThis.__customerImportEnv={DB};
 try{
  const source=readFileSync(new URL('../app/api/admin/customer-import/route.ts',import.meta.url),'utf8')
    .replace('from "../../../../lib/avatar-defaults"','from '+JSON.stringify(new URL('../lib/avatar-defaults.ts',import.meta.url).href))
 .replace('from "next/server"','from '+JSON.stringify(new URL('../node_modules/next/server.js',import.meta.url).href))
    .replace('from "../../../../db/admin-auth"','from '+JSON.stringify(moduleUrl("export async function getAdminFromRequest(r){return r.headers.get('x-admin')==='1'?{id:1}:null;}")))
    .replace('from "../../../../db/customer-auth"','from '+JSON.stringify(moduleUrl("export async function ensureCustomerTables(){};export const isValidCpf=s=>s==='52998224725';export const isValidCnpj=s=>s==='11222333000181';export async function hashImportedCustomerPassword(p){return globalThis.__importHash(p)}")))
    .replace('from "../../../../db/openai"','from '+JSON.stringify(moduleUrl("export async function requestOpenAI(){throw Error('not configured')}")))
    .replace('from "../../../../lib/customer-import"','from '+JSON.stringify(new URL('../lib/customer-import.ts',import.meta.url).href))
    .replace('await import("cloudflare:workers")','({env:globalThis.__customerImportEnv})');
  const route=await import(moduleUrl(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
  const req=(method,body,admin=true)=>new Request('https://example.org/api/admin/customer-import',{method,headers:admin?{'x-admin':'1','content-type':'application/json'}:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await route.GET(req('GET',null,false))).status,401);
  const authSource=readFileSync(new URL('../db/customer-auth.ts',import.meta.url),'utf8');
  const hashCode=authSource.slice(authSource.indexOf('function bytesToBase64('),authSource.indexOf('export function onlyDigits('));
  const kdf=await import(moduleUrl(ts.transpileModule("const PBKDF2_ITERATIONS=100000;"+hashCode,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText));
  let fast=false;globalThis.__importHash=async p=>fast?{salt:btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))),passwordHash:btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))}:kdf.hashImportedCustomerPassword(p);
  const contacts=[
    {name:'Alice',email:'A@example.org',cpf:'52998224725',whatsapp:'31999993333',created_at:'2019-01-02T09:15:04Z',password:'Valid!secret9'},
    {name:'Bia',email:'b@example.org',cpf:'52998224725'},
    {name:'Admin',email:'admin@example.org',cpf:'11222333000181'},
    {name:'Wrong User',email:'a@EXAMPLE.org'},
    {name:'Mixed Case Duplicate',email:'mixed@example.org'},
    {name:'Missing email',email:'bad',password:'NeverPersist!'},
    {email:'c@example.org'}
  ];
  const preview=await route.POST(req('POST',{action:'preview',source:JSON.stringify(contacts),useAI:true}));
  assert.equal(preview.status,200);
  const {rows,aiStatus}=await preview.json();assert.match(aiStatus,/indisponível/);assert.equal(rows.length,7);assert.ok(rows[2].duplicate);assert.ok(rows[3].duplicate);assert.ok(rows[4].duplicate);assert.equal(rows[1].duplicate,undefined);assert.ok(rows[1].invalid.includes('CPF/CNPJ já cadastrado'));
  assert.doesNotMatch(JSON.stringify(rows),/Valid!secret9|NeverPersist!/);
  assert.equal(db.prepare('SELECT count(*) c FROM portal_users').get().c,1);
  const committed=await route.POST(req('POST',{action:'commit',rows:rows.map((r,i)=>({...r,password:contacts[i].password}))}));assert.equal(committed.status,200);
  const committedText=await committed.text();assert.doesNotMatch(committedText,/Valid!secret9|NeverPersist!/);
  assert.deepEqual(JSON.parse(committedText).outcomes.map(o=>o.status),['imported','imported_pending','duplicate','duplicate','duplicate','pending','imported_pending']);
  const saved=db.prepare("SELECT * FROM portal_users WHERE email='a@example.org'").get();
  assert.equal(saved.status,'active');assert.equal(saved.verified_at,'');assert.equal(saved.is_admin,0);assert.equal(saved.tax_id,'52998224725');assert.equal(saved.whatsapp,'31999993333');assert.equal(saved.created_at,'2019-01-02T09:15:04.000Z');
  // Verify the real PBKDF2 format independently against WebCrypto (same 100k SHA-256 used by login).
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('Valid!secret9'),'PBKDF2',false,['deriveBits']);
  const expected=await crypto.subtle.deriveBits({name:'PBKDF2',salt:Buffer.from(saved.password_salt,'base64'),iterations:100000,hash:'SHA-256'},key,256);
  assert.equal(saved.password_hash,Buffer.from(expected).toString('base64'));assert.notEqual(saved.password_hash,'Valid!secret9');
  const incomplete=db.prepare("SELECT * FROM portal_users WHERE email='b@example.org'").get();assert.equal(incomplete.status,'active');assert.ok(isInternalDocument(incomplete.tax_id));assert.equal(incomplete.whatsapp,'');assert.equal(incomplete.name,'Bia');assert.equal(incomplete.verified_at,'');assert.equal(Buffer.from(incomplete.password_hash,'base64').length,32);assert.equal(Buffer.from(incomplete.password_salt,'base64').length,16);
  const noName=db.prepare("SELECT * FROM portal_users WHERE email='c@example.org'").get();assert.equal(noName.status,'active');assert.equal(noName.name,'');assert.ok(isInternalDocument(noName.tax_id));assert.notEqual(noName.tax_id,incomplete.tax_id);
  assert.equal(db.prepare("SELECT name,status,password_hash FROM portal_users WHERE email='MiXeD@example.org'").get().name,'Existing');
  assert.equal(db.prepare("SELECT status FROM portal_users WHERE email='MiXeD@example.org'").get().status,'blocked');
  const queue=db.prepare('SELECT payload FROM portal_customer_import_pending').all();assert.equal(queue.length,1);assert.doesNotMatch(queue[0].payload,/NeverPersist!/);
  const duplicate=await route.POST(req('POST',{action:'commit',rows:[{...rows[0],name:'Overwriting name'}]}));assert.equal((await duplicate.json()).outcomes[0].status,'duplicate');assert.equal(db.prepare("SELECT name FROM portal_users WHERE email='a@example.org'").get().name,'Alice');
  const pending=(await (await route.GET(req('GET'))).json()).pending;assert.equal(pending.length,1);
  const completed=await route.POST(req('POST',{action:'commit',rows:[{...pending[0],email:'fixed@example.org'}]}));assert.equal((await completed.json()).outcomes[0].status,'imported_pending');
  assert.equal(db.prepare('SELECT count(*) c FROM portal_customer_import_pending').get().c,0);
  assert.equal(db.prepare('SELECT count(*) c FROM portal_users').get().c,5);
  const mapping=await route.POST(req('POST',{action:'mapping',useAI:false}));assert.equal(mapping.status,200);
  // Bulk test keeps the same insertion and validation path, but avoids 1051 slow test KDF operations.
  fast=true;const records=Array.from({length:1051},(_,i)=>({name:'Contato '+i,email:`contact${i}@example.org`}));
  let processed=0;
  for(let i=0;i<records.length;i+=100){
   const batch=records.slice(i,i+100);
   const preview=await route.POST(req('POST',{action:'preview-rows',rows:batch}));
   assert.equal(preview.status,200);
   const {rows}=await preview.json();assert.equal(rows.length,batch.length);
   const commit=await route.POST(req('POST',{action:'commit',rows}));assert.equal(commit.status,200);
   const {outcomes}=await commit.json();assert.ok(outcomes.every(o=>o.status==='imported_pending'));processed+=outcomes.length;
  }
  assert.equal(processed,1051);assert.equal(db.prepare("SELECT count(*) c FROM portal_users WHERE email LIKE 'contact%@example.org' AND status='active'").get().c,1051);
  assert.equal(db.prepare('SELECT count(*) c FROM portal_customer_import_pending').get().c,0);
  // Case-insensitive replay never creates more accounts.
  const replay=await route.POST(req('POST',{action:'commit',rows:[{...records[0],email:'CONTACT0@example.org'}]}));assert.equal((await replay.json()).outcomes[0].status,'duplicate');
 }finally{db.close();delete globalThis.__customerImportEnv;delete globalThis.__importHash;}
});

import {parseImportCsv,decodeImportCsv,parseImportSpreadsheet} from '../lib/customer-import.ts';
import * as XLSX from 'xlsx';
test('CSV detects comma/semicolon, BOM, Latin-1, quoted delimiters/escaped quotes and newlines',()=>{
 const semi='\uFEFFNome;E-mail;WhatsApp;CPF\r\n"Ana; Maria";ana@example.org;"31999999999";"01234567890"\r\n"João ""J.""\nNeto";joao@example.org;31988888888;52998224725\r\n';
 const rows=parseImportCsv(semi);assert.equal(rows.length,2);assert.equal(rows[0].Nome,'Ana; Maria');assert.equal(rows[0].CPF,'01234567890');assert.equal(rows[1].Nome,'João "J."\nNeto');
 const comma='Nome,E-mail,CPF,WhatsApp\n"Ana, Maria",ana@example.org,01234567890,31999999999';
 const parsed=parseImportCsv(comma);assert.equal(parsed[0].Nome,'Ana, Maria');assert.equal(mapImportRow(parsed[0]).taxId,'01234567890');
 const latin=Uint8Array.from([78,111,109,101,10,74,111,227,111]).buffer;
 assert.equal(decodeImportCsv(latin),'Nome\nJoão');
 assert.throws(()=>parseImportCsv('Nome;CPF\n"não fechado;123'),/aspas/);
 assert.equal(parseImportCsv('Nome;CPF\n'+Array.from({length:2501},(_,i)=>`A${i};01234567890`).join('\n')).length,2501);
});
test('real binary XLS and compressed XLSX preserve contact text, leading zeroes, and ignore formula results',async()=>{
 for(const format of ['xls','xlsx']){
  const wb=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([['Nome','E-mail','CPF','WhatsApp'],['João Silva','joao@example.org','01234567890','31999999999'],['Fórmula','formula@example.org','52998224725','31989999999']]);
  // A cached result cannot become a contact value. BIFF writer does not reliably serialize formulas, so verify only in XLSX.
  if(format==='xlsx')sheet.D3={t:'n',v:31989999999,f:'1+1'};
  XLSX.utils.book_append_sheet(wb,sheet,'Clientes');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Nome'],['Não importar']]),'Outra aba');
  const binary=XLSX.write(wb,{type:'array',bookType:format==='xls'?'biff8':'xlsx',compression:true});
  const rows=await parseImportSpreadsheet(binary,format);
  assert.equal(rows.length,2);assert.equal(mapImportRow(rows[0]).name,'João Silva');assert.equal(mapImportRow(rows[0]).taxId,'01234567890');assert.equal(mapImportRow(rows[0]).whatsapp,'31999999999');
  if(format==='xlsx')assert.equal(mapImportRow(rows[1]).whatsapp,'');
 }
});
test('Excel processes more than 1000 rows and rejects malformed binary files',async()=>{
 const wb=XLSX.utils.book_new();const sheet=XLSX.utils.aoa_to_sheet([['Nome'],...Array.from({length:1001},(_,i)=>[`Cliente ${i}`])]);
 XLSX.utils.book_append_sheet(wb,sheet,'Contatos');
 const data=XLSX.write(wb,{type:'array',bookType:'xlsx',compression:true});
 assert.equal((await parseImportSpreadsheet(data,'xlsx')).length,1001);
 await assert.rejects(()=>parseImportSpreadsheet(new Uint8Array([1,2,3]).buffer,'xls'),/inválido/);
 await assert.rejects(()=>parseImportSpreadsheet(new Uint8Array([1,2,3]).buffer,'xlsx'),/inválido/);
});

test('large XML and JSON files preserve every source contact',()=>{
 const records=Array.from({length:5001},(_,i)=>({nome:'Contato '+i,email:`c${i}@example.org`}));
 const xml='<clientes>'+records.map(r=>`<cliente><nome>${r.nome}</nome><email>${r.email}</email></cliente>`).join('')+'</clientes>';
 const rows=parseImportSource(xml,'xml');assert.equal(rows.length,5001);
 assert.equal(mapImportRow(rows[5000]).email,'c5000@example.org');
 assert.equal(parseImportSource(JSON.stringify(records),'json').length,5001);
});

test('password extraction is private, exact and ignores hash-like credentials',()=>{
 const record=parseImportCsv("Nome,Email,Senha\nAna,ana@example.org,Pass!secret9")[0];
 assert.equal(extractImportPassword(record),'Pass!secret9');assert.equal(Object.hasOwn(mapImportRow(record),'password'),false);
 const parsed=parseImportSource('<users><user><email>a@example.org</email><password><![CDATA[ exact Password9 ]]></password></user></users>','xml')[0];
 assert.equal(extractImportPassword(parsed),' exact Password9 ');
 for(const password of ['$2y$10$abcdef','$P$Babcdefghijklmnop','0123456789abcdef0123456789abcdef','sha256:123456789'])assert.equal(usableImportPassword(password),false);
 assert.equal(extractImportPassword({email:'a@example.org',password_hash:'Real!secret90'}),undefined);
 assert.equal(usableImportEmail('a..b@example.org'),false);
 assert.equal(usableImportEmail('a+b@example.org'),true);
});
test('pause finishes in-flight batch, resumes at next cursor and does not re-send completed rows',async()=>{
 const records=Array.from({length:25},(_,i)=>i),sent=[],done=[];let pause=false;
 const send=async(batch,index)=>{sent.push(index);if(index===0)pause=true;return batch.map(v=>v*2);};
 const progress=(result,next)=>done.push([next,...result]);
 const cursor=await runImportBatches(records,0,10,()=>pause,send,progress);assert.equal(cursor,10);assert.deepEqual(sent,[0]);assert.deepEqual(done.map(x=>x[0]),[10]);
 pause=false;const final=await runImportBatches(records,cursor,10,()=>pause,send,progress);assert.equal(final,25);assert.deepEqual(sent,[0,10,20]);assert.deepEqual(done.map(x=>x[0]),[10,20,25]);
});

test('explicit original registration dates are preserved in valid formats, not fabricated',async()=>{
 const {parseImportRegistrationDate,parseImportCsv,mapImportRow,validateImportInput}=await import('../lib/customer-import.ts');
 assert.equal(parseImportRegistrationDate('10/04/2020'),'2020-04-10T03:00:00.000Z');
 assert.equal(parseImportRegistrationDate('2019-01-02T09:15:04Z'),'2019-01-02T09:15:04.000Z');
 assert.equal(parseImportRegistrationDate('31/02/2020'),undefined);
 assert.equal(parseImportRegistrationDate('2020-02-31'),undefined);
 assert.equal(parseImportRegistrationDate('2020-01-01T25:00:00'),undefined);
 assert.equal(parseImportRegistrationDate('2100-01-01'),undefined);
 const [source]=parseImportCsv('Nome;E-mail;Data de cadastro\nAna;ana@example.org;10/04/2020');
 const row=validateImportInput(mapImportRow(source),()=>true,()=>true);
 assert.equal(row.sourceCreatedAt,'2020-04-10T03:00:00.000Z');
 assert.equal(mapImportRow({name:'Sem data'}).sourceCreatedAt,undefined);
});
