// The release check's steps on the mod's files: requirements, the release, the page and images, the downloads.
// release-check.test.mjs covers finding the mod, its repository and its edgemods.json.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserContents, renderReport, runReleaseCheck } from '../dist/index.js';
import { fakeGitHub, fakeRegistry, fakeScanner, goodWorld, makeZip } from './helpers.mjs';

function run(world, extra = {}) {
  return runReleaseCheck({ github: fakeGitHub(world), registry: fakeRegistry(world), mod: 'edgemods-example', version: '1.0.0', scanner: fakeScanner, ...extra });
}

/** Expects the check to fail at `stepId` with a problem containing `words`, and every later step skipped. */
async function expectFail(change, stepId, words, extra) {
  const w = goodWorld();
  change(w);
  const result = await run(w, extra);
  assert.equal(result.ok, false);
  const index = result.steps.findIndex((s) => s.status === 'fail');
  const step = result.steps[index];
  assert.equal(step?.id, stepId, `failed at ${step?.id}: ${JSON.stringify(step?.issues)}`);
  assert.ok(
    step.issues.some((i) => i.level === 'error' && i.message.includes(words)),
    `no problem containing "${words}" in ${JSON.stringify(step.issues, null, 2)}`,
  );
  assert.ok(result.steps.slice(index + 1).every((s) => s.status === 'skip'));
  return result;
}

function setManifest(w, change, refs = ['main', 'v1.0.0']) {
  for (const ref of refs) {
    const m = JSON.parse(w.refs[ref].get('edgemods.json'));
    change(m);
    w.refs[ref].set('edgemods.json', Buffer.from(JSON.stringify(m)));
  }
}

