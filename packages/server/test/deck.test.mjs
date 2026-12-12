// Browser Deck: where files go (packages/checks/src/place.ts), the deploy and its undo (deck/deploy.mjs) on a folder in memory,
// and the site's side: the /deck page, Add to Browser Deck, a download the page fetches itself, and the deck saved with
// the account (BD3: the API and which copy wins, deck/sync.mjs).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { browserCannotWrite, browserContents, needsEdgedeck, place } from '@edgemodders/edgemods-checks/dist/place.js';
import { BACKUPS, deploy, MANIFEST, readManifest, resolve, undo } from '../deck/deploy.mjs';
import { reconcile, snapshot } from '../deck/sync.mjs';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const to = (paths, name = 'Street Cred', read) => Object.fromEntries(place(paths, name, read).placements.map((p) => [p.from, p.to]));

describe('where files go', () => {
  test('paths laid out as the game folder stay as they are', () => {
    assert.deepEqual(to(['archive/pc/mod/a.archive', 'r6/scripts/Street Cred/a.reds', 'r6/tweaks/sc/a.yaml', 'red4ext/plugins/sc/sc.dll', 'Wrapper/archive/pc/mod/b.archive.xl']), {
      'archive/pc/mod/a.archive': 'archive/pc/mod/a.archive',
      'r6/scripts/Street Cred/a.reds': 'r6/scripts/Street Cred/a.reds',
      'r6/tweaks/sc/a.yaml': 'r6/tweaks/sc/a.yaml',
      'red4ext/plugins/sc/sc.dll': 'red4ext/plugins/sc/sc.dll',
      'Wrapper/archive/pc/mod/b.archive.xl': 'archive/pc/mod/b.archive.xl',
    });
  });

  test('loose files go by their kind, in a folder named for the mod or the folder they came in', () => {
    assert.deepEqual(to(['a.archive', 'b.archive.xl', 'c.reds', 'Extra/d.reds', 'e.yaml', 'f.asi', 'g.dll']), {
      'a.archive': 'archive/pc/mod/a.archive',
      'b.archive.xl': 'archive/pc/mod/b.archive.xl',
      'c.reds': 'r6/scripts/Street Cred/c.reds',
      'Extra/d.reds': 'r6/scripts/Extra/d.reds',
      'e.yaml': 'r6/tweaks/Street Cred/e.yaml',
      'f.asi': 'bin/x64/plugins/f.asi',
      'g.dll': 'red4ext/plugins/Street Cred/g.dll',
    });
  });

  test('a CET mod and a REDnode package keep their whole folder', () => {
    assert.deepEqual(to(['MyCet/init.lua', 'MyCet/data/x.json']), {
      'MyCet/init.lua': 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/init.lua',
      'MyCet/data/x.json': 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/data/x.json',
    });
    const read = (p) => (p.endsWith('rednode-app.json') ? JSON.stringify({ id: 'test-hud' }) : undefined);
    assert.deepEqual(to(['pkg/rednode-app.json', 'pkg/index.html'], 'HUD', read), {
      'pkg/rednode-app.json': 'red4ext/plugins/REDnode/apps/test-hud/rednode-app.json',
      'pkg/index.html': 'red4ext/plugins/REDnode/apps/test-hud/index.html',
    });
  });

  test('readmes are left out; unknown files are listed', () => {
    const r = place(['readme.txt', 'shot.png', 'thing.bin', 'a.archive'], 'X');
    assert.deepEqual(r.ignored, ['readme.txt', 'shot.png']);
    assert.deepEqual(r.unplaced, ['thing.bin']);
  });

  test('folders of alternatives are a choice, which Browser Deck leaves to EDGEdeck', () => {
    const r = place(['Option A/a.archive', 'Option B/a.archive'], 'X');
    assert.deepEqual(r.options, ['Option A', 'Option B']);
    assert.match(needsEdgedeck(r), /options to choose from/);
  });

  test('REDmod mods and mods of .dll files only need EDGEdeck; .dll files are the browser\'s limit', () => {
    assert.match(needsEdgedeck(place(['mods/MyMod/info.json', 'mods/MyMod/archives/a.archive'], 'X')), /REDmod/);
    assert.match(needsEdgedeck(place(['red4ext/plugins/x/x.dll'], 'X')), /no files the browser can write/);
    assert.equal(needsEdgedeck(place(['a.archive', 'red4ext/plugins/x/x.dll'], 'X')), undefined);
    assert.equal(browserCannotWrite('red4ext/plugins/x/X.DLL'), true);
    assert.equal(browserCannotWrite('bin/x64/plugins/f.asi'), false);
  });

  test('a REDmod package outside mods/ is found whatever its folders\' capitals, and by an empty folder', () => {
    assert.deepEqual(to(['MyMod/info.json', 'MyMod/Archives/a.archive']), {
      'MyMod/info.json': 'mods/MyMod/info.json',
      'MyMod/Archives/a.archive': 'mods/MyMod/Archives/a.archive',
    });
    assert.deepEqual(to(['Snd/info.json', 'Snd/customsounds/x.wav']), {
      'Snd/info.json': 'mods/Snd/info.json',
      'Snd/customsounds/x.wav': 'mods/Snd/customsounds/x.wav',
    });
    const r = place(['Empty/info.json', 'Empty/scripts/'], 'X');
    assert.deepEqual(r.kinds, ['redmod']);
    assert.match(needsEdgedeck(r), /REDmod/);
  });

  test('r6 folders: the known ones, any other where its path says, never the game\'s cache and logs', () => {
    const r = place(['r6/storages/sc/data.json', 'Wrap/r6/foo/bar.json', 'r6/cache/x.bin', 'r6/logs/y.log'], 'X');
    assert.deepEqual(Object.fromEntries(r.placements.map((p) => [p.from, [p.to, p.kind]])), {
      'r6/storages/sc/data.json': ['r6/storages/sc/data.json', 'config'],
      'Wrap/r6/foo/bar.json': ['r6/foo/bar.json', 'other'],
    });
    assert.deepEqual(r.unplaced, ['r6/cache/x.bin', 'r6/logs/y.log']);
  });

  test('engine, bin/x64 and framework files', () => {
    const r = place(['engine/config/platform/pc/x.ini', 'engine/tools/scc.exe', 'bin/x64/version.dll', 'bin/x64/foo.exe',
      'bin/x64/plugins/cyber_engine_tweaks.asi', 'red4ext/plugins/ArchiveXL/ArchiveXL.dll', 'red4ext/plugins/REDnode/apps/hud/index.html'], 'X');
    assert.deepEqual(Object.fromEntries(r.placements.map((p) => [p.from, p.kind])), {
      'engine/config/platform/pc/x.ini': 'config',
      'engine/tools/scc.exe': 'framework',
      'bin/x64/version.dll': 'framework',
      'bin/x64/foo.exe': 'other',
      'bin/x64/plugins/cyber_engine_tweaks.asi': 'asi',
      'red4ext/plugins/ArchiveXL/ArchiveXL.dll': 'framework',
      'red4ext/plugins/REDnode/apps/hud/index.html': 'rednode',
    });
    assert.ok(r.placements.every((p) => p.to === p.from));
  });

  test('loose framework files, .tweak files, and quest yaml left unplaced', () => {
    const r = place(['red4ext.dll', 'redscript.toml', 'cyber_engine_tweaks.asi', 'x.tweak', 'q.quest.yaml', 'h.happening.yml'], 'Street Cred');
    assert.deepEqual(Object.fromEntries(r.placements.map((p) => [p.from, p.to])), {
      'red4ext.dll': 'bin/x64/red4ext.dll',
      'redscript.toml': 'bin/x64/redscript.toml',
      'cyber_engine_tweaks.asi': 'bin/x64/plugins/cyber_engine_tweaks.asi',
      'x.tweak': 'r6/tweaks/Street Cred/x.tweak',
    });
    assert.deepEqual(r.unplaced, ['q.quest.yaml', 'h.happening.yml']);
  });

  test('capitals and backslashes in a zip\'s paths', () => {
    assert.deepEqual(to(['ARCHIVE/PC/MOD/A.archive', 'Bin/X64/Plugins/Cyber_Engine_Tweaks/Mods/m/init.lua', 'Wrapper\\archive\\pc\\mod\\b.archive']), {
      'ARCHIVE/PC/MOD/A.archive': 'ARCHIVE/PC/MOD/A.archive',
      'Bin/X64/Plugins/Cyber_Engine_Tweaks/Mods/m/init.lua': 'Bin/X64/Plugins/Cyber_Engine_Tweaks/Mods/m/init.lua',
      'Wrapper/archive/pc/mod/b.archive': 'archive/pc/mod/b.archive',
    });
  });
});

