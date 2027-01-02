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

  // The owner, 2026-12-08: the review site sits in the main site's frame with the browse layout, a sub-bar under the
  // main bar, and the filters column on every review page.
  const framed = (text, label) => {
    assert.match(text, /<a href="\/reviews" aria-current="page">Reviews<\/a>/, `${label}: the main bar, Reviews current`);
    assert.match(text, /<nav class="subbar" aria-label="EDGEmod Reviews">/, `${label}: the sub-bar`);
    assert.match(text, /<form class="facets" id="facets" action="\/reviews" method="get" aria-label="Filters" data-filters>/, `${label}: the filters column`);
    assert.doesNotMatch(text, /<form[^>]*>(?:(?!<\/form>)[\s\S])*<form/, `${label}: no form inside another`);
  };

  test('the review site is part of the main site, with the browse layout, and the main site links to it', async () => {
    const home = await page('/reviews');
    assert.equal(home.status, 200);
    assert.match(home.text, /<title>EDGEmod Reviews<\/title>/);
    framed(home.text, '/reviews');
    assert.match(home.text, /<a href="\/reviews" aria-current="page">Latest reviews<\/a>/);
    assert.match(home.text, /<input class="search" id="q" name="q" type="search" form="facets"/, 'the search box joins the filters form');
    assert.match(home.text, /No reviews yet\. Download a mod, play it, and be the first\./);
    assert.match(home.text, /<span class="rv-stats">0 reviews · 0 rated · 0 reviewers<\/span>/);
    assert.doesNotMatch(home.text, /My reviews/, 'a visitor has no reviews of their own');
    assert.match((await page('/')).text, /<a href="\/reviews">Reviews<\/a>/);

    const how = await page('/reviews?view=how');
    assert.match(how.text, /<title>How scores work · EDGEmod Reviews<\/title>/);
    assert.match(how.text, /<a href="\/reviews\?view=how" aria-current="page">How scores work<\/a>/);
    assert.match(how.text, /75 to 100: favourable/);
    framed(how.text, 'how');

    const recent = await page('/reviews/recent?type=gameplay&band=good');
    assert.equal(recent.status, 301, 'Recently reviewed is Latest reviews now');
    assert.equal(recent.location, '/reviews?type=gameplay&band=good');

    const mod = await page('/reviews/core-lib');
    assert.equal(mod.status, 200);
    assert.match(mod.text, /<title>Core Lib: reviews · EDGEmod Reviews<\/title>/);
    framed(mod.text, 'a mod\'s reviews');
    assert.doesNotMatch(mod.text, /<nav class="subbar"[\s\S]*aria-current="page">(Latest reviews|Top rated|How scores work)</, 'no sub-bar link is current');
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

    framed(theirs.text, 'a reviewer\'s page');

    const recent = await page('/reviews');
    assert.match(recent.text, /<a class="rv-mod" href="\/reviews\/core-lib">Core Lib<\/a>/);
    assert.match((await page('/reviews?band=good')).text, /No reviews match\. Try fewer filters\./);
    assert.match((await page('/reviews?band=mixed')).text, /Core Lib/);
  });

  test('a problem comes back to the form with what was typed', async () => {
    const cookie = await ready(2, 'street-cred', '1.0.0');
    const res = await post('/reviews/street-cred/write', cookie, { score: '150', text: 'Too short, but kept.' });
    assert.equal(res.status, 400);
    const text = await res.text();
    assert.match(text, /role="alert">A score is a whole number from 1 to 100\./);
    assert.match(text, /Too short, but kept\.<\/textarea>/);
    framed(text, 'the write page');
    assert.match(text, /<a href="\/me\?tab=reviews">My reviews<\/a>/, 'signed in: My reviews in the sub-bar');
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

  test('a score shows from the third review, on the mod\'s reviews and Top rated', async () => {
    // core-lib has two (players 1 and 3); a third gives it a score.
    const cookie = await ready(5, 'core-lib', '1.2.0');
    assert.equal((await post('/reviews/core-lib/write', cookie, { score: '91', text: FIRST })).status, 303);
    const mod = await page('/reviews/core-lib');
    assert.match(mod.text, /<span class="ms mixed lg">67<\/span>/, '(70 + 40 + 91) / 3');
    assert.match(mod.text, /Based on 3 reviews/);
    assert.match(mod.text, /version 1\.2\.0: <b>67<\/b> from 3 reviews/);
    const top = await page('/reviews?view=top');
    assert.match(top.text, /<title>Top rated · EDGEmod Reviews<\/title>/);
    framed(top.text, 'Top rated');
    assert.match(top.text, /<td class="n">1<\/td><td><span class="ms mixed sm">67<\/span><\/td><td><a href="\/reviews\/core-lib"><b>Core Lib<\/b><\/a>/);
    assert.match(top.text, /<span class="count">1 rated mod<\/span>/, 'only mods with a score');
    assert.match(top.text, /<input type="hidden" name="view" value="top">/, 'the filters stay on Top rated');
    assert.match(top.text, /<legend>Score<\/legend><label><input type="checkbox" name="score" value="mixed">Mixed<small>1<\/small>/, 'the mod\'s score, without Not rated yet');
    assert.match(top.text, /<span class="rv-stats">3 reviews · 1 rated · 3 reviewers<\/span>/);
  });

  // RV3's own test: clicking a card's score opens the mod's reviews; Recently reviewed filtered by type and score
  // lists the right ones. By now core-lib (Utility) has 70, 40 and 91, so 67; street-cred (Gameplay) gets one review.
  test('RV3: scores on cards and mod pages, Highest rated, the Score filter, Recently reviewed with the filters', async () => {
    const cookie = await as(4); // downloaded street-cred 6 hours ago, in the My reviews test
    const THIRD = 'Progression feels fair now, and the balance changes made the early game fun again for me.';
    assert.equal((await post('/reviews/street-cred/write', cookie, { score: '85', text: THIRD })).status, 303);

    const names = (text) => [...text.matchAll(/<a class="name" href="\/mods\/([^"]+)">/g)].map((m) => m[1]);
    const browse = await page('/mods');
    assert.match(browse.text, /<a class="ms mixed card-score" href="\/reviews\/core-lib" title="67, mixed, from 3 reviews" aria-label="Reviews: 67, mixed, from 3 reviews">67<\/a>/);
    assert.match(browse.text, /<a class="ms none card-score" href="\/reviews\/street-cred" title="Not rated yet: 1 of 3 reviews"[^>]*>–<\/a>/);
    const scoreHref = /<a class="ms mixed card-score" href="([^"]+)"/.exec(browse.text)[1];
    const opened = await page(scoreHref);
    assert.equal(opened.status, 200, 'the card\'s score opens the mod\'s reviews');
    assert.match(opened.text, /<title>Core Lib: reviews · EDGEmod Reviews<\/title>/);

    assert.deepEqual(names((await page('/mods?sort=rated')).text), ['core-lib', 'street-cred', 'pinned-hud'], 'rated first, then by how many reviews');
    assert.match(browse.text, /<option value="rated">Highest rated<\/option>/);
    assert.match(browse.text, /<legend>Score<\/legend><label><input type="checkbox" name="score" value="mixed">Mixed<small>1<\/small><\/label><label><input type="checkbox" name="score" value="none">Not rated yet<small>2<\/small>/);
    const mixed = await page('/mods?score=mixed');
    assert.deepEqual(names(mixed.text), ['core-lib']);
    assert.match(mixed.text, /Score: Mixed <span aria-label="Remove">/);
    assert.deepEqual(names((await page('/mods?score=none')).text).sort(), ['pinned-hud', 'street-cred']);
    assert.deepEqual(names((await page('/mods?score=good&score=mixed')).text), ['core-lib'], 'bands: any of them');

    assert.match((await page('/mods/core-lib')).text, /<a class="rv-modscore" href="\/reviews\/core-lib"[^>]*><span class="ms mixed sm">67<\/span><span>Mixed · 3 reviews<\/span>/);
    assert.match((await page('/mods/street-cred')).text, /<span class="ms none sm">–<\/span><span>Not rated yet · 1 review<\/span>/);
    const api = await (await t.get('/api/v1/mods?sort=rated')).json();
    assert.deepEqual(api.cards.map((c) => [c.id, c.score, c.band, c.reviews]), [['core-lib', 67, 'mixed', 3], ['street-cred', null, null, 1], ['pinned-hud', null, null, 0]]);

    // Recently reviewed: the reviewed mod's type, the review's own score band, the search.
    const ids = (text) => [...text.matchAll(/<article class="rv-item[^"]*" id="r(\d+)">/g)].map((m) => Number(m[1]));
    const idOf = (n, mod) => t.site.db.prepare('SELECT id FROM reviews WHERE user_id = ? AND mod_id = ?').get(`google-oauth2|${n}`, mod).id;
    let recent = await page('/reviews?type=gameplay&band=good');
    assert.deepEqual(ids(recent.text), [idOf(4, 'street-cred')]);
    assert.match(recent.text, /<input type="checkbox" name="type" value="gameplay" checked>Gameplay<small>1<\/small>/);
    assert.match(recent.text, /Favourable reviews <span aria-label="Remove">/);
    // The sub-bar keeps the filters both lists share, and not the review's own score.
    assert.match(recent.text, /<a href="\/reviews\?view=top&amp;type=gameplay">Top rated<\/a>/);
    recent = await page('/reviews?type=utility&band=bad');
    assert.deepEqual(ids(recent.text), [idOf(3, 'core-lib')], 'the 40');
    assert.deepEqual(ids((await page('/reviews?type=utility&band=good')).text), [idOf(5, 'core-lib')], 'the 91');
    assert.deepEqual(ids((await page('/reviews?q=week')).text), [idOf(1, 'core-lib')], 'review text');
    assert.deepEqual(ids((await page('/reviews?q=street')).text), [idOf(4, 'street-cred')], 'mod names');
    assert.deepEqual(ids((await page('/reviews?q=100%25')).text), [], 'LIKE\'s own characters are not wildcards');
    const json = await (await t.get('/api/v1/reviews/recent?type=gameplay&band=good')).json();
    assert.equal(json.total, 1);
    assert.deepEqual(json.bands, { good: 1, mixed: 0, bad: 0 });

    // Latest reviews' sort, in the page and the API: the 91 and the 85 lead, the 40 ends.
    const scores = (text) => [...text.matchAll(/<article class="rv-item[^"]*" id="r\d+">\s*<span class="ms [a-z]+ md">(\d+)<\/span>/g)].map((m) => Number(m[1]));
    const highest = scores((await page('/reviews?sort=highest')).text);
    assert.deepEqual(highest.slice(0, 2), [91, 85]);
    assert.equal(highest.at(-1), 40);
    assert.equal(scores((await page('/reviews?sort=lowest')).text)[0], 40);
    assert.equal((await (await t.get('/api/v1/reviews/recent?sort=highest')).json()).reviews[0].score, 91);
    assert.equal((await page('/reviews?sort=constructor')).status, 200, 'an unknown sort is the default');

    // Top rated: the browse filters on the mods with a score; Score by the mod's own.
    const rows = (text) => [...text.matchAll(/<a href="\/reviews\/([^"]+)"><b>/g)].map((m) => m[1]);
    assert.deepEqual(rows((await page('/reviews?view=top')).text), ['core-lib'], 'street-cred has 1 review: no score yet');
    assert.deepEqual(rows((await page('/reviews?view=top&type=gameplay')).text), []);
    assert.deepEqual(rows((await page('/reviews?view=top&score=good')).text), []);
    assert.deepEqual(rows((await page('/reviews?view=top&score=mixed&type=utility')).text), ['core-lib']);
    assert.match((await page('/reviews?view=top&score=good')).text, /No rated mods match\. Try fewer filters\./);

    const home = await page('/');
    assert.match(home.text, /<span class="id">05<\/span>Recently reviewed<\/h2>/, 'after 03 News and 04 Trending (2027-01-02)');
    assert.match(home.text, /<a class="rv-mod" href="\/reviews\/street-cred">Street Cred<\/a>/, 'the newest review on top');
  });
});
