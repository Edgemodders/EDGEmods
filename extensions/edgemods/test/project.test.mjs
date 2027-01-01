// The open REDcode project (src/core/project.ts): reading it, the Publish form's quick-fill, what stays out of the
// repository, and the release zip made from the pack.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const {
  describeProject, guessType, ignoreBlock, licenseOf, missingRules, modIdFrom, modNameFrom, packIsStale, quickFill, readProject, readProjectFile,
  repoDefaults, rulesFor, summaryFromReadme, zipName, zipPacked,
} = require('../dist/core.js');
const { unzipSync, strFromU8 } = require('fflate');

const root = mkdtempSync(join(tmpdir(), 'edgemods-project-'));
after(() => rmSync(root, { recursive: true, force: true }));

function write(path, text) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text);
}

/** A project folder as WolvenKit and REDcode lay it out. */
function makeProject(name, { packed = true, extra = {} } = {}) {
  const dir = join(root, name);
  write(join(dir, `${name}.cpmodproj`), `<?xml version="1.0" encoding="utf-8"?>\n<CP77Mod>\n  <Name>${name}</Name>\n  <ModName>${name}</ModName>\n  <Author>Rae &amp; Co</Author>\n  <Email />\n  <Description>Neon signs for every bar in Watson.</Description>\n  <Version>1.2.0</Version>\n</CP77Mod>\n`);
  write(join(dir, 'source', 'archive', 'base', 'gameplay', 'gui', 'neon.inkatlas'), 'x');
  write(join(dir, 'source', 'archive', 'base', 'gameplay', 'gui', 'neon.inkwidget'), 'x');
  write(join(dir, 'source', 'raw', 'base', 'neon.png'), 'x');
  if (packed) {
    write(join(dir, 'packed', 'archive', 'pc', 'mod', `${name}.archive`), 'RDAR'.repeat(1000));
    write(join(dir, 'packed', 'archive', 'pc', 'mod', `${name}.archive.xl`), 'resource:\n  patch: {}\n');
    write(join(dir, 'packed', 'r6', 'tweaks', name, 'neon.yaml'), 'Items.Neon:\n  $type: Item\n');
  }
  for (const [rel, text] of Object.entries(extra)) write(join(dir, rel), text);
  return {
    name, modName: name, file: join(dir, `${name}.cpmodproj`), dir,
    archive: join(dir, 'source', 'archive'), raw: join(dir, 'source', 'raw'), resources: join(dir, 'source', 'resources'), packed: join(dir, 'packed'),
  };
}