/** A folder in memory, as the deploy sees the game folder. */
function memoryFolder(files = {}) {
  const map = new Map(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? new TextEncoder().encode(v) : v]));
  return {
    map,
    async read(p) { return map.get(p); },
    async write(p, bytes) { map.set(p, bytes); },
    async remove(p) { map.delete(p); },
    async exists(p) { return map.has(p); },
    text(p) { return map.has(p) ? new TextDecoder().decode(map.get(p)) : undefined; },
  };
}
const bytes = (s) => new TextEncoder().encode(s);
const mod = (id, files) => ({ id, name: id, version: '1.0.0', files: Object.entries(files).map(([t, s]) => ({ to: t, bytes: bytes(s) })) });

describe('deploy and undo', () => {
  test('writes the files, keeps what was there as a backup, and puts it back on undo', async () => {
    const folder = memoryFolder({ 'archive/pc/mod/a.archive': 'the player\'s own', 'bin/x64/Cyberpunk2077.exe': 'game' });
    const mods = [mod('a', { 'archive/pc/mod/a.archive': 'A1', 'r6/scripts/a/a.reds': 'A2' })];
    const r = await deploy(folder, resolve(mods).files, { mods });
    assert.equal(r.written, 2);
    assert.equal(folder.text('archive/pc/mod/a.archive'), 'A1');
    assert.equal(folder.text(`${BACKUPS}/archive/pc/mod/a.archive`), 'the player\'s own');
    const m = await readManifest(folder);
    assert.equal(m.manager, 'Browser Deck');
    assert.deepEqual(m.files.map((f) => f.path), ['archive/pc/mod/a.archive', 'r6/scripts/a/a.reds']);
    assert.deepEqual(m.mods, [{ id: 'a', version: '1.0.0', name: 'a' }]);

    const again = await deploy(folder, resolve(mods).files, { mods });
    assert.deepEqual([again.written, again.removed, again.same], [0, 0, 2], 'nothing to do the second time');

    await undo(folder);
    assert.equal(folder.text('archive/pc/mod/a.archive'), 'the player\'s own');
    assert.equal(folder.text('r6/scripts/a/a.reds'), undefined);
    assert.equal(folder.text(MANIFEST), undefined);
    assert.equal(folder.text(`${BACKUPS}/archive/pc/mod/a.archive`), undefined);
    assert.equal(folder.text('bin/x64/Cyberpunk2077.exe'), 'game', 'never touches what it did not write');
  });

  test('a mod turned off comes out; a file changed since is left in place', async () => {
    const folder = memoryFolder();
    const a = mod('a', { 'r6/scripts/a/a.reds': 'A' });
    const b = mod('b', { 'r6/scripts/b/b.reds': 'B', 'r6/scripts/b/c.reds': 'C' });
    await deploy(folder, resolve([a, b]).files, { mods: [a, b] });
    folder.map.set('r6/scripts/b/c.reds', bytes('edited by the player'));
    const r = await deploy(folder, resolve([a]).files, { mods: [a] });
    assert.equal(r.removed, 2);
    assert.equal(folder.text('r6/scripts/b/b.reds'), undefined);
    assert.equal(folder.text('r6/scripts/b/c.reds'), 'edited by the player');
    assert.match(r.problems[0], /changed since it was deployed/);
    assert.deepEqual((await readManifest(folder)).mods.map((m) => m.id), ['a']);
  });

  test('the higher mod wins a file both ship', () => {
    const { files, conflicts } = resolve([mod('top', { 'archive/pc/mod/x.archive': 'T' }), mod('low', { 'Archive/PC/mod/x.archive': 'L', 'archive/pc/mod/y.archive': 'Y' })]);
    assert.deepEqual(files.map((f) => [f.path, f.mod]), [['archive/pc/mod/x.archive', 'top'], ['archive/pc/mod/y.archive', 'low']]);
    assert.deepEqual(conflicts, [{ path: 'Archive/PC/mod/x.archive', winner: 'top', loser: 'low' }]);
  });

  test('a write that fails stops the deploy, and the manifest says what got in', async () => {
    const folder = memoryFolder();
    const write = folder.write;
    folder.write = async (p, b) => {
      if (p.endsWith('b.reds')) throw new Error('the game is running');
      return write(p, b);
    };
    const m = mod('a', { 'r6/scripts/a/a.reds': 'A', 'r6/scripts/a/b.reds': 'B' });
    await assert.rejects(deploy(folder, resolve([m]).files, { mods: [m] }), /Could not write r6\/scripts\/a\/b\.reds: the game is running/);
    assert.deepEqual((await readManifest(folder)).files.map((f) => f.path), ['r6/scripts/a/a.reds']);
  });

  test('a manifest that is not Browser Deck\'s is refused', async () => {
    await assert.rejects(readManifest(memoryFolder({ [MANIFEST]: '{"files":[]}' })), /not Browser Deck's/);
  });
});

describe('Browser Deck on the site', () => {
  let t;
  let tenant;
  let served = { url: 'https://release-assets.githubusercontent.com/x', body: 'zip bytes' };
  const asked = [];
  before(async () => {
    tenant = fakeTenant();
    t = await start({
      tenant,
      githubFetch: async (url, init) => {
        asked.push({ url, redirect: init?.redirect });
        return { ok: true, status: 200, url: served.url, headers: new Headers({ 'content-length': String(served.body.length) }), body: new Response(served.body).body };
      },
    });
  });
  after(() => t.close());

  test('/deck is a page of the site, in the main menu, with its script', async () => {
    const page = await t.text('/deck');
    assert.match(page, /<title>Browser Deck · EDGEmods<\/title>/);
    assert.match(page, /<a href="\/deck" aria-current="page">Browser Deck<\/a>/);
    assert.match(page, /<script src="\/assets\/deck\.js\?v=[0-9a-f]+" defer><\/script>/);
    assert.match(page, /<h1>Browser <span>Deck<\/span><\/h1>/);
    assert.match(page, /id="deck-folder"/);
    assert.doesNotMatch(page, /<script>/, 'no inline script');
    assert.equal((await t.get('/assets/deck.js')).status, 200);
  });

  test('a mod page offers Add to Browser Deck to people signed in', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|70', name: 'P', email: 'p70@example.com', email_verified: true }, { method: 'google', username: 'player70' });
    const page = await (await t.get('/mods/street-cred', { headers: { cookie } })).text();
    assert.match(page, /<a class="btn" href="\/deck\?add=street-cred"[^>]*>.*Add to Browser Deck<\/a>/s);
  });

  test('before a download, the site says whether Browser Deck can install a mod (BD3)', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|72', name: 'P', email: 'p72@example.com', email_verified: true }, { method: 'google', username: 'player72' });
    const pageOf = async (id) => (await t.get(`/mods/${id}`, { headers: { cookie } })).text();
    assert.match(await pageOf('pinned-hud'), /<p class="gate deck-verdict ok">Browser Deck can install this\.<\/p>/);
    assert.match(await pageOf('core-lib'), /Browser Deck can install this\. Its game plugin \(a \.dll file\) comes as a zip/);
    assert.match(await pageOf('street-cred'), /<p class="gate deck-verdict no">Browser Deck cannot install this one: it has options to choose from \(Option A, Option B\)\. Use EDGEdeck\./);

    // The cards: true, false, or null when the shown release's check is older than the question.
    const cards = (await t.json('/api/v1/mods')).cards;
    const card = (id) => cards.find((c) => c.id === id).browser;
    assert.deepEqual(['core-lib', 'pinned-hud', 'street-cred'].map(card), [true, true, false]);
    // A mod's details, for visitors too (the MCP tools read them).
    assert.deepEqual((await t.json('/api/v1/mods/street-cred')).browser, { deploys: false, needs: 'it has options to choose from (Option A, Option B)', plugins: 0 });
    assert.deepEqual((await t.json('/api/v1/mods/core-lib')).browser, { deploys: true, plugins: 1 });

    // The plan: each file and each mod, so the deck knows when a mod is added.
    const plan = await t.json('/api/v1/mods/street-cred/install-plan');
    assert.deepEqual(plan.mods.map((m) => [m.id, m.browser]), [
      ['core-lib', { deploys: true, plugins: 1 }],
      ['street-cred', { deploys: false, needs: 'it has options to choose from (Option A, Option B)', plugins: 0 }],
    ]);
    assert.deepEqual(plan.mods[0].files[0].browser, { deploys: true, plugins: 1 });
    const old = await t.json('/api/v1/mods/core-lib/install-plan?version=1.0.0');
    assert.equal(old.mods[0].browser, undefined, 'a check older than the question says nothing');
    assert.equal(old.mods[0].files[0].browser, undefined);
  });

  test('a download the page fetches itself comes from this site; a click still goes to GitHub', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|71', name: 'P', email: 'p71@example.com', email_verified: true }, { method: 'google', username: 'player71' });
    const path = '/download/street-cred/1.0.0/street-cred-1.0.0.zip';
    const fetched = await t.get(path, { headers: { cookie, 'x-browser-deck': '1' } });
    assert.equal(fetched.status, 200);
    assert.equal(await fetched.text(), 'zip bytes');
    assert.deepEqual(asked.at(-1), { url: 'https://github.com/bob/street-cred/releases/download/v1.0.0/street-cred-1.0.0.zip', redirect: 'follow' });
    const clicked = await t.get(path, { headers: { cookie } });
    assert.equal(clicked.status, 302);

    served = { url: 'https://evil.test/x', body: 'no' };
    const refused = await t.get(path, { headers: { cookie, 'x-browser-deck': '1' } });
    assert.equal(refused.status, 502);
  });
});

