// Publishing from VS Code (docs/design.md, "Publishing from VS Code"; the owner, 2026-12-26): the website's Add a mod
// through the extension, against the site's /api/v1/publish. No VS Code here: the extension and its tests use it.

import { openAsBlob } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Api } from './api.js';

/** A repository the EDGEmods App can reach, and whether it can be added (`why` when not). */
export interface PublishRepo {
  id: number;
  fullName: string;
  defaultBranch: string;
  htmlUrl: string;
  why?: string;
  /** On EDGEmods already, as this mod. */
  modId?: string;
  draftId?: string;
}

export interface PublishStatus {
  /** Null until GitHub is connected on the website (connectUrl). */
  github: { login: string } | null;
  connectUrl: string;
  installUrl?: string;
  repos: PublishRepo[];
  drafts: { id: string; repo: string; name: string; updatedAt: string }[];
  problem?: string;
}

export interface DraftFile {
  assetId: number;
  name: string;
  size: number;
  role: 'required' | 'optional' | 'choose-one';
  group?: string;
  title?: string;
  note?: string;
}

export type DraftRequirement = { mod: string; version: string; exact?: boolean } | { name: string; url: string };

export interface DraftView {
  id: string;
  repo: string;
  repoId: number;
  updatedAt: string;
  data: {
    id: string; name: string; summary: string; type: string; tags: string[]; license: string; version: string; authorName: string;
    adult: boolean; gameVersion: string; links: Record<string, string>; files: DraftFile[]; requirements: DraftRequirement[];
    pageSource: 'editor' | 'readme'; card?: { width: number; height: number }; hasReadme: boolean; defaultBranch: string;
  };
  page: string;
  hasFiles: boolean;
  issues: { level: 'error' | 'warning'; path: string; message: string }[];
  ready: boolean;
  manifest: Record<string, unknown>;
  choices: { types: [string, string][]; roles: [string, string][]; links: [string, string][] };
}

export interface ReleaseFile {
  release: string;
  id: number;
  name: string;
  size: number;
}

/** Files can be up to 2 GB: an upload may take long. */
const UPLOAD_TIMEOUT_MS = 60 * 60_000;

/** The site's publishing steps, as the website's Add a mod has them. */
export class PublishClient {
  constructor(private readonly api: Api) {}

  status(): Promise<PublishStatus> {
    return this.api.call('GET', '/api/v1/publish');
  }

  /** The draft for a repository, by `owner/name`; the same one again if it is started. */
  start(fullName: string): Promise<DraftView> {
    return this.api.call('POST', '/api/v1/publish/start', { fullName });
  }

  draft(id: string): Promise<DraftView> {
    return this.api.call('GET', `/api/v1/publish/${enc(id)}`);
  }

  releaseFiles(id: string): Promise<{ files: ReleaseFile[] }> {
    return this.api.call('GET', `/api/v1/publish/${enc(id)}/release-files`);
  }

  /** One section of the form, with the website's field names. */
  save(id: string, part: 'details' | 'requirements' | 'files' | 'page', fields: Record<string, string>): Promise<DraftView> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/${part}`, fields);
  }

  copy(id: string, asset: number): Promise<DraftView> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/copy`, { asset: String(asset) });
  }

  copyReadme(id: string): Promise<DraftView> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/readme`);
  }

  async card(id: string, path: string): Promise<DraftView> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/card`, await formWith('card', path), true, UPLOAD_TIMEOUT_MS);
  }

  /** A zip from this PC into the draft release. The file is streamed, not read into memory. */
  async upload(id: string, path: string): Promise<DraftView> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/upload`, await formWith('file', path), true, UPLOAD_TIMEOUT_MS);
  }

  /** A picture for the page: answers the address to put in the page. */
  async image(id: string, path: string): Promise<string> {
    return (await this.api.call<{ url: string }>('POST', `/api/v1/publish/${enc(id)}/images`, await formWith('image', path), true, UPLOAD_TIMEOUT_MS)).url;
  }

  publish(id: string): Promise<{ id: string; url: string }> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/publish`, undefined, true, 5 * 60_000);
  }

  discard(id: string): Promise<{ discarded: boolean }> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/discard`);
  }

  // ---- upkeep of a published mod: its page and face, one commit, no release ----

  /** The edit draft for a published mod, by its id on EDGEmods (the same one again if it is started). */
  startEdit<T = unknown>(mod: string): Promise<T> {
    return this.api.call('POST', '/api/v1/publish/edit/start', { mod });
  }

  /** Saves the page and the face's fields in one commit; answers the mod and its address. */
  saveEdit(id: string, fields: Record<string, string>): Promise<{ mod: string; url: string }> {
    return this.api.call('POST', `/api/v1/publish/${enc(id)}/edit`, fields, true, 5 * 60_000);
  }
}

const enc = encodeURIComponent;

async function formWith(field: string, path: string): Promise<FormData> {
  const form = new FormData();
  form.append(field, await openAsBlob(path), basename(path));
  return form;
}

/**
 * The GitHub repository a git remote points at, as `owner/name`: https://github.com/o/n(.git), git@github.com:o/n.git,
 * ssh://git@github.com/o/n.git. Anything else (another host, a path) gives undefined.
 */
export function githubRepoOf(url: string | undefined): string | undefined {
  const s = String(url ?? '').trim();
  const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(s);
  return m && m[2] !== '.' && m[2] !== '..' ? `${m[1]}/${m[2]}` : undefined;
}

/** The remote to publish from: origin if it is on GitHub, else the first that is. */
export function publishRemote(remotes: { name: string; fetchUrl?: string; pushUrl?: string }[]): string | undefined {
  const of = (r: { fetchUrl?: string; pushUrl?: string }): string | undefined => githubRepoOf(r.fetchUrl) ?? githubRepoOf(r.pushUrl);
  const origin = remotes.find((r) => r.name === 'origin');
  return (origin && of(origin)) ?? remotes.map(of).find(Boolean);
}

/** The archives in a mod's folder a player could download: .zip and .7z, two folders deep, newest first. */
export async function findArchives(folder: string, depth = 2): Promise<{ path: string; name: string; size: number; at: number }[]> {
  const out: { path: string; name: string; size: number; at: number }[] = [];
  const walk = async (dir: string, left: number): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const path = join(dir, e.name);
      if (e.isDirectory() && left > 0) await walk(path, left - 1);
      else if (e.isFile() && /\.(zip|7z)$/i.test(e.name)) {
        const s = await stat(path);
        out.push({ path, name: e.name, size: s.size, at: s.mtimeMs });
      }
    }
  };
  await walk(folder, depth);
  return out.sort((a, b) => b.at - a.at).slice(0, 30);
}

/** Whether `.gitignore` text leaves `source/raw` out (the owner, 2026-12-10: out by default). */
export function ignoresRaw(gitignore: string): boolean {
  return gitignore.split(/\r?\n/).map((l) => l.trim()).some((l) => /^\/?source\/raw\/?(\*\*?)?$/.test(l));
}
