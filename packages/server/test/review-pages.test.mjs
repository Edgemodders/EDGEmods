// RV2: EDGEmod Reviews' pages (docs/design.md, "Mod reviews"): the review home, a mod's reviews, writing and editing
// with the history, withdrawing, a reviewer's page and My reviews. Forms are sent as a browser without JavaScript
// sends them. The 5-hour wait and the minute between edits are passed by moving rows back in time in site.db.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const person = (n) => ({ sub: `google-oauth2|${n}`, name: `Player ${n}`, email: `p${n}@example.com`, email_verified: true });
const FIRST = 'Runs well with the latest game patch, and the new options are easy to find in the menu.';
const SECOND = 'After a week: still stable, and the update fixed the one clash I had with my HUD mods.';
const HOUR = 3_600_000;

describe('EDGEmod Reviews pages (RV2)', () => {
  let t;
  let tenant;
  const cookies = {};
  before(async () => {
    tenant = fakeTenant();
    t = await start({ tenant });
  });
  after(() => t.close());

  const as = async (n) => (cookies[n] ??= (await signIn(t, tenant, person(n), { method: 'google', username: `Reviewer${n}` })).cookie);
  const page = async (path, cookie) => {
    const res = await t.get(path, cookie ? { headers: { cookie } } : {});
    return { status: res.status, text: await res.text(), location: res.headers.get('location') };
  };
  const post = (path, cookie, fields) => t.get(path, {
    method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields),
  });
  const ready = async (n, mod, version) => {
    const cookie = await as(n);
    await t.get(`/download/${mod}/${version}/${mod}-${version}.zip`, { headers: { cookie } });
    t.site.db.prepare('UPDATE downloads SET at = ? WHERE user_id = ?').run(new Date(Date.now() - 6 * HOUR).toISOString(), `google-oauth2|${n}`);
    return cookie;
  };
  const ageReviews = () => t.site.db.prepare('UPDATE reviews SET updated_at = ?').run(new Date(Date.now() - 2 * 60_000).toISOString());

  test('the review site has its own header, and the main site links to it', async () => {
    const home = await page('/reviews');
    assert.equal(home.status, 200);
    assert.match(home.text, /<title>EDGEmod Reviews<\/title>/);
    assert.match(home.text, /class="rv-sub">Reviews</);
    assert.match(home.text, /Scored by <span>players<\/span>/);
    assert.match(home.text, /No reviews yet/);
    assert.match((await page('/')).text, /<a href="\/reviews">Reviews<\/a>/);

    const mod = await page('/reviews/core-lib');
    assert.equal(mod.status, 200);
    assert.match(mod.text, /<title>Core Lib: reviews · EDGEmod Reviews<\/title>/);
    assert.match(mod.text, /Not rated yet/);
    assert.match(mod.text, /0 of 3 reviews needed for a score/);
    assert.match(mod.text, /Sign in to review/);
    assert.equal((await page('/reviews/no-such-mod')).status, 404);
    assert.equal((await page('/reviews/spicy')).status, 403, 'an adult mod, for a visitor');
    assert.equal((await page('/reviews/core-lib?sort=constructor')).status, 200, 'an unknown sort is the default');
    assert.equal((await t.get('/api/v1/mods/core-lib/reviews?sort=constructor')).status, 200);
  });

  test('Write a Review says why not, until 5 hours after the download', async () => {
    const cookie = await as(1);
    let mod = await page('/reviews/core-lib', cookie);
    assert.match(mod.text, /Download the mod first/);
    assert.equal((await page('/reviews/core-lib/write')).location, '/signin?return=%2Freviews%2Fcore-lib%2Fwrite');

    await t.get('/download/core-lib/1.0.0/core-lib-1.0.0.zip', { headers: { cookie } });
    mod = await page('/reviews/core-lib', cookie);
    assert.match(mod.text, /You can review it from <time datetime="[^"]+" data-local>/);
    const gate = await page('/reviews/core-lib/write', cookie);
    assert.doesNotMatch(gate.text, /id="rvForm"/);
    const early = await post('/reviews/core-lib/write', cookie, { score: '80', text: FIRST });
    assert.equal(early.status, 403);
  });

  test('a player writes a review, edits it, and both versions show on the mod\'s reviews and on their page', async () => {
    const cookie = await ready(1, 'core-lib', '1.0.0');
    const form = await page('/reviews/core-lib/write', cookie);
    assert.match(form.text, /id="rvForm" method="post" action="\/reviews\/core-lib\/write"/);
    assert.match(form.text, /<option value="1.0.0" selected>/, 'the version they downloaded');
    assert.match(form.text, /Reviewer1/);

    let res = await post('/reviews/core-lib/write', cookie, { score: '82', version: '1.0.0', text: FIRST });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/reviews/core-lib?note=posted#mine');
    let mod = await page('/reviews/core-lib?note=posted', cookie);
    assert.match(mod.text, /Your review is posted\./);
    assert.match(mod.text, /id="mine"/);
    assert.match(mod.text, /<span class="tag c">You<\/span>/);
    assert.match(mod.text, /Edit your review/);
    assert.ok(mod.text.includes(FIRST));

    // Saving the same again adds nothing.
    res = await post('/reviews/core-lib/write', cookie, { score: '82', version: '1.0.0', text: FIRST });
    assert.equal(res.headers.get('location'), '/reviews/core-lib?note=unchanged#mine');

    ageReviews();
    res = await post('/reviews/core-lib/write', cookie, { score: '64', version: '1.2.0', text: SECOND });
    assert.equal(res.headers.get('location'), '/reviews/core-lib?note=edited#mine');
    mod = await page('/reviews/core-lib');
    assert.match(mod.text, /Edited just now/);
    assert.match(mod.text, /Edited 1 time · see the original and every edit/);
    assert.match(mod.text, /<b>Original<\/b>/);
    assert.match(mod.text, /<b>Edit 1<\/b>/);
    assert.match(mod.text, /score 82 → 64/);
    assert.ok(mod.text.includes(FIRST) && mod.text.includes(SECOND), 'the original and the edit, on the mod\'s reviews');

    const theirs = await page('/reviews/by/Reviewer1');
    assert.equal(theirs.status, 200);
    assert.ok(theirs.text.includes(FIRST) && theirs.text.includes(SECOND), 'and on their page');
    assert.match(theirs.text, /<b>1<\/b>review<\/span><span><b>64<\/b>average score given/);
    assert.doesNotMatch(theirs.text, /Player 1|p1@example\.com/, 'never the name or email');
    assert.equal((await page('/reviews/by/reviewer1')).location, '/reviews/by/Reviewer1', 'other capitals: the one address');
    assert.equal((await page('/reviews/by/nobody-here')).status, 404);

    const recent = await page('/reviews/recent');
    assert.match(recent.text, /<a class="rv-mod" href="\/reviews\/core-lib">Core Lib<\/a>/);
    assert.match((await page('/reviews/recent?band=good')).text, /No reviews here yet/);
    assert.match((await page('/reviews/recent?band=mixed')).text, /Core Lib/);
  });

  test('a problem comes back to the form with what was typed', async () => {
    const cookie = await ready(2, 'street-cred', '1.0.0');
    const res = await post('/reviews/street-cred/write', cookie, { score: '150', text: 'Too short, but kept.' });
    assert.equal(res.status, 400);
    const text = await res.text();
    assert.match(text, /role="alert">A score is a whole number from 1 to 100\./);
    assert.match(text, /Too short, but kept\.<\/textarea>/);
    const short = await post('/reviews/street-cred/write', cookie, { score: '70', text: 'Too short.' });
    assert.match(await short.text(), /A review needs at least 50 characters\./);
  });

  test('review text is plain text: markup and links show as text', async () => {
    const cookie = await ready(3, 'core-lib', '1.2.0');
    const evil = '<script>alert(1)</script> <a href="https://spam.example">cheap mods</a> and https://spam.example too, see.';
    assert.equal((await post('/reviews/core-lib/write', cookie, { score: '40', text: evil })).status, 303);
    const mod = await page('/reviews/core-lib');
    assert.doesNotMatch(mod.text, /<script>alert/);
    assert.doesNotMatch(mod.text, /href="https:\/\/spam/);
    assert.match(mod.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });

  test('withdrawing asks first, leaves the lists, and keeps the history at the review\'s own address', async () => {
    const cookie = await as(1);
    const id = t.site.db.prepare("SELECT id FROM reviews WHERE user_id = 'google-oauth2|1'").get().id;
    assert.match((await page('/reviews/core-lib/write', cookie)).text, /Withdraw my review/);
    let res = await post('/reviews/core-lib/withdraw', cookie, {});
    assert.equal(res.headers.get('location'), '/reviews/core-lib/write', 'not without the tick');
    res = await post('/reviews/core-lib/withdraw', cookie, { confirm: '1' });
    assert.equal(res.headers.get('location'), '/reviews/core-lib?note=withdrawn');

    const mod = await page('/reviews/core-lib?note=withdrawn', cookie);
    assert.match(mod.text, /Your review is withdrawn\./);
    assert.match(mod.text, /Write it again/);
    assert.ok(!mod.text.includes(SECOND), 'gone from the list');
    const own = await page(`/reviews/core-lib/${id}`);
    assert.equal(own.status, 200);
    assert.match(own.text, /Withdrawn by its author on/);
    assert.ok(own.text.includes(FIRST) && own.text.includes(SECOND), 'its history stays');
    assert.equal((await page(`/reviews/street-cred/${id}`)).status, 404, 'under its own mod only');
    assert.equal((await page('/reviews/core-lib/999999')).status, 404);

    const me = await page('/me?tab=reviews', cookie);
    assert.match(me.text, /My reviews \(1\)/);
    assert.match(me.text, /Withdrawn by its author/);
    assert.match(me.text, /Your public reviews page/);

    // Writing again brings it back as a new edit.
    ageReviews();
    res = await post('/reviews/core-lib/write', cookie, { score: '70', version: '1.2.0', text: SECOND });
    assert.equal(res.headers.get('location'), '/reviews/core-lib?note=posted#mine');
    assert.ok((await page('/reviews/core-lib')).text.includes(SECOND));
  });

  test('My reviews lists the mods ready to review and the ones still waiting', async () => {
    const cookie = await as(4);
    await t.get('/download/street-cred/1.0.0/street-cred-1.0.0.zip', { headers: { cookie } });
    let me = await page('/me?tab=reviews', cookie);
    assert.match(me.text, /Ready to review/);
    assert.match(me.text, /Street Cred<\/span><span class="dim">you can review it from <time/);
    t.site.db.prepare("UPDATE downloads SET at = ? WHERE user_id = 'google-oauth2|4'").run(new Date(Date.now() - 6 * HOUR).toISOString());
    me = await page('/me?tab=reviews', cookie);
    assert.match(me.text, /href="\/reviews\/street-cred\/write">Write a review/);
    assert.match(me.text, /Reviews you write show up here/);
  });

  test('a score shows from the third review, on the mod\'s reviews and the review home', async () => {
    // core-lib has two (players 1 and 3); a third gives it a score.
    const cookie = await ready(5, 'core-lib', '1.2.0');
    assert.equal((await post('/reviews/core-lib/write', cookie, { score: '91', text: FIRST })).status, 303);
    const mod = await page('/reviews/core-lib');
    assert.match(mod.text, /<span class="ms mixed lg">67<\/span>/, '(70 + 40 + 91) / 3');
    assert.match(mod.text, /Based on 3 reviews/);
    assert.match(mod.text, /version 1\.2\.0: <b>67<\/b> from 3 reviews/);
    const home = await page('/reviews');
    assert.match(home.text, /<a href="\/reviews\/core-lib"><b>Core Lib<\/b><\/a>/);
    assert.match(home.text, /<b>3<\/b>reviews<\/span><span><b>1<\/b>mod with a score/);
  });
});
