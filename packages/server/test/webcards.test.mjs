// From the web, stored (src/webcards.ts): what is kept and left out, the cards a run keeps, hides and removes, the
// search over them, and the Perplexity client against a stand-in.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { leftOut, MISSED_HIDE, searchWeb, SiteStore, siteOf, WebCards, WebSearchError } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'edgemods-webcards-'));
let clock = new Date('2027-01-02T10:00:00Z');
const store = new SiteStore(join(dir, 'site.db'));
after(() => {
  store.db.close();
  rmSync(dir, { recursive: true, force: true });
});
const cards = new WebCards(store.db, () => clock);
const r = (url, title, snippet = 'A mod for Cyberpunk 2077.') => ({ url, title, snippet });

describe('what is kept', () => {
  test('Nexus Mods never, the do-not-refer list, addresses that are not web pages, adult pages', () => {
    assert.equal(leftOut(r('https://www.nexusmods.com/cyberpunk2077/mods/107', 'CET')), 'Nexus Mods is never kept');
    assert.equal(leftOut(r('https://staticdelivery.nexusmods.com/x.zip', 'x')), 'Nexus Mods is never kept');
    assert.equal(leftOut(r('https://github.com/a/boots', 'Boots'), ['github.com']), 'on the do-not-refer list');
    assert.equal(leftOut(r('javascript:alert(1)', 'x')), 'not a web address');
    assert.equal(leftOut(r('https://example.com/a', 'NSFW body')), 'reads as adult');
    assert.equal(leftOut(r('https://example.com/a', '  ')), 'no title');
    assert.equal(leftOut(r('https://github.com/a/boots', 'Neon Boots')), undefined);
    assert.equal(siteOf('https://www.GitHub.com/a'), 'github.com');
  });
});

describe('a run of an entry\'s search', () => {
  test('keeps what may be kept, once per address, with the entry it was found under', () => {
    const out = cards.record('clothing/shoes', [
      r('https://github.com/a/neon-boots', 'Neon Boots', 'Glowing boots for V.'),
      r('https://github.com/a/neon-boots', 'Neon Boots (again)'),
      r('https://www.nexusmods.com/cyberpunk2077/mods/1', 'Boots on Nexus'),
      r('https://example.com/kicks', 'Street Kicks', 'Sneakers for Night City.'),
    ]);
    assert.equal(out.kept, 2);
    assert.deepEqual(out.leftOut.map((x) => x.why), ['Nexus Mods is never kept']);
    const c = cards.card('https://github.com/a/neon-boots');
    assert.deepEqual([c.site, c.title, c.entries], ['github.com', 'Neon Boots', ['clothing/shoes']]);
    assert.equal(cards.counts().shown, 2);
  });

  test('the same page under a second entry carries both', () => {
    cards.record('clothing', [r('https://github.com/a/neon-boots', 'Neon Boots', 'Glowing boots for V.')]);
    assert.deepEqual(cards.card('https://github.com/a/neon-boots').entries, ['clothing', 'clothing/shoes']);
  });

  test('a card the searches stop finding is hidden after three runs and removed after six', () => {
    for (let i = 0; i < MISSED_HIDE; i++) cards.record('clothing/shoes', [r('https://github.com/a/neon-boots', 'Neon Boots')]);
    assert.ok(!cards.search({ entries: ['clothing/shoes'] }).some((c) => c.url === 'https://example.com/kicks'), 'hidden');
    assert.ok(cards.card('https://example.com/kicks'), 'still kept');
    let removed = 0;
    for (let i = 0; i < MISSED_HIDE; i++) removed += cards.record('clothing/shoes', [r('https://github.com/a/neon-boots', 'Neon Boots')]).removed;
    assert.equal(removed, 1);
    assert.equal(cards.card('https://example.com/kicks'), undefined);
  });
});

describe('the search over the cards', () => {
  test('by words, and by entry, a type taking its subcategories', () => {
    clock = new Date('2027-01-02T11:00:00Z');
    cards.record('vehicles/cars', [r('https://example.org/quadra', 'Quadra Turbo-R restyle', 'A new look for the Quadra car.')]);
    assert.deepEqual(cards.search({ words: 'quadra' }).map((c) => c.title), ['Quadra Turbo-R restyle']);
    assert.deepEqual(cards.search({ words: 'neon boo' }).map((c) => c.title), ['Neon Boots'], 'a word being typed matches');
    assert.deepEqual(cards.search({ entries: ['vehicles'] }).map((c) => c.title), ['Quadra Turbo-R restyle']);
    assert.deepEqual(cards.search({ entries: ['clothing/shoes'] }).map((c) => c.title), ['Neon Boots']);
    assert.deepEqual(cards.search().map((c) => c.title), ['Quadra Turbo-R restyle', 'Neon Boots'], 'newest first');
    assert.deepEqual(cards.search({ words: '"; DROP TABLE web_cards; --' }), [], 'words are words');
  });
});

describe('Perplexity\'s Search API', () => {
  test('one POST with the key, at most 20 results, Nexus left out in the call', async () => {
    const calls = [];
    const fake = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: 'x', results: [{ title: 'Neon Boots', url: 'https://github.com/a/neon-boots', snippet: 'Glowing boots.', date: null }] }), { headers: { 'content-type': 'application/json' } });
    };
    const res = await searchWeb('Cyberpunk 2077 shoes boots sneakers mod', { key: 'pplx-test', fetch: fake, maxResults: 50 });
    assert.deepEqual(res, [{ title: 'Neon Boots', url: 'https://github.com/a/neon-boots', snippet: 'Glowing boots.' }]);
    assert.equal(calls[0].url, 'https://api.perplexity.ai/search');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.authorization, 'Bearer pplx-test');
    assert.deepEqual(JSON.parse(calls[0].init.body), { query: 'Cyberpunk 2077 shoes boots sneakers mod', max_results: 20, search_domain_filter: ['-nexusmods.com'] });
  });

  test('its refusals in its own words', async () => {
    const fake = async () => new Response(JSON.stringify({ error: { message: 'Invalid API key', type: 'invalid_api_key', code: 401 } }), { status: 401 });
    await assert.rejects(searchWeb('q', { key: 'bad', fetch: fake }), (e) => e instanceof WebSearchError && e.status === 401 && e.message === 'Invalid API key');
  });
});
