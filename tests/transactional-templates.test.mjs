import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../lib/transactional-templates.ts',import.meta.url),'utf8');
const moduleUrl='data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64');
const {defaultEmailTemplates,validateEmailTemplate,renderEmailTemplate,sampleEmailValues}=await import(moduleUrl);
test('all 19 default templates validate and render without unfilled placeholders',()=>{assert.equal(defaultEmailTemplates.length,19);assert.equal(new Set(defaultEmailTemplates.map(t=>t.code)).size,19);for(const t of defaultEmailTemplates){const out=renderEmailTemplate(validateEmailTemplate(t),sampleEmailValues('https://jornalbalcao.com.br'));assert.ok(out.subject);assert.ok(out.text);assert.ok(!out.html.includes('{{'));}});
test('HTML is escaped in body and attributes, no injected elements or event handlers',()=>{const t={...defaultEmailTemplates[0],body:'{{cliente.nome}}',buttonUrl:'https://example.com/" onclick="alert(1)'};const r=renderEmailTemplate(t,{...sampleEmailValues('https://example.com'),'cliente.nome':'<script>alert(1)</script>'});assert.ok(!r.html.includes('<script>'));assert.ok(r.html.includes('&lt;script&gt;'));assert.ok(!r.html.includes('href="https://example.com/" onclick='));});
test('unknown, secret, malformed and missing variables are rejected',()=>{for(const body of ['{{password}}','{{token}}','{{cliente.senha}}','{{cliente.nome'])assert.throws(()=>validateEmailTemplate({...defaultEmailTemplates[0],body}));assert.throws(()=>renderEmailTemplate(defaultEmailTemplates[0],{}));});
test('header injection and unsafe button URLs are rejected',()=>{for(const buttonUrl of ['javascript:alert(1)','data:text/html,x','http://example.com'])assert.throws(()=>validateEmailTemplate({...defaultEmailTemplates[0],buttonUrl}));assert.throws(()=>validateEmailTemplate({...defaultEmailTemplates[0],subject:'Subject\r\nBcc: attacker@example.com'}));});
test('customized templates retain text, status and deterministic rendered content after JSON persistence',()=>{const t=validateEmailTemplate({...defaultEmailTemplates.find(t=>t.code==='usuario_recuperacao'),subject:'Novo: {{anuncio.titulo}}',body:'Prezado {{cliente.nome}}, situação: {{anuncio.status}}',active:false});const saved=validateEmailTemplate(JSON.parse(JSON.stringify(t)));assert.equal(saved.active,false);assert.equal(renderEmailTemplate(saved,sampleEmailValues('https://example.com')).text,'Prezado Cliente de exemplo, situação: Em análise\nhttps://example.com/entrar');});

test('listing emails follow the actual publication, removal and paid highlight transitions', async () => {
  const source = fs.readFileSync(new URL('../db/listing-email-events.ts', import.meta.url), 'utf8')
    .replace(/^import .*;$/gm, '');
  const prelude = "const SITE_URL='https://example.com'; const listingPath = slug => '/anuncio/' + slug;";
  const compiled = ts.transpileModule(prelude + source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  const { listingEmailEvents } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const pending = { id: 'a1', slug: 'casa', name: 'Maria', email: 'maria@example.com', phone: '', title: 'Casa', category: 'Imóveis', price: null, status: 'pending_review', publication: 'free', payment: null };
  const active = {...pending, status: 'active'};
  const featured = {...active, payment: 'paid', publication: 'featured'};
  const closed = {...active, status: 'closed'};
  const codes = (a, b) => listingEmailEvents(a, b).map(e => e.code);
  assert.deepEqual(codes(pending, active), ['anuncio_publicado']);
  assert.deepEqual(codes(active, featured), ['destaque_ativado']);
  assert.deepEqual(codes(pending, featured), ['anuncio_publicado', 'destaque_ativado']);
  assert.deepEqual(codes(featured, featured), []);
  assert.deepEqual(codes(active, closed), ['anuncio_finalizado']);
  assert.deepEqual(codes(closed, {...closed,status:'expired'}), []);
  assert.deepEqual(codes(pending, {...pending, status: 'rejected'}), []);
  assert.deepEqual(codes(closed, undefined), ['anuncio_excluido']);
  assert.deepEqual(codes(undefined, undefined), []);
  for (const [a,b] of [[pending,featured],[featured,closed],[closed,undefined]]) {
    for (const event of listingEmailEvents(a,b)) {
      const template = defaultEmailTemplates.find(t => t.code === event.code);
      const message = renderEmailTemplate(template, {'site.url':'https://example.com','site.telefone':'(31) 3330-9600',...event.values});
      assert.ok(message.html.includes('Olá, Maria!'));
      assert.equal(event.to, pending.email);
      assert.ok(!message.text.includes('{{'));
    }
  }
});
