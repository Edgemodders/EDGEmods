// Browser Deck: where each file of a mod's zip goes in the game folder. EDGEdeck's placement rules
// (EDGEdeck src/classifier.ts, read 2026-12-08), written again for the browser: the same rules over a list of
// paths in a zip instead of a folder on disk. No code is shared with EDGEdeck (docs/browser-deck.md, "What it
// reuses"); test/deck.test.mjs holds the cases, so the two can be compared. Compared rule by rule with EDGEdeck
// 4912f35 on 2026-12-08 (by EDGEweb's session): the same, but for naming REDnode apps, which the deck leaves out.

const IGNORED = new Set(['.txt', '.md', '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.url', '.html', '.htm', '.nfo', '.rtf', '.docx']);
const KNOWN_TOP = new Set(['archive', 'r6', 'red4ext', 'bin', 'mods', 'engine']);
const FRAMEWORK_FILES = new Set(['red4ext.dll', 'winmm.dll', 'version.dll', 'cyber_engine_tweaks.asi', 'scc.exe', 'redscript.toml']);
const FRAMEWORK_PLUGINS = new Set(['archivexl', 'tweakxl', 'codeware', 'audioware', 'input_loader', 'mod_settings', 'red4ext.sdk', 'rednode']);

const lower = (s) => s.toLowerCase();
const extOf = (name) => {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i) : '';
};
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p) => p.slice(p.lastIndexOf('/') + 1);

