import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { blocklistApi, isRegisteredMod, registryApi, registryOf, repoFromUrl, sendReleaseCheck } from '../dist/index.js';

const MOD = { id: 'neon-rain', owner: 'kvane', entry: { schemaVersion: 1, repo: 'https://github.com/kvane/neon-rain', repoId: 1, ownerId: 10 } };

test('repository addresses', () => {
  assert.equal(repoFromUrl('https://github.com/octo-modder/example-mod'), 'octo-modder/example-mod');
  assert.equal(repoFromUrl('https://github.com/octo-modder/example-mod.git'), undefined);
  assert.equal(repoFromUrl('https://github.com/octo-modder/example-mod/'), undefined);
  assert.equal(repoFromUrl('http://github.com/a/b'), undefined);
  assert.equal(repoFromUrl('https://gitlab.com/a/b'), undefined);
  assert.equal(repoFromUrl('https://github.com/a/..'), undefined);
});

test('registered mods: well-formed ones only, and an in-memory registry', async () => {
  assert.equal(isRegisteredMod(MOD), true);
  assert.equal(isRegisteredMod({ ...MOD, entry: { ...MOD.entry, repo: 'github.com/x/y' } }), false);
  assert.equal(isRegisteredMod({ ...MOD, entry: { ...MOD.entry, repoId: 0 } }), false);
  assert.equal(isRegisteredMod({ id: 'x' }), false);
  const registry = registryOf([MOD]);
  assert.deepEqual(await registry.find(['neon-rain', 'nope']), [MOD]);
  assert.deepEqual(await registry.find([]), []);
});

test('the registry client asks the website, signed with the secret', async () => {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push({ url: String(url), body: init.body, sig: init.headers['X-EDGEmods-Signature'] });
    return new Response(JSON.stringify({ mods: [MOD] }), { status: 200 });
  };
  const api = registryApi('https://edgemods.ai', 's3cret', fetchFn);
  assert.deepEqual(await api.find(['neon-rain']), [MOD]);
  assert.deepEqual(await api.all(), [MOD]);
  assert.deepEqual(await api.find([]), [], 'nothing to ask');
  assert.equal(seen.length, 2);
  assert.equal(seen[0].url, 'https://edgemods.ai/api/v1/registry/lookup');
  assert.deepEqual(JSON.parse(seen[0].body), { mods: ['neon-rain'] });
  assert.deepEqual(JSON.parse(seen[1].body), { all: true });
  assert.equal(seen[0].sig, `sha256=${createHmac('sha256', 's3cret').update(seen[0].body).digest('hex')}`);
  const odd = async () => new Response(JSON.stringify({ mods: [{ id: 'x' }] }), { status: 200 });
  await assert.rejects(registryApi('https://edgemods.ai', 's', odd).find(['x']), /unexpected registry answer/);
  await assert.rejects(registryApi('https://edgemods.ai', 's', async () => new Response('', { status: 401 })).all(), /401/);
});

test('the blocklist client asks the website, signed with the secret', async () => {
  let seen;
  const fetchFn = async (url, init) => {
    seen = { url: String(url), method: init.method, body: init.body, sig: init.headers['X-EDGEmods-Signature'] };
    return new Response(JSON.stringify({ blocked: true, github: true, repo: false }), { status: 200 });
  };
  const result = await blocklistApi('https://edgemods.ai', 's3cret', fetchFn).check({ ownerId: 1, login: 'a', repoId: 2 });
  assert.deepEqual(result, { blocked: true });
  assert.equal(seen.url, 'https://edgemods.ai/api/v1/blocklist/check');
  assert.equal(seen.method, 'POST');
  assert.deepEqual(JSON.parse(seen.body), { github: 1, repo: 2 });
  assert.equal(seen.sig, `sha256=${createHmac('sha256', 's3cret').update(seen.body).digest('hex')}`);
  const broken = async () => new Response('{}', { status: 200 });
  await assert.rejects(blocklistApi('https://edgemods.ai', 's', broken).check({ ownerId: 1, login: 'a', repoId: 2 }), /unexpected/);
  await assert.rejects(blocklistApi('https://edgemods.ai', 's', async () => new Response('', { status: 503 })).check({ ownerId: 1, login: 'a', repoId: 2 }), /503/);
});

test('a finished result goes to the website, signed; an unfinished one never does', async () => {
  let seen;
  const fetchFn = async (url, init) => {
    seen = { url: String(url), body: init.body, sig: init.headers['X-EDGEmods-Signature'] };
    return new Response(null, { status: 204 });
  };
  const result = { ok: false, steps: [], downloads: [], mod: { id: 'm', name: 'M', version: '1.0.0', owner: 'a', repo: 'a/m', repoId: 2 } };
  await sendReleaseCheck('https://edgemods.ai', 's3cret', result, fetchFn, new Date('2026-11-22T00:00:00Z'));
  assert.equal(seen.url, 'https://edgemods.ai/api/v1/checks');
  assert.deepEqual(JSON.parse(seen.body), { mod: 'm', version: '1.0.0', ok: false, checkedAt: '2026-11-22T00:00:00.000Z', downloads: [], steps: [] });
  assert.equal(seen.sig, `sha256=${createHmac('sha256', 's3cret').update(seen.body).digest('hex')}`);
  seen = undefined;
  await assert.rejects(sendReleaseCheck('https://edgemods.ai', 's', { ...result, incomplete: true }, fetchFn), /only a finished result/);
  assert.equal(seen, undefined);
});
