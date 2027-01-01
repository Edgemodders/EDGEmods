// Publishing through an assistant (docs/design.md, "Publishing through an assistant"; the owner, 2027-01-01: "point an
// assistant at my repos and it will publish them to EDGEmods under my sign in and add the metadata json to each repo").
// The assistant prepares drafts (the website's Add a mod steps, through the extension and its sign-in); the modder
// says yes in VS Code twice: to what is prepared and sent (the repositories, and every file from this PC), and to the
// Publish. This file is the plain part: the form's fields from what the assistant gives, merged over the draft's own,
// the checks on files from this PC, and the words of the two questions. No VS Code here.

import { stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, normalize } from 'node:path';
import type { DraftFile, DraftRequirement, DraftView } from './publish.js';

/** What the assistant gives for a mod's details; each field left out keeps the draft's. */
export interface AssistDetails {
  id?: string; name?: string; summary?: string; type?: string; tags?: string[]; license?: string; version?: string;
  authorName?: string; adult?: boolean; gameVersion?: string; links?: Record<string, string>;
}

/** A file for the release: one from this PC (`path`), or one already in the repository's GitHub releases (`asset`). */
export interface AssistFile {
  path?: string;
  asset?: string | number;
  role?: DraftFile['role'];
  title?: string;
  note?: string;
  group?: string;
}

/** One repository to prepare. */
export interface AssistRepo {
  repo: string;
  details?: AssistDetails;
  requirements?: DraftRequirement[];
  files?: AssistFile[];
  card?: string;
  page?: { markdown?: string; readme?: boolean };
}

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const ARCHIVE = new Set(['.zip', '.7z']);
const PICTURE = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/** The details form's fields (the website's names), the assistant's over the draft's own. */
export function detailsFields(d: DraftView['data'], a: AssistDetails = {}): Record<string, string> {
  const links = { ...d.links, ...(a.links ?? {}) };
  return {
    id: a.id ?? d.id, name: a.name ?? d.name, summary: a.summary ?? d.summary, type: a.type ?? d.type,
    tags: (a.tags ?? d.tags).join(', '), license: a.license ?? d.license, version: a.version ?? d.version,
    authorName: a.authorName ?? d.authorName, adult: (a.adult ?? d.adult) ? '1' : '', gameVersion: a.gameVersion ?? d.gameVersion,
    ...Object.fromEntries(Object.entries(links).map(([k, v]) => [`link-${k}`, v])),
  };
}

/** The requirements form's fields. */
export function requirementsFields(list: DraftRequirement[]): Record<string, string> {
  const f: Record<string, string> = {};
  list.forEach((r, i) => {
    if ('mod' in r) Object.assign(f, { [`req-${i}-mod`]: r.mod, [`req-${i}-version`]: r.version, ...(r.exact ? { [`req-${i}-exact`]: '1' } : {}) });
    else Object.assign(f, { [`req-${i}-name`]: r.name, [`req-${i}-url`]: r.url });
  });
  return f;
}

/** The files form's fields: each draft file's role, title, note and group, from the assistant's file of the same name. */
export function filesFields(files: DraftFile[], wanted: AssistFile[]): Record<string, string> {
  // A file's name from a Windows or a POSIX path, whatever system this runs on.
  const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;
  const byName = new Map(wanted.map((w) => [(w.path ? nameOf(w.path) : String(w.asset ?? '')).toLowerCase(), w]));
  const f: Record<string, string> = {};
  files.forEach((file, i) => {
    const w = byName.get(file.name.toLowerCase());
    f[`file-${i}-role`] = w?.role ?? file.role;
    f[`file-${i}-title`] = w?.title ?? file.title ?? '';
    f[`file-${i}-note`] = w?.note ?? file.note ?? '';
    f[`file-${i}-group`] = w?.group ?? file.group ?? '';
  });
  return f;
}

export interface LocalFile { path: string; name: string; size: number; kind: 'file' | 'card' }

/**
 * Every file from this PC the assistant names, checked: an absolute path to an archive (.zip, .7z) for the release or a
 * picture (.png, .jpg, .webp) for the card, that exists. Anything else is refused before the modder is asked, so the
 * question lists only what would be sent.
 */
