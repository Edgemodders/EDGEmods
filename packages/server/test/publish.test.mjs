// Add a mod (PW2 to PW4): Connect GitHub through the App's sign-in, pick a repository, fill in a draft, upload the card
// and a zip into a draft release, write the page, Publish: one commit, the release, the registry, the index, the
// release check started. Against a stand-in for GitHub (fake-github.mjs) and for Auth0.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Registry } from '../dist/index.js';
import { fakeGitHub } from './fake-github.mjs';
import { fakeTenant, ORIGIN, sign, signIn, start } from './helpers.mjs';

/** A PNG's first bytes, enough for its size to be read: signature and IHDR. */
function png(w, h) {
  const b = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

const RAE = { id: 501, login: 'nomad-rae' };
const VEE = { id: 502, login: 'vee-m' };

describe('Add a mod', () => {
  let t;
  let gh;
  let tenant;
  let rae;
  let draftUrl;
  const post = (path, cookie, fields, extra = {}) => t.get(path, {
    method: 'POST', headers: { origin: ORIGIN, cookie, 'content-type': 'application/x-www-form-urlencoded', ...extra }, body: new URLSearchParams(fields),
  });
  const upload = (path, cookie, field, name, bytes, type = 'application/octet-stream') => {
    const body = new FormData();
    body.append(field, new Blob([bytes], { type }), name);
    return t.get(path, { method: 'POST', headers: { origin: ORIGIN, cookie }, body });
  };
  const page = async (path, cookie) => (await t.get(path, { headers: { cookie } })).text();

  before(async () => {
    gh = fakeGitHub();
    gh.config.webhookSecret = 'hook-secret';
    const owner = gh.addUser(RAE.id, RAE.login, 'Rae');
    gh.addUser(VEE.id, VEE.login);
    gh.addRepo({ id: 9001, owner, name: 'neon-signs', admins: [RAE.id], description: 'Neon signs all over Night City.', topics: ['neon', 'night-city'],
      files: { 'README.md': '# Neon Signs\n\nThe repository\'s own README.\n' } });
    gh.addRepo({ id: 9002, owner, name: 'secret-mod', admins: [RAE.id], private: true });
    gh.install(77, owner, [9001, 9002]);
    tenant = fakeTenant();
    t = await start({ tenant, githubApp: gh, releaseCheck: 'github', dispatchToken: 'dispatch-token' });
    rae = await signIn(t, tenant, { sub: 'google-oauth2|501', name: 'Rae', email: 'rae@example.com', email_verified: true }, { method: 'google', username: 'nomad-rae' });
  });
  after(() => t?.close());

  test('visitors are asked to sign in; signed in, the first step is Connect GitHub', async () => {
    assert.match(await t.text('/publish'), /Sign in to add a mod/);
    assert.match(await page('/publish', rae.cookie), /href="\/github\/connect">Connect GitHub/);
    assert.match(await t.text('/'), />Add a mod</, 'the menu says Add a mod');
  });

  test('Connect GitHub: the App\'s sign-in, its state checked, the account linked', async () => {
    const go = await t.get('/github/connect', { headers: { cookie: rae.cookie } });
    assert.equal(go.status, 302);
    const to = new URL(go.headers.get('location'));
    assert.equal(to.origin + to.pathname, 'https://github.com/login/oauth/authorize');
    assert.equal(to.searchParams.get('client_id'), 'Iv1.test');
    assert.equal(to.searchParams.get('redirect_uri'), 'https://edgemods.test/github/callback');
    const stateCookie = go.headers.get('set-cookie').split(';')[0];
    const cookie = `${rae.cookie}; ${stateCookie}`;
    gh.codes.set('code-1', gh.users.get(RAE.id));
    const wrong = await t.get(`/github/callback?code=code-1&state=not-it`, { headers: { cookie } });
    assert.equal(wrong.status, 400);
    const back = await t.get(`/github/callback?code=code-1&state=${to.searchParams.get('state')}`, { headers: { cookie } });
    assert.equal(back.status, 303);
    assert.equal(back.headers.get('location'), '/publish?note=connected');
    const home = await page('/publish', rae.cookie);
    assert.match(home, /Connected to GitHub as <b>nomad-rae<\/b>/);
    assert.match(home, /nomad-rae\/neon-signs<\/b>/);
    assert.match(home, /It is private\./, 'a private repository cannot be added, and says why');
    assert.match(home, /href="https:\/\/github\.com\/apps\/edgemods-test\/installations\/new"/);
  });

  test('a draft starts from the repository, and the checklist says what is missing', async () => {
    const res = await post('/publish/start', rae.cookie, { repo: '9001' });
    assert.equal(res.status, 303);
    draftUrl = res.headers.get('location');
    assert.match(draftUrl, /^\/publish\/[A-Za-z0-9_-]{16}$/);
    const again = await post('/publish/start', rae.cookie, { repo: '9001' });
    assert.equal(again.headers.get('location'), draftUrl, 'one draft per person and repository');
    const html = await page(draftUrl, rae.cookie);
    assert.match(html, /value="neon-signs"/, 'the id from the repository name');
    assert.match(html, /value="Neon signs all over Night City\."/, 'the summary from its description');
    assert.match(html, /value="neon, night-city"/, 'the tags from its topics');
    assert.match(html, /value="1\.0\.0"/);
    assert.match(html, /Add a card picture\./);
    assert.match(html, /Publish<\/button>/);
    assert.match(html, /<button class="btn go" type="submit" disabled>Publish/);
    assert.match(html, /src="\/assets\/editor\.js\?v=/);
  });

  test('only its owner sees a draft, and forms must come from EDGEmods', async () => {
    const vee = await signIn(t, tenant, { sub: 'google-oauth2|502', name: 'Vee', email: 'vee@example.com', email_verified: true }, { method: 'google', username: 'vee-m' });
    assert.equal((await t.get(draftUrl, { headers: { cookie: vee.cookie } })).status, 404);
    const cross = await post(`${draftUrl}/details`, rae.cookie, { name: 'X' }, { origin: 'https://evil.test' });
    assert.equal(cross.status, 403);
  });

  test('the details, the card, a file, the page: then Publish is ready', async () => {
    let res = await post(`${draftUrl}/details`, rae.cookie, {
      name: 'Neon Signs', id: 'neon-signs', version: '1.0.0', type: 'visual', license: 'MIT', authorName: 'Rae',
      summary: 'Neon signs all over Night City, in every colour.', tags: 'neon, lights', gameVersion: '2.31', 'link-homepage': 'https://example.com/neon',
    });
    assert.equal(res.headers.get('location'), `${draftUrl}?note=saved#details`);

    res = await upload(`${draftUrl}/card`, rae.cookie, 'card', 'card.png', png(800, 600), 'image/png');
    assert.match(decodeURIComponent(res.headers.get('location')), /twice as wide as it is tall/);
    res = await upload(`${draftUrl}/card`, rae.cookie, 'card', 'card.png', png(1280, 640), 'image/png');
    assert.equal(res.headers.get('location'), `${draftUrl}?note=card#card`);
    assert.equal((await t.get(`${draftUrl}/images/card`, { headers: { cookie: rae.cookie } })).status, 200);

    res = await upload(`${draftUrl}/upload`, rae.cookie, 'file', 'bad name.zip', Buffer.from('zip'));
    assert.match(decodeURIComponent(res.headers.get('location')), /not a file name EDGEmods takes/);
    res = await upload(`${draftUrl}/upload`, rae.cookie, 'file', 'neon-signs-1.0.0.zip', Buffer.from('PK zip bytes'));
    assert.equal(res.headers.get('location'), `${draftUrl}?note=file#files`);
    const draftRelease = gh.repos.get('nomad-rae/neon-signs').releases[0];
    assert.equal(draftRelease.draft, true);
    assert.deepEqual(draftRelease.assets.map((a) => a.name), ['neon-signs-1.0.0.zip']);

    res = await post(`${draftUrl}/page`, rae.cookie, { source: 'editor', page: '# Neon Signs\n\nLights everywhere.\n' });
    assert.equal(res.headers.get('location'), `${draftUrl}?note=page#page`);
    const html = await page(draftUrl, rae.cookie);
    assert.doesNotMatch(html, /Still to do/);
    assert.match(html, /Ready\. Publish commits/);
    assert.match(html, /<b>neon-signs-1\.0\.0\.zip<\/b>/);
  });

  test('Publish: one commit, the release, the registry, the mod shows at once, the check starts', async () => {
    const res = await post(`${draftUrl}/publish`, rae.cookie, {});
    assert.equal(res.status, 303, await res.clone().text());
    assert.equal(res.headers.get('location'), '/mods/neon-signs?published=1');

    const head = gh.head('nomad-rae/neon-signs');
    assert.equal(head.message, 'Publish Neon Signs 1.0.0 on EDGEmods');
    assert.deepEqual(head.author, { name: 'nomad-rae', email: '501+nomad-rae@users.noreply.github.com' });
    const manifest = JSON.parse(head.tree.get('edgemods.json').toString());
    assert.equal(manifest.$schema, 'https://edgemods.ai/schema/edgemods-1.json');
    assert.deepEqual([manifest.id, manifest.version, manifest.page, manifest.images.card, manifest.author.github], ['neon-signs', '1.0.0', 'edgemods/page.md', 'images/edgemods-card.png', 'nomad-rae']);
    assert.deepEqual(manifest.files, [{ name: 'neon-signs-1.0.0.zip', role: 'required', title: 'Main file' }]);
    assert.equal(head.tree.get('edgemods/page.md').toString(), '# Neon Signs\n\nLights everywhere.\n');
    assert.equal(head.tree.get('README.md').toString(), '# Neon Signs\n\nThe repository\'s own README.\n', 'the README is left alone');
    const repo = gh.repos.get('nomad-rae/neon-signs');
    assert.equal(repo.releases[0].draft, false);
    assert.equal(repo.releases[0].tag, 'v1.0.0');
    assert.equal(repo.tags.get('v1.0.0'), repo.branches.get('main'), 'the tag is the publish commit');

    const entry = new Registry(t.site.db).get('neon-signs');
    assert.deepEqual([entry.repo, entry.repoId, entry.ownerId, entry.publisherLogin], ['nomad-rae/neon-signs', 9001, RAE.id, 'nomad-rae']);
    assert.deepEqual(gh.dispatches, [{ ref: 'main', inputs: { mod: 'neon-signs', version: '1.0.0' } }]);

    const modPage = await page('/mods/neon-signs', rae.cookie);
    assert.match(modPage, /<h1>Neon Signs<\/h1>/);
    assert.match(modPage, /New: checking files/);
    assert.match(modPage, /Lights everywhere\./, 'the page written on EDGEmods, not the README');
    assert.match(await t.text('/mods'), /Checking files/);
    assert.match(await page('/publish', rae.cookie), /On EDGEmods/);

    // The release check's passing result makes it an ordinary mod.
    t.site.recordCheck({ mod: 'neon-signs', version: '1.0.0', ok: true, checkedAt: new Date().toISOString(), report: [], downloads: [] });
    assert.doesNotMatch(await page('/mods/neon-signs', rae.cookie), /New: checking files/);
  });

  test('Edit page: its owner edits the page, one commit, and the site shows it at once', async () => {
    assert.match(await page('/mods/neon-signs', rae.cookie), /href="\/mods\/neon-signs\/edit">Edit the page/);
    assert.doesNotMatch(await t.text('/mods/neon-signs'), /Edit the page/, 'not for visitors');
    const go = await t.get('/mods/neon-signs/edit', { headers: { cookie: rae.cookie } });
    assert.equal(go.status, 303);
    const edit = go.headers.get('location');
    assert.match(edit, /^\/publish\/[A-Za-z0-9_-]{16}\/edit$/);
    assert.match(await page(edit, rae.cookie), /Lights everywhere\./);

    const pic = new FormData();
    pic.append('image', new Blob([png(400, 200)], { type: 'image/png' }), 'Sign Photo.png');
    const up = await t.get(edit.replace(/\/edit$/, '/images'), { method: 'POST', headers: { origin: ORIGIN, cookie: rae.cookie, accept: 'application/json' }, body: pic });
    const { url } = await up.json();
    assert.match(url, /^\/publish\/[A-Za-z0-9_-]{16}\/images\/sign-photo-[0-9a-f]{6}\.png$/);
    const name = url.split('/').pop();

    const saved = await post(edit, rae.cookie, { page: `# Neon Signs\n\nBrighter now.\n\n![sign](${url})\n` });
    assert.equal(saved.headers.get('location'), '/mods/neon-signs?edited=1');
    const head = gh.head('nomad-rae/neon-signs');
    assert.equal(head.message, 'Update the mod page on EDGEmods');
    assert.equal(head.tree.get('edgemods/page.md').toString(), `# Neon Signs\n\nBrighter now.\n\n![sign](../images/edgemods/${name})\n`);
    assert.ok(head.tree.get(`images/edgemods/${name}`), 'the picture is committed beside the page');
    const shown = await page('/mods/neon-signs?edited=1', rae.cookie);
    assert.match(shown, /The page is saved/);
    assert.match(shown, /Brighter now\./, 'read from the default branch at once, without a release');
    assert.match(shown, new RegExp(`src="/mods/neon-signs/images/images/edgemods/${name}"`));

    // Editing again shows the picture through EDGEmods, and saving puts its path back beside the page.
    const again = (await t.get('/mods/neon-signs/edit', { headers: { cookie: rae.cookie } })).headers.get('location');
    assert.match(await page(again, rae.cookie), new RegExp(`!\\[sign\\]\\(/mods/neon-signs/images/images/edgemods/${name}\\)`));
    await post(again, rae.cookie, { page: `# Neon Signs\n\nBrighter now.\n\n![sign](/mods/neon-signs/images/images/edgemods/${name})\n` });
    assert.match(gh.head('nomad-rae/neon-signs').tree.get('edgemods/page.md').toString(), new RegExp(`\\(\\.\\./images/edgemods/${name}\\)`));
  });

  test('Edit page: the details too (edgemods.json), pictures no longer shown taken away, all in one commit with no release', async () => {
    const releasesBefore = gh.repos.get('nomad-rae/neon-signs').releases.filter((r) => !r.draft).length;
    const before = JSON.parse(gh.head('nomad-rae/neon-signs').tree.get('edgemods.json').toString());
    const unused = [...gh.head('nomad-rae/neon-signs').tree.keys()].find((p) => p.startsWith('images/edgemods/'));
    assert.ok(unused, 'a picture the last test saved');
    const edit = (await t.get('/mods/neon-signs/edit', { headers: { cookie: rae.cookie } })).headers.get('location');
    const form = await page(edit, rae.cookie);
    assert.match(form, /The mod's details/);
    assert.match(form, new RegExp(`name="summary" value="${before.summary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
    const saved = await post(edit, rae.cookie, {
      page: '# Neon Signs\n\nBrighter now, and spelled right.\n',
      name: before.name, summary: 'Signs that glow all over Night City.', type: before.type, tags: 'neon, city', 'link-discord': 'https://discord.gg/neon',
    });
    assert.equal(saved.headers.get('location'), '/mods/neon-signs?edited=1');
    const head = gh.head('nomad-rae/neon-signs');
    assert.equal(head.message, 'Update the mod page and details on EDGEmods');
    const after = JSON.parse(head.tree.get('edgemods.json').toString());
    assert.equal(after.summary, 'Signs that glow all over Night City.');
    assert.deepEqual(after.tags, ['neon', 'city']);
    assert.deepEqual(after.links, { discord: 'https://discord.gg/neon' });
    assert.equal(after.version, before.version, 'the version is the release\'s business');
    assert.deepEqual(after.files, before.files);
    assert.ok(!head.tree.has(unused), 'the picture the page no longer shows is taken away');
    assert.equal(gh.repos.get('nomad-rae/neon-signs').releases.filter((r) => !r.draft).length, releasesBefore, 'no release');
    const shown = await page('/mods/neon-signs', rae.cookie);
    assert.match(shown, /Signs that glow all over Night City\./, 'the new summary shows at once');
    assert.match(shown, /spelled right/);
  });

  test('Edit page: details that are wrong are refused, and nothing is committed', async () => {
    const commit = gh.repos.get('nomad-rae/neon-signs').branches.get('main');
    const edit = (await t.get('/mods/neon-signs/edit', { headers: { cookie: rae.cookie } })).headers.get('location');
    const r = await post(edit, rae.cookie, { page: '# Neon Signs\n', name: 'Neon Signs', summary: 'short', type: 'visual', tags: '' });
    assert.notEqual(r.headers.get('location'), '/mods/neon-signs?edited=1');
    assert.equal(gh.repos.get('nomad-rae/neon-signs').branches.get('main'), commit);
  });

  test('the App\'s webhook: signed, a new release starts its check, other repositories are ignored', async () => {
    const hook = (event, payload, secret = 'hook-secret') => {
      const body = JSON.stringify(payload);
      return t.get('/api/v1/github/webhook', { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-github-event': event, 'x-hub-signature-256': sign(secret, body) } });
    };
    const repository = { id: 9001, full_name: 'nomad-rae/neon-signs', owner: { login: 'nomad-rae' }, default_branch: 'main' };
    assert.equal((await hook('release', { action: 'published', repository, installation: { id: 77 }, release: { tag_name: 'v1.0.1', draft: false } }, 'wrong')).status, 401);
    const before = gh.dispatches.length;
    assert.equal((await hook('release', { action: 'published', repository, installation: { id: 77 }, release: { tag_name: 'v1.0.1', draft: false } })).status, 202);
    for (let i = 0; i < 50 && gh.dispatches.length === before; i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(gh.dispatches.at(-1), { ref: 'main', inputs: { mod: 'neon-signs', version: '1.0.1' } });
    assert.equal((await hook('push', { ref: 'refs/heads/main', repository: { ...repository, id: 1 }, installation: { id: 77 } })).status, 202, 'not on the registry: ignored');
  });

  test('My mods: the mod published on the website, and why it does not show when its check fails', async () => {
    assert.match(await page('/me?tab=mods', rae.cookie), /<b>Neon Signs<\/b><small>neon-signs<\/small><\/td><td><span class="st on">Live/);
    t.site.recordCheck({ mod: 'neon-signs', version: '1.0.0', ok: false, checkedAt: new Date(Date.now() + 1000).toISOString(), downloads: [],
      report: [{ id: 'downloads', title: 'The downloads: contents and malware scan', status: 'fail', issues: [{ level: 'error', path: '', message: '"neon-signs-1.0.0.zip" is not a zip file.' }], notes: [] }] });
    const mine = await page('/me?tab=mods', rae.cookie);
    assert.match(mine, /Not showing<\/span><small class="why">The downloads: contents and malware scan: &quot;neon-signs-1\.0\.0\.zip&quot; is not a zip file\.<\/small>/);
    assert.equal((await t.get('/mods/neon-signs')).status, 404, 'a mod whose only release failed does not show');
  });

  test('someone who does not administer a repository cannot add it', async () => {
    const owner = gh.users.get(RAE.id);
    gh.addRepo({ id: 9003, owner, name: 'shared', admins: [RAE.id] });
    gh.install(78, owner, [9003]);
    const vee = await signIn(t, tenant, { sub: 'github|502', nickname: 'vee-m', name: 'Vee', email: 'vee2@example.com', email_verified: true }, { username: 'vee-github' });
    const go = await t.get('/github/connect', { headers: { cookie: vee.cookie } });
    const state = new URL(go.headers.get('location')).searchParams.get('state');
    gh.codes.set('code-2', gh.users.get(VEE.id));
    const cb = await t.get(`/github/callback?code=code-2&state=${state}`, { headers: { cookie: `${vee.cookie}; ${go.headers.get('set-cookie').split(';')[0]}` } });
    assert.equal(cb.status, 303);
    const res = await post('/publish/start', vee.cookie, { repo: '9003' });
    assert.equal(res.status, 403);
    assert.match(await res.text(), /EDGEmods cannot see this repository/);
  });
});