describe('reading the project', () => {
  test('the .cpmodproj fields, with XML entities undone', () => {
    const p = readProjectFile('<CP77Mod><Name>A</Name><ModName>A_Mod</ModName><Author>Rae &amp; Co</Author><Email /><Description /><Version>1.0.0</Version></CP77Mod>');
    assert.deepEqual(p, { name: 'A', modName: 'A_Mod', author: 'Rae & Co', description: undefined, version: '1.0.0' });
  });

  test('the README\'s first paragraph of words, not its heading, badges or pictures', () => {
    const md = '# Neon Signs\n\n[![build](https://x/b.svg)](https://x)\n\n![shot](images/a.png)\n\nAdds **neon signs** to every bar in [Watson](https://wiki), lit at night.\n\nMore.';
    assert.equal(summaryFromReadme(md), 'Adds neon signs to every bar in Watson, lit at night.');
    assert.equal(summaryFromReadme('# Only a heading\n\nShort.'), undefined);
    const long = summaryFromReadme(`${'word '.repeat(80)}end.`);
    assert.ok(long.length <= 200 && long.endsWith('…'));
  });

  test('common licenses by their words', () => {
    assert.equal(licenseOf('MIT License\n\nCopyright (c) 2026 Rae\n\nPermission is hereby granted, free of charge'), 'MIT');
    assert.equal(licenseOf('Apache License\nVersion 2.0, January 2004'), 'Apache-2.0');
    assert.equal(licenseOf('GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007 ... or (at your option) any later version.'), 'GPL-3.0-or-later');
    assert.equal(licenseOf('Attribution-NonCommercial 4.0 International'), 'CC-BY-NC-4.0');
    assert.equal(licenseOf('All rights reserved.'), undefined);
  });

  test('a mod id and name from the mod name', () => {
    assert.equal(modIdFrom('NeonSigns_Watson'), 'neon-signs-watson');
    assert.equal(modIdFrom('EDGEhack_Test1'), 'edgehack-test1');
    assert.equal(modIdFrom('by'), undefined);
    assert.equal(modIdFrom('x'), undefined);
    assert.equal(modNameFrom('Neon_Signs__Watson'), 'Neon Signs Watson');
  });

  test('what the mod looks like, from its files', () => {
    assert.equal(guessType(['base/gameplay/gui/a.inkwidget', 'base/gameplay/gui/a.inkatlas']), 'ui');
    assert.equal(guessType(['r6/scripts/Mine/a.reds', 'r6/tweaks/Mine/b.yaml', 'archive/pc/mod/x.archive']), 'gameplay');
    assert.equal(guessType(['base/sound/a.wem']), 'audio');
    assert.equal(guessType(['red4ext/plugins/REDnode/apps/mine/rednode-app.json', 'r6/scripts/a.reds']), 'rednode');
    assert.equal(guessType(['readme.txt']), 'other');
    assert.equal(guessType(['a.reds', 'b.inkwidget']), 'other');
  });

  test('the whole project: version, author, pack, type, license, card, what stays out', async () => {
    const p = makeProject('Neon_Signs', { extra: { 'LICENSE': 'MIT License\n', 'images/card.png': 'png', 'WolvenKit.log': 'log', 'README.md': '# Neon\n\nNeon signs for every bar in Watson, lit at night.\n' } });
    const f = await readProject(p);
    assert.equal(f.version, '1.2.0');
    assert.equal(f.author, 'Rae & Co');
    assert.equal(f.license, 'MIT');
    assert.equal(f.card, 'images/card.png');
    assert.equal(f.readmeSummary, 'Neon signs for every bar in Watson, lit at night.');
    assert.equal(f.pack.files, 3);
    assert.deepEqual(f.pack.archives, ['Neon_Signs.archive']);
    assert.equal(f.type, 'ui');
    assert.deepEqual(f.leaveOut.map((r) => r.line), ['source/raw/', 'packed/', '*.log']);
    const lines = describeProject(f, () => 'today');
    assert.deepEqual(lines.map((l) => l.label), ['Project', 'Version', 'Folder', 'Last pack', 'Archives', 'Looks like']);
    assert.match(lines.find((l) => l.label === 'Last pack').value, /^today, 3 files, /);
  });

  test('a project not packed yet, and a pack older than the project\'s files', async () => {
    const p = makeProject('Unpacked', { packed: false });
    const f = await readProject(p);
    assert.equal(f.pack, undefined);
    assert.equal(await packIsStale(p, f.pack), true);
    const q = makeProject('Packed');
    const old = new Date(Date.now() - 3600_000);
    for (const rel of ['archive/pc/mod/Packed.archive', 'archive/pc/mod/Packed.archive.xl', 'r6/tweaks/Packed/neon.yaml']) utimesSync(join(q.packed, rel), old, old);
    const g = await readProject(q);
    assert.equal(await packIsStale(q, g.pack), true);
    const fresh = new Date(Date.now() + 3600_000);
    for (const rel of ['archive/pc/mod/Packed.archive', 'archive/pc/mod/Packed.archive.xl', 'r6/tweaks/Packed/neon.yaml']) utimesSync(join(q.packed, rel), fresh, fresh);
    assert.equal(await packIsStale(q, await readProject(q).then((x) => x.pack)), false);
  });
});

