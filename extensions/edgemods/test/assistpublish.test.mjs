// Publishing through an assistant (docs/design.md, "Publishing through an assistant"): the plain part (core/assistpublish.ts),
// the broker copied from EDGEdb (core/broker.ts), and the MCP server's three publishing tools asking through a stand-in
// broker, as the extension would answer. The questions in VS Code are the hand test's.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const require = createRequire(import.meta.url);
const core = require('../dist/core.js');
const MCP = fileURLToPath(new URL('../dist/mcp.js', import.meta.url));

const DATA = {
  id: 'neon-signs', name: 'Neon Signs', summary: 'Old summary', type: 'visual', tags: ['neon'], license: 'MIT', version: '1.0.0', authorName: 'Alice',
  adult: false, gameVersion: '2.31', links: { nexus: 'https://www.nexusmods.com/cyberpunk2077/mods/1' }, files: [{ assetId: 5, name: 'neon-signs-1.1.0.zip', size: 2048, role: 'required' }],
  requirements: [], pageSource: 'editor', hasReadme: true, defaultBranch: 'main',
};

describe('the plain part', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'edgemods-assist-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("the assistant's details over the draft's own; a field left out keeps the draft's", () => {
    const f = core.detailsFields(DATA, { summary: 'Signs that glow.', version: '1.1.0', tags: ['neon', 'city'], links: { discord: 'https://discord.gg/x' } });
    assert.equal(f.summary, 'Signs that glow.');
    assert.equal(f.version, '1.1.0');
    assert.equal(f.name, 'Neon Signs');
    assert.equal(f.tags, 'neon, city');
    assert.equal(f.adult, '');
    assert.equal(f['link-nexus'], DATA.links.nexus);
    assert.equal(f['link-discord'], 'https://discord.gg/x');
  });

  test("requirements and files in the website's field names", () => {
    assert.deepEqual(core.requirementsFields([{ mod: 'core-lib', version: '1.0.0', exact: true }, { name: 'CET', url: 'https://x' }]),
      { 'req-0-mod': 'core-lib', 'req-0-version': '1.0.0', 'req-0-exact': '1', 'req-1-name': 'CET', 'req-1-url': 'https://x' });
    const f = core.filesFields(DATA.files, [{ path: 'C:\\mods\\neon-signs-1.1.0.zip', role: 'optional', title: 'The signs' }]);
    assert.equal(f['file-0-role'], 'optional');
    assert.equal(f['file-0-title'], 'The signs');
  });

  test('files from this PC: only archives and pictures, whole paths, that exist; anything else refused before asking', async () => {
    const zip = join(dir, 'mod.zip');
    const png = join(dir, 'card.png');
    writeFileSync(zip, 'zip');
    writeFileSync(png, 'png');
    const got = await core.localFiles([{ repo: 'a/b', files: [{ path: zip }], card: png }]);
    assert.deepEqual(got.map((x) => [x.name, x.kind]), [['mod.zip', 'file'], ['card.png', 'card']]);
    await assert.rejects(core.localFiles([{ repo: 'a/b', files: [{ path: join(dir, 'secrets.txt') }] }]), /\.zip or \.7z/);
    await assert.rejects(core.localFiles([{ repo: 'a/b', files: [{ path: 'mod.zip' }] }]), /whole path/);
    await assert.rejects(core.localFiles([{ repo: 'a/b', files: [{ path: join(dir, 'gone.zip') }] }]), /no such file/);
    await assert.rejects(core.localFiles([{ repo: 'a/b', card: zip }]), /PNG, JPEG or WebP/);
    assert.throws(() => core.checkRepos([{ repo: 'not a repo' }]), /owner\/name/);
    assert.throws(() => core.checkRepos([{ repo: 'a/b' }, { repo: 'A/B' }]), /twice/);
  });

  test('the two questions name every repository and file, and what Publish commits', async () => {
    const zip = join(dir, 'mod.zip');
    writeFileSync(zip, 'zip');
    const repos = [{ repo: 'alice/neon-signs', details: { name: 'Neon Signs', version: '1.1.0' }, files: [{ path: zip }, { asset: 'old.zip' }] }];
    const q1 = core.prepareQuestion(repos, await core.localFiles(repos));
    assert.match(q1.title, /prepare a mod for EDGEmods/);
    assert.match(q1.detail, /alice\/neon-signs: Neon Signs 1\.1\.0/);
    assert.ok(q1.detail.includes(zip));
    assert.match(q1.detail, /from its GitHub releases: old\.zip/);
    assert.match(q1.detail, /Nothing is published, and nothing is committed/);
    const q2 = core.publishQuestion([{ id: 'd1', repo: 'alice/neon-signs', data: { ...DATA, version: '1.1.0' }, ready: true, issues: [], manifest: {} }]);
    assert.match(q2.title, /Publish Neon Signs 1\.1\.0 on EDGEmods\?/);
    assert.match(q2.detail, /commits edgemods\.json and edgemods\/page\.md to main, makes the release v1\.1\.0/);
  });
});

