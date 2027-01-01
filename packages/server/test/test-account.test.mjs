// bin/edgemods-test-account.mjs: a throwaway account for scripted hand tests on a PC's site (the owner's yes,
// 2026-12-29). It signs in as an ordinary person, is no admin, and goes away with remove; never on the server.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { after, before, describe, test } from 'node:test';
import { fakeTenant, start } from './helpers.mjs';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'edgemods-test-account.mjs');
const execFileAsync = promisify(execFile);

describe('throwaway accounts for scripted tests', () => {
  let t;
  // Run without blocking: this process is also the site, and a blocked site resets the connections the test then uses
  // (ECONNRESET, seen 2026-12-30 and 2027-01-01 when the PC was busy).
  const run = async (...args) => (await execFileAsync(process.execPath, ['--no-warnings', BIN, ...args], { env: { ...process.env, EDGEMODS_DATA: t.dir }, encoding: 'utf8' })).stdout;
  before(async () => { t = await start({ tenant: fakeTenant() }); });
  after(() => t.close());

  test('add: signed in with the cookie, an ordinary person, not an admin; remove: gone, and the cookie with it', async () => {
    const made = JSON.parse(await run('add', '--name', 'Scripttester'));
    assert.match(made.id, /^auth0\|edgemods-test-[0-9a-f]{12}$/);
    assert.equal(made.username, 'Scripttester');
    const me = await t.get('/me', { headers: { cookie: made.cookie } });
    assert.equal(me.status, 200);
    assert.match(await me.text(), /Scripttester/);
    assert.equal((await t.get('/admin', { headers: { cookie: made.cookie } })).status, 403);
    assert.match(await run('list'), /Scripttester/);
    assert.match(await run('remove', made.id), /removed/);
    assert.notEqual((await t.get('/me', { headers: { cookie: made.cookie } })).status, 200);
    assert.match(await run('list'), /no throwaway accounts/);
  });

  test('a username of its own each time, and only throwaway accounts can be removed', async () => {
    assert.match(JSON.parse(await run('add')).username, /^Tester[0-9a-f]{4}$/);
    const other = spawnSync(process.execPath, ['--no-warnings', BIN, 'remove', 'google-oauth2|123'], { env: { ...process.env, EDGEMODS_DATA: t.dir }, encoding: 'utf8' });
    assert.equal(other.status, 1);
    assert.match(other.stderr, /only throwaway accounts/);
  });

  // The Accounts checks are the rule the site applies to who is an admin.
  test('--admin: an admin only where the site lists that email, and still not without --admin', async () => {
    const { Accounts } = await import('../dist/index.js');
    const made = JSON.parse(await run('add', '--admin'));
    assert.match(made.admin, /^start the site with EDGEMODS_ADMINS=.+@example\.invalid$/);
    const user = t.site.user(made.id);
    assert.equal(user.emailVerified, true);
    assert.equal(new Accounts({ admins: [made.email], publicUrl: 'http://localhost:8800' }, t.site).isAdmin(user), true);
    assert.equal(new Accounts({ admins: ['someone@example.com'], publicUrl: 'http://localhost:8800' }, t.site).isAdmin(user), false);
    const plain = JSON.parse(await run('add'));
    assert.equal(t.site.user(plain.id).emailVerified, false);
    assert.equal(new Accounts({ admins: [plain.email], publicUrl: 'http://localhost:8800' }, t.site).isAdmin(t.site.user(plain.id)), false);
  });

  test('never on the server', () => {
    const server = spawnSync(process.execPath, ['--no-warnings', BIN, 'add'], { env: { ...process.env, EDGEMODS_DATA: t.dir, EDGEMODS_DOWNLOADS: 'nginx' }, encoding: 'utf8' });
    assert.equal(server.status, 1);
    assert.match(server.stderr, /PC's site only/);
  });
});
