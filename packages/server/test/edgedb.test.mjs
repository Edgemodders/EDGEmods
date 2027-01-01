// EDGEdb's sign-in (src/edgedb.ts): the pass the extension fetches, and the check nginx makes before EDGEdb.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { loadConfig } from '../dist/index.js';
import { edgedbAccess, mayUseEdgedb, passOf, PASSES_PER_PERSON } from '../dist/edgedb.js';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const ADMIN = { sub: 'google-oauth2|1', nickname: 'Boss', name: 'The Boss', email: 'boss@example.com', email_verified: true };
const PLAYER = { sub: 'github|77', nickname: 'Netrunner', name: 'Net Runner', email: 'nr@example.com', email_verified: true };
const bearer = (token) => ({ authorization: `Bearer ${token}`, accept: 'application/json' });

describe('EDGEdb passes and the check', () => {
  let t;
  let tenant;
  before(async () => {
    tenant = fakeTenant();
    tenant.profiles[ADMIN.sub] = ADMIN;
    tenant.profiles[PLAYER.sub] = PLAYER;
    t = await start({ tenant, admins: ['boss@example.com'] });
  });
  after(() => t.close());

  const getPass = (token, headers = {}) => t.get('/api/v1/edgedb/pass', { method: 'POST', headers: { ...bearer(token), ...headers } });
  const check = (headers = {}) => t.get('/api/v1/edgedb/check', { headers });

  test('an admin\'s extension gets a 15-minute pass and EDGEdb\'s address', async () => {
    const res = await getPass(tenant.access(ADMIN.sub));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.match(body.pass, /^edb_[A-Za-z0-9_-]{43}$/);
    assert.equal(body.url, 'https://edgemods.test/edgedb');
    const life = Date.parse(body.expiresAt) - Date.now();
    assert.ok(life > 14 * 60_000 && life <= 15 * 60_000, `${life} ms`);
  });

  test('the check takes the pass and says who it is', async () => {
    const { pass } = await (await getPass(tenant.access(ADMIN.sub))).json();
    const res = await check(bearer(pass));
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('x-edgedb-user'), ADMIN.sub);
    assert.equal(res.headers.get('x-edgedb-admin'), '1');
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  test('a pass is kept only as its hash', async () => {
    const { pass } = await (await getPass(tenant.access(ADMIN.sub))).json();
    const rows = t.site.db.prepare('SELECT id FROM edgedb_passes').all();
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.id) && r.id !== pass));
  });

  test('while EDGEdb is for admins, a player gets no pass and the check refuses their browser', async () => {
    const res = await getPass(tenant.access(PLAYER.sub));
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error, 'admins-only');
    assert.match(body.message, /admins only/);
    const { cookie } = await signIn(t, tenant, PLAYER);
    const c = await check({ cookie });
    assert.equal(c.status, 403);
    assert.equal(c.headers.get('x-edgedb-user'), null);
  });

  test('an admin\'s browser session passes the check', async () => {
    const { cookie } = await signIn(t, tenant, ADMIN, { method: 'google' });
    const res = await check({ cookie });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('x-edgedb-user'), ADMIN.sub);
    assert.equal(res.headers.get('x-edgedb-admin'), '1');
  });

  test('nobody, a made-up pass, or the extension\'s own access token: 401', async () => {
    assert.equal((await check()).status, 401);
    assert.equal((await check(bearer(`edb_${'A'.repeat(43)}`))).status, 401);
    assert.equal((await check(bearer('nonsense'))).status, 401);
    assert.equal((await check(bearer(tenant.access(ADMIN.sub)))).status, 401, 'the access token is not an EDGEdb pass');
  });

  test('a token next to a session cookie: the token decides, so a bad one is not rescued by the cookie', async () => {
    const { cookie } = await signIn(t, tenant, ADMIN, { method: 'google' });
    assert.equal((await check({ cookie, authorization: 'Bearer nonsense' })).status, 401);
  });

  test('a pass opens nothing else on the site', async () => {
    const { pass } = await (await getPass(tenant.access(ADMIN.sub))).json();
    const me = await t.get('/api/v1/me', { headers: bearer(pass) });
    assert.equal(me.status, 401);
    assert.equal((await me.json()).error, 'invalid-token');
    assert.equal((await getPass(pass)).status, 401, 'a pass cannot make another pass');
  });

  test('a browser cannot get a pass with its cookie', async () => {
    const { cookie } = await signIn(t, tenant, ADMIN, { method: 'google' });
    const res = await t.get('/api/v1/edgedb/pass', { method: 'POST', headers: { cookie, origin: ORIGIN } });
    assert.equal(res.status, 401);
  });

  test('an expired pass is refused', async () => {
    const { pass } = await (await getPass(tenant.access(ADMIN.sub))).json();
    t.site.db.prepare("UPDATE edgedb_passes SET expires_at = '2020-01-01T00:00:00.000Z'").run();
    assert.equal((await check(bearer(pass))).status, 401);
  });

  test('a blocked person\'s pass stops working at once', async () => {
    const { pass } = await (await getPass(tenant.access(ADMIN.sub))).json();
    assert.equal((await check(bearer(pass))).status, 204);
    t.site.db.prepare("UPDATE users SET status = 'blocked' WHERE id = ?").run(ADMIN.sub);
    try {
      assert.equal((await check(bearer(pass))).status, 401);
    } finally {
      t.site.db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(ADMIN.sub);
    }
  });

  test(`one person holds at most ${PASSES_PER_PERSON} passes; the oldest go`, async () => {
    const token = tenant.access(ADMIN.sub);
    const first = (await (await getPass(token)).json()).pass;
    for (let i = 0; i < PASSES_PER_PERSON; i++) await getPass(token);
    const n = t.site.db.prepare('SELECT count(*) AS n FROM edgedb_passes WHERE user_id = ?').get(ADMIN.sub).n;
    assert.equal(n, PASSES_PER_PERSON);
    assert.equal((await check(bearer(first))).status, 401);
  });

  test('passes show in Download my data, and go with the account', async () => {
    await getPass(tenant.access(ADMIN.sub));
    const data = t.site.dataOf(ADMIN.sub);
    assert.ok(Array.isArray(data.edgedbPasses) && data.edgedbPasses.length > 0);
    assert.ok(data.edgedbPasses.every((p) => p.issuedAt && p.expiresAt && !('id' in p)));
    t.site.deleteUser(ADMIN.sub);
    assert.equal(t.site.db.prepare('SELECT count(*) AS n FROM edgedb_passes WHERE user_id = ?').get(ADMIN.sub).n, 0);
  });
});

