// RV1: EDGEmod Reviews' rules, data and score through the API (docs/design.md, "Mod reviews"). The 5-hour wait and
// the minute between edits are tested by moving rows back in time in site.db.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Reviews } from '../dist/index.js';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const person = (n) => ({ sub: `google-oauth2|${n}`, name: `Player ${n}`, email: `p${n}@example.com`, email_verified: true });
const BOB = { sub: 'github|20', nickname: 'bob', name: 'Bob', email: 'bob@example.com', email_verified: true }; // street-cred's author
const TEXT = 'Runs well with the latest game patch, and the new options are easy to find in the menu.';
const HOUR = 3_600_000;

describe('EDGEmod Reviews (RV1)', () => {
  let t;
  let tenant;
  const cookies = {};
  before(async () => {
    tenant = fakeTenant();
    t = await start({ tenant });
  });
  after(() => t.close());

  const as = async (n) => (cookies[n] ??= (await signIn(t, tenant, person(n), { method: 'google', username: `player${n}` })).cookie);
  const send = (path, cookie, body, headers = {}) => t.get(path, {
    method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body ?? {}),
  });
  const getJson = async (path, cookie) => (await t.get(path, cookie ? { headers: { cookie } } : {})).json();
  const download = (cookie, mod, version) => t.get(`/download/${mod}/${version}/${mod}-${version}.zip`, { headers: { cookie } });
  /** Moves a person's downloads (and so the 5-hour clock) back in time. */
  const age = (n, hours) => t.site.db.prepare('UPDATE downloads SET at = ? WHERE user_id = ?').run(new Date(Date.now() - hours * HOUR).toISOString(), `google-oauth2|${n}`);
  /** Moves a review's newest save back, past the minute between edits. */
  const ageReview = (id) => t.site.db.prepare('UPDATE reviews SET updated_at = ? WHERE id = ?').run(new Date(Date.now() - 2 * 60_000).toISOString(), id);
  /** Signs in, downloads the mod and waits the 5 hours. */
  const ready = async (n, mod, version) => {
    const cookie = await as(n);
    await download(cookie, mod, version);
    age(n, 6);
    return cookie;
  };

  test('a review needs a download 5 hours before', async () => {
    assert.equal((await getJson('/api/v1/mods/core-lib/reviews')).you.status, 'sign-in');
    assert.equal((await send('/api/v1/mods/core-lib/review', undefined, { score: 80, text: TEXT })).status, 401);

    const cookie = await as(1);
    let res = await send('/api/v1/mods/core-lib/review', cookie, { score: 80, text: TEXT });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, 'download');

    await download(cookie, 'core-lib', '1.0.0');
    res = await send('/api/v1/mods/core-lib/review', cookie, { score: 80, text: TEXT });
    assert.equal(res.status, 403);
    const wait = await res.json();
    assert.equal(wait.error, 'wait');
    assert.ok(Math.abs(Date.parse(wait.readyAt) - (Date.now() + 5 * HOUR)) < 60_000, 'ready 5 hours after the download');
    assert.match(wait.message, /You can review it at \d{4}-\d\d-\d\d \d\d:\d\d \(UTC\), 5 hours after your first download\./);
    assert.equal((await getJson('/api/v1/mods/core-lib/reviews', cookie)).you.status, 'wait');

    age(1, 4.9);
    assert.equal((await send('/api/v1/mods/core-lib/review', cookie, { score: 80, text: TEXT })).status, 403, 'still 6 minutes to go');
    age(1, 5.1);
    const you = (await getJson('/api/v1/mods/core-lib/reviews', cookie)).you;
    assert.deepEqual(you, { status: 'can', version: '1.0.0' }, 'the version they downloaded, not the newest');
    res = await send('/api/v1/mods/core-lib/review', cookie, { score: 80, text: TEXT });
    assert.equal(res.status, 200);
    const { review, changed } = await res.json();
    assert.equal(changed, true);
    assert.equal(review.by, 'player1');
    assert.equal(review.version, '1.0.0');
    assert.equal(review.score, 80);
    assert.equal(review.band, 'good');
    assert.equal(review.edits, 0);
    assert.equal(review.history.length, 1);
    assert.equal(JSON.stringify(review).includes('p1@example.com'), false, 'never the email');
    assert.equal(JSON.stringify(review).includes('Player 1'), false, 'never the name');
    assert.equal((await getJson('/api/v1/mods/core-lib/reviews', cookie)).you.status, 'edit');
  });

  test('a mod\'s author cannot review it', async () => {
    const { cookie } = await signIn(t, tenant, BOB, { method: 'github', username: 'bob' });
    await download(cookie, 'street-cred', '1.0.0');
    t.site.db.prepare('UPDATE downloads SET at = ? WHERE user_id = ?').run(new Date(Date.now() - 6 * HOUR).toISOString(), 'github|20');
    const res = await send('/api/v1/mods/street-cred/review', cookie, { score: 100, text: TEXT });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'own', message: 'You made this mod, so you cannot review it.' });
    assert.equal((await getJson('/api/v1/mods/street-cred/reviews', cookie)).you.status, 'own');
  });

  test('what a review holds: a whole score from 1 to 100, a version of the mod, 50 to 5,000 characters', async () => {
    const cookie = await ready(2, 'core-lib', '1.2.0');
    for (const score of [0, 101, 50.5, 'abc', null, -5]) {
      const res = await send('/api/v1/mods/core-lib/review', cookie, { score, text: TEXT });
      assert.equal(res.status, 400, String(score));
      assert.equal((await res.json()).error, 'score');
    }
    const short = await send('/api/v1/mods/core-lib/review', cookie, { score: 60, text: 'x'.repeat(49) });
    assert.deepEqual(await short.json(), { error: 'text-short', message: 'A review needs at least 50 characters.' });
    assert.equal((await (await send('/api/v1/mods/core-lib/review', cookie, { score: 60, text: 'x'.repeat(5001) })).json()).error, 'text-long');
    assert.equal((await (await send('/api/v1/mods/core-lib/review', cookie, { score: 60, version: '1.3.0', text: TEXT })).json()).error, 'version', 'a release that does not show');
    assert.equal((await (await send('/api/v1/mods/core-lib/review', cookie, { score: 60, version: '9.9.9', text: TEXT })).json()).error, 'version');
    // Characters as people count them: 47 emoji and one blank line are 49, however many UTF-16 units, control
    // characters and spare line ends were sent.
    assert.equal((await send('/api/v1/mods/core-lib/review', cookie, { score: 60, text: '🙂'.repeat(24) + '\u0007\r\n\r\n\r\n\r\n' + '🙂'.repeat(23) })).status, 400, 'control characters and spare lines do not count');
    const ok = await send('/api/v1/mods/core-lib/review', cookie, { score: '60', version: '1.0.0', text: `  First line.\r\n\r\n\r\n\r\nSecond\u0007 line. ${TEXT}  ` });
    assert.equal(ok.status, 200);
    const { review } = await ok.json();
    assert.equal(review.score, 60);
    assert.equal(review.band, 'mixed');
    assert.equal(review.version, '1.0.0');
    assert.equal(review.text, `First line.\n\nSecond line. ${TEXT}`);
  });

  test('an edit keeps the original: every revision stays, at most one a minute', async () => {
    const cookie = await ready(3, 'pinned-hud', '1.0.0');
    const first = (await (await send('/api/v1/mods/pinned-hud/review', cookie, { score: 82, text: TEXT })).json()).review;
    const soon = await send('/api/v1/mods/pinned-hud/review', cookie, { score: 70, text: TEXT });
    assert.equal(soon.status, 429);
    assert.equal((await soon.json()).error, 'limit-edit');
    const same = await (await send('/api/v1/mods/pinned-hud/review', cookie, { score: 82, text: TEXT })).json();
    assert.equal(same.changed, false, 'the same review again is no edit');
    ageReview(first.id);
    const edited = (await (await send('/api/v1/mods/pinned-hud/review', cookie, { score: 70, text: `${TEXT} Less so after the last patch.` })).json()).review;
    assert.equal(edited.id, first.id, 'one review per person per mod');
    assert.equal(edited.edits, 1);
    assert.equal(edited.score, 70);
    assert.deepEqual(edited.history.map((r) => [r.n, r.score]), [[1, 82], [2, 70]]);
    assert.equal(edited.history[0].text, TEXT, 'the original as it was');
    const own = await getJson(`/api/v1/reviews/${first.id}`);
    assert.deepEqual(own.history.map((r) => r.score), [82, 70], 'public at its address');
    assert.equal(t.site.db.prepare('SELECT count(*) AS n FROM review_revisions WHERE review_id = ?').get(first.id).n, 2);
  });

  test('a mod has a score from its third review; the newest version has its own', async () => {
    // core-lib has player1 (80, 1.0.0) and player2 (60, 1.0.0) so far.
    let page = await getJson('/api/v1/mods/core-lib/reviews');
    assert.equal(page.score.count, 2);
    assert.equal(page.score.score, null, 'not rated yet');
    assert.equal(page.score.needed, 3);
    const cookie = await ready(4, 'core-lib', '1.2.0');
    await send('/api/v1/mods/core-lib/review', cookie, { score: 45, text: TEXT });
    page = await getJson('/api/v1/mods/core-lib/reviews');
    assert.equal(page.score.count, 3);
    assert.equal(page.score.score, 62, 'the rounded average of 80, 60 and 45');
    assert.equal(page.score.band, 'mixed');
    assert.deepEqual(page.score.bands, { good: 1, mixed: 1, bad: 1 });
    assert.deepEqual(page.score.version, { version: '1.2.0', score: null, count: 1 }, 'only one review is about 1.2.0');
    assert.equal(page.total, 3);
    assert.equal(page.reviews[0].by, 'player4', 'newest first');
    assert.deepEqual((await getJson('/api/v1/mods/core-lib/reviews?sort=highest')).reviews.map((r) => r.score), [80, 60, 45]);
    assert.deepEqual((await getJson('/api/v1/mods/core-lib/reviews?sort=lowest')).reviews.map((r) => r.score), [45, 60, 80]);
    assert.deepEqual((await getJson('/api/v1/mods/core-lib/reviews?version=1.2.0')).reviews.map((r) => r.by), ['player4']);
  });

  test('withdrawing leaves the score and the lists; the review keeps its history at its address and can come back', async () => {
    const cookie = await as(4);
    const id = (await getJson('/api/v1/mods/core-lib/reviews')).reviews.find((r) => r.by === 'player4').id;
    assert.equal((await send(`/api/v1/reviews/${id}/withdraw`, await as(1))).status, 403, 'not someone else\'s');
    const res = await send(`/api/v1/reviews/${id}/withdraw`, cookie);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).review.status, 'withdrawn');
    const page = await getJson('/api/v1/mods/core-lib/reviews');
    assert.equal(page.score.count, 2);
    assert.equal(page.score.score, null);
    assert.equal(page.reviews.some((r) => r.id === id), false);
    assert.equal((await getJson('/api/v1/reviews/recent')).reviews.some((r) => r.id === id), false);
    const own = await getJson(`/api/v1/reviews/${id}`);
    assert.equal(own.status, 'withdrawn');
    assert.ok(own.withdrawnAt);
    assert.equal(own.history.length, 1);
    assert.equal((await getJson('/api/v1/me/reviews', cookie)).reviews.find((r) => r.id === id).status, 'withdrawn');
    ageReview(id);
    const back = (await (await send('/api/v1/mods/core-lib/review', cookie, { score: 50, text: TEXT })).json()).review;
    assert.equal(back.status, 'shown');
    assert.equal(back.withdrawnAt, undefined);
    assert.deepEqual(back.history.map((r) => r.score), [45, 50]);
    assert.equal((await getJson('/api/v1/mods/core-lib/reviews')).score.score, 63, 'the rounded average of 80, 60 and 50');
  });

  test('Recently reviewed: newest revision first, filtered by band', async () => {
    const recent = await getJson('/api/v1/reviews/recent');
    assert.equal(recent.reviews[0].by, 'player4', 'the last save is on top');
    assert.ok(recent.reviews.every((r, i, all) => i === 0 || all[i - 1].updatedAt >= r.updatedAt));
    assert.equal(recent.reviews[0].modName, 'Core Lib');
    assert.deepEqual((await getJson('/api/v1/reviews/recent?band=good')).reviews.map((r) => r.score), [80]);
    assert.ok((await getJson('/api/v1/reviews/recent?band=mixed')).reviews.every((r) => r.score >= 50 && r.score < 75));
    assert.equal((await getJson('/api/v1/reviews/recent?band=bad')).total, 0);
  });

  test('a reviewer\'s page shows only the username, their reviews and average', async () => {
    const page = await getJson('/api/v1/users/PLAYER2/reviews');
    assert.equal(page.username, 'player2');
    assert.equal(page.total, 1);
    assert.equal(page.average, 60);
    for (const secret of ['google-oauth2', 'p2@example.com', 'Player 2']) assert.equal(JSON.stringify(page).includes(secret), false, secret);
    assert.equal((await t.get('/api/v1/users/nobody-here/reviews')).status, 404);
  });

  test('My reviews: mine, the mods ready to review and the ones waiting', async () => {
    const cookie = await as(5);
    await download(cookie, 'street-cred', '1.0.0');
    await download(cookie, 'pinned-hud', '1.0.0');
    t.site.db.prepare('UPDATE downloads SET at = ? WHERE user_id = ? AND mod_id = ?').run(new Date(Date.now() - 6 * HOUR).toISOString(), 'google-oauth2|5', 'street-cred');
    const mine = await getJson('/api/v1/me/reviews', cookie);
    assert.deepEqual(mine.reviews, []);
    assert.deepEqual(mine.ready, [{ mod: 'street-cred', name: 'Street Cred' }]);
    assert.equal(mine.waiting.length, 1);
    assert.equal(mine.waiting[0].mod, 'pinned-hud');
    assert.equal((await t.get('/api/v1/me/reviews')).status, 401);
  });

  test('reviews leave with their mod, and adult mods\' reviews need the adult setting', async () => {
    assert.equal((await t.get('/api/v1/mods/unchecked/reviews')).status, 404);
    assert.equal((await t.get('/api/v1/mods/spicy/reviews')).status, 404);
    const cookie = await as(6);
    assert.equal((await send('/api/v1/mods/spicy/review', cookie, { score: 90, text: TEXT })).status, 404);
    t.site.setModeration('pinned-hud', 'hidden', 'admin');
    try {
      assert.equal((await t.get('/api/v1/mods/pinned-hud/reviews')).status, 404);
      assert.equal((await getJson('/api/v1/reviews/recent')).reviews.some((r) => r.mod === 'pinned-hud'), false);
      assert.equal((await getJson('/api/v1/users/player3/reviews')).total, 0);
    } finally {
      t.site.setModeration('pinned-hud', 'visible', 'admin');
    }
    assert.equal((await getJson('/api/v1/users/player3/reviews')).total, 1);
  });

  test('writes through the cookie must come from EDGEmods\' own pages', async () => {
    const res = await send('/api/v1/mods/street-cred/review', await as(5), { score: 70, text: TEXT }, { origin: 'https://evil.test', accept: 'application/json' });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, 'cross-site');
  });

  test('a deleted account\'s reviews go, and the score is worked out again; My data has them', async () => {
    const cookie = await ready(7, 'core-lib', '1.0.0');
    await send('/api/v1/mods/core-lib/review', cookie, { score: 100, text: TEXT });
    assert.equal((await getJson('/api/v1/mods/core-lib/reviews')).score.score, 73, 'the rounded average of 80, 60, 50 and 100');
    const data = await (await t.get('/me/data', { headers: { cookie } })).json();
    assert.deepEqual(data.reviews.map((r) => [r.mod, r.history[0].score]), [['core-lib', 100]]);
    t.site.deleteUser('google-oauth2|7');
    assert.equal((await getJson('/api/v1/mods/core-lib/reviews')).score.score, 63);
    assert.equal(t.site.db.prepare('SELECT count(*) AS n FROM review_revisions r LEFT JOIN reviews v ON v.id = r.review_id WHERE v.id IS NULL').get().n, 0, 'no revisions left behind');
  });

  test('at most 10 new reviews a day', async () => {
    const reviews = new Reviews(t.site.db, t.catalog);
    const user = t.site.upsertUser({ id: 'google-oauth2|8', name: 'Eight', emailVerified: true });
    t.site.setUsername(user.id, 'player8', 0);
    const me = t.site.user(user.id);
    const long = new Date(Date.now() - 6 * HOUR);
    for (let i = 0; i < 11; i++) t.site.recordDownload(user.id, `mod-${i}`, '1.0.0', 'f.zip', long);
    for (let i = 0; i < 10; i++) assert.ok('review' in reviews.write(me, { id: `mod-${i}`, versions: ['1.0.0'] }, { score: 70, text: TEXT }), `review ${i + 1}`);
    assert.deepEqual(reviews.write(me, { id: 'mod-10', versions: ['1.0.0'] }, { score: 70, text: TEXT }), { problem: 'limit-day' });
    assert.ok('review' in reviews.write(me, { id: 'mod-10', versions: ['1.0.0'] }, { score: 70, text: TEXT }, new Date(Date.now() + 86_400_000 + 1000)), 'a day later');
  });
});