/** A safe folder name for a mod inside r6/scripts and friends. */
export function folderName(name) {
  return String(name).replace(/[<>:"/\\|?*]+/g, '').trim() || 'Mod';
}

/** A path whose segments hold a known game folder, mapped to its game path. */
function knownPath(segments) {
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = lower(segments[i]);
    if (!KNOWN_TOP.has(seg)) continue;
    const next = lower(segments[i + 1] ?? '');
    const at = (n) => lower(segments[i + n] ?? '');
    const rest = segments.slice(i).join('/');
    const file = lower(segments[segments.length - 1]);
    switch (seg) {
      case 'archive':
        if (next === 'pc' && at(2) === 'mod') return { to: rest, kind: file.endsWith('.xl') ? 'xl' : 'archive' };
        break;
      case 'r6':
        if (next === 'scripts') return { to: rest, kind: 'reds' };
        if (next === 'tweaks') return { to: rest, kind: 'tweak' };
        if (next === 'audioware') return { to: rest, kind: 'audioware' };
        if (next === 'input') return { to: rest, kind: 'input' };
        if (next === 'config' || next === 'storages') return { to: rest, kind: 'config' };
        break;
      case 'red4ext':
        if (next === 'plugins' && at(2) === 'rednode' && at(3) === 'apps' && segments.length > i + 5) return { to: rest, kind: 'rednode' };
        if (next === 'plugins') return { to: rest, kind: FRAMEWORK_PLUGINS.has(at(2)) ? 'framework' : 'red4ext' };
        if (FRAMEWORK_FILES.has(file) || file === 'config.ini') return { to: rest, kind: 'framework' };
        break;
      case 'bin':
        if (next === 'x64') {
          if (at(2) === 'plugins' && at(3) === 'cyber_engine_tweaks' && at(4) === 'mods') return { to: rest, kind: 'cet' };
          if (file.endsWith('.asi')) return { to: rest, kind: 'asi' };
          if (FRAMEWORK_FILES.has(file) || at(2) === 'plugins') return { to: rest, kind: 'framework' };
          return { to: rest, kind: 'other' };
        }
        break;
      case 'mods':
        if (segments.length > i + 2) return { to: rest, kind: 'redmod' };
        break;
      case 'engine':
        if (next === 'config') return { to: rest, kind: 'config' };
        if (next === 'tools') return { to: rest, kind: 'framework' };
        break;
    }
  }
  return undefined;
}

/** Any other file in a folder under r6 goes where its path says; not the game's own r6/cache and r6/logs. */
function r6Path(segments) {
  for (let i = 0; i < segments.length - 2; i++) {
    if (lower(segments[i]) !== 'r6') continue;
    const next = lower(segments[i + 1]);
    return next === 'cache' || next === 'logs' ? undefined : segments.slice(i).join('/');
  }
  return undefined;
}

/**
 * Maps a mod's files to game paths.
 * @param {string[]} paths The zip's entries; folder entries (ending in /) count only for a REDmod package's folders.
 *   Backslashes are read as forward slashes, and `from` is always the forward-slash form.
 * @param {string} modName Names the mod's own folder for loose files.
 * @param {(path: string) => string | undefined} [readText] A file's text, for a REDnode package's id.
 * @returns {{ placements: { from: string, to: string, kind: string }[], kinds: string[], unplaced: string[], ignored: string[], options?: string[] }}
 */
export function place(paths, modName, readText = () => undefined) {
  const safeName = folderName(modName);
  const all = paths.filter(Boolean).map((p) => p.replace(/\\/g, '/'));
  const files = all.filter((p) => !p.endsWith('/'));
  const placements = [];
  const unplaced = [];
  const ignored = [];
  const known = (p) => knownPath(p.split('/'));
  // A folder counts as there whatever its capitals and even when empty, as EDGEdeck's look on disk sees it on Windows.
  const allLower = all.map(lower);
  const hasUnder = (dir, name) => {
    const prefix = lower(`${dir ? `${dir}/` : ''}${name}/`);
    return allLower.some((p) => p.startsWith(prefix));
  };

  // Folder rules first: CET mods, REDmod packages and REDnode packages carry whole folders.
  const cet = new Map();
  const redmod = new Map();
  const rednode = new Map();
  for (const f of files) {
    const dir = dirOf(f);
    const base = lower(baseOf(f));
    if (known(f)) continue;
    if (base === 'init.lua') cet.set(dir, dir ? baseOf(dir) : safeName);
    if (base === 'info.json' && ['archives', 'scripts', 'tweaks', 'customsounds'].some((d) => hasUnder(dir, d))) redmod.set(dir, dir ? baseOf(dir) : safeName);
    if (base === 'rednode-app.json') {
      let id;
      try {
        const m = JSON.parse(readText(f) ?? '');
        if (typeof m?.id === 'string' && /^[a-z0-9_-]+$/i.test(m.id)) id = m.id;
      } catch { /* not JSON: named by its folder */ }
      rednode.set(dir, id ?? folderName(dir ? baseOf(dir) : safeName));
    }
  }
  const under = (f, dirs) => {
    for (const [dir, name] of dirs) {
      if (!dir) return [name, f];
      if (f.startsWith(`${dir}/`)) return [name, f.slice(dir.length + 1)];
    }
    return undefined;
  };

  for (const f of files) {
    const segments = f.split('/');
    const base = lower(baseOf(f));
    const ext = extOf(base);
    const k = known(f);
    if (k) {
      placements.push({ from: f, to: k.to, kind: k.kind });
      continue;
    }
    const c = under(f, cet);
    if (c) {
      placements.push({ from: f, to: `bin/x64/plugins/cyber_engine_tweaks/mods/${c[0]}/${c[1]}`, kind: 'cet' });
      continue;
    }
    const r = under(f, redmod);
    if (r) {
      placements.push({ from: f, to: `mods/${r[0]}/${r[1]}`, kind: 'redmod' });
      continue;
    }
    const n = under(f, rednode);
    if (n) {
      placements.push({ from: f, to: `red4ext/plugins/REDnode/apps/${n[0]}/${n[1]}`, kind: 'rednode' });
      continue;
    }
    const r6 = r6Path(segments);
    if (r6 && !IGNORED.has(ext)) {
      placements.push({ from: f, to: r6, kind: 'other' });
      continue;
    }
    // Loose files, by extension. The folder next to the file names the mod's subfolder.
    const parent = dirOf(f) ? folderName(baseOf(dirOf(f))) : safeName;
    const name = baseOf(f);
    if (base.endsWith('.archive.xl')) placements.push({ from: f, to: `archive/pc/mod/${name}`, kind: 'xl' });
    else if (ext === '.archive') placements.push({ from: f, to: `archive/pc/mod/${name}`, kind: 'archive' });
    else if (ext === '.reds') placements.push({ from: f, to: `r6/scripts/${parent}/${name}`, kind: 'reds' });
    else if (/\.(quest|happening)\.ya?ml$/.test(base)) unplaced.push(f);
    else if (ext === '.yaml' || ext === '.yml' || ext === '.tweak') placements.push({ from: f, to: `r6/tweaks/${parent}/${name}`, kind: 'tweak' });
    else if (ext === '.asi') placements.push({ from: f, to: `bin/x64/plugins/${name}`, kind: 'asi' });
    else if (FRAMEWORK_FILES.has(base)) placements.push({ from: f, to: `bin/x64/${name}`, kind: 'framework' });
    else if (ext === '.dll') placements.push({ from: f, to: `red4ext/plugins/${parent}/${name}`, kind: 'red4ext' });
    else if (IGNORED.has(ext)) ignored.push(f);
    else unplaced.push(f);
  }

  // Options: several top folders that each place files of the same kinds are alternatives to pick from.
  const byTop = new Map();
  for (const p of placements) {
    if (!p.from.includes('/')) continue;
    const top = p.from.split('/')[0];
    if (KNOWN_TOP.has(lower(top))) continue;
    if (!byTop.has(top)) byTop.set(top, new Set());
    byTop.get(top).add(p.kind);
  }
  const tops = [...byTop.entries()];
  const sameKinds = tops.length >= 2 && tops.every(([, kinds]) => [...kinds].some((k) => tops[0][1].has(k)));
  const rootPlaced = placements.some((p) => !p.from.includes('/'));
  if (sameKinds && !rootPlaced) return { placements: [], kinds: [], options: tops.map(([t]) => t), unplaced, ignored };

  const kinds = [...new Set(placements.map((p) => p.kind))];
  return { placements, kinds: kinds.length ? kinds : ['other'], unplaced, ignored };
}

/** True for a file the browser cannot write: Chrome refuses .dll names (docs/browser-deck.md, the spike). */
export const browserCannotWrite = (to) => lower(to).endsWith('.dll');

/** Why the deck leaves a mod to EDGEdeck, in plain words, or undefined when the deck can deploy it. */
export function needsEdgedeck(result) {
  if (result.options?.length) return `it has options to choose from (${result.options.join(', ')})`;
  if (result.kinds.includes('redmod')) return 'it is a REDmod mod, which needs the game launcher\'s mod tools';
  if (!result.placements.some((p) => !browserCannotWrite(p.to))) return 'it has no files the browser can write';
  return undefined;
}