export async function localFiles(repos: AssistRepo[]): Promise<LocalFile[]> {
  const out: LocalFile[] = [];
  for (const r of repos) {
    const want: [string, 'file' | 'card'][] = [...(r.files ?? []).filter((f) => f.path).map((f): [string, 'file'] => [f.path!, 'file']), ...(r.card ? [[r.card, 'card'] as [string, 'card']] : [])];
    for (const [p, kind] of want) {
      if (!isAbsolute(p)) throw new Error(`${p}: give the file's whole path on this PC.`);
      const ext = extname(p).toLowerCase();
      if (kind === 'file' && !ARCHIVE.has(ext)) throw new Error(`${p}: a mod's file must be a .zip or .7z archive.`);
      if (kind === 'card' && !PICTURE.has(ext)) throw new Error(`${p}: the card must be a PNG, JPEG or WebP picture.`);
      const s = await stat(p).catch(() => undefined);
      if (!s?.isFile()) throw new Error(`${p}: no such file.`);
      out.push({ path: normalize(p), name: basename(p), size: s.size, kind });
    }
  }
  return out;
}

/** The repositories' names checked, one each. */
export function checkRepos(repos: AssistRepo[]): void {
  if (!repos.length) throw new Error('Name at least one repository, as owner/name.');
  if (repos.length > 20) throw new Error('At most 20 repositories at a time.');
  const seen = new Set<string>();
  for (const r of repos) {
    if (!REPO.test(r.repo ?? '')) throw new Error(`${r.repo}: a GitHub repository is owner/name.`);
    if (seen.has(r.repo.toLowerCase())) throw new Error(`${r.repo} is named twice.`);
    seen.add(r.repo.toLowerCase());
  }
}

const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** The first question: what the assistant would prepare and send, in words. */
export function prepareQuestion(repos: AssistRepo[], files: LocalFile[]): { title: string; detail: string } {
  const lines = repos.map((r) => {
    const mine = files.filter((f) => (r.files ?? []).some((x) => x.path && normalize(x.path) === f.path) || (r.card && normalize(r.card) === f.path));
    const copies = (r.files ?? []).filter((f) => f.asset !== undefined).map((f) => String(f.asset));
    return [
      `${r.repo}${r.details?.name ? `: ${r.details.name}` : ''}${r.details?.version ? ` ${r.details.version}` : ''}`,
      ...mine.map((f) => `   from this PC: ${f.path} (${mb(f.size)})`),
      ...copies.map((c) => `   from its GitHub releases: ${c}`),
    ].join('\n');
  });
  return {
    title: `An assistant asks to prepare ${repos.length === 1 ? 'a mod' : `${repos.length} mods`} for EDGEmods, with your sign-in.`,
    detail: `${lines.join('\n')}\n\nIt fills in each mod's details and sends the files listed to a draft release on GitHub, which only the repository's people can see. Nothing is published, and nothing is committed to the repositories, until you say yes to Publish.`,
  };
}

/** The second question: what Publish does, mod by mod. */
export function publishQuestion(drafts: DraftView[]): { title: string; detail: string } {
  const lines = drafts.map((d) => {
    const files = d.data.files.map((f) => `${f.name} (${mb(f.size)}${f.role !== 'required' ? `, ${f.role}` : ''})`).join(', ') || 'no files';
    return `${d.repo} as ${d.data.id} ${d.data.version}: ${d.data.name}\n   commits edgemods.json${d.data.pageSource === 'editor' ? ' and edgemods/page.md' : ''} to ${d.data.defaultBranch}, makes the release v${d.data.version}\n   files: ${files}`;
  });
  return {
    title: `Publish ${drafts.length === 1 ? `${drafts[0].data.name} ${drafts[0].data.version}` : `${drafts.length} mods`} on EDGEmods?`,
    detail: `${lines.join('\n')}\n\nEach shows on EDGEmods at once, marked Checking files; downloads open once its files pass the check. An assistant asked for this.`,
  };
}

/** A draft in words for the assistant: whether it is ready, what is wrong, and the edgemods.json Publish would commit. */
export function draftSummary(d: DraftView): { draft: string; repo: string; mod: string; version: string; ready: boolean; issues: DraftView['issues']; manifest: Record<string, unknown> } {
  return { draft: d.id, repo: d.repo, mod: d.data.id, version: d.data.version, ready: d.ready, issues: d.issues, manifest: d.manifest };
}
