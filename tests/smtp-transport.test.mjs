import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
let statements=[],tlsStarted=false,secureTransport='';
const values={smtp_host:'smtp-pulse.com',smtp_port:587,smtp_secure:false,smtp_username:'test-user',smtp_password:'test-password',smtp_from_name:'Jornal Balcão',smtp_from_email:'from@example.test',smtp_reply_to:''};
globalThis.__smtpRead=async key=>values[key]??'';
const encoder=new TextEncoder();
function socket(greeting=false){let controller;const readable=new ReadableStream({start(c){controller=c;if(greeting)c.enqueue(encoder.encode('220 smtp test\r\n'));}});const sock={readable,writable:new WritableStream({write(chunk){const command=new TextDecoder().decode(chunk).trim();statements.push(command);let code='250 OK';if(command.startsWith('EHLO'))code='250-test\r\n250 STARTTLS';else if(command==='STARTTLS')code='220 Ready';else if(command==='AUTH LOGIN')code='334 Username';else if(command===btoa(values.smtp_username))code='334 Password';else if(command===btoa(values.smtp_password))code='235 Authenticated';else if(command==='DATA')code='354 Continue';else if(command==='QUIT')code='221 Bye';controller.enqueue(encoder.encode(code+'\r\n'));}}),opened:Promise.resolve(),close:async()=>{},startTls(){tlsStarted=true;return socket();}};return sock;}
globalThis.__smtpConnect=(_address,options)=>{secureTransport=options.secureTransport;return socket(true);};
const source=fs.readFileSync(new URL('../db/smtp.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('await import("cloudflare:sockets")','({connect:globalThis.__smtpConnect})');
const compiled=ts.transpileModule('const readPrivateSetting=globalThis.__smtpRead;const crypt=async x=>x;\n'+source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const smtp=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
test('saved false selects STARTTLS on port 587; SMTP negotiates TLS before authentication and accepts a message',async()=>{assert.equal((await smtp.readSmtpSettings()).secure,false);const result=await smtp.sendSmtpMessages([{to:'to@example.test',subject:'Olá',html:'<p>Teste</p>'}]);assert.deepEqual(result,{sent:1,failed:0});assert.equal(secureTransport,'starttls');assert.equal(tlsStarted,true);assert.ok(statements.indexOf('STARTTLS')<statements.indexOf('AUTH LOGIN'));assert.equal(statements.at(-1),'QUIT');});