describe('the deck saved with the account (BD3)', () => {
  const entry = (id, on = false, version = '1.0.0') => ({ id, version, on, name: id, requires: [], links: [], size: 1 });
  const server = (revision, ...mods) => ({ revision, mods: mods.map(({ id, version, on }) => ({ id, version, on })) });
  const me = 'google-oauth2|1';

  test('a deck built before signing in goes to an account with none, or joins its deck at the bottom', () => {
    assert.deepEqual(reconcile({ mods: [] }, server(0), me), { action: 'same' });
    assert.deepEqual(reconcile({ mods: [entry('a', true)] }, server(0), me), { action: 'push', mods: [{ id: 'a', version: '1.0.0', on: true }], base: 0 });
    const r = reconcile({ mods: [entry('a'), entry('b', true)] }, server(4, entry('c', true), entry('a', true)), me);
    assert.deepEqual(r, { action: 'merge', base: 4, added: 1, mods: [{ id: 'c', version: '1.0.0', on: true }, { id: 'a', version: '1.0.0', on: true }, { id: 'b', version: '1.0.0', on: true }] });
    assert.deepEqual(reconcile({ mods: [entry('a')] }, server(4, entry('a', true)), me), { action: 'adopt', mods: [{ id: 'a', version: '1.0.0', on: true }], lost: false });
  });

  test('the same account: unchanged stays, changed here is saved, saved elsewhere first wins', () => {
    const mods = [entry('a', true)];
    const synced = { mods, account: me, revision: 3, synced: snapshot(mods) };
    assert.deepEqual(reconcile(synced, server(3, ...mods), me), { action: 'same' });
    const changed = { ...synced, mods: [entry('a', false)] };
    assert.deepEqual(reconcile(changed, server(3, ...mods), me), { action: 'push', mods: [{ id: 'a', version: '1.0.0', on: false }], base: 3 });
    assert.deepEqual(reconcile(changed, server(5, entry('z')), me), { action: 'adopt', mods: [{ id: 'z', version: '1.0.0', on: false }], lost: true });
    assert.deepEqual(reconcile(synced, server(5, entry('z')), me), { action: 'adopt', mods: [{ id: 'z', version: '1.0.0', on: false }], lost: false });
  });

  test('a deck last saved with another account never goes to this one', () => {
    const mods = [entry('secret', true)];
    const theirs = { mods, account: 'google-oauth2|2', revision: 1, synced: snapshot(mods) };
    assert.deepEqual(reconcile(theirs, server(0), me), { action: 'adopt', mods: [], lost: false });
    assert.deepEqual(reconcile(theirs, server(2, entry('a'))), { action: 'adopt', mods: [{ id: 'a', version: '1.0.0', on: false }], lost: false });
  });

  let t;
  let tenant;
  before(async () => {
    tenant = fakeTenant();
    t = await start({ tenant });
  });
  after(() => t.close());
  const put = (cookie, body, origin = ORIGIN) => t.get('/api/v1/me/deck', {
    method: 'PUT', headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
  });
  const read = async (cookie) => (await t.get('/api/v1/me/deck', { headers: { cookie } })).json();
  const MODS = [{ id: 'street-cred', version: '1.0.0', on: true }, { id: 'core-lib', version: '1.2.0', on: false }];

  test('saved and read with the sign-in, from EDGEmods\' own pages only', async () => {
    assert.equal((await t.get('/api/v1/me/deck')).status, 401);
    assert.equal((await put(undefined, { mods: [], revision: 0 })).status, 401);
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|80', name: 'P', email: 'p80@example.com', email_verified: true }, { method: 'google', username: 'player80' });
    assert.deepEqual(await read(cookie), { mods: [], revision: 0, savedAt: null });
    assert.equal((await put(cookie, { mods: MODS, revision: 0 }, 'https://evil.test')).status, 403);

    let res = await put(cookie, { mods: MODS, revision: 0 });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).revision, 1);
    const saved = await read(cookie);
    assert.deepEqual(saved.mods, MODS);
    assert.equal(saved.revision, 1);
    assert.match(saved.savedAt, /^\d{4}-\d\d-\d\dT/);

    res = await put(cookie, { mods: [MODS[1]], revision: 1 });
    assert.deepEqual({ status: res.status, revision: (await res.json()).revision }, { status: 200, revision: 2 });

    // Another browser still at revision 1 is refused and given the deck as saved now.
    res = await put(cookie, { mods: MODS, revision: 1 });
    assert.equal(res.status, 409);
    const changed = await res.json();
    assert.equal(changed.error, 'changed');
    assert.deepEqual({ mods: changed.mods, revision: changed.revision }, { mods: [MODS[1]], revision: 2 });
    res = await put(cookie, { mods: MODS, revision: 0 });
    assert.equal(res.status, 409, 'a first save when one exists');

    // Each person has their own deck.
    const other = await signIn(t, tenant, { sub: 'google-oauth2|81', name: 'Q', email: 'p81@example.com', email_verified: true }, { method: 'google', username: 'player81' });
    assert.equal((await read(other.cookie)).revision, 0);
  });

  test('only mod ids, versions and on or off are kept, and a bad deck is refused', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|82', name: 'P', email: 'p82@example.com', email_verified: true }, { method: 'google', username: 'player82' });
    const bad = async (body, words) => {
      const res = await put(cookie, body);
      assert.equal(res.status, 400);
      assert.match((await res.json()).message, words);
    };
    await bad({ mods: 'x', revision: 0 }, /mods must be a list/);
    await bad({ mods: [{ id: 'Not An Id', version: '1.0.0', on: true }], revision: 0 }, /mods\[0\]\.id/);
    await bad({ mods: [{ id: 'street-cred', version: 'latest', on: true }], revision: 0 }, /mods\[0\]\.version/);
    await bad({ mods: [{ id: 'street-cred', version: '1.0.0', on: 'yes' }], revision: 0 }, /true or false/);
    await bad({ mods: [MODS[0], MODS[0]], revision: 0 }, /twice/);
    await bad({ mods: MODS }, /revision/);
    await bad({ mods: Array.from({ length: 501 }, (_, i) => ({ id: `mod-${i}`, version: '1.0.0', on: false })), revision: 0 }, /at most 500/);

    const res = await put(cookie, { mods: [{ ...MODS[0], name: '<b>mine</b>', size: 9 }], revision: 0 });
    assert.equal(res.status, 200);
    assert.deepEqual((await read(cookie)).mods, [MODS[0]], 'names and the rest come from EDGEmods, not the browser');
  });

  test('a deleted account\'s deck goes with it', async () => {
    const who = { sub: 'google-oauth2|83', name: 'P', email: 'p83@example.com', email_verified: true };
    const { cookie } = await signIn(t, tenant, who, { method: 'google', username: 'player83' });
    assert.equal((await put(cookie, { mods: MODS, revision: 0 })).status, 200);
    t.site.deleteUser(who.sub);
    assert.equal(t.site.db.prepare('SELECT COUNT(*) AS n FROM decks WHERE user_id = ?').get(who.sub).n, 0);
  });

  test('the page has the panel that says where the deck is kept', async () => {
    assert.match(await t.text('/deck'), /<section class="panel" id="deck-saved" aria-label="Where your deck is kept"><\/section>/);
  });
});