describe('the Publish form, quick-filled', () => {
  const facts = (over = {}) => ({
    project: { name: 'Neon_Signs', modName: 'Neon_Signs' }, version: '1.2.0', author: 'Rae', description: 'Neon signs for every bar.',
    readmeSummary: 'Neon signs for every bar in Watson.', license: 'MIT', type: 'ui', leaveOut: [], ...over,
  });

  test('fills the server\'s guesses and empty fields from the project', () => {
    const guessed = repoDefaults('neon-signs-repo');
    const draft = { ...guessed, summary: '', type: 'other', license: '', version: '1.0.0', authorName: 'rae-gh' };
    const { fields, from } = quickFill(draft, 'neon-signs-repo', facts());
    assert.deepEqual(fields, { id: 'neon-signs', name: 'Neon Signs', summary: 'Neon signs for every bar in Watson.', type: 'ui', license: 'MIT', version: '1.2.0' });
    assert.equal(from.summary, 'the README');
    assert.equal(from.version, 'the project');
  });

  test('keeps what the modder or edgemods.json said', () => {
    const draft = { id: 'my-neon', name: 'My Neon', summary: 'Already written here.', type: 'visual', license: 'CC-BY-4.0', version: '2.0.1', authorName: 'Rae' };
    const { fields } = quickFill(draft, 'neon-signs-repo', facts());
    assert.deepEqual(fields, {});
  });

  test('edgemods.json in the folder wins over the mod name; a lower project version does not lower the draft\'s', () => {
    const draft = { ...repoDefaults('neon'), summary: '', type: 'other', license: '', version: '1.3.0', authorName: '' };
    const { fields, from } = quickFill(draft, 'neon', facts({ manifest: { id: 'neon-signs-watson', name: 'Neon Signs: Watson', version: '1.2.5' } }));
    assert.equal(fields.id, 'neon-signs-watson');
    assert.equal(fields.name, 'Neon Signs: Watson');
    assert.equal(from.id, 'edgemods.json');
    assert.equal(fields.version, undefined);
    assert.equal(fields.authorName, 'Rae');
  });
});

describe('what stays out of the repository', () => {
  test('only rules the .gitignore lacks, whatever its spelling', () => {
    const missing = missingRules('/source/raw/**\npacked\n*.log\n').map((r) => r.line);
    assert.ok(!missing.includes('source/raw/') && !missing.includes('packed/') && !missing.includes('*.log'));
    assert.ok(missing.includes('.redcode/'));
  });

  test('only for things the folder has, written after the file\'s own lines', async () => {
    const p = makeProject('Ignores', { extra: { 'Thumbs.db': 'x', '.gitignore': 'node_modules/' } });
    const rules = await rulesFor(p.dir, 'node_modules/');
    assert.deepEqual(rules.map((r) => r.line), ['source/raw/', 'packed/', 'Thumbs.db']);
    const block = ignoreBlock('node_modules/', rules);
    assert.equal(block, '\n\n# Left out of the mod\'s repository by EDGEmods (the list was shown before it was written)\nsource/raw/\npacked/\nThumbs.db\n');
    assert.equal(ignoreBlock('x\n', []), '');
  });
});

describe('the release zip', () => {
  test('a name GitHub keeps as it is', () => {
    assert.equal(zipName('Neon Signs (Watson)', '1.2.0'), 'Neon_Signs_Watson_-1.2.0.zip');
    assert.match(zipName('Neon_Signs', '1.2.0-beta.1'), /^[A-Za-z0-9][A-Za-z0-9._+-]*\.zip$/);
  });

  test('the packed folder laid out as the game folder, and nothing else', async () => {
    const p = makeProject('Zipped', { extra: { 'README.md': '# x\n', 'WolvenKit.log': 'log' } });
    const out = join(root, 'out', 'Zipped-1.2.0.zip');
    const made = await zipPacked(p.packed, out);
    assert.equal(made.files, 3);
    const bytes = readFileSync(out);
    assert.equal(made.bytes, bytes.length);
    const files = unzipSync(new Uint8Array(bytes));
    assert.deepEqual(Object.keys(files).sort(), ['archive/pc/mod/Zipped.archive', 'archive/pc/mod/Zipped.archive.xl', 'r6/tweaks/Zipped/neon.yaml']);
    assert.equal(strFromU8(files['r6/tweaks/Zipped/neon.yaml']), 'Items.Neon:\n  $type: Item\n');
    assert.equal(files['archive/pc/mod/Zipped.archive'].length, 4000);
  });

  test('an empty pack is refused in words', async () => {
    const p = makeProject('Empty', { packed: false });
    await assert.rejects(zipPacked(p.packed, join(root, 'out', 'e.zip')), /pack the project first/);
  });
});