test('a correct release passes every step', async () => {
  const result = await run(goodWorld());
  assert.equal(result.ok, true, JSON.stringify(result.steps.filter((s) => s.issues.length), null, 2));
  assert.deepEqual(result.steps.map((s) => s.status), ['pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass']);
  assert.equal(result.downloads.length, 4);
  assert.match(result.downloads[0].sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(result.downloads[0].contents.kinds, { archive: 1, tweak: 1 });
  assert.equal(result.downloads[0].scan.clean, true);
});

test('advice about edgemods.json is given once, not again under the page and images', async () => {
  const w = goodWorld();
  setManifest(w, (m) => delete m.images.gallery);
  const result = await run(w);
  assert.equal(result.ok, true);
  const gallery = (id) => result.steps.find((s) => s.id === id).issues.filter((i) => i.path === 'images.gallery');
  assert.equal(gallery('metadata').length, 1);
  assert.equal(gallery('files').length, 0);
});

test('requirements on EDGEmods: on the registry, at a release that exists', async () => {
  const ok = await run(goodWorld());
  assert.deepEqual(ok.steps.find((s) => s.id === 'requirements').notes, [
    'The mod needs edgemods-example-core 1.2.0 or newer.',
    '"edgemods-example-body-b-1.0.0.zip" needs edgemods-example-body-kit exactly 2.0.0.',
    '2 link(s) outside EDGEmods, not checked.',
  ]);
  await expectFail((w) => setManifest(w, (m) => { m.requirements[1].mod = 'no-such-mod'; }), 'requirements', 'no mod with that id');
  await expectFail((w) => setManifest(w, (m) => { m.requirements[1].version = '1.1.0'; }), 'requirements', 'has no release 1.1.0');
  await expectFail((w) => setManifest(w, (m) => { m.files[2].requirements[0].version = '2.1.0'; }), 'requirements', '"edgemods-example-body-b-1.0.0.zip" needs');
});

test('the release', async () => {
  await expectFail((w) => { w.release = undefined; }, 'release', 'no published release tagged "v1.0.0"');
  await expectFail((w) => { w.release.draft = true; }, 'release', 'no published release');
  await expectFail((w) => w.release.assets.pop(), 'release', 'not attached');
});

test('the page and images at the release', async () => {
  await expectFail((w) => w.refs['v1.0.0'].delete('README.md'), 'files', 'not in the mod\'s repository');
  await expectFail((w) => {
    const card = w.refs['v1.0.0'].get('images/card.png');
    w.refs['v1.0.0'].delete('images/card.png');
    w.refs['v1.0.0'].set('images/Card.png', card);
  }, 'files', 'spelled "images/Card.png"');
  await expectFail((w) => w.refs['v1.0.0'].set('images/card.png', Buffer.from('not a picture')), 'files', 'not a PNG');
});

test('the downloads: unsafe paths, passwords, empty files and malware fail', async () => {
  const replace = (w, entries) => {
    const bytes = makeZip(entries);
    Object.assign(w.release.assets[0], { bytes, size: bytes.length });
  };
  await expectFail((w) => replace(w, [{ path: '../../Windows/evil.dll', data: 'x' }]), 'downloads', 'climbs out');
  await expectFail((w) => replace(w, [{ path: 'C:/evil.dll', data: 'x' }]), 'downloads', 'absolute path');
  await expectFail((w) => replace(w, [{ path: 'archive/pc/mod/a.archive', data: 'x', encrypted: true }]), 'downloads', 'password');
  await expectFail((w) => replace(w, []), 'downloads', 'is empty');
  await expectFail((w) => replace(w, [{ path: 'bin/x64/plugins/bad.dll', data: 'EICAR' }]), 'downloads', 'Eicar-Test-Signature');
  await expectFail((w) => {
    const bytes = Buffer.from('this is not a zip');
    Object.assign(w.release.assets[0], { bytes, size: bytes.length });
  }, 'downloads', 'not a zip file');
  await expectFail(() => {}, 'downloads', 'scanner is not available', { scanner: undefined });
});

test('a game plugin passes, and the report says it runs code', async () => {
  const w = goodWorld();
  const bytes = makeZip([{ path: 'red4ext/plugins/mymod/mymod.dll', data: 'MZ plugin' }, { path: 'r6/scripts/mymod.reds', data: 'func' }]);
  Object.assign(w.release.assets[0], { bytes, size: bytes.length });
  const result = await run(w);
  assert.equal(result.ok, true);
  assert.deepEqual(result.downloads[0].contents.runsCode, ['red4ext/plugins/mymod/mymod.dll']);
  const report = renderReport(result);
  assert.match(report, /passed the EDGEmods release check/);
  assert.match(report, /game plugins/);
  assert.match(report, /run code with the player's permissions/);
  // Browser Deck installs the script and leaves the plugin for the player to unzip.
  assert.deepEqual(result.downloads[0].contents.browser, { deploys: true, plugins: 1 });
});

test('whether Browser Deck can install each download is recorded, with the reason when it cannot', async () => {
  const ok = await run(goodWorld());
  assert.deepEqual(ok.downloads[0].contents.browser, { deploys: true, plugins: 0 });
  assert.match(ok.steps.find((s) => s.id === 'downloads').notes.join('\n'), /Browser Deck can install it\./);
  const cases = [
    [[{ path: 'mods/MyMod/info.json', data: '{}' }, { path: 'mods/MyMod/archives/a.archive', data: 'x' }], /REDmod/],
    [[{ path: 'Option A/archive/pc/mod/a.archive', data: 'x' }, { path: 'Option B/archive/pc/mod/b.archive', data: 'x' }], /options to choose from \(Option A, Option B\)/],
    [[{ path: 'red4ext/plugins/mymod/mymod.dll', data: 'MZ' }], /no files the browser can write/],
  ];
  for (const [entries, reason] of cases) {
    const w = goodWorld();
    const bytes = makeZip(entries);
    Object.assign(w.release.assets[0], { bytes, size: bytes.length });
    const result = await run(w);
    const browser = result.downloads[0].contents.browser;
    assert.equal(browser.deploys, false);
    assert.match(browser.needs, reason);
    assert.match(result.steps.find((s) => s.id === 'downloads').notes.join('\n'), /needs EDGEdeck, as /);
  }
  // The deck unpacks zips only.
  assert.deepEqual(browserContents('mod-1.0.0.7z', ['archive/pc/mod/a.archive']),
    { deploys: false, needs: 'it is a .7z file, and Browser Deck unpacks zips only', plugins: 0 });
  assert.equal(browserContents('mod-1.0.0.ZIP', ['archive/pc/mod/a.archive']).deploys, true);
});

test('a REDnode mod: its packages are recorded; the type needs one', async () => {
  const w = goodWorld();
  setManifest(w, (m) => { m.type = 'rednode'; });
  const none = await run(w);
  assert.equal(none.ok, false);
  assert.ok(none.steps.some((s) => s.issues.some((i) => i.level === 'error' && /type is REDnode, but no download/.test(i.message))));

  const w2 = goodWorld();
  setManifest(w2, (m) => { m.type = 'rednode'; });
  for (const a of w2.release.assets) {
    const bytes = makeZip([
      { path: 'red4ext/plugins/REDnode/apps/radio/rednode-app.json', data: JSON.stringify({ id: 'radio', name: 'Radio', version: '1.0.0', entry: 'index.html', width: 300, height: 200 }), deflate: true },
      { path: 'red4ext/plugins/REDnode/apps/radio/index.html', data: '<p>radio</p>' },
    ]);
    Object.assign(a, { bytes, size: bytes.length });
  }
  const result = await run(w2);
  assert.equal(result.ok, true, JSON.stringify(result.steps.filter((s) => s.status !== 'passed')));
  assert.equal(result.downloads[0].contents.rednode.only, true);
  assert.equal(result.downloads[0].contents.rednode.packages[0].id, 'radio');
});

test('the report on failure explains what to do and keeps mod text from becoming markup', async () => {
  const w = goodWorld();
  setManifest(w, (m) => { m.name = 'Evil <img src=x> @everyone *bold*'; });
  w.release.assets.pop();
  const result = await run(w);
  const report = renderReport(result);
  assert.match(report, /did not pass the EDGEmods release check/);
  assert.match(report, /\*\*Problem:\*\*/);
  assert.match(report, /⏸️ The mod page and images/);
  assert.doesNotMatch(report, /<img/);
  assert.doesNotMatch(report, /@everyone/);
});