describe('upkeep: a page edit\'s plain part', () => {
  const VIEW = {
    id: 'e1', mod: 'neon-signs', repo: 'alice/neon-signs', branch: 'main', pagePath: 'edgemods/page.md', page: '# Neon Signs\n\nSigns taht glow.\n', canEditDetails: true,
    details: { name: 'Neon Signs', summary: 'Signs that glow.', type: 'visual', tags: ['neon'], links: { nexus: 'https://www.nexusmods.com/cyberpunk2077/mods/1' }, adult: false },
    card: 'images/edgemods-card.png', newCard: false,
  };
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'edgemods-page-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("the form's fields: the assistant's details over the mod's own, links kept", () => {
    const f = core.editFields(VIEW, { mod: 'neon-signs', details: { summary: 'Signs that glow all night.', tags: ['neon', 'city'], links: { discord: 'https://discord.gg/x' } } }, '# New');
    assert.deepEqual(f, { page: '# New', name: 'Neon Signs', summary: 'Signs that glow all night.', type: 'visual', tags: 'neon, city', adult: '', 'link-nexus': VIEW.details.links.nexus, 'link-discord': 'https://discord.gg/x' });
    assert.deepEqual(core.editFields({ ...VIEW, canEditDetails: false }, { mod: 'neon-signs', details: { name: 'x' } }, '# New'), { page: '# New' }, 'only the page when the details cannot be edited');
  });

  test('pictures from this PC go where the page names them by file name', async () => {
    const shot = join(dir, 'shot.png');
    writeFileSync(shot, 'png');
    const got = await core.pictureFiles([shot]);
    assert.equal(got[0].name, 'shot.png');
    await assert.rejects(core.pictureFiles([join(dir, 'notes.txt')]), /PNG, JPEG, WebP or GIF/);
    await assert.rejects(core.pictureFiles(['shot.png']), /whole path/);
    const page = core.placePictures('![A street](shot.png)\n![same](./shot.png "title")\n![other](else.png)', [{ name: 'shot.png', url: '/publish/e1/images/shot-abc123.png' }]);
    assert.equal(page, '![A street](/publish/e1/images/shot-abc123.png)\n![same](/publish/e1/images/shot-abc123.png "title")\n![other](else.png)');
  });

  test('the question says what changes, and that there is no release', () => {
    const q = core.editQuestion(VIEW, { mod: 'neon-signs', page: '# Neon Signs\n\nSigns that glow.\n', details: { summary: 'Signs that glow all night.', name: 'Neon Signs' } }, []);
    assert.match(q.title, /update Neon Signs on EDGEmods/);
    assert.match(q.detail, /The page \(edgemods\/page\.md\)/);
    assert.match(q.detail, /Summary: "Signs that glow\." becomes "Signs that glow all night\."/);
    assert.doesNotMatch(q.detail, /Name:/, 'an unchanged detail is not listed');
    assert.match(q.detail, /No new release and no new version/);
  });
});

