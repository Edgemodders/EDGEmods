// The taxonomy (src/taxonomy.ts): every type has its entry, every subcategory's tags follow the format's tag rules, a
// mod's subcategories come from its tags (none is fine), and the scheduled searches cover each type and subcategory.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { LIMITS, MOD_TYPES, TAG_PATTERN, TAXONOMY, searchQueries, subcategoriesOf, subcategory, typeEntry } from '../dist/index.js';

describe('the taxonomy', () => {
  test('one entry per mod type, in no other order than the format\'s list', () => {
    assert.deepEqual(TAXONOMY.map((t) => t.type).sort(), [...MOD_TYPES].sort());
  });

  test('each subcategory has a unique key under its type, words, and tags the format accepts', () => {
    const keys = new Set();
    for (const t of TAXONOMY) {
      for (const s of t.subs) {
        assert.ok(s.key.startsWith(`${t.type}/`), s.key);
        assert.ok(!keys.has(s.key), `${s.key} twice`);
        keys.add(s.key);
        assert.ok(s.words.length > 0, `${s.key} has words`);
        assert.ok(s.tags.length > 0, `${s.key} has tags`);
        for (const tag of s.tags) {
          assert.match(tag, TAG_PATTERN, `${s.key}: ${tag}`);
          assert.ok(tag.length >= LIMITS.tag.min && tag.length <= LIMITS.tag.max, `${s.key}: ${tag} length`);
        }
      }
    }
  });

  test('a mod\'s subcategories come from its tags; with none, the type alone stands', () => {
    assert.deepEqual(subcategoriesOf('clothing', ['boots']).map((s) => s.key), ['clothing/shoes']);
    assert.deepEqual(subcategoriesOf('clothing', ['Boots', 'jacket']).map((s) => s.key), ['clothing/jackets', 'clothing/shoes']);
    assert.deepEqual(subcategoriesOf('clothing', ['neon']), []);
    assert.deepEqual(subcategoriesOf('weapons', ['boots']), [], 'a tag counts only under its own type');
    assert.deepEqual(subcategoriesOf('nonsense', ['boots']), []);
    assert.equal(subcategory('clothing/shoes').label, 'Shoes');
    assert.equal(subcategory('clothing/nope'), undefined);
    assert.equal(typeEntry('other').subs.length, 0);
  });

  test('the scheduled searches: each type on its own and each subcategory, as plain words', () => {
    const q = searchQueries();
    const subs = TAXONOMY.reduce((n, t) => n + t.subs.length, 0);
    assert.equal(q.length, TAXONOMY.length + subs);
    assert.ok(q.every((x) => x.query.startsWith('Cyberpunk 2077 ') && x.query.endsWith(' mod')));
    assert.deepEqual(q.find((x) => x.entry === 'clothing/shoes'), { entry: 'clothing/shoes', query: 'Cyberpunk 2077 shoes boots sneakers mod' });
    assert.deepEqual(q.find((x) => x.entry === 'other'), { entry: 'other', query: 'Cyberpunk 2077 mod' });
    assert.deepEqual(q.find((x) => x.entry === 'rednode/node-mods'), { entry: 'rednode/node-mods', query: 'Cyberpunk 2077 Node mod' }, 'no "mod mod"');
  });
});
