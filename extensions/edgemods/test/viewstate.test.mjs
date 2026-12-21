// The Mods view's Search and Filter in words (src/core/viewstate.ts): the EDGE tools' rule for side bar views.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const { emptySearch, filterKeeps, filterWords, headerMarks, likedKeeps, searchOn, TYPE_WORDS } = require('../dist/core.js');

const none = { q: '', list: 'updated', type: [], tag: [] };

describe('Search and Filter in the Mods view', () => {
  test('a Search is on with words, or with a type or tag from a mod\'s page', () => {
    assert.equal(searchOn(none), false);
    assert.equal(searchOn({ ...none, q: '   ' }), false);
    assert.equal(searchOn({ ...none, q: 'hud' }), true);
    assert.equal(searchOn({ ...none, type: ['rednode'] }), true);
    assert.equal(searchOn({ ...none, tag: ['hud'] }), true);
  });

  test('the header shows both at once, each only while on', () => {
    assert.equal(headerMarks(none, ''), undefined);
    assert.equal(headerMarks({ ...none, q: ' hud ' }, ''), 'Search: "hud"');
    assert.equal(headerMarks(none, ' test '), 'Filter: "test"');
    assert.equal(headerMarks({ ...none, q: 'hud', type: ['rednode'], tag: ['clock'] }, 'test mod'), 'Search: "hud", REDnode, clock · Filter: "test mod"');
    assert.equal(headerMarks({ ...none, type: ['modding-resource'] }, ''), 'Search: Modding resource', 'the type in the site\'s words, as on the chip');
    assert.equal(headerMarks({ ...none, type: ['made-up'] }, ''), 'Search: made-up', 'an unknown type as it is');
    assert.equal(headerMarks({ ...none, type: ['constructor', 'toString'] }, ''), 'Search: constructor, toString', 'never a built-in of every object');
    assert.equal(Object.keys(TYPE_WORDS).length, 14);
  });

  test('an empty list the Search emptied says so, and how to clear it', () => {
    assert.equal(emptySearch({ ...none, q: 'zzz' }), 'No mods match the Search "zzz". Clear the Search to see the whole list.');
    assert.match(emptySearch({ ...none, type: ['audio'] }), /^No mods match the Search\. Clear the Search/);
  });

  test('Your likes are searched by loose words, the types picked and every tag picked', () => {
    const mod = { name: 'Hair: Blonde', id: 'hair-blonde', author: 'Vee', summary: 'Long hair for V.', type: 'characters', tags: ['hair', 'female'] };
    const keeps = (f) => likedKeeps(mod, { ...none, ...f });
    assert.equal(keeps({}), true);
    assert.equal(keeps({ q: 'blonde hair' }), true, 'words in any order, not one phrase');
    assert.equal(keeps({ q: 'vee long' }), true, 'author and summary count: it is the Search');
    assert.equal(keeps({ q: 'blonde red' }), false);
    assert.equal(keeps({ type: ['characters', 'clothing'] }), true, 'one of the types picked');
    assert.equal(keeps({ type: ['gameplay'] }), false, 'a type picked on a mod\'s page narrows the likes too');
    assert.equal(keeps({ tag: ['hair'] }), true);
    assert.equal(keeps({ tag: ['hair', 'male'] }), false, 'every tag picked');
  });

  test('the Filter keeps a mod only when every typed word is in its name or id, in any order, case ignored', () => {
    const mod = { name: 'EDGEmods Test HUD', id: 'edgemods-test-rednode' };
    const keeps = (text) => filterKeeps(mod, filterWords(text));
    assert.equal(keeps(''), true, 'no words: everything');
    assert.equal(keeps('hud'), true);
    assert.equal(keeps('HUD test'), true, 'any order, case ignored');
    assert.equal(keeps('rednode'), true, 'the id counts');
    assert.equal(keeps('hud audio'), false, 'every word is needed');
    assert.equal(keeps('hud tests'), false, 'exactly what was typed: "tests" is not "test"');
    assert.equal(keeps('clock'), false, 'not the summary or tags: that is the Search');
    assert.deepEqual(filterWords('  Test   HUD '), ['test', 'hud']);
  });
});
