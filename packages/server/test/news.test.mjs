// News and Trending (the owner, 2027-01-02): Admin › News writes, publishes and deletes stories; the News page, a
// story's page and its picture; the home page's 03 News and 04 Trending columns; the API for assistants.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { slugOf, storyHtml } from '../dist/index.js';
import { fakeTenant, ORIGIN, PNG, signIn, start } from './helpers.mjs';

const ADMIN = { sub: 'google-oauth2|900', name: 'Ada', email: 'admin@example.com', email_verified: true };
const post = (t, path, cookie, body = {}, headers = {}) => t.get(path, {
  method: 'POST',
  headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}), ...headers },
  body: new URLSearchParams(body),
});

describe('the words', () => {
  test('a story\'s address from its title; its text made safe', () => {
    assert.equal(slugOf('EDGEmods is live: private testing!'), 'edgemods-is-live-private-testing');
    assert.equal(slugOf('Café déjà vu'), 'cafe-deja-vu');
    assert.equal(slugOf('!!!'), 'story');
    const h = storyHtml('## Hello\n\n**bold** [a link](https://edgemods.ai) <script>alert(1)</script> ![x](https://evil.test/x.png)');
    assert.match(h, /<h3>Hello<\/h3>/, 'headings a level down, under the page\'s own');
    assert.match(h, /<a href="https:\/\/edgemods\.ai"/);
    assert.doesNotMatch(h, /<script|evil\.test/);
  });
});

