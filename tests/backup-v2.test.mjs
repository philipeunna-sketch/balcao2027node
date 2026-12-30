import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import ts from 'typescript';
const cache=new Map();
function compile(file){const url=new URL(file,import.meta.url);if(cache.has(url.href))return cache.get(url.href);let source=fs.readFileSync(url,'utf8').replace(/await import\(['"]cloudflare:workers['"]\)/g,'({env:globalThis.__backupEnv})');source=source.replace(/from\s+(['"])(\.[^'"]+)\1/g,(_,q,p)=>'from '+JSON.stringify(compile(new URL(p+'.ts',url).href))).replace(/import\((['"])(\.[^'"]+)\1\)/g,(_,q,p)=>'import('+JSON.stringify(compile(new URL(p+'.ts',url).href))+')');const code='data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');cache.set(url.href,code);return code;}
const backup=await import(compile('../lib/backup-v2.ts')),http=await import(compile('../lib/backup-http.ts')),imp=await import(compile('../lib/backup-import-v2.ts')),format=await import(compile('../lib/backup-format.ts'));
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 sqlite.exec(fs.readFileSync(new URL('../drizzle/0034_broad_pet_avengers.sql',import.meta.url),'utf8'));
 sqlite.exec(`CREATE TABLE parent(id INTEGER PRIMARY KEY,label TEXT UNIQUE NOT NULL);CREATE TABLE child(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES parent(id),picture TEXT);CREATE TABLE empty_table(id INTEGER PRIMARY KEY);
 CREATE TABLE portal_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT,updated_at TEXT);
 CREATE TABLE portal_admins(id INTEGER PRIMARY KEY,email TEXT,role TEXT,status TEXT,password_hash TEXT);
 CREATE TABLE portal_admin_sessions(token_hash TEXT PRIMARY KEY,admin_id INTEGER,expires_at TEXT);
 CREATE TABLE portal_users(id INTEGER PRIMARY KEY,email TEXT,password_hash TEXT NOT NULL,password_salt TEXT NOT NULL);
 INSERT INTO parent VALUES(12,'Original');INSERT INTO child VALUES(20,12,'/api/media/photo.png');INSERT INTO portal_settings VALUES('smtp_password','DO_NOT_EXPORT_SMTP','2026-01-01');INSERT INTO portal_users VALUES(42,'fixture@example.invalid','DO_NOT_EXPORT_HASH','DO_NOT_EXPORT_SALT');INSERT INTO portal_admins VALUES(1,'admin@example.invalid','admin','active','DO_NOT_EXPORT_ADMIN');`);
 const session='isolated-backup-test',sessionHash=createHash('sha256').update(session).digest('base64');sqlite.prepare('INSERT INTO portal_admin_sessions VALUES(?,?,?)').run(sessionHash,1,'2099-01-01');
 const DB={prepare(sql){let values=[];const statement={sql,get values(){return values;},bind(...args){values=args;return statement;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values),success:true,meta:{changes:0}};},async run(){const r=sqlite.prepare(sql).run(...values);return {success:true,results:[],meta:{changes:Number(r.changes)}};}};return statement;},async batch(stmts){sqlite.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const objects=new Map();const digest=b=>createHash('md5').update(b).digest('hex');
 const BUCKET={async put(key,value,opts={}){if(opts.onlyIf?.etagDoesNotMatch==='*'&&objects.has(key))return null;const bytes=typeof value==='string'?Buffer.from(value):Buffer.from(await new Response(value).arrayBuffer());objects.set(key,{bytes,opts});return {key,etag:digest(bytes)};},async get(key,opts={}){const o=objects.get(key);if(!o)return null;const bytes=opts.range?o.bytes.subarray(opts.range.offset,opts.range.offset+opts.range.length):o.bytes;return {size:o.bytes.length,httpEtag:'"'+digest(o.bytes)+'"',body:new Blob([bytes]).stream(),writeHttpMetadata(h){h.set('Content-Type',o.opts.httpMetadata?.contentType||'application/octet-stream');}};},async list({prefix='',cursor='',limit=1000}={}){const all=[...objects.keys()].filter(k=>k.startsWith(prefix)&&k>cursor).sort(),keys=all.slice(0,limit);return {objects:keys.map(key=>({key,size:objects.get(key).bytes.length,etag:digest(objects.get(key).bytes)})),truncated:all.length>limit,cursor:keys.at(-1)};},async delete(keys){for(const k of Array.isArray(keys)?keys:[keys])objects.delete(k);},async createMultipartUpload(key,opts){const parts=new Map();return {async uploadPart(n,bytes){parts.set(n,Buffer.from(bytes));return {partNumber:n,etag:digest(bytes)};},async complete(list){await BUCKET.put(key,Buffer.concat(list.map(p=>parts.get(p.partNumber))),opts);},async abort(){parts.clear();}};}};
 const ASSETS={async fetch(req){const filename=path.join(process.cwd(),'public',new URL(req.url).pathname);if(!fs.existsSync(filename))return new Response('missing',{status:404});return new Response(fs.readFileSync(filename));}};
 const env={DB,BUCKET,ASSETS};globalThis.__backupEnv=env;const tasks=[];
 const request=(pathname,body,auth=true,extra={})=>http.handleBackup(new Request('https://jornalbalcao.com.br'+pathname,{method:body?'POST':'GET',headers:{...(auth?{cookie:'balcao_admin_session='+session}:{}),...(body?{origin:'https://jornalbalcao.com.br','Content-Type':'application/json'}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})}),env,p=>tasks.push(p));
 return {sqlite,env,objects,request,tasks};
}
async function complete(env,id){for(let i=0;i<20;i++){await backup.runExport(env,id,1000);const j=await backup.getState(env,id);if(['complete','partial','error'].includes(j.status)){assert.notEqual(j.status,'error',j.error);return j;}}throw new Error('job did not finish');}
function appSnapshot(db){return ['parent','child','portal_settings','portal_users','portal_admins','portal_admin_sessions'].map(t=>[t,db.prepare('SELECT * FROM '+t).all()]);}
test('persistent JSON, real download bytes, authenticated URLs, CORS, revocation and unchanged application records',async()=>{
 const f=fixture(),before=appSnapshot(f.sqlite);assert.equal((await f.request('/db/exportacao',null,false)).status,401);
 const create=await f.request('/api/admin/migration',{action:'create',type:'database'});assert.equal(create.status,202);const {id}=await create.json();await Promise.all(f.tasks);const j=await complete(f.env,id);
 const result=await f.request('/db/exportacao/download');assert.equal(result.status,200);assert.match(result.headers.get('content-disposition'),/attachment/);const bytes=Buffer.from(await result.arrayBuffer()),parsed=JSON.parse(bytes);
 assert.equal(parsed.tables.parent.rows[0].id,12);assert.equal(parsed.tables.child.rows[0].parent_id,12);assert.equal(parsed.tables.child.foreignKeys[0].table,'parent');assert.deepEqual(parsed.tables.empty_table.rows,[]);assert.equal(bytes.length,j.artifacts[0].size);assert.equal(createHash('sha256').update(bytes).digest('hex'),j.artifacts[0].sha256);assert.ok(!bytes.includes('DO_NOT_EXPORT'));assert.deepEqual(appSnapshot(f.sqlite),before);
 fs.mkdirSync('outputs/backup-verification',{recursive:true});fs.writeFileSync('outputs/backup-verification/database.json',bytes);
 const history=await (await f.request('/api/admin/migration')).json();assert.equal(history.history[0].status,'complete');assert.equal(history.history[0].size_bytes,bytes.length);
 const token=await (await f.request('/api/admin/migration',{action:'token',id,hours:1,scope:'migration'})).json();
 assert.equal((await f.request('/db/exportacao',null,false,{Authorization:'Bearer '+token.token})).status,200);
 await f.request('/api/admin/migration',{action:'origins',origins:'https://destination.example.com'});
 const cors=await f.request('/db/exportacao',null,false,{Authorization:'Bearer '+token.token,Origin:'https://destination.example.com'});assert.equal(cors.status,200);assert.equal(cors.headers.get('access-control-allow-origin'),'https://destination.example.com');
 const manifest=await (await f.request('/db/exportacao/manifest',null,false,{Authorization:'Bearer '+token.token})).json();assert.equal(manifest.exports.database.size_bytes,bytes.length);
 assert.equal((await f.request('/db/exportacao',null,false,{Authorization:'Bearer '+token.token,Origin:'https://evil.example.com'})).status,403);
 await f.request('/api/admin/migration',{action:'revoke',id});assert.equal((await f.request('/db/exportacao',null,false,{Authorization:'Bearer '+token.token})).status,401);
 const unauthorized=new Request('https://jornalbalcao.com.br/api/admin/migration',{method:'POST',headers:{origin:'https://evil.example.com'},body:'{}'});assert.equal((await http.handleBackup(unauthorized,f.env)).status,403);
 console.log(`JSON really generated and saved: ${bytes.length} bytes, ${parsed.summary.tableCount} tables, ${parsed.summary.totalRows} rows; authenticated downloads and revoke verified.`);
});
test('project ZIP contains actual source and static assets, no runtime env; media ZIP hashes and file import',async()=>{
 const f=fixture();await f.env.BUCKET.put('photo.png',Buffer.from('isolated-image-bytes'),{httpMetadata:{contentType:'image/png'}});
 const source=await backup.createExport(f.env,'1','project'),project=await complete(f.env,source.id);const sourceBlob=new Blob([f.objects.get(project.artifacts[0].key).bytes]),sourceFile=new File([sourceBlob],'source.zip');const entries=await format.zipDirectory(sourceFile);assert.ok(entries.some(e=>e.name==='app/admin/backup-manager.tsx'));assert.ok(entries.some(e=>e.name==='package.json'));assert.ok(entries.some(e=>e.name==='.env.example'));assert.ok(!entries.some(e=>e.name==='.env'||e.name.startsWith('node_modules/')));
 fs.writeFileSync('outputs/backup-verification/project.zip',Buffer.from(await sourceFile.arrayBuffer()));
 const media=await backup.createExport(f.env,'1','media'),mj=await complete(f.env,media.id);const mf=new File([f.objects.get(mj.artifacts[0].key).bytes],'media.zip');const inspection=await imp.inspectMediaZip(mf);assert.equal(inspection.files.length,1);assert.equal(inspection.files[0].target,'photo.png');
 fs.writeFileSync('outputs/backup-verification/media.zip',Buffer.from(await mf.arrayBuffer()));
 const saved=f.objects.get('photo.png').bytes;await f.env.BUCKET.delete('photo.png');
 const upload=new Request('https://jornalbalcao.com.br/api/admin/migration?upload=media',{method:'POST',headers:{cookie:'balcao_admin_session=isolated-backup-test',origin:'https://jornalbalcao.com.br'},body:mf});const preview=await (await http.handleBackup(upload,f.env)).json();assert.ok(preview.id,JSON.stringify(preview));const result=await (await f.request('/api/admin/migration',{action:'import-media',id:preview.id,confirmation:'IMPORTAR'})).json();assert.equal(result.status,'complete');assert.deepEqual(f.objects.get('photo.png').bytes,saved);
 assert.equal((await f.request('/db/exportacao/projeto.zip')).status,200);assert.equal((await f.request('/db/exportacao/midias.zip')).status,200);
 console.log(`Project ZIP saved: ${sourceFile.size} bytes / ${entries.length} files. Media ZIP saved: ${mf.size} bytes; SHA-256 and imported bytes verified.`);
});
test('isolated JSON restore preserves relationships, skips duplicates, resets credentials, atomically rolls back failures',async()=>{
 const f=fixture();const j=await backup.createExport(f.env,'1','database'),done=await complete(f.env,j.id),input=JSON.parse(f.objects.get(done.artifacts[0].key).bytes);
 const data={...input,tables:{parent:{...input.tables.parent,rows:[{id:99,label:'Imported'}],count:1},child:{...input.tables.child,rows:[{id:100,parent_id:99,picture:'/api/media/photo.png'}],count:1},portal_users:{...input.tables.portal_users,rows:[{id:77,email:'new@example.invalid'}],count:1}}};
 const p=await imp.previewJson(f.env,'1',data,'new');assert.deepEqual(p.errors,[]);const applied=await imp.applyJson(f.env,p.id,'1','IMPORTAR');assert.equal(applied.status,'complete');assert.equal(f.sqlite.prepare('SELECT parent_id FROM child WHERE id=100').get().parent_id,99);assert.notEqual(f.sqlite.prepare('SELECT password_hash FROM portal_users WHERE id=77').get().password_hash,'DO_NOT_EXPORT_HASH');
 const again=await imp.applyJson(f.env,p.id,'1','IMPORTAR');assert.equal(again.alreadyApplied,true);assert.equal((await imp.planJson(f.env,data,'new')).changes,0);
 const bad={...data,tables:{parent:{...data.tables.parent,count:2,rows:[{id:101,label:'UniqueOK'},{id:102,label:'Imported'}]}}};const preview=await imp.previewJson(f.env,'1',bad,'new');await assert.rejects(()=>imp.applyJson(f.env,preview.id,'1','IMPORTAR'),/UNIQUE/);assert.equal(f.sqlite.prepare('SELECT id FROM parent WHERE id=101').get(),undefined);
 console.log('Isolated restore verified: IDs/FK preserved, duplicates skipped, safe credential reset, transaction rollback with no partial rows.');
});
test('URL allowlist, redirects, bounded reads, corrupted ZIP and traversal are rejected',async()=>{
 for(const url of ['http://jornalbalcao.com.br/db/exportacao','https://127.0.0.1/x','https://localhost/x','https://user:pass@jornalbalcao.com.br/x','https://evil.example.com/x'])assert.throws(()=>imp.validateImportUrl(url,['https://jornalbalcao.com.br']));
 assert.equal(imp.validateImportUrl('https://jornalbalcao.com.br/db/exportacao',['https://jornalbalcao.com.br']).hostname,'jornalbalcao.com.br');
 await assert.rejects(()=>imp.limitedBody(new Response('12345'),4),/limite/);
 for(const name of ['../evil','a/../b','/absolute','C:/drive','a\\b','a//b'])assert.throws(()=>format.safeEntry(name));
 const bytes=Buffer.from(await new Response(format.zipStream([{name:'ok.txt',size:3,open:async()=>new Blob(['abc']).stream()}])).arrayBuffer());bytes[36]^=1;await assert.rejects(()=>format.zipDirectory(new File([bytes],'corrupt.zip')),/CRC/);
 const originalFetch=globalThis.fetch;globalThis.fetch=async(u,options)=>{assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer secret');return new Response('{"ok":true}');};try{assert.deepEqual(JSON.parse(await (await imp.fetchImport('https://jornalbalcao.com.br/db/exportacao',['https://jornalbalcao.com.br'],'secret')).text()),{ok:true});}finally{globalThis.fetch=originalFetch;}
});