describe("EDGEdb's own allow list", () => {
  const LISTED = { sub: 'auth0|9', nickname: 'Dbkeeper', name: 'Database Keeper', email: 'db@example.com', email_verified: true };
  const UNVERIFIED = { sub: 'auth0|10', nickname: 'Notyet', name: 'Not Yet', email: 'late@example.com', email_verified: false };
  const CAPITALS = { sub: 'auth0|11', nickname: 'Capitals', name: 'Cap Itals', email: 'Second.Keeper@Example.COM', email_verified: true };
  let t;
  let tenant;
  before(async () => {
    tenant = fakeTenant();
    for (const p of [ADMIN, PLAYER, LISTED, UNVERIFIED, CAPITALS]) tenant.profiles[p.sub] = p;
    t = await start({ tenant, admins: ['boss@example.com'], edgedbUsers: ['db@example.com', 'late@example.com', 'second.keeper@example.com'] });
  });
  after(() => t.close());

  test('someone on the list gets in while EDGEdb is for admins, without being an admin', async () => {
    const { pass } = await (await t.get('/api/v1/edgedb/pass', { method: 'POST', headers: bearer(tenant.access(LISTED.sub)) })).json();
    const res = await t.get('/api/v1/edgedb/check', { headers: bearer(pass) });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('x-edgedb-user'), LISTED.sub);
    assert.equal(res.headers.get('x-edgedb-admin'), '0', 'the SQL console stays the admins\'');
    const { cookie } = await signIn(t, tenant, LISTED, { method: 'email' });
    assert.equal((await t.get('/api/v1/edgedb/check', { headers: { cookie } })).status, 204);
  });

  test('an address counts whatever its capitals, in the setting or from Auth0', async () => {
    assert.deepEqual(loadConfig({ EDGEMODS_DATA: 'data', EDGEMODS_EDGEDB_USERS: ' Db@Example.com, other@example.com ' }).edgedbUsers, ['db@example.com', 'other@example.com']);
    const res = await t.get('/api/v1/edgedb/pass', { method: 'POST', headers: bearer(tenant.access(CAPITALS.sub)) });
    assert.equal(res.status, 200);
  });

  test('an address Auth0 has not verified does not count, as for admins', async () => {
    const res = await t.get('/api/v1/edgedb/pass', { method: 'POST', headers: bearer(tenant.access(UNVERIFIED.sub)) });
    assert.equal(res.status, 403);
  });

  test("the main row has a Database link for an admin and for someone on the list, and nobody else's; the menu has none", async () => {
    const pageFor = async (who, method) => (await t.get('/me', { headers: { cookie: (await signIn(t, tenant, who, { method })).cookie } })).text();
    const mainRow = (h) => /<nav aria-label="Main">([\s\S]*?)<\/nav>/.exec(h)?.[1] ?? '';
    const menu = (h) => /<div class="menu">([\s\S]*?)<\/div><\/details>/.exec(h)?.[1] ?? '';
    for (const [who, method] of [[LISTED, 'email'], [ADMIN, 'google']]) {
      const h = await pageFor(who, method);
      assert.match(mainRow(h), /<a href="https:\/\/edgemods\.test\/edgedb\/">Database<\/a>/, who.nickname);
      assert.doesNotMatch(menu(h), /edgedb/i, `${who.nickname}: moved out of the account menu (the owner, 2027-01-01)`);
    }
    assert.doesNotMatch(await pageFor(PLAYER, 'github'), />Database<\/a>/);
    assert.doesNotMatch(await t.text('/'), />Database<\/a>/, 'not for visitors');
  });

  test("EDGEdb's pages get the header row as the signed-in person sees it, Database marked, never cached", async () => {
    const { cookie } = await signIn(t, tenant, LISTED, { method: 'email' });
    const res = await t.get('/api/v1/header?at=database', { headers: { cookie } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    assert.match(res.headers.get('cache-control'), /private, no-store/);
    const h = await res.text();
    assert.match(h, /^<header class="bar edgemods-header"><div class="wrap">/, 'the row only, no page around it');
    assert.match(h, /<a class="logo" href="\/"><span class="dot"><\/span>EDGE<span>mods<\/span><\/a>/);
    assert.match(h, /<a href="https:\/\/edgemods\.test\/edgedb\/" aria-current="page">Database<\/a>/);
    assert.match(h, /<details class="usermenu"><summary class="who"><span class="avatar">D<\/span>Dbkeeper<\/summary>/, 'their own account menu');
    const visitor = await (await t.get('/api/v1/header?at=database')).text();
    assert.match(visitor, />Sign in<\/a>/);
    assert.doesNotMatch(visitor, />Database<\/a>/);
    assert.equal((await t.get('/api/v1/header', { headers: { cookie } })).status, 404, 'only for the pages it is made for');
    assert.equal((await t.get('/api/v1/header?at=database', { headers: bearer(tenant.access(LISTED.sub)) })).status, 404, 'not for a token');
  });

  test("every page links header.css, and the site's own header carries the class it styles", async () => {
    const h = await t.text('/');
    assert.match(h, /<link rel="stylesheet" href="\/assets\/header\.css\?v=[^"]+">/);
    assert.match(h, /<header class="bar edgemods-header">/);
    const css = await t.get('/assets/header.css');
    assert.equal(css.status, 200);
    assert.doesNotMatch(await css.text(), /^\s*\.(bar|logo|menu|account)\b/m, 'every rule scoped to .edgemods-header (or EDGEdb\'s sub-bar)');
  });
});

describe('EDGEdb open to everyone signed in, or off', () => {
  test('signed-in: a player gets a pass, marked not an admin', async () => {
    const tenant = fakeTenant();
    tenant.profiles[PLAYER.sub] = PLAYER;
    const t = await start({ tenant, edgedbAccess: 'signed-in' });
    try {
      const { pass } = await (await t.get('/api/v1/edgedb/pass', { method: 'POST', headers: bearer(tenant.access(PLAYER.sub)) })).json();
      const res = await t.get('/api/v1/edgedb/check', { headers: bearer(pass) });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get('x-edgedb-admin'), '0');
    } finally {
      await t.close();
    }
  });

  test('off: no passes, and the check refuses everyone', async () => {
    const tenant = fakeTenant();
    tenant.profiles[ADMIN.sub] = ADMIN;
    const t = await start({ tenant, admins: ['boss@example.com'], edgedbAccess: 'off' });
    try {
      const res = await t.get('/api/v1/edgedb/pass', { method: 'POST', headers: bearer(tenant.access(ADMIN.sub)) });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error, 'off');
      const { cookie } = await signIn(t, tenant, ADMIN, { method: 'google' });
      assert.equal((await t.get('/api/v1/edgedb/check', { headers: { cookie } })).status, 403);
    } finally {
      await t.close();
    }
  });
});

