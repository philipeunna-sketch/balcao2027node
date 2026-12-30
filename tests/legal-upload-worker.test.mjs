import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { Miniflare } from 'miniflare';
import { PDFDocument } from 'pdf-lib';

const MiB = 1024 * 1024;
const uploadPath = '/api/admin/legal-publications';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function fullSizePdf() {
  const doc = await PDFDocument.create();
  doc.addPage().drawText('Validacao de publicidade legal');
  doc.context.register(doc.context.stream(new Uint8Array(25 * MiB - 2048)));
  const encoded = await doc.save();
  assert.ok(encoded.length <= 25 * MiB);
  const pdf = Buffer.alloc(25 * MiB, 0x20);
  // Pad before the EOF marker so the cross-reference offsets remain valid.
  const eof = Buffer.from(encoded).lastIndexOf('%%EOF');
  assert.ok(eof > 0);
  pdf.set(encoded.subarray(0, eof));
  pdf.write('%%EOF', pdf.length - 5);
  return pdf;
}

test('production worker accepts a 25 MiB legal PDF and multipart previews above 1 MiB', async t => {
  const root = path.resolve('dist/server');
  const files = await fs.readdir(root, { recursive: true });
  const scripts = ['index.js', ...files.filter(name => name.endsWith('.js') && name !== 'index.js')];
  const email = 'legal-test@example.invalid';
  const password = randomUUID();
  const mf = new Miniflare({
    modulesRoot: root,
    modules: await Promise.all(scripts.map(async name => ({
      type: 'ESModule', path: path.join(root, name), contents: await fs.readFile(path.join(root, name), 'utf8'),
    }))),
    compatibilityDate: '2026-05-15', compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['DB'], r2Buckets: ['BUCKET'],
    bindings: { BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_PASSWORD: password },
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const migration = await fs.readFile('drizzle/0022_odd_magik.sql', 'utf8');
  for (const sql of migration.split('--> statement-breakpoint')) await db.prepare(sql.trim()).run();
  const { origin } = await mf.ready;
  const login = await mf.dispatchFetch(origin + '/api/admin/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  async function submit(route, form, headers = { origin, cookie }) {
    const req = new Request(origin + route, { method: 'POST', headers, body: form });
    return mf.dispatchFetch(req.url, { method: 'POST', headers: Object.fromEntries(req.headers), body: await req.arrayBuffer() });
  }
  const form = new FormData();
  form.set('title', 'Edital de teste');
  assert.equal((await submit(uploadPath, form, { origin })).status, 401);
  assert.equal((await submit(uploadPath + '/preview', form, { cookie, origin: 'https://example.invalid' })).status, 403);
  const pdf = await fullSizePdf();
  form.set('file', new Blob([pdf], { type: 'application/pdf' }), 'Edital.pdf');
  const response = await submit(uploadPath, form);
  assert.equal(response.status, 201);
  const { publication } = await response.json();
  const download = await mf.dispatchFetch(origin + publication.pdfUrl);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'application/pdf');
  assert.equal(sha256(Buffer.from(await download.arrayBuffer())), sha256(pdf));

  const jpeg = await fs.readFile('public/logo-balcao.jpg');
  // Insert valid JPEG comment segments after the start-of-image marker.
  const comment = Buffer.alloc(65537);
  comment.set([0xff, 0xfe, 0xff, 0xff]);
  const preview = new FormData();
  preview.set('id', publication.id);
  preview.set('pageIndex', '0');
  preview.set('file', new Blob([jpeg.subarray(0, 2), ...Array(17).fill(comment), jpeg.subarray(2)], { type: 'image/jpeg' }), 'pagina.jpg');
  const saved = await submit(uploadPath + '/preview', preview);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).publication.images.length, 1);

  form.set('file', new Blob([pdf, ' '], { type: 'application/pdf' }), 'Excedente.pdf');
  assert.equal((await submit(uploadPath, form)).status, 413);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM portal_legal_publications').first()).count, 1);
});
