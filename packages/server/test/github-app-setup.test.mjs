// Admin › GitHub App (src/github-app-setup.ts; MD13): the manifest, the page that posts it to GitHub, the way back
// with GitHub's code traded for the App's keys (kept in the data folder), and the settings reading them at start.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fakeTenant, signIn, start } from './helpers.mjs';
import { manifestFor, saveApp } from '../dist/github-app-setup.js';
import { loadConfig } from '../dist/config.js';

const ADMIN = { sub: 'google-oauth2|1', nickname: 'Boss', name: 'The Boss', email: 'boss@example.com', email_verified: true };
const PLAYER = { sub: 'github|2', nickname: 'Vee', name: 'Vee', email: 'vee@example.com', email_verified: true };
const PEM = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const MADE = { id: 42, slug: 'edgemods-dev', name: 'EDGEmods Dev', html_url: 'https://github.com/apps/edgemods-dev', client_id: 'Iv23abc', client_secret: 'sekrit', webhook_secret: null, pem: PEM, owner: { login: 'Edgemodders' } };

describe('the manifest', () => {
  test('edgemods.ai: EDGEmods, Contents read and write only, its webhook, any account', () => {
    const m = manifestFor('https://edgemods.ai');
    assert.equal(m.name, 'EDGEmods');
    assert.deepEqual(m.default_permissions, { contents: 'write', metadata: 'read' });
    assert.deepEqual(m.hook_attributes, { url: 'https://edgemods.ai/api/v1/github/webhook', active: true });
    assert.deepEqual(m.callback_urls, ['https://edgemods.ai/github/callback']);
    assert.equal(m.setup_url, 'https://edgemods.ai/publish');
    assert.equal(m.redirect_url, 'https://edgemods.ai/admin/github-app/done');
    assert.equal(m.public, true);
    assert.deepEqual(m.default_events, ['release', 'push']);
  });

  test('a PC: EDGEmods Dev, no webhook (GitHub cannot reach it)', () => {
    const m = manifestFor('http://localhost:8800');
    assert.equal(m.name, 'EDGEmods Dev');
    assert.equal(m.hook_attributes.active, false);
    assert.deepEqual(m.default_events, []);
    assert.equal(m.url, 'https://edgemods.ai');
  });
});

describe('Admin › GitHub App', () => {
  let t;
  let tenant;
  const asked = [];
  before(async () => {
    tenant = fakeTenant();
    for (const p of [ADMIN, PLAYER]) tenant.profiles[p.sub] = p;
    t = await start({
      tenant, admins: ['boss@example.com'],
      githubAppFetch: async (url, init) => {
        asked.push({ url: String(url), method: init?.method });
        return String(url).endsWith('/app-manifests/good-code/conversions')
          ? new Response(JSON.stringify(MADE), { status: 201, headers: { 'content-type': 'application/json' } })
          : new Response('{"message":"Not Found"}', { status: 404 });
      },
    });
  });
  after(() => t.close());

  const page = async (cookie) => {
    const res = await t.get('/admin/github-app', { headers: { cookie } });
    const set = res.headers.getSetCookie().find((c) => c.startsWith('edgemods_ghapp='))?.split(';')[0];
    return { res, text: await res.text(), state: set };
  };

  test('off, with two buttons that post the manifest to GitHub, allowed by the page\'s policy; players get nothing', async () => {
    const { cookie } = await signIn(t, tenant, ADMIN, { method: 'google' });
    const { res, text, state } = await page(cookie);
    assert.equal(res.status, 200);
    assert.match(text, /No GitHub App yet/);
    assert.match(text, /<form method="post" action="https:\/\/github\.com\/organizations\/Edgemodders\/settings\/apps\/new\?state=[A-Za-z0-9_-]+">/);
    assert.match(text, /<form method="post" action="https:\/\/github\.com\/settings\/apps\/new\?state=/);
    assert.match(text, /name="manifest" value="\{&quot;name&quot;:&quot;EDGEmods edgemods\.test&quot;/);
    assert.match(res.headers.get('content-security-policy'), /form-action 'self'[^;]* https:\/\/github\.com/);
    assert.ok(state, 'a state cookie for the way back');
    const { cookie: player } = await signIn(t, tenant, PLAYER, { method: 'github' });
    assert.equal((await t.get('/admin/github-app', { headers: { cookie: player } })).status, 403);
    assert.doesNotMatch((await t.get('/')).headers.get('content-security-policy'), /github\.com/, 'other pages keep the strict policy');
  });

  test('the way back: a state not from this page is refused, then the code is traded and the keys kept, once', async () => {
    const { cookie } = await signIn(t, tenant, ADMIN, { method: 'google' });
    const { state, text } = await page(cookie);
    const value = /state=([A-Za-z0-9_-]+)"/.exec(text)[1];
    const bad = await t.get(`/admin/github-app/done?code=good-code&state=someone-else`, { headers: { cookie: `${cookie}; ${state}` } });
    assert.equal(bad.status, 400);
    assert.ok(!existsSync(join(t.dir, 'github-app.json')));
    const lost = await t.get(`/admin/github-app/done?code=good-code&state=${value}`, { headers: { cookie } });
    assert.equal(lost.status, 400, 'no state cookie: not from this browser');
    const ok = await t.get(`/admin/github-app/done?code=good-code&state=${value}`, { headers: { cookie: `${cookie}; ${state}` } });
    assert.equal(ok.status, 200);
    assert.match(await ok.text(), /GitHub made EDGEmods Dev, and this server keeps its keys\. Restart the site/);
    assert.deepEqual(asked.at(-1), { url: 'https://api.github.com/app-manifests/good-code/conversions', method: 'POST' });
    const saved = JSON.parse(readFileSync(join(t.dir, 'github-app.json'), 'utf8'));
    assert.equal(saved.slug, 'edgemods-dev');
    assert.equal(saved.clientSecret, 'sekrit');
    assert.equal(readFileSync(join(t.dir, 'github-app.pem'), 'utf8'), PEM);
    assert.match(t.site.auditLog()[0].action, /github-app/);
    assert.doesNotMatch(await (await t.get('/admin/github-app', { headers: { cookie } })).text(), /sekrit|PRIVATE KEY/, 'the page never shows a key');
    const again = await page(cookie);
    assert.match(again.text, /is made under Edgemodders and its keys are kept on this server\. <b>Restart the site<\/b>/);
    const second = await t.get(`/admin/github-app/done?code=good-code&state=${/state=([A-Za-z0-9_-]+)"/.exec(again.text)?.[1] ?? 'x'}`, { headers: { cookie: `${cookie}; ${again.state}` } });
    assert.notEqual(second.status, 200, 'a second App is not kept');
  });
});

describe('the settings read the kept App', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'edgemods-ghapp-')); saveApp(dir, MADE); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('with nothing in the settings, the kept App; a setting wins over it', () => {
    const c = loadConfig({ EDGEMODS_DATA: dir });
    assert.equal(c.githubApp?.slug, 'edgemods-dev');
    assert.equal(c.githubApp?.clientId, 'Iv23abc');
    assert.equal(c.githubApp?.privateKey, PEM);
    assert.equal(loadConfig({ EDGEMODS_DATA: dir, EDGEMODS_GITHUB_APP_SLUG: 'other-app' }).githubApp?.slug, 'other-app');
  });
});