describe('the publishing tools, through a stand-in broker', () => {
  let dir;
  let env;
  let broker;
  const asked = [];
  let client;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'edgemods-broker-'));
    env = { EDGEMODS_BROKER_DIR: dir };
    broker = await core.startBroker({ tool: 'edgemods', env, handle: async (action, body) => {
      asked.push({ action, body });
      if (action === 'publish/status') return { status: 200, json: { github: 'alice', repos: [{ repo: 'alice/neon-signs', canAdd: true }] } };
      if (action === 'publish/prepare') return { status: 200, json: { prepared: [{ draft: 'd1', repo: 'alice/neon-signs', ready: true, issues: [], manifest: { id: 'neon-signs' } }] } };
      if (action === 'publish/confirm') return { status: 403, json: { error: 'The modder said no in VS Code. Nothing was published.' } };
      if (action === 'page/read') return { status: 200, json: { mod: body.mod, page: '# Neon Signs', canEditDetails: true, details: { name: 'Neon Signs' } } };
      if (action === 'page/edit') return { status: 200, json: { mod: body.mod, url: 'https://edgemods.ai/mods/neon-signs' } };
      if (action === 'project/read') return { status: 200, json: { project: { name: 'Neon_Signs', folder: 'E:\\Mods\\Neon_Signs' }, lines: ['Project: Neon_Signs'] } };
      return { status: 404, json: { error: 'No such action.' } };
    } });
    client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [MCP], env: { ...process.env, ...env } }));
  });
  after(async () => {
    await client?.close();
    broker?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    return { error: r.isError === true, text: r.content[0].text };
  };

  test('status, prepare and confirm go to VS Code as they are, and the answers come back', async () => {
    assert.match((await call('mods_publish_status', {})).text, /"github": "alice"/);
    const p = await call('mods_publish_prepare', { repos: [{ repo: 'alice/neon-signs', details: { version: '1.1.0' }, page: { readme: true } }] });
    assert.equal(p.error, false);
    assert.match(p.text, /"draft": "d1"/);
    assert.deepEqual(asked.at(-1), { action: 'publish/prepare', body: { repos: [{ repo: 'alice/neon-signs', details: { version: '1.1.0' }, page: { readme: true } }] } });
    const c = await call('mods_publish_confirm', { drafts: ['d1'] });
    assert.equal(c.error, true);
    assert.match(c.text, /said no/);
  });

  test('upkeep: read the page, then edit it, through VS Code', async () => {
    assert.match((await call('mods_page_read', { id: 'neon-signs', mod: 'neon-signs' })).text, /"page": "# Neon Signs"/);
    const r = await call('mods_page_edit', { mod: 'neon-signs', page: '# Neon Signs\n\nFixed.', details: { summary: 'Signs that glow all night.' } });
    assert.equal(r.error, false);
    assert.match(r.text, /edgemods\.ai\/mods\/neon-signs/);
    assert.deepEqual(asked.at(-1), { action: 'page/edit', body: { mod: 'neon-signs', page: '# Neon Signs\n\nFixed.', details: { summary: 'Signs that glow all night.' } } });
  });

  test('the open REDcode project, read through VS Code', async () => {
    const r = await call('mods_project', {});
    assert.equal(r.error, false);
    assert.match(r.text, /"name": "Neon_Signs"/);
    assert.deepEqual(asked.at(-1), { action: 'project/read', body: {} });
  });

  test('without VS Code, a plain "open VS Code"', async () => {
    broker.close();
    const r = await call('mods_publish_status', {});
    assert.equal(r.error, true);
    assert.match(r.text, /Open VS Code with the EDGEmods extension/);
  });
});
