// EDGEdb's pass (src/core/edgedb.ts): fetched with the EDGEmods token, kept, replaced before it ends.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const { Api, ApiError, EDGEDB_SCOPE, PASS_MARGIN_MS, PassKeeper } = require('../dist/core.js');

const SITE = 'http://localhost:8800';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Api.edgedbPass', () => {
  test('posts with the EDGEmods token and returns the pass', async () => {
    const seen = [];
    const api = new Api(SITE, async (url, init) => {
      seen.push({ url, method: init.method, auth: init.headers.authorization });
      return json(200, { pass: 'edb_x', expiresAt: '2030-01-01T00:00:00.000Z', url: `${SITE}/edgedb` });
    }, async () => 'access-1');
    assert.deepEqual(await api.edgedbPass(), { pass: 'edb_x', expiresAt: '2030-01-01T00:00:00.000Z', url: `${SITE}/edgedb` });
    assert.deepEqual(seen, [{ url: `${SITE}/api/v1/edgedb/pass`, method: 'POST', auth: 'Bearer access-1' }]);
  });

  test('says in words when EDGEdb is for admins only', async () => {
    const api = new Api(SITE, async () => json(403, { error: 'admins-only', message: 'EDGEdb is open to EDGEmods admins only for now.' }), async () => 'access-1');
    await assert.rejects(api.edgedbPass(), (err) => err instanceof ApiError && err.code === 'admins-only' && /admins only/.test(err.message));
  });
});

describe('PassKeeper', () => {
  const pass = (n, ms) => ({ pass: `edb_${n}`, expiresAt: new Date(ms).toISOString(), url: `${SITE}/edgedb` });

  test('keeps a pass while it has more than the margin left, then fetches a new one', async () => {
    let now = 1_000_000;
    let n = 0;
    const keeper = new PassKeeper(async () => pass(++n, now + 15 * 60_000), () => now);
    assert.equal((await keeper.get('me')).pass, 'edb_1');
    now += 9 * 60_000;
    assert.equal((await keeper.get('me')).pass, 'edb_1', 'six minutes left: kept');
    now += 2 * 60_000;
    assert.equal((await keeper.get('me')).pass, 'edb_2', 'four minutes left: replaced');
    assert.equal(PASS_MARGIN_MS, 5 * 60_000);
  });

  test('another account, or a clear, fetches again', async () => {
    let n = 0;
    const keeper = new PassKeeper(async () => pass(++n, Date.now() + 15 * 60_000));
    assert.equal((await keeper.get('me')).pass, 'edb_1');
    assert.equal((await keeper.get('someone-else')).pass, 'edb_2');
    keeper.clear();
    assert.equal((await keeper.get('someone-else')).pass, 'edb_3');
  });

  test('asks once when several ask at the same time', async () => {
    let n = 0;
    let release;
    const gate = new Promise((r) => { release = r; });
    const keeper = new PassKeeper(async () => { n += 1; await gate; return pass(n, Date.now() + 15 * 60_000); });
    const all = Promise.all([keeper.get('me'), keeper.get('me'), keeper.get('me')]);
    release();
    assert.deepEqual((await all).map((p) => p.pass), ['edb_1', 'edb_1', 'edb_1']);
    assert.equal(n, 1);
  });

  test('a pass that arrives after a sign-out is not kept', async () => {
    let n = 0;
    let release;
    const gate = new Promise((r) => { release = r; });
    const keeper = new PassKeeper(async () => { n += 1; if (n === 1) await gate; return pass(n, Date.now() + 15 * 60_000); });
    const first = keeper.get('me');
    keeper.clear();
    release();
    await first;
    assert.equal((await keeper.get('me')).pass, 'edb_2');
  });

  test('a refusal is not kept: the next ask tries again', async () => {
    let n = 0;
    const keeper = new PassKeeper(async () => { n += 1; if (n === 1) throw new Error('no'); return pass(n, Date.now() + 15 * 60_000); });
    await assert.rejects(keeper.get('me'), /no/);
    assert.equal((await keeper.get('me')).pass, 'edb_2');
  });
});

describe('the provider lends EDGEdb a pass, nothing more', () => {
  const source = readFileSync(new URL('../src/extension.ts', import.meta.url), 'utf8');

  test('only the edgedb scope gets a token, and it is the pass', () => {
    assert.equal(EDGEDB_SCOPE, 'edgedb');
    assert.match(source, /scopes\?\.includes\(EDGEDB_SCOPE\) \? \[await this\.edgedbSession\(account\)\] : \[this\.authSession\(account\)\]/);
    assert.match(source, /accessToken: '', account:/, 'every other session carries no token');
    assert.match(source, /accessToken: pass,/);
  });
});
