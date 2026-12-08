import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderReport, runReleaseCheck, sendReleaseCheck } from '../dist/index.js';
import { fakeGitHub, fakeRegistry, fakeScanner, goodWorld, makeZip } from './helpers.mjs';

/** goodWorld(): edgemods-example is on the registry. */
const registered = goodWorld;

function check(w, extra = {}) {
  return runReleaseCheck({ github: fakeGitHub(w), registry: fakeRegistry(w), mod: 'edgemods-example', version: '1.0.0', scanner: fakeScanner, ...extra });
}

function failedAt(result) {
  return result.steps.find((s) => s.status === 'fail');
}

test('a release of a mod on the registry passes every step and names the mod', async () => {
  const result = await check(registered());
  assert.equal(result.ok, true, JSON.stringify(result.steps.filter((s) => s.issues.length), null, 2));
  assert.deepEqual(result.steps.map((s) => s.id), ['registry', 'repository', 'metadata', 'requirements', 'release', 'files', 'downloads']);
  assert.ok(result.steps.every((s) => s.status === 'pass'));
  assert.equal(result.incomplete, undefined);
  assert.deepEqual(result.mod, {
    id: 'edgemods-example', name: 'EDGEmods Example', version: '1.0.0', owner: 'octo-modder',
    repo: 'https://github.com/octo-modder/example-mod', repoId: 5005,
  });
  assert.equal(result.downloads.length, 4);
  assert.equal(result.downloads[0].scan.scanner, 'TestScan');
  assert.match(renderReport(result), /passed the EDGEmods release check/);
});

test('the mod is found through the registry only', async () => {
  const w = goodWorld();
  w.registry = w.registry.filter((m) => m.id !== 'edgemods-example');
  const result = await check(w);
  assert.equal(result.ok, false);
  assert.equal(failedAt(result).id, 'registry');
  assert.match(failedAt(result).issues[0].message, /not on the EDGEmods registry/);
  assert.equal(result.mod, undefined, 'nothing to record for a mod that is not on the registry');
  await assert.rejects(check(registered(), { mod: 'Not An Id' }), /not a mod id/);
  await assert.rejects(check(registered(), { version: 'latest' }), /not a version/);
});

test('an organisation\'s mod: the registered owner is the organisation', async () => {
  const w = goodWorld();
  const org = { login: 'Edgemodders', id: 7007, type: 'Organization' };
  w.repo.owner = org;
  w.registry[0].entry.ownerId = org.id;
  for (const ref of ['main', 'v1.0.0']) {
    const m = JSON.parse(w.refs[ref].get('edgemods.json'));
    m.author.github = 'Edgemodders';
    w.refs[ref].set('edgemods.json', Buffer.from(JSON.stringify(m)));
  }
  const result = await check(w);
  assert.equal(result.ok, true, JSON.stringify(failedAt(result)));
});

test('the repository must still be the one published, owned by the same modder', async () => {
  let w = registered();
  w.repo.id = 6006;
  let result = await check(w);
  assert.equal(failedAt(result).id, 'repository');
  assert.match(failedAt(result).issues[0].message, /not the repository that was published/);
  assert.equal(result.mod.repoId, 5005, 'a failing result still names the registered mod, so it can be recorded');

  w = registered();
  w.repo.owner = { login: 'someone-new', id: 4242, type: 'User' };
  result = await check(w);
  assert.match(failedAt(result).issues.map((i) => i.message).join(' '), /now belongs to someone-new/);

  w = registered();
  w.repo.private = true;
  assert.match(failedAt(await check(w)).issues[0].message, /is private/);

  result = await check(registered(), { blocklist: { check: async () => ({ blocked: true }) } });
  assert.match(failedAt(result).issues[0].message, /cannot publish on EDGEmods/);
});

test('edgemods.json at the tag must be this mod at this version', async () => {
  let result = await check(registered(), { version: '1.1.0' });
  assert.equal(failedAt(result).id, 'metadata');
  assert.match(failedAt(result).issues[0].message, /no edgemods\.json at the tag v1\.1\.0/);
  assert.equal(result.mod.version, '1.1.0');

  const w = registered();
  w.refs['v1.1.0'] = new Map(w.refs['v1.0.0']);
  result = await check(w, { version: '1.1.0' });
  assert.match(failedAt(result).issues[0].message, /says the version is 1\.0\.0, not 1\.1\.0/);
});

test('the release and its downloads: the same rules as the merge checks', async () => {
  let w = registered();
  w.release = undefined;
  assert.equal(failedAt(await check(w)).id, 'release');

  w = registered();
  const bad = makeZip([{ path: 'archive/pc/mod/x.archive', data: 'EICAR' }]);
  Object.assign(w.release.assets[0], { bytes: bad, size: bad.length });
  const result = await check(w);
  assert.equal(failedAt(result).id, 'downloads');
  assert.match(failedAt(result).issues[0].message, /TestScan found Eicar-Test-Signature/);
  assert.equal(result.incomplete, undefined, 'a finding is a result about the mod');
  assert.match(renderReport(result), /keeps showing the release before it/);
});

test('a check that could not finish is incomplete, and never sent', async () => {
  let result = await check(registered(), { scanner: undefined });
  assert.equal(result.incomplete, true);
  assert.match(renderReport(result), /could not finish/);
  await assert.rejects(sendReleaseCheck('http://localhost:1', 's', result, async () => { throw new Error('sent'); }), /only a finished result/);

  const w = registered();
  const github = fakeGitHub(w);
  github.repo = async () => { throw new Error('GitHub answered 502'); };
  result = await runReleaseCheck({ github, registry: fakeRegistry(w), mod: 'edgemods-example', version: '1.0.0', scanner: fakeScanner });
  assert.equal(result.incomplete, true);
  assert.match(failedAt(result).issues[0].message, /could not finish: GitHub answered 502/);

  const failing = { ...fakeScanner, scan: async () => { const { ScannerUnavailable } = await import('../dist/index.js'); throw new ScannerUnavailable('ClamAV is not installed.'); } };
  result = await check(registered(), { scanner: failing });
  assert.equal(result.incomplete, true);
});

test('without a scan, for a PC: the downloads are listed and hashed, and say so', async () => {
  const result = await check(registered(), { scanner: undefined, noScan: true });
  assert.equal(result.ok, true);
  assert.equal(result.downloads[0].scan, undefined);
  assert.match(result.downloads[0].sha256, /^[0-9a-f]{64}$/);
  assert.ok(result.steps.at(-1).notes.some((n) => /Not scanned for malware/.test(n)));
  assert.match(renderReport(result), /not scanned/);
});

test('sendReleaseCheck records passing and failing results, signed', async () => {
  const sent = [];
  const fetchFn = async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(init.body), sig: init.headers['X-EDGEmods-Signature'] });
    return new Response(null, { status: 204 });
  };
  const pass = await check(registered());
  await sendReleaseCheck('http://localhost:8800', 'secret', pass, fetchFn, new Date('2026-12-04T10:00:00Z'));
  const w = registered();
  w.repo.private = true;
  const fail = await check(w);
  await sendReleaseCheck('http://localhost:8800', 'secret', fail, fetchFn);
  assert.equal(sent[0].url, 'http://localhost:8800/api/v1/checks');
  assert.deepEqual([sent[0].body.mod, sent[0].body.version, sent[0].body.ok, sent[0].body.checkedAt], ['edgemods-example', '1.0.0', true, '2026-12-04T10:00:00.000Z']);
  assert.equal(sent[1].body.ok, false);
  assert.match(sent[0].sig, /^sha256=[0-9a-f]{64}$/);
});
