// Add a mod (PW2 to PW4): Connect GitHub through the App's sign-in, pick a repository, fill in a draft, upload the card
// and a zip into a draft release, write the page, Publish: one commit, the release, the registry, the index, the
// release check started. Against a stand-in for GitHub (fake-github.mjs) and for Auth0.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Registry } from '../dist/index.js';
import { fakeGitHub } from './fake-github.mjs';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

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
