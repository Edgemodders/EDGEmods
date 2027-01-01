// The open REDcode project, for the Project view and for publishing it (docs/design.md, "Three more ways onto EDGEmods",
// section 3; the owner, 2027-01-01). No VS Code here: the extension, the MCP server and the tests use it.
//   - readProject: what the view shows, read from the project's folder (the .cpmodproj, README, LICENSE, CHANGELOG,
//     the packed folder, a card picture);
//   - quickFill: the Publish form's fields from it, over the draft's weak defaults only;
//   - PACKAGING: what stays out of the mod's repository, written into .gitignore after the modder sees the list;
//   - zipPacked: the packed folder as the release zip, laid out as the game folder, and nothing else.

import { createWriteStream } from 'node:fs';
import { mkdir, open, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { Zip, ZipPassThrough, ZipDeflate } from 'fflate';
import { compareVersions, isVersion, LIMITS, parseChangelog, RESERVED_IDS, ID_PATTERN, type ModType } from '@edgemodders/edgemods-format';

/** REDcode's project(), as its API gives it (REDcode's docs/api.md). */
export interface RedcodeProject {
  name: string;
  modName: string;
  file: string;
  dir: string;
  archive: string;
  raw: string;
  resources: string;
  packed: string;
}

export interface PackInfo {
  /** When the newest packed file was written (ms). */
  at: number;
  bytes: number;
  files: number;
  /** The .archive files, by name. */
  archives: string[];
}

export interface ProjectFacts {
  project: RedcodeProject;
  /** From the .cpmodproj. */
  version?: string;
  author?: string;
  description?: string;
  /** The README's first paragraph, as plain words. */
  readmeSummary?: string;
  /** An SPDX id guessed from LICENSE. */
  license?: string;
  /** The newest released section of CHANGELOG.md. */
  changelogVersion?: string;
  pack?: PackInfo;
  /** A picture that looks like a card (card, cover, banner, thumbnail, preview), relative to the project's folder. */
  card?: string;
  type: ModType;
  /** edgemods.json in the folder, when it has one. */
  manifest?: { id?: string; name?: string; version?: string };
  /** What PACKAGING would add to .gitignore: only rules for things the folder has. */
  leaveOut: PackagingRule[];
}

const exists = async (p: string): Promise<boolean> => stat(p).then(() => true, () => false);
const text = async (p: string, max = 512 * 1024): Promise<string | undefined> => {
  try {
    const f = await open(p, 'r');
    try {
      const buf = Buffer.alloc(max);
      const { bytesRead } = await f.read(buf, 0, max, 0);
      return buf.subarray(0, bytesRead).toString('utf8');
    } finally {
      await f.close();
    }
  } catch {
    return undefined;
  }
};

/** The .cpmodproj's fields (WolvenKit's XML: Name, ModName, Author, Description, Version). */
export function readProjectFile(xml: string): { name?: string; modName?: string; author?: string; description?: string; version?: string } {
  const tag = (t: string): string | undefined => {
    const m = new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(xml);
    const v = m?.[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
    return v || undefined;
  };
  return { name: tag('Name'), modName: tag('ModName'), author: tag('Author'), description: tag('Description'), version: tag('Version') };
}

/** The README's first paragraph of words: no headings, badges, pictures, HTML or tables; markdown taken off. */
export function summaryFromReadme(md: string): string | undefined {
  const paras = md.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split(/\n\s*\n/);
  for (const p of paras) {
    const t = p.trim();
    if (!t || /^(#|<|\||>|```|[-*_]{3,}$|!\[|\[!\[)/.test(t)) continue;
    const plain = t
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`~]+/g, '')
      .replace(/^\s*[-*+]\s+/gm, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain.length < LIMITS.summary.min) continue;
    return clip(plain, LIMITS.summary.max);
  }
  return undefined;
}

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

/** An SPDX id from a LICENSE file's words, for the common licenses; undefined when unsure. */
export function licenseOf(t: string): string | undefined {
  const s = t.replace(/\s+/g, ' ');
  if (/\bMIT License\b/i.test(s) || /Permission is hereby granted, free of charge/i.test(s)) return 'MIT';
  if (/Apache License,? Version 2\.0/i.test(s)) return 'Apache-2.0';
  if (/GNU GENERAL PUBLIC LICENSE/i.test(s) && /Version 3/i.test(s)) return /any later version/i.test(s) ? 'GPL-3.0-or-later' : 'GPL-3.0-only';
  if (/Mozilla Public License,? (?:Version )?2\.0/i.test(s)) return 'MPL-2.0';
  if (/Attribution-NonCommercial-ShareAlike 4\.0/i.test(s)) return 'CC-BY-NC-SA-4.0';
  if (/Attribution-NonCommercial 4\.0/i.test(s)) return 'CC-BY-NC-4.0';
  if (/Attribution-ShareAlike 4\.0/i.test(s)) return 'CC-BY-SA-4.0';
  if (/Attribution 4\.0 International/i.test(s)) return 'CC-BY-4.0';
  if (/This is free and unencumbered software released into the public domain/i.test(s)) return 'Unlicense';
  if (/Redistribution and use in source and binary forms/i.test(s)) return /Neither the name/i.test(s) ? 'BSD-3-Clause' : 'BSD-2-Clause';
  return undefined;
}

/** A mod id from the project's mod name: lower case, words joined by hyphens, within the format's rules. */
export function modIdFrom(name: string): string | undefined {
  const id = name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LIMITS.id.max)
    .replace(/-+$/, '');
  if (id.length < LIMITS.id.min || !ID_PATTERN.test(id) || (RESERVED_IDS as readonly string[]).includes(id)) return undefined;
  return id;
}

/** A mod's name for people, from the project's mod name: underscores and hyphens as spaces. */
export function modNameFrom(name: string): string {
  return name.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name.max);
}

/**
 * What a mod mostly is, from its files' paths (relative, any case): the kind with the most files wins; a tie or nothing
 * clear gives 'other'. Only a guess for the form: the modder changes it.
 */
export function guessType(paths: string[]): ModType {
  const score = new Map<ModType, number>();
  const add = (t: ModType, n = 1): void => void score.set(t, (score.get(t) ?? 0) + n);
  for (const raw of paths) {
    const p = raw.replace(/\\/g, '/').toLowerCase();
    // A REDnode package counts for more than one file, but a mod that only carries a small REDnode app beside its
    // scripts and tweaks (EDGEhack's) is still gameplay.
    if (p.endsWith('rednode-app.json')) add('rednode', 5);
    else if (/\.(wem|opus|bnk|wav)$/.test(p) || p.includes('/sound/') || p.includes('/audio/')) add('audio');
    else if (/\.(quest|questphase|scene|journal)$/.test(p)) add('quests');
    else if (/\.(streamingsector|streamingblock|streamingworld)$/.test(p)) add('world');
    else if (/\.(inkwidget|inkatlas|inkstyle|inkfontfamily)$/.test(p)) add('ui');
    else if (/(^|\/)(vehicles?|veh)\//.test(p) || /(^|\/)v_[a-z_]+\.(ent|app|mesh)$/.test(p)) add('vehicles');
    else if (/(^|\/)weapons?\//.test(p) || /(^|\/)w_[a-z_]+\.(ent|app|mesh)$/.test(p)) add('weapons');
    else if (/(^|\/)(garment|clothing|outfits?)\//.test(p) || /\.(mlsetup)$/.test(p) && p.includes('items/')) add('clothing');
    else if (/(^|\/)(characters?|npc|player)\//.test(p) && /\.(mesh|app|ent|morphtarget)$/.test(p)) add('characters');
    else if (/\.(reds|lua|yaml|yml|tweak)$/.test(p) || p.startsWith('r6/scripts/') || p.startsWith('r6/tweaks/') || p.startsWith('red4ext/plugins/')) add('gameplay');
    else if (/\.(mesh|xbm|mi|mt|mlsetup|mltemplate|envparam|particle|effect)$/.test(p)) add('visual');
  }
  const ranked = [...score.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) return 'other';
  return ranked[0][0];
}

/** Every file under a folder, relative with forward slashes, at most `max`. */
export async function listFiles(dir: string, max = 20_000): Promise<{ path: string; size: number; at: number }[]> {
  const out: { path: string; size: number; at: number }[] = [];
  const walk = async (d: string): Promise<void> => {
    if (out.length >= max) return;
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= max) return;
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) {
        const s = await stat(p).catch(() => undefined);
        if (s) out.push({ path: relative(dir, p).split(sep).join('/'), size: s.size, at: s.mtimeMs });
      }
    }
  };
  await walk(dir);
  return out;
}

export async function packInfo(packed: string): Promise<PackInfo | undefined> {
  const files = await listFiles(packed);
  if (!files.length) return undefined;
  return {
    at: Math.max(...files.map((f) => f.at)),
    bytes: files.reduce((n, f) => n + f.size, 0),
    files: files.length,
    archives: files.filter((f) => f.path.toLowerCase().endsWith('.archive')).map((f) => f.path.split('/').pop()!),
  };
}

const CARD_NAME = /^(card|cover|banner|thumbnail|thumb|preview|header)[-_ ]?\w*\.(png|jpe?g|webp)$/i;

/** A picture that looks like a card, in the project's folder or its images/ or docs/ folder. */
export async function findCard(dir: string): Promise<string | undefined> {
  for (const sub of ['', 'images', join('images', 'edgemods'), 'docs', 'screenshots']) {
    const names = await readdir(join(dir, sub)).catch(() => [] as string[]);
    const hit = names.find((n) => CARD_NAME.test(n));
    if (hit) return join(sub, hit).split(sep).join('/');
  }
  return undefined;
}

// ---- packaging: what stays out of the mod's repository ----

export interface PackagingRule {
  /** The .gitignore line. */
  line: string;
  /** Why, in words, for the list the modder sees. */
  why: string;
}

/** The owner's rule (2026-12-10) keeps source/raw out by default; the rest are files nobody else needs. */
export const PACKAGING: readonly PackagingRule[] = [
  { line: 'source/raw/', why: 'Files exported from the game for editing (large; anyone can export them again)' },
  { line: 'packed/', why: 'Pack\'s output: it goes in the release zip, not the repository' },
  { line: '*.log', why: 'Log files' },
  { line: '*.cpmodproj.user', why: 'Your own WolvenKit settings for the project' },
  { line: '.redcode/', why: 'REDcode\'s own working files' },
  { line: '.wolvenkit/', why: 'WolvenKit\'s own working files' },
  { line: 'Thumbs.db', why: 'Windows\' picture cache' },
  { line: 'Desktop.ini', why: 'Windows\' folder settings' },
  { line: '.DS_Store', why: 'macOS\' folder settings' },
];

/** The rules a .gitignore does not have yet. */
export function missingRules(gitignore: string, rules: readonly PackagingRule[] = PACKAGING): PackagingRule[] {
  const have = new Set(gitignore.split(/\r?\n/).map((l) => l.trim().replace(/^\//, '').replace(/\/\*\*?$/, '/')));
  return rules.filter((r) => {
    const bare = r.line.replace(/\/$/, '');
    return !have.has(r.line) && !have.has(bare) && !have.has(`${bare}/`);
  });
}

/** The lines to add to .gitignore for these rules, after the file's own text. */
export function ignoreBlock(existing: string, rules: PackagingRule[]): string {
  if (!rules.length) return '';
  const lead = existing && !existing.endsWith('\n') ? '\n' : '';
  return `${lead}${existing ? '\n' : ''}# Left out of the mod's repository by EDGEmods (the list was shown before it was written)\n${rules.map((r) => r.line).join('\n')}\n`;
}

/** Which rules apply to this folder: only those for things it has (source/raw, packed, a log, Thumbs.db, ...). */
export async function rulesFor(dir: string, gitignore: string): Promise<PackagingRule[]> {
  const missing = missingRules(gitignore);
  const top = await readdir(dir).catch(() => [] as string[]);
  const has = async (r: PackagingRule): Promise<boolean> => {
    if (r.line === 'source/raw/') return exists(join(dir, 'source', 'raw'));
    if (r.line.endsWith('/')) return top.includes(r.line.slice(0, -1));
    if (r.line === '*.log') return top.some((n) => n.toLowerCase().endsWith('.log'));
    if (r.line === '*.cpmodproj.user') return top.some((n) => n.toLowerCase().endsWith('.cpmodproj.user'));
    return top.some((n) => n.toLowerCase() === r.line.toLowerCase());
  };
  const out: PackagingRule[] = [];
  for (const r of missing) if (await has(r)) out.push(r);
  return out;
}

// ---- reading the project ----

export async function readProject(project: RedcodeProject): Promise<ProjectFacts> {
  const dir = project.dir;
  const proj = readProjectFile((await text(project.file, 64 * 1024)) ?? '');
  const readme = (await text(join(dir, 'README.md'))) ?? (await text(join(dir, 'readme.md')));
  const licenseText = (await text(join(dir, 'LICENSE'), 64 * 1024)) ?? (await text(join(dir, 'LICENSE.md'), 64 * 1024)) ?? (await text(join(dir, 'LICENSE.txt'), 64 * 1024));
  const changelog = await text(join(dir, 'CHANGELOG.md'));
  let changelogVersion: string | undefined;
  if (changelog) {
    try {
      changelogVersion = parseChangelog(changelog).find((s) => s.version !== undefined && isVersion(s.version))?.version;
    } catch {
      changelogVersion = undefined;
    }
  }
  let manifest: ProjectFacts['manifest'];
  const manifestText = await text(join(dir, 'edgemods.json'), 256 * 1024);
  if (manifestText) {
    try {
      const m = JSON.parse(manifestText) as Record<string, unknown>;
      const s = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
      manifest = { id: s(m.id), name: s(m.name), version: s(m.version) };
    } catch {
      manifest = undefined;
    }
  }
  const sourceFiles = [...(await listFiles(project.archive, 5000)), ...(await listFiles(project.resources, 2000))].map((f) => f.path);
  const pack = await packInfo(project.packed);
  const packedFiles = pack ? (await listFiles(project.packed, 5000)).map((f) => f.path) : [];
  const gitignore = (await text(join(dir, '.gitignore'), 64 * 1024)) ?? '';
  return {
    project,
    version: proj.version && isVersion(proj.version) ? proj.version : undefined,
    author: proj.author,
    description: proj.description,
    readmeSummary: readme ? summaryFromReadme(readme) : undefined,
    license: licenseText ? licenseOf(licenseText) : undefined,
    changelogVersion,
    pack,
    card: await findCard(dir),
    type: guessType([...sourceFiles, ...packedFiles]),
    manifest,
    leaveOut: await rulesFor(dir, gitignore),
  };
}

// ---- the Publish form, quick-filled ----

/** The draft's fields the quick-fill looks at: the website's details form. */
export interface DetailsLike {
  id: string;
  name: string;
  summary: string;
  type: string;
  license: string;
  version: string;
  authorName: string;
}

/** What the server fills a new draft with when the repository has no edgemods.json (packages/server/src/publish.ts). */
export function repoDefaults(repoName: string): { id: string; name: string } {
  return {
    id: repoName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.id.max),
    name: repoName.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()).slice(0, LIMITS.name.max),
  };
}

/**
 * The details the project fills in, over the draft's: only where the draft has nothing, or has only what the server
 * guessed from the repository's name (id, name), 'other' (type) or a lower version. What the modder or their
 * edgemods.json said stays. Answers only the fields it changes, with a word on where each came from.
 */
export function quickFill(draft: DetailsLike, repoName: string, f: ProjectFacts): { fields: Partial<DetailsLike>; from: Record<string, string> } {
  const fields: Partial<DetailsLike> = {};
  const from: Record<string, string> = {};
  const set = <K extends keyof DetailsLike>(k: K, v: string | undefined, why: string): void => {
    if (v && v !== draft[k]) {
      fields[k] = v;
      from[k] = why;
    }
  };
  const guessed = repoDefaults(repoName);
  const modName = f.project.modName || f.project.name;
  if (!draft.id || draft.id === guessed.id) set('id', f.manifest?.id ?? modIdFrom(modName), f.manifest?.id ? 'edgemods.json' : 'the project\'s mod name');
  if (!draft.name || draft.name === guessed.name) set('name', f.manifest?.name ?? modNameFrom(modName), f.manifest?.name ? 'edgemods.json' : 'the project\'s mod name');
  if (!draft.summary) {
    const desc = f.description && f.description.length >= LIMITS.summary.min ? clip(f.description, LIMITS.summary.max) : undefined;
    set('summary', f.readmeSummary ?? desc, f.readmeSummary ? 'the README' : 'the project\'s description');
  }
  if (!draft.type || draft.type === 'other') set('type', f.type === 'other' ? undefined : f.type, 'the project\'s files (a guess)');
  if (!draft.license) set('license', f.license, 'LICENSE');
  if (!draft.authorName) set('authorName', f.author, 'the project');
  const projectVersion = f.manifest?.version && isVersion(f.manifest.version) ? f.manifest.version : (f.version ?? f.changelogVersion);
  if (projectVersion && (!isVersion(draft.version) || compareVersions(projectVersion, draft.version) > 0)) set('version', projectVersion, f.version ? 'the project' : 'CHANGELOG.md');
  return { fields, from };
}

// ---- the release zip ----

/** The zip's file name: the mod name and version, in the characters GitHub keeps in a release asset's name. */
export function zipName(modName: string, version: string): string {
  const base = modName.replace(/[^A-Za-z0-9._+-]+/g, '_').replace(/^[^A-Za-z0-9]+/, '').slice(0, 100) || 'mod';
  return `${base}-${version.replace(/[^A-Za-z0-9.+-]/g, '')}.zip`;
}

const STORED = /\.(archive|zip|7z|rar|png|jpe?g|webp|wem|opus|bnk|dds)$/i;

/**
 * The packed folder as a zip laid out as the game folder (archive/pc/mod/..., r6/..., red4ext/...), streamed to `out`.
 * Archives and other packed formats are stored as they are; text is deflated. Answers the zip's size.
 */
export async function zipPacked(packed: string, out: string): Promise<{ bytes: number; files: number }> {
  const files = await listFiles(packed);
  if (!files.length) throw new Error('The packed folder is empty: pack the project first.');
  await mkdir(dirname(out), { recursive: true });
  const sink = createWriteStream(out);
  let bytes = 0;
  const done = new Promise<void>((resolve, reject) => {
    sink.on('error', reject);
    sink.on('finish', () => resolve());
  });
  let failed: Error | undefined;
  const zip = new Zip((err, chunk, final) => {
    if (err) {
      failed = err;
      sink.destroy(err);
      return;
    }
    bytes += chunk.length;
    sink.write(chunk);
    if (final) sink.end();
  });
  for (const f of files) {
    const entry = STORED.test(f.path) ? new ZipPassThrough(f.path) : new ZipDeflate(f.path, { level: 6 });
    entry.mtime = f.at;
    zip.add(entry);
    const fh = await open(join(packed, ...f.path.split('/')), 'r');
    try {
      const buf = Buffer.alloc(1024 * 1024);
      for (;;) {
        const { bytesRead } = await fh.read(buf, 0, buf.length, null);
        if (!bytesRead) break;
        entry.push(new Uint8Array(buf.subarray(0, bytesRead)), false);
        if (failed) throw failed;
        // Let the file stream drain before reading more, so a large archive is never held in memory.
        if (sink.writableNeedDrain) await new Promise<void>((r) => sink.once('drain', () => r()));
      }
      entry.push(new Uint8Array(0), true);
    } finally {
      await fh.close();
    }
  }
  zip.end();
  await done;
  if (failed) throw failed;
  return { bytes, files: files.length };
}

/** Whether the pack is older than the project's newest source file (so a new Pack is worth offering). */
export async function packIsStale(project: RedcodeProject, pack: PackInfo | undefined): Promise<boolean> {
  if (!pack) return true;
  const src = [...(await listFiles(project.archive, 20_000)), ...(await listFiles(project.resources, 5000))];
  return src.some((f) => f.at > pack.at + 1000);
}

/** The Project view's lines, in words (the view and mods_project draw the same). */
export function describeProject(f: ProjectFacts, when: (ms: number) => string = (ms) => new Date(ms).toLocaleString()): { label: string; value: string }[] {
  const p = f.project;
  const mb = (n: number): string => (n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  return [
    { label: 'Project', value: p.name },
    ...(p.modName && p.modName !== p.name ? [{ label: 'Mod name', value: p.modName }] : []),
    ...(f.version ? [{ label: 'Version', value: f.version }] : []),
    { label: 'Folder', value: p.dir },
    { label: 'Last pack', value: f.pack ? `${when(f.pack.at)}, ${f.pack.files} file${f.pack.files === 1 ? '' : 's'}, ${mb(f.pack.bytes)}` : 'Not packed yet' },
    ...(f.pack?.archives.length ? [{ label: 'Archives', value: f.pack.archives.join(', ') }] : []),
    { label: 'Looks like', value: f.type === 'other' ? 'Not sure yet' : f.type },
  ];
}
