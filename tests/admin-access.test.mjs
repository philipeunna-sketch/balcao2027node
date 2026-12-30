import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';

test('initial admin, rejected password, session and revocation', async t => {
  const sql = new DatabaseSync(':memory:');
  const email = 'admin@example.invalid';
  const password = randomUUID();
  const env = {...process.env};
  t.after(() => {
    sql.close();
    delete globalThis.__adminTest;
    process.env = env;
  });
  process.env.BOOTSTRAP_ADMIN_EMAIL = email;
  process.env.BOOTSTRAP_ADMIN_PASSWORD = password;
  const commercialEmail = 'commercial@example.invalid';
  const commercialPassword = randomUUID();
  process.env.BOOTSTRAP_COMMERCIAL_ACCOUNTS_JSON = JSON.stringify([{ email: commercialEmail, password: commercialPassword }]);
  globalThis.__adminTest = { DB: {
    prepare(query) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => sql.prepare(query).get(...args),
        all: () => ({ results: sql.prepare(query).all(...args) }),
        run: () => sql.prepare(query).run(...args),
      };
    },
    batch: statements => statements.map(s => s.run()),
  }};
  const source = readFileSync(new URL('../db/admin-auth.ts', import.meta.url),'utf8')
    .replaceAll('await import("cloudflare:workers")', '({env:globalThis.__adminTest})');
  const auth = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
  assert.equal(await auth.authenticateAdmin(email, randomUUID()), null);
  const admin = await auth.authenticateAdmin(email, password);
  assert.equal(admin.role, 'admin');
  const session = await auth.createAdminSession(admin.id, false);
  assert.equal((await auth.getAdminBySessionToken(session.token)).id, admin.id);
  assert.equal(await auth.getCommercialBySessionToken(session.token), null);
  assert.equal(await auth.authenticateAdmin(commercialEmail, commercialPassword), null);
  assert.equal(await auth.authenticateCommercial(email, password), null);
  const commercial = await auth.authenticateCommercial(commercialEmail, commercialPassword);
  assert.equal(commercial.role, 'commercial');
  const commercialSession = await auth.createAdminSession(commercial.id, false);
  assert.equal((await auth.getCommercialBySessionToken(commercialSession.token)).id, commercial.id);
  assert.equal(await auth.getAdminBySessionToken(commercialSession.token), null);
  await auth.changeAdminPassword(admin.id, randomUUID());
  assert.equal(await auth.getAdminBySessionToken(session.token), null);
  assert.equal(await auth.authenticateAdmin(email, password), null);
});
