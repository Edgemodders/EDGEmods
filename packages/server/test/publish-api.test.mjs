// Publishing from VS Code (src/publish-api.ts): the website's Add a mod as JSON, through the extension's access
// token. Against the stand-ins for GitHub (fake-github.mjs) and Auth0.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Registry } from '../dist/index.js';
import { fakeGitHub } from './fake-github.mjs';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

function png(w, h) {
  const b = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

const RAE = { sub: 'google-oauth2|501', name: 'Rae', email: 'rae@example.com', email_verified: true };
const VEE = { sub: 'google-oauth2|502', name: 'Vee', email: 'vee@example.com', email_verified: true };

describe('publishing from VS Code', () => {
  let t;
  let gh;
  let tenant;
  let token;
  let draft;
  const api = (path, { method = 'GET', body, as = token, headers = {} } = {}) => t.get(`/api/v1/publish${path}`, {
    method,
    headers: { authorization: `Bearer ${as}`, accept: 'application/json', ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const j = async (res) => ({ status: res.status, body: await res.json() });
  const file = (field, name, bytes, type = 'application/octet-stream') => {
    const f = new FormData();
    f.append(field, new Blob([bytes], { type }), name);
    return f;
  };

  before(async () => {
    gh = fakeGitHub();
    const owner = gh.addUser(501, 'nomad-rae', 'Rae');
    gh.addRepo({ id: 9001, owner, name: 'neon-signs', admins: [501], description: 'Neon signs all over Night City.', files: { 'README.md': '# Neon Signs\n' } });
    gh.addRepo({ id: 9002, owner, name: 'secret-mod', admins: [501], private: true });
    gh.addRepo({ id: 9003, owner, name: 'scrap-mod', admins: [501] });
    gh.install(77, owner, [9001, 9002, 9003]);
    tenant = fakeTenant();
    tenant.profiles[RAE.sub] = RAE;
    tenant.profiles[VEE.sub] = VEE;
    t = await start({ tenant, githubApp: gh, releaseCheck: 'github', dispatchToken: 'dispatch-token' });
    // The same EDGEmods account on the website (where GitHub is connected) and in VS Code (the token).
    const rae = await signIn(t, tenant, RAE, { method: 'google', username: 'nomad-rae' });
    token = tenant.access(RAE.sub);
    const before_ = await j(await api(''));
    assert.equal(before_.body.github, null, 'not connected yet');
    assert.equal(before_.body.connectUrl, 'https://edgemods.test/publish');
    const go = await t.get('/github/connect', { headers: { cookie: rae.cookie } });
    const state = new URL(go.headers.get('location')).searchParams.get('state');
    gh.codes.set('code-1', gh.users.get(501));
    const back = await t.get(`/github/callback?code=code-1&state=${state}`, { headers: { cookie: `${rae.cookie}; ${go.headers.get('set-cookie').split(';')[0]}` } });
    assert.equal(back.status, 303);
  });
  after(() => t?.close());

  test('where the person stands: GitHub connected, the repositories the App reaches, and why one cannot be added', async () => {
    const { status, body } = await j(await api(''));
    assert.equal(status, 200);
    assert.deepEqual(body.github, { login: 'nomad-rae' });
    assert.equal(body.installUrl, 'https://github.com/apps/edgemods-test/installations/new');
    const byName = Object.fromEntries(body.repos.map((r) => [r.fullName, r]));
    assert.equal(byName['nomad-rae/neon-signs'].why, undefined);
    assert.match(byName['nomad-rae/secret-mod'].why, /private/);
    assert.deepEqual(body.drafts, []);
  });

  test('only the extension\'s token: a cookie, or no sign-in, gets 401', async () => {
    assert.equal((await t.get('/api/v1/publish', { headers: { accept: 'application/json' } })).status, 401);
    const cookie = (await signIn(t, tenant, RAE, { method: 'google' })).cookie;
    const res = await t.get('/api/v1/publish/start', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ fullName: 'nomad-rae/neon-signs' }) });
    assert.equal(res.status, 401);
  });

  test('a draft starts from the folder\'s repository by name, whatever the capitals', async () => {
    const { status, body } = await j(await api('/start', { method: 'POST', body: { fullName: 'Nomad-Rae/Neon-Signs' } }));
    assert.equal(status, 200);
    draft = body;
    assert.equal(draft.repo, 'nomad-rae/neon-signs');
    assert.equal(draft.data.id, 'neon-signs');
    assert.equal(draft.data.summary, 'Neon signs all over Night City.');
    assert.equal(draft.ready, false);
    assert.ok(draft.issues.some((i) => i.path === 'images.card'));
    assert.equal(draft.data.base, undefined, 'the repository\'s own edgemods.json stays on the server');
    assert.deepEqual(draft.choices.types[1], ['visual', 'Visual']);
    assert.deepEqual(draft.choices.roles.map((r) => r[0]), ['required', 'optional', 'choose-one']);
    assert.deepEqual(draft.choices.links[1], ['nexus', 'Nexus Mods page']);
    const readme = await j(await api(`/${draft.id}/readme`, { method: 'POST' }));
    assert.equal(readme.body.page, '# Neon Signs\n', 'Copy my README in');
    const again = await j(await api('/start', { method: 'POST', body: { repo: '9001' } }));
    assert.equal(again.body.id, draft.id, 'the same draft, not a second one');
    const missing = await j(await api('/start', { method: 'POST', body: { fullName: 'nomad-rae/not-there' } }));
    assert.equal(missing.status, 404);
    assert.match(missing.body.message, /Give the EDGEmods App access/);
    const priv = await j(await api('/start', { method: 'POST', body: { repo: '9002' } }));
    assert.equal(priv.status, 403);
    assert.match(priv.body.message, /private/);
  });

  test('someone else\'s draft is not there for them', async () => {
    const other = await j(await api(`/${draft.id}`, { as: tenant.access(VEE.sub) }));
    assert.equal(other.status, 404);
    assert.equal(other.body.error, 'not-found');
  });

  test('details, card, a zip, the page: each answers the draft with what is still to do, then it is ready', async () => {
    let r = await j(await api(`/${draft.id}/details`, { method: 'POST', body: {
      name: 'Neon Signs', id: 'neon-signs', version: '1.0.0', type: 'visual', license: 'MIT', authorName: 'Rae',
      summary: 'Neon signs all over Night City, in every colour.', tags: 'neon, lights', adult: '0',
    } }));
    assert.equal(r.status, 200);
    assert.equal(r.body.data.type, 'visual');
    assert.deepEqual(r.body.data.tags, ['neon', 'lights']);

    r = await j(await api(`/${draft.id}/card`, { method: 'POST', body: file('card', 'card.png', png(800, 600), 'image/png') }));
    assert.equal(r.status, 400);
    assert.match(r.body.message, /twice as wide as it is tall/);
    r = await j(await api(`/${draft.id}/card`, { method: 'POST', body: file('card', 'card.png', png(1280, 640), 'image/png') }));
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.data.card.width, r.body.data.card.height], [1280, 640]);

    r = await j(await api(`/${draft.id}/upload`, { method: 'POST', body: file('file', 'neon-signs-1.0.0.zip', Buffer.from('PK zip bytes')) }));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.files.map((f) => [f.name, f.role]), [['neon-signs-1.0.0.zip', 'required']]);
    assert.equal(gh.repos.get('nomad-rae/neon-signs').releases[0].draft, true);

    const pic = await j(await api(`/${draft.id}/images`, { method: 'POST', body: file('image', 'shot.png', png(640, 320), 'image/png') }));
    assert.match(pic.body.url, new RegExp(`^/publish/${draft.id}/images/shot-[0-9a-f]{6}\\.png$`));
    r = await j(await api(`/${draft.id}/page`, { method: 'POST', body: { source: 'editor', page: `# Neon Signs\n\nLights everywhere.\n\n![A street](${pic.body.url})\n` } }));
    assert.equal(r.status, 200);
    assert.equal(r.body.ready, true, JSON.stringify(r.body.issues));
    assert.equal(r.body.manifest.page, 'edgemods/page.md');
  });

  test('Publish: one commit with the page and its picture, the release, the registry; the address of the mod comes back', async () => {
    const { status, body } = await j(await api(`/${draft.id}/publish`, { method: 'POST' }));
    assert.equal(status, 200, JSON.stringify(body));
    assert.deepEqual(body, { id: 'neon-signs', url: 'https://edgemods.test/mods/neon-signs' });
    const head = gh.head('nomad-rae/neon-signs');
    assert.equal(head.message, 'Publish Neon Signs 1.0.0 on EDGEmods');
    const page = head.tree.get('edgemods/page.md').toString();
    assert.match(page, /!\[A street\]\(\.\.\/images\/edgemods\/shot-[0-9a-f]{6}\.png\)/);
    assert.ok([...head.tree.keys()].some((k) => /^images\/edgemods\/shot-[0-9a-f]{6}\.png$/.test(k)));
    assert.equal(gh.repos.get('nomad-rae/neon-signs').releases[0].tag, 'v1.0.0');
    assert.equal(new Registry(t.site.db).get('neon-signs').repoId, 9001);
    assert.deepEqual(gh.dispatches, [{ ref: 'main', inputs: { mod: 'neon-signs', version: '1.0.0' } }]);
    const now = await j(await api(''));
    assert.equal(now.body.repos.find((r) => r.fullName === 'nomad-rae/neon-signs').modId, 'neon-signs');
    assert.equal((await j(await api('/start', { method: 'POST', body: { repo: '9001' } }))).status, 409, 'on EDGEmods already');
  });

  test('upkeep of the published mod: its page and details in one commit, with no release', async () => {
    const started = await j(await api('/edit/start', { method: 'POST', body: { mod: 'neon-signs' } }));
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.mod, 'neon-signs');
    assert.equal(started.body.canEditDetails, true);
    assert.equal(started.body.details.name, 'Neon Signs');
    assert.match(started.body.page, /A street/);
    const releases = gh.repos.get('nomad-rae/neon-signs').releases.length;
    const saved = await j(await api(`/${started.body.id}/edit`, { method: 'POST', body: {
      page: '# Neon Signs\n\nSpelled right now.\n', name: 'Neon Signs', summary: 'Neon signs glowing all over Night City.', type: started.body.details.type, tags: 'neon',
    } }));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body, { mod: 'neon-signs', url: 'https://edgemods.test/mods/neon-signs' });
    const head = gh.head('nomad-rae/neon-signs');
    assert.equal(head.message, 'Update the mod page and details on EDGEmods');
    assert.equal(JSON.parse(head.tree.get('edgemods.json').toString()).summary, 'Neon signs glowing all over Night City.');
    assert.equal(JSON.parse(head.tree.get('edgemods.json').toString()).version, '1.0.0');
    assert.ok(![...head.tree.keys()].some((k) => /^images\/edgemods\/shot-/.test(k)), 'the picture the page no longer shows is taken away');
    assert.equal(gh.repos.get('nomad-rae/neon-signs').releases.length, releases, 'no release');
    assert.equal((await api(`/${started.body.id}/edit`)).status, 404, 'the edit draft is gone once saved');
    assert.equal((await j(await api('/edit/start', { method: 'POST', body: { mod: 'no-such-mod' } }))).status, 404);
  });

  test('Discard: the draft goes, and its draft release on GitHub with it', async () => {
    const d = (await j(await api('/start', { method: 'POST', body: { fullName: 'nomad-rae/scrap-mod' } }))).body;
    await api(`/${d.id}/upload`, { method: 'POST', body: file('file', 'scrap.zip', Buffer.from('PK')) });
    assert.equal(gh.repos.get('nomad-rae/scrap-mod').releases.length, 1);
    const r = await j(await api(`/${d.id}/discard`, { method: 'POST' }));
    assert.deepEqual(r.body, { discarded: true });
    assert.equal(gh.repos.get('nomad-rae/scrap-mod').releases.length, 0);
    assert.equal((await api(`/${d.id}`)).status, 404);
  });
});

describe('publishing from VS Code without the GitHub App', () => {
  test('says publishing is not set up', async () => {
    const tenant = fakeTenant();
    tenant.profiles[RAE.sub] = RAE;
    const t = await start({ tenant });
    try {
      const res = await t.get('/api/v1/publish', { headers: { authorization: `Bearer ${tenant.access(RAE.sub)}` } });
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error, 'not-set-up');
    } finally {
      await t.close();
    }
  });
});
