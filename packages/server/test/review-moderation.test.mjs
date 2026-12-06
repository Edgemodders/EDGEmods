// RV4: moderating EDGEmod Reviews (docs/design.md, "Mod reviews"): players report a review, admins hide it (it leaves
// the score and its place says why) or show it again, every action lands in the log, and the overview flags a burst
// of reviews on one mod. Forms are sent as a browser without JavaScript sends them.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const ADMIN = { sub: 'google-oauth2|900', name: 'Ada', email: 'admin@example.com', email_verified: true };
const person = (n) => ({ sub: `google-oauth2|${n}`, name: `Player ${n}`, email: `p${n}@example.com`, email_verified: true });
const HOUR = 3_600_000;
const SCORES = { 1: 80, 2: 90, 3: 70, 4: 20, 5: 85 };
const TEXT = (n) => `Review number ${n}: I played with this mod for a week and here is what I think of it.`;

describe('EDGEmod Reviews moderation (RV4)', () => {
  let t;
  let tenant;
  let admin;
  const cookies = {};
  const ids = {};
  before(async () => {
    tenant = fakeTenant();
    t = await start({ tenant, admins: ['admin@example.com'] });
    admin = (await signIn(t, tenant, ADMIN, { method: 'google', username: 'ada' })).cookie;
    for (const n of Object.keys(SCORES)) {
      const cookie = (cookies[n] = (await signIn(t, tenant, person(n), { method: 'google', username: `Reviewer${n}` })).cookie);
      await t.get('/download/core-lib/1.2.0/core-lib-1.2.0.zip', { headers: { cookie } });
    }
    t.site.db.prepare('UPDATE downloads SET at = ?').run(new Date(Date.now() - 6 * HOUR).toISOString());
    for (const [n, score] of Object.entries(SCORES)) {
      const res = await t.get('/api/v1/mods/core-lib/review', {
        method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', cookie: cookies[n] }, body: JSON.stringify({ score, text: TEXT(n) }),
      });
      assert.equal(res.status, 200, `review ${n}`);
      ids[n] = (await res.json()).review.id;
    }
  });
  after(() => t.close());

  const text = async (path, cookie) => (await t.get(path, cookie ? { headers: { cookie } } : {})).text();
  const post = (path, cookie, fields) => t.get(path, {
    method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields),
  });
  const score = async () => (await t.json('/api/v1/mods/core-lib/reviews')).score;
  const card = async () => (await t.json('/api/v1/mods')).cards.find((c) => c.id === 'core-lib');

  test('Report shows on other people\'s reviews, for signed-in players only', async () => {
    const page = await text('/reviews/core-lib', cookies[1]);
    assert.match(page, new RegExp(`<form method="post" action="/reviews/core-lib/${ids[4]}/report">`));
    assert.doesNotMatch(page, new RegExp(`action="/reviews/core-lib/${ids[1]}/report"`), 'not on your own review');
    assert.match(page, /<summary>Report<\/summary>/);
    assert.match(page, /value="spam" required> Spam or advertising/);
    assert.doesNotMatch(await text('/reviews/core-lib'), /<summary>Report<\/summary>/, 'not for visitors');
    assert.match(await text('/reviews/recent', cookies[1]), new RegExp(`action="/reviews/core-lib/${ids[4]}/report"`), 'on Recently reviewed too');
  });

  test('a player reports a review: once while it is open, never their own, always with a reason', async () => {
    let res = await post(`/reviews/core-lib/${ids[4]}/report`, cookies[1], { reason: 'spam', note: 'Links to a shop\n<b>twice</b>' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/reviews/core-lib/${ids[4]}?note=reported`);
    assert.match(await text(`/reviews/core-lib/${ids[4]}?note=reported`, cookies[1]), /your report went to the EDGEmod Reviews admins/);
    res = await post(`/reviews/core-lib/${ids[4]}/report`, cookies[1], { reason: 'abuse' });
    assert.equal(res.headers.get('location'), `/reviews/core-lib/${ids[4]}?note=report-already`);
    assert.equal((await post(`/reviews/core-lib/${ids[1]}/report`, cookies[1], { reason: 'spam' })).status, 403, 'your own review');
    assert.equal((await post(`/reviews/core-lib/${ids[4]}/report`, cookies[1], { reason: 'because' })).status, 400);
    assert.equal((await post(`/reviews/street-cred/${ids[4]}/report`, cookies[1], { reason: 'spam' })).status, 404, 'the review of another mod');
    assert.equal((await post(`/reviews/core-lib/${ids[4]}/report`, undefined, { reason: 'spam' })).headers.get('location'),
      `/signin?return=%2Freviews%2Fcore-lib%2F${ids[4]}`, 'visitors sign in');

    const api = await t.get(`/api/v1/reviews/${ids[4]}/report`, {
      method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', cookie: cookies[2] }, body: JSON.stringify({ reason: 'fake' }),
    });
    assert.deepEqual(await api.json(), { sent: true });
    const visitor = await t.get(`/api/v1/reviews/${ids[4]}/report`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{"reason":"spam"}' });
    assert.equal(visitor.status, 401);

    const reports = await text('/admin?tab=reports', admin);
    assert.match(reports, />Reports \(2\)<\/a>/);
    assert.match(reports, new RegExp(`#${ids[4]} by Reviewer4 · score 20</small>`));
    assert.match(reports, /<b>Spam or advertising<\/b><small class="wrapnote">Links to a shop\n&lt;b&gt;twice&lt;\/b&gt;<\/small>/);
    assert.match(reports, /<b>Not a real opinion of the mod<\/b>/);
  });

  test('a hidden review leaves the score and says why', async () => {
    assert.equal((await score()).score, 69, '(80 + 90 + 70 + 20 + 85) / 5');
    assert.equal((await post(`/admin/reviews/${ids[4]}`, cookies[1], { action: 'hide', reason: 'spam' })).status, 403, 'players cannot');
    assert.equal((await post(`/admin/reviews/${ids[4]}`, admin, { action: 'hide', reason: 'nonsense' })).headers.get('location'), '/admin?tab=reviews&note=unknown');

    const res = await post(`/admin/reviews/${ids[4]}`, admin, { action: 'hide', reason: 'spam', from: 'reports', note: 'Shop links' });
    assert.equal(res.headers.get('location'), '/admin?tab=reports&note=review-hidden');
    const s = await score();
    assert.equal(s.score, 81, '(80 + 90 + 70 + 85) / 4');
    assert.equal(s.count, 4);
    assert.deepEqual(s.bands, { good: 3, mixed: 1, bad: 0 });
    assert.equal((await card()).score, 81, 'the cards follow');

    const own = await text(`/reviews/core-lib/${ids[4]}`);
    assert.match(own, /Hidden by the EDGEmod Reviews admins on [^:<]+: spam or advertising\. It does not count in the score\./);
    assert.doesNotMatch(own, /Review number 4/, 'no text');
    assert.doesNotMatch(own, /Shop links/, 'the note stays private');
    const api = await t.json(`/api/v1/reviews/${ids[4]}`);
    assert.equal(api.status, 'hidden');
    assert.equal(api.hiddenReason, 'spam');
    assert.equal(api.text, undefined);
    assert.equal(api.score, undefined);
    assert.doesNotMatch(await text('/reviews/core-lib'), /Review number 4/, 'gone from the mod\'s reviews');
    assert.doesNotMatch(await text('/reviews/recent'), /Review number 4/, 'and from Recently reviewed');
    assert.doesNotMatch(await text('/reviews/by/Reviewer4'), /Review number 4/, 'and from the reviewer\'s page');
    assert.match(await text('/reviews/core-lib', cookies[4]), /The admins hid your review of this mod, so it cannot be changed\./);
    assert.match(await text('/me?tab=reviews', cookies[4]), /spam or advertising\. It does not count in the score\./, 'My reviews says so');
    assert.equal((await post(`/reviews/core-lib/${ids[4]}/report`, cookies[3], { reason: 'spam' })).status, 404, 'a hidden review cannot be reported');

    const reports = await text('/admin?tab=reports', admin);
    assert.match(reports, />Reports \(0\)<\/a>/, 'both reports closed with it');
    assert.match(reports, /<td>Spam or advertising<\/td>\s*<td class="n left">just now<\/td><td>ada<\/td><td>Hid the review: Shop links<\/td>/);
    assert.match(await text('/admin?tab=log', admin), new RegExp(`<td>ada</td><td>Hid a review</td><td>#${ids[4]} by Reviewer4 on core-lib: spam or advertising \\(Shop links\\)</td>`));
  });

  test('admins find reviews and show a hidden one again', async () => {
    const all = await text('/admin?tab=reviews&q=core-lib', admin);
    const tab = all.slice(all.indexOf('id="tab-reviews"'), all.indexOf('id="tab-reports"'));
    assert.equal((tab.match(/<tr><td><a href="\/reviews\/core-lib\/\d+">/g) ?? []).length, 5);
    assert.match(tab, /<span class="st off">Hidden<\/span><small>spam or advertising · by ada · just now<\/small>/);
    assert.match(tab, /Show again/);
    assert.match(await text('/admin?tab=reviews&q=Reviewer2', admin), /Review number 2/);
    assert.match(await text(`/admin?tab=reviews&q=%23${ids[3]}`, admin), /Review number 3/);
    assert.match(await text('/admin?tab=reviews&q=nothing-like-this', admin), /No review matches\./);

    const res = await post(`/admin/reviews/${ids[4]}`, admin, { action: 'show' });
    assert.equal(res.headers.get('location'), '/admin?tab=reviews&note=review-shown');
    assert.equal((await score()).score, 69);
    assert.match(await text('/reviews/core-lib'), /Review number 4/);
    assert.equal((await post(`/admin/reviews/${ids[4]}`, admin, { action: 'show' })).headers.get('location'), '/admin?tab=reviews&note=unknown', 'it shows already');
    assert.match(await text('/admin?tab=log', admin), new RegExp(`<td>Showed a review again</td><td>#${ids[4]} by Reviewer4 on core-lib</td>`));
  });

  test('a withdrawn review that is hidden comes back withdrawn', async () => {
    const withdraw = await post('/reviews/core-lib/withdraw', cookies[3], { confirm: '1' });
    assert.equal(withdraw.status, 303);
    await post(`/admin/reviews/${ids[3]}`, admin, { action: 'hide', reason: 'personal' });
    assert.match(await text(`/reviews/core-lib/${ids[3]}`), /: it shared personal information\./);
    await post(`/admin/reviews/${ids[3]}`, admin, { action: 'show' });
    const back = await t.json(`/api/v1/reviews/${ids[3]}`);
    assert.equal(back.status, 'withdrawn');
    assert.equal((await score()).count, 4, 'still out of the score');
  });

  test('closing a report leaves the review as it was', async () => {
    await post(`/reviews/core-lib/${ids[5]}/report`, cookies[1], { reason: 'offtopic' });
    const reports = await text('/admin?tab=reports', admin);
    const id = new RegExp('action="/admin/review-reports/(\\d+)"').exec(reports)[1];
    assert.equal((await post(`/admin/review-reports/${id}`, cookies[1], { action: 'close' })).status, 403, 'players cannot');
    const res = await post(`/admin/review-reports/${id}`, admin, { action: 'close', note: 'It is about the mod' });
    assert.equal(res.headers.get('location'), '/admin?tab=reports&note=review-closed');
    assert.match(await text('/reviews/core-lib'), /Review number 5/);
    assert.match(await text('/admin?tab=log', admin), new RegExp(`<td>Closed a review report</td><td>#${id} on review #${ids[5]} \\(core-lib\\): It is about the mod</td>`));
  });

  test('the overview flags a burst of reviews on one mod', async () => {
    let overview = await text('/admin', admin);
    assert.match(overview, /<p class="label">Review bursts<\/p><div class="big">1<\/div>/);
    assert.match(overview, /<b>Core Lib<\/b><small>core-lib<\/small><\/td><td class="n">5<\/td>/);
    assert.match(overview, /href="\/admin\?tab=reviews&q=core-lib">Read them<\/a>/);
    t.site.db.prepare('UPDATE reviews SET created_at = ?').run(new Date(Date.now() - 25 * HOUR).toISOString());
    overview = await text('/admin', admin);
    assert.match(overview, /No mod has a burst of reviews\./);
  });
});