describe('News and Trending', () => {
  let t;
  let tenant;
  let admin;
  let player;
  let player2;
  before(async () => {
    tenant = fakeTenant();
    t = await start({ tenant, admins: ['admin@example.com'] });
    admin = (await signIn(t, tenant, ADMIN, { method: 'google', username: 'ada' })).cookie;
    player = (await signIn(t, tenant, { sub: 'google-oauth2|1', name: 'Pat', email: 'pat@example.com', email_verified: true }, { method: 'google', username: 'pat' })).cookie;
    player2 = (await signIn(t, tenant, { sub: 'google-oauth2|2', name: 'Sam', email: 'sam@example.com', email_verified: true }, { method: 'google', username: 'sam' })).cookie;
  });
  after(() => t.close());

  test('only admins write news, and only from EDGEmods pages', async () => {
    assert.equal((await post(t, '/admin/news', player, { title: 'x', summary: 'y' })).status, 403);
    assert.equal((await post(t, '/admin/news', admin, { title: 'x', summary: 'y' }, { origin: 'https://evil.test' })).status, 403);
    assert.equal((await t.get('/admin/news/new', { headers: { cookie: player } })).status, 403);
    assert.equal((await t.json('/api/v1/news')).news.length, 0);
  });

  test('a draft: saved, shown only to admins, with its problems said', async () => {
    let res = await post(t, '/admin/news', admin, { title: 'EDGEmods is in private testing', summary: '', body: 'x' });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /Write a summary/);
    res = await post(t, '/admin/news', admin, { title: 'EDGEmods is in private testing', summary: 'The site is live for testers.', body: '## What works\n\nBrowsing, reviews and **Add a mod**.' });
    assert.equal(res.status, 303);
    assert.match(res.headers.get('location'), /^\/admin\/news\/1\?note=created$/);
    assert.equal((await t.get('/news/edgemods-is-in-private-testing')).status, 404, 'a draft is not found for visitors');
    const draft = await (await t.get('/news/edgemods-is-in-private-testing', { headers: { cookie: admin } })).text();
    assert.match(draft, /A draft: only admins see it/);
    assert.match(draft, /<h3>What works<\/h3>/);
    assert.doesNotMatch(await t.text('/news'), /private testing/);
    assert.match(await (await t.get('/admin?tab=news', { headers: { cookie: admin } })).text(), /<span class="st wip">Draft<\/span>/);
  });

  test('published: on the News page as a card, on its own page, on the home page and in the API', async () => {
    const res = await post(t, '/admin/news/1', admin, { action: 'publish' });
    assert.equal(res.headers.get('location'), '/admin/news/1?note=published');
    const list = await t.text('/news');
    assert.match(list, /<article class="newscard">/);
    assert.match(list, /href="\/news\/edgemods-is-in-private-testing">EDGEmods is in private testing<\/a>/);
    assert.match(list, /The site is live for testers\./);
    const story = await t.text('/news/edgemods-is-in-private-testing');
    assert.match(story, /<h1>EDGEmods is in private testing<\/h1>/);
    assert.doesNotMatch(story, /A draft/);
    const home = await t.text('/');
    assert.match(home, /<span class="id">03<\/span>News/);
    assert.match(home, /<ul class="newslist"><li><time[^>]*>[^<]+<\/time><a href="\/news\/edgemods-is-in-private-testing">/);
    const api = await t.json('/api/v1/news');
    assert.deepEqual(api.news.map((n) => n.slug), ['edgemods-is-in-private-testing']);
    assert.equal(api.news[0].url, 'https://edgemods.test/news/edgemods-is-in-private-testing');
    assert.match((await t.json('/api/v1/news/edgemods-is-in-private-testing')).text, /## What works/);
  });

  test('edited: new words, the same address; a picture checked by its bytes; logged', async () => {
    await post(t, '/admin/news/1', admin, { action: 'save', title: 'EDGEmods opens for testers', summary: 'Still private.', body: 'New text.' });
    assert.match(await t.text('/news/edgemods-is-in-private-testing'), /<h1>EDGEmods opens for testers<\/h1>/);
    const bad = new FormData();
    bad.append('picture', new Blob([Buffer.from('not a picture')]), 'x.png');
    let res = await t.get('/admin/news/1/picture', { method: 'POST', headers: { origin: ORIGIN, cookie: admin }, body: bad });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /not a PNG, JPEG or WebP/);
    const good = new FormData();
    good.append('picture', new Blob([PNG]), 'card.png');
    res = await t.get('/admin/news/1/picture', { method: 'POST', headers: { origin: ORIGIN, cookie: admin }, body: good });
    assert.equal(res.headers.get('location'), '/admin/news/1?note=picture');
    const pic = await t.get('/news/edgemods-is-in-private-testing/picture');
    assert.equal(pic.headers.get('content-type'), 'image/png');
    assert.match(await t.text('/news'), /<img src="\/news\/edgemods-is-in-private-testing\/picture\?v=/);
    const log = await (await t.get('/admin?tab=log', { headers: { cookie: admin } })).text();
    assert.match(log, /Published a news story/);
    assert.match(log, /Gave a news story a picture/);
  });

  test('back to a draft, then deleted only with the box ticked', async () => {
    await post(t, '/admin/news/1', admin, { action: 'unpublish' });
    assert.equal((await t.get('/news/edgemods-is-in-private-testing')).status, 404);
    assert.equal((await t.get('/news/edgemods-is-in-private-testing/picture')).status, 404);
    await post(t, '/admin/news/1', admin, { action: 'delete' });
    assert.ok((await (await t.get('/admin/news/1', { headers: { cookie: admin } })).text()).includes('EDGEmods opens for testers'), 'not deleted without the box');
    const res = await post(t, '/admin/news/1', admin, { action: 'delete', sure: 'yes' });
    assert.equal(res.headers.get('location'), '/admin?tab=news&note=story-deleted');
    assert.equal((await t.get('/admin/news/1', { headers: { cookie: admin } })).status, 303);
  });

  test('Trending: the most downloads in the last 7 days, most first, older ones not counted', async () => {
    assert.match(await t.text('/'), /No downloads in the last 7 days yet/);
    for (const cookie of [player, player2]) await t.get('/download/street-cred/1.0.0/street-cred-1.0.0.zip', { headers: { cookie } });
    await t.get('/download/pinned-hud/1.0.0/pinned-hud-1.0.0.zip', { headers: { cookie: player } });
    // An old download of core-lib, eight days ago, is left out.
    const someone = t.site.db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get().id;
    t.site.recordDownload(someone, 'core-lib', '1.3.0', 'core-lib-1.3.0.zip', new Date(Date.now() - 8 * 86_400_000));
    const api = await t.json('/api/v1/trending');
    assert.equal(api.days, 7);
    assert.deepEqual(api.mods.map((m) => [m.id, m.downloadsThisWeek]), [['street-cred', 2], ['pinned-hud', 1]]);
    const home = await t.text('/');
    assert.match(home, /<span class="id">04<\/span>Trending/);
    assert.match(home, /<ol class="trending"><li><a href="\/mods\/street-cred">Street Cred<\/a>/);
    assert.match(home, /<span class="id">05<\/span>Recently reviewed|<\/main>/);
  });
});