describe('EDGEdb settings and helpers', () => {
  test('EDGEMODS_EDGEDB_ACCESS: admins by default; a wrong value stops the service', () => {
    assert.equal(edgedbAccess(undefined), 'admins');
    assert.equal(edgedbAccess(' Signed-In '), 'signed-in');
    assert.equal(edgedbAccess('off'), 'off');
    assert.throws(() => edgedbAccess('everyone'), /admins, signed-in or off/);
  });

  test('EDGEdb\'s address follows the site unless set', () => {
    const base = { EDGEMODS_DATA: 'data' };
    assert.equal(loadConfig({ ...base, EDGEMODS_PUBLIC_URL: 'https://edgemods.ai/' }).edgedbUrl, 'https://edgemods.ai/edgedb');
    assert.equal(loadConfig({ ...base, EDGEMODS_EDGEDB_URL: 'https://db.example/' }).edgedbUrl, 'https://db.example');
    assert.equal(loadConfig(base).edgedbAccess, 'admins');
  });

  test('who may use it', () => {
    assert.equal(mayUseEdgedb('admins', true), 'ok');
    assert.equal(mayUseEdgedb('admins', false), 'admins-only');
    assert.equal(mayUseEdgedb('signed-in', false), 'ok');
    assert.equal(mayUseEdgedb('off', true), 'off');
  });

  test('only a well-formed pass is read from the header', () => {
    const pass = `edb_${'a'.repeat(43)}`;
    assert.equal(passOf(`Bearer ${pass}`), pass);
    assert.equal(passOf(`Bearer ${pass}x`), undefined);
    assert.equal(passOf(pass), undefined);
    assert.equal(passOf(undefined), undefined);
  });
});
