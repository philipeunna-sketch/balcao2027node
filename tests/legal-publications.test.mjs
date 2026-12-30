import {resolveR2Fixture} from './r2-local-adapter-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import { PDFDocument } from 'pdf-lib';

function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(`CREATE TABLE portal_legal_publications(id TEXT PRIMARY KEY,source TEXT,source_id TEXT,title TEXT,body TEXT,filename TEXT,pdf_url TEXT,pdf_key TEXT,original_pdf_url TEXT,images_json TEXT,source_post_url TEXT,published_at TEXT,status TEXT,created_at TEXT,updated_at TEXT)`);
 const adapter={prepare(sql){let args=[];const statement={bind(...values){args=values;return statement;},async first(){return sqlite.prepare(sql).get(...args)||null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return sqlite.prepare(sql).run(...args);}};return statement;},async batch(statements){sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 return {sqlite,adapter};
}
function compile(path,replacements={}){
 let source=fs.readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('await import("cloudflare:workers")','({env:globalThis.__legalTestEnv})');
 source=resolveR2Fixture(source);for(const[from,to]of Object.entries(replacements))source=source.replaceAll(JSON.stringify(from),JSON.stringify(to));
 const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 return 'data:text/javascript;base64,'+Buffer.from(output).toString('base64');
}

test('legal publication edit/delete routes preserve PDFs, validate access and prevent reimport resurrection',async()=>{
 const {sqlite,adapter}=fixture(),objects=new Map();
 globalThis.__legalTestEnv={DB:adapter,BUCKET:{async put(key,bytes){objects.set(key,Buffer.from(bytes));}}};
 const dbUrl=compile('../db/legal-publications.ts'),db=await import(dbUrl);
 const authUrl=compile('../db/admin-auth.ts'),auth=await import(authUrl);await auth.ensureAdminTables();
 sqlite.prepare("INSERT INTO portal_admins(id,email,password_salt,password_hash,role,status,created_at,updated_at) VALUES(1,'admin@example.com','unused','unused','admin','active','2026-01-01','2026-01-01')").run();
 const token='local-legal-publication-session';const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('base64');
 sqlite.prepare('INSERT INTO portal_admin_sessions VALUES(?,?,?,?)').run(hash,1,'2099-01-01','2026-01-01');
 const settings='data:text/javascript,export%20async%20function%20readPortalSettings()%7Breturn%20%7B%7D%3B%7D';
 const route=await import(compile('../app/api/admin/legal-publications/route.ts',{'next/server':new URL('../node_modules/next/server.js',import.meta.url).href,'../../../../db/admin-auth':authUrl,'../../../../db/legal-publications':dbUrl,'../../../../db/settings':settings}));
 const headers={cookie:`balcao_admin_session=${token}`,origin:'https://jornalbalcao.com.br'};
 const request=(method,body,query='',override={})=>new Request(`https://jornalbalcao.com.br/api/admin/legal-publications${query}`,{method,headers:{...headers,...override},body});
 const manual=await db.createManualLegalPublication({title:'Edital original',body:'Texto original',filename:'original.pdf',pdfKey:'original-key',pdfUrl:'/api/media/original-key',publishedAt:'2026-01-01T00:00:00.000Z'});
 objects.set('original-key',Buffer.from('%PDF-original'));
 await db.setLegalPublicationPreview(manual.id,0,'/original-preview.webp');
 const form=()=>{const f=new FormData();f.set('id',manual.id);f.set('title','Edital corrigido');f.set('body','Novo texto');f.set('publishedAt','2026-02-03');return f;};
 assert.equal((await route.PUT(new Request('https://jornalbalcao.com.br/api/admin/legal-publications',{method:'PUT',body:form()}))).status,401);
 assert.equal((await route.DELETE(request('DELETE',undefined,`?id=${manual.id}`,{origin:'https://evil.com'}))).status,403);
 const bad=form();bad.set('title','x');assert.equal((await route.PUT(request('PUT',bad))).status,400);assert.equal((await db.getLegalPublication(manual.id)).title,'Edital original');
 const update=await route.PUT(request('PUT',form()));assert.equal(update.status,200);const updated=(await update.json()).publication;
 assert.equal(updated.title,'Edital corrigido');assert.equal(updated.body,'Novo texto');assert.equal(updated.publishedAt,'2026-02-03T00:00:00.000Z');assert.equal(updated.pdfKey,'original-key');assert.deepEqual(updated.images,['/original-preview.webp']);assert.equal(updated.createdAt,manual.createdAt);
 const replacement=form();replacement.set('file',new File(['%PDF-1.7\nreplacement'],'replacement.pdf',{type:'application/pdf'}));
 const replaceResponse=await route.PUT(request('PUT',replacement));assert.equal(replaceResponse.status,200);const replaced=(await replaceResponse.json()).publication;assert.notEqual(replaced.pdfKey,'original-key');assert.deepEqual(replaced.images,[]);assert.ok(objects.has('original-key'));assert.ok(objects.has(replaced.pdfKey));
 const imported={id:'wordpress-321',sourceId:'321',title:'Importado',body:'Texto',filename:'importado.pdf',originalPdfUrl:'https://example.com/importado.pdf',initialImageUrl:null,sourcePostUrl:'https://example.com/post',publishedAt:'2026-03-01T00:00:00.000Z'};
 await db.upsertWordpressLegalPublications([imported]);
 const importedForm=form();importedForm.set('id',imported.id);assert.equal((await route.PUT(request('PUT',importedForm))).status,200);assert.equal((await db.getLegalPublication(imported.id)).source,'wordpress');
 assert.equal((await route.DELETE(request('DELETE',undefined,`?id=${imported.id}`))).status,200);
 assert.equal(await db.getLegalPublication(imported.id),null);assert.equal((await db.listLegalPublications()).total,1);assert.equal((await db.listLegalPublications({includeInactive:true})).total,1);
 assert.deepEqual(await db.upsertWordpressLegalPublications([imported]),{imported:0,updated:0});assert.equal(await db.getLegalPublication(imported.id),null);
 assert.equal((await route.DELETE(request('DELETE',undefined,`?id=${manual.id}`))).status,200);assert.ok(objects.has(replaced.pdfKey));assert.equal((await db.listLegalPublications()).total,0);
 assert.equal((await route.PUT(request('PUT',form()))).status,404);assert.equal((await route.DELETE(request('DELETE',undefined,`?id=${manual.id}`))).status,404);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM portal_legal_publications WHERE status='deleted'").get().n,2);
 const pdf = await PDFDocument.create();
 pdf.addPage();
 const pdfBytes = await pdf.save();
 const createForm = new FormData();
 createForm.set('title', 'Edital de teste');
 createForm.set('publishedAt', '2026-12-03');
 createForm.set('file', new File(['conteúdo inválido'], 'edital.pdf', {type: 'application/pdf'}));
 assert.equal((await route.POST(request('POST', createForm))).status, 400);
 for (const type of ['application/pdf', 'application/octet-stream', '']) {
   createForm.set('file', new File([pdfBytes], 'Publicação Legal.PDF', {type}));
   const created = await route.POST(request('POST', createForm));
   assert.equal(created.status, 201);
   const {publication} = await created.json();
   assert.equal(publication.filename, 'Publicação Legal.PDF');
   assert.deepEqual(objects.get(publication.pdfKey), Buffer.from(pdfBytes));
   assert.ok((await db.listLegalPublications()).items.some(item => item.id === publication.id));
 }
 sqlite.close();delete globalThis.__legalTestEnv;
});
