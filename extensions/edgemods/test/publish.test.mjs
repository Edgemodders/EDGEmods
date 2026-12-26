// Publishing from VS Code (src/core/publish.ts): the folder's GitHub remote, source/raw, the archives in a folder, and
// the client's calls to /api/v1/publish.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const { Api, findArchives, githubRepoOf, ignoresRaw, PublishClient, publishRemote, publishUri, requestPublish } = require('../dist/core.js');

describe('mods_publish', () => {
  test('asks the editor by its own link, with the folder in the query', () => {
    assert.equal(publishUri('vscode'), 'vscode://edgemodders.edgemods/publish');
    assert.equal(publishUri('cursor', 'C:\\Mods\\Neon Signs'), 'cursor://edgemodders.edgemods/publish?folder=C%3A%5CMods%5CNeon%20Signs');
    assert.throws(() => publishUri('javascript'));
  });

  test('sends the link and says that only the modder publishes', async () => {
    const opened = [];
    const r = await requestPublish('vscode', '/home/rae/neon-signs', async (u) => void opened.push(u));
    assert.deepEqual(opened, ['vscode://edgemodders.edgemods/publish?folder=%2Fhome%2Frae%2Fneon-signs']);
    assert.equal(r.sent, true);
    assert.match(r.text, /Nothing is published until the modder presses Publish/);
    assert.match(r.text, /cannot press Publish for them/);
  });
});

describe('the folder on GitHub', () => {
  test('a remote on GitHub, in each form git writes it', () => {
    assert.equal(githubRepoOf('https://github.com/nomad-rae/neon-signs.git'), 'nomad-rae/neon-signs');
    assert.equal(githubRepoOf('https://github.com/nomad-rae/neon-signs'), 'nomad-rae/neon-signs');
    assert.equal(githubRepoOf('https://rae@github.com/nomad-rae/neon-signs.git'), 'nomad-rae/neon-signs');
    assert.equal(githubRepoOf('git@github.com:nomad-rae/neon.signs.git'), 'nomad-rae/neon.signs');
    assert.equal(githubRepoOf('ssh://git@github.com/nomad-rae/neon-signs.git'), 'nomad-rae/neon-signs');
    assert.equal(githubRepoOf('https://github.com/nomad-rae/neon-signs/'), 'nomad-rae/neon-signs');
  });

  test('anything else is not a GitHub repository', () => {
    for (const url of ['https://gitlab.com/a/b.git', 'https://github.com.evil.example/a/b', 'https://github.com/a', 'https://github.com/a/b/c', 'C:\\repos\\mod', '', undefined, 'https://github.com/a/..']) {
      assert.equal(githubRepoOf(url), undefined, String(url));
    }
  });

  test('origin first, else the first remote on GitHub', () => {
    assert.equal(publishRemote([{ name: 'fork', fetchUrl: 'https://github.com/a/fork' }, { name: 'origin', fetchUrl: 'https://github.com/a/main' }]), 'a/main');
    assert.equal(publishRemote([{ name: 'origin', fetchUrl: 'https://gitlab.com/a/b' }, { name: 'gh', pushUrl: 'git@github.com:a/b.git' }]), 'a/b');
    assert.equal(publishRemote([]), undefined);
  });

  test('source/raw is left out when .gitignore says so in any usual way', () => {
    for (const line of ['source/raw', 'source/raw/', '/source/raw/', 'source/raw/**', '  source/raw/  ']) assert.equal(ignoresRaw(`node_modules\n${line}\n`), true, line);
    assert.equal(ignoresRaw('source/rawish\n# source/raw\n'), false);
    assert.equal(ignoresRaw(''), false);
  });
});

describe('the archives in a mod\'s folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edgemods-archives-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('zips and 7z two folders deep, newest first; hidden folders and node_modules left out', async () => {
    mkdirSync(join(dir, 'packed', 'out'), { recursive: true });
    mkdirSync(join(dir, 'a', 'b', 'c'), { recursive: true });
    mkdirSync(join(dir, '.git'), { recursive: true });
    mkdirSync(join(dir, 'node_modules'), { recursive: true });
    writeFileSync(join(dir, 'old.zip'), 'PK');
    utimesSync(join(dir, 'old.zip'), new Date(2026, 0, 1), new Date(2026, 0, 1));
    writeFileSync(join(dir, 'packed', 'out', 'mod-1.0.0.7z'), '7z');
    writeFileSync(join(dir, 'a', 'b', 'c', 'too-deep.zip'), 'PK');
    writeFileSync(join(dir, '.git', 'hidden.zip'), 'PK');
    writeFileSync(join(dir, 'node_modules', 'dep.zip'), 'PK');
    writeFileSync(join(dir, 'notes.txt'), 'no');
    const found = await findArchives(dir);
    assert.deepEqual(found.map((f) => f.name), ['mod-1.0.0.7z', 'old.zip']);
    assert.equal(found[0].size, 2);
  });
});

describe('the client', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edgemods-publish-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  function stub() {
    const calls = [];
    const fetchFn = async (url, init) => {
      const body = init.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, v instanceof Blob ? { name: v.name, size: v.size } : v])) : init.body ? JSON.parse(init.body) : undefined;
      calls.push({ path: new URL(url).pathname, method: init.method, auth: init.headers.authorization, type: init.headers['content-type'], body });
      return new Response(JSON.stringify({ id: 'd1', ok: true, url: '/publish/d1/images/x.png' }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    return { calls, client: new PublishClient(new Api('http://localhost:8800', fetchFn, async () => 'access-1')) };
  }

  test('JSON steps go with the token, under /api/v1/publish', async () => {
    const { calls, client } = stub();
    await client.status();
    await client.start('nomad-rae/neon-signs');
    await client.save('d1', 'details', { name: 'Neon Signs' });
    await client.copy('d1', 42);
    await client.publish('d1');
    assert.deepEqual(calls.map((c) => [c.method, c.path]), [
      ['GET', '/api/v1/publish'], ['POST', '/api/v1/publish/start'], ['POST', '/api/v1/publish/d1/details'], ['POST', '/api/v1/publish/d1/copy'], ['POST', '/api/v1/publish/d1/publish'],
    ]);
    assert.ok(calls.every((c) => c.auth === 'Bearer access-1'));
    assert.deepEqual(calls[1].body, { fullName: 'nomad-rae/neon-signs' });
    assert.deepEqual(calls[3].body, { asset: '42' });
    assert.equal(calls[2].type, 'application/json');
  });

  test('files go as multipart with their own name, without a JSON content type', async () => {
    const { calls, client } = stub();
    const zip = join(dir, 'neon-signs-1.0.0.zip');
    writeFileSync(zip, 'PK zip bytes');
    const png = join(dir, 'card.png');
    writeFileSync(png, 'png');
    await client.upload('d1', zip);
    await client.card('d1', png);
    assert.equal(await client.image('d1', png), '/publish/d1/images/x.png');
    assert.deepEqual(calls.map((c) => [c.path, Object.keys(c.body)[0], c.body[Object.keys(c.body)[0]].name]), [
      ['/api/v1/publish/d1/upload', 'file', 'neon-signs-1.0.0.zip'], ['/api/v1/publish/d1/card', 'card', 'card.png'], ['/api/v1/publish/d1/images', 'image', 'card.png'],
    ]);
    assert.equal(calls[0].body.file.size, 12);
    assert.ok(calls.every((c) => c.type === undefined), 'fetch sets the multipart boundary itself');
  });
});
