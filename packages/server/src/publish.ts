// Add a mod: publishing an existing GitHub repository on the website (docs/design.md, "Publishing on the website",
// decided by the owner on 2026-12-07). Until Publish, everything is a draft in site.db, one per person and repository;
// the mod's files go straight into a draft release on GitHub. Publish makes one commit (edgemods.json, the card, the
// page and its pictures), turns the draft release into v<version> at that commit, adds the mod to the registry, reads
// it into the index at once, and starts the release check.
//
// Who may do what is GitHub's to say: every step that writes to the repository asks GitHub, with the person's own
// token from the App's sign-in, whether they administer it.

import { randomBytes } from 'node:crypto';
import { createReadStream, rmSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { Readable } from 'node:stream';
import type { DatabaseSync } from 'node:sqlite';
import {
  FILE_NAME_PATTERN, FILE_ROLES, ID_PATTERN, isVersion, LIMITS, LINK_KEYS, MANIFEST_FILE, MOD_TYPES, readImageInfo, SCHEMA_URL,
  validateManifest, type Issue, type LinkKey, type Manifest, type ModFile, type Requirement,
} from '@edgemodders/edgemods-format';
import { githubApi, idDistance } from '@edgemodders/edgemods-checks';
import { indexOne } from '@edgemodders/edgemods-indexer';
import type { Catalog } from './catalog.js';
import type { AppRelease, AppRepo, CommitFile, GitHubApp, RepoClient } from './github-app.js';
import type { GitHubLinks } from './github-links.js';
import { toRegistered, type Registry } from './registry.js';
import type { SiteStore, User } from './site-store.js';

export const DRAFTS_MIGRATION = `CREATE TABLE drafts (
     id TEXT PRIMARY KEY,                 -- random, in the draft's address
     user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
     repo_id INTEGER NOT NULL,
     repo TEXT NOT NULL,                  -- owner/name
     installation_id INTEGER NOT NULL,
     data TEXT NOT NULL,                  -- JSON: the form (DraftData)
     page TEXT NOT NULL DEFAULT '',       -- the mod page, markdown
     release_id INTEGER,                  -- the draft release on GitHub that holds the files
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     UNIQUE (user_id, repo_id)
   );
   CREATE TABLE draft_images (            -- the card and the page's pictures, until Publish commits them
     draft_id TEXT NOT NULL REFERENCES drafts (id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     type TEXT NOT NULL,
     bytes BLOB NOT NULL,
     PRIMARY KEY (draft_id, name)
   );`;

/** Where Publish puts EDGEmods' own files in the repository: images/ (the format asks for it), the page beside it. */
export const PAGE_PATH = 'edgemods/page.md';
export const PAGE_IMAGES = 'images/edgemods';
export const CARD_BASE = 'images/edgemods-card';

export interface DraftFile {
  assetId: number;
  name: string;
  size: number;
  role: ModFile['role'];
  group?: string;
  title?: string;
  note?: string;
}

export type DraftRequirement = { mod: string; version: string; exact?: boolean } | { name: string; url: string };

export interface DraftData {
  id: string;
  name: string;
  summary: string;
  type: string;
  tags: string[];
  license: string;
  version: string;
  authorName: string;
  adult: boolean;
  gameVersion: string;
  links: Partial<Record<LinkKey, string>>;
  files: DraftFile[];
  requirements: DraftRequirement[];
  /** The page: written on EDGEmods (edgemods/page.md), or the repository's README.md. */
  pageSource: 'editor' | 'readme';
  /** The card image held in the draft: its name in draft_images and its size. */
  card?: { name: string; type: string; width: number; height: number };
  /** The repository's own edgemods.json when the draft started, kept for the fields the form does not show. */
  base?: Record<string, unknown>;
  hasReadme: boolean;
  defaultBranch: string;
  ownerLogin: string;
  ownerId: number;
  /** Edit page (PW5): the published mod whose page this draft changes, and the page's file. */
  editOf?: string;
  pagePath?: string;
}

export interface Draft {
  id: string;
  userId: string;
  repoId: number;
  repo: string;
  installationId: number;
  data: DraftData;
  page: string;
  releaseId?: number;
  createdAt: string;
  updatedAt: string;
}

/** A repository on the Add a mod page, and whether it can be added. */
export interface RepoChoice {
  repo: AppRepo;
  /** Why it cannot be added, in plain words; undefined when it can. */
  why?: string;
  /** Already on EDGEmods as this mod. */
  modId?: string;
  draftId?: string;
}

export class PublishError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = Record<string, any>;

const toDraft = (r: Row): Draft => ({
  id: r.id, userId: r.user_id, repoId: r.repo_id, repo: r.repo, installationId: r.installation_id, data: JSON.parse(r.data), page: r.page,
  releaseId: r.release_id ?? undefined, createdAt: r.created_at, updatedAt: r.updated_at,
});

/** What the publishing needs from the rest of the server. */
export interface PublishDeps {
  site: SiteStore;
  registry: Registry;
  catalog: Catalog;
  app: GitHubApp;
  links: GitHubLinks;
  /** Starts the release check for a mod's release (EDGEMODS_RELEASE_CHECK). */
  startCheck: (mod: string, version: string, githubToken: string) => Promise<void>;
  /** Stands in for GitHub in tests, for reading the mod into the index. */
  fetch?: typeof fetch;
  now?: () => Date;
}

export class Publishing {
  private readonly db: DatabaseSync;
  private readonly now: () => Date;

  constructor(private readonly d: PublishDeps) {
    this.db = d.site.db;
    this.now = d.now ?? (() => new Date());
  }

  // ---- the person and their repositories ----

  /** The person's GitHub token from the App's sign-in, or a PublishError asking them to connect GitHub (again). */
  async token(user: User): Promise<string> {
    const token = await this.d.links.token(user.id, this.d.app);
    if (!token) throw new PublishError('Connect GitHub first: EDGEmods needs to know which repositories are yours.', 401);
    return token;
  }

  /** The repositories the person can see through the App, each with whether it can be added and why not. */
  async choices(user: User): Promise<RepoChoice[]> {
    const repos = await this.d.app.userRepos(await this.token(user));
    const drafts = new Map(this.drafts(user).map((d) => [d.repoId, d.id]));
    return repos.map((repo) => {
      const registered = this.d.registry.byRepoId(repo.id);
      return { repo, why: registered ? undefined : this.whyNot(repo), modId: registered?.modId, draftId: drafts.get(repo.id) };
    });
  }

  private whyNot(repo: AppRepo): string | undefined {
    if (!repo.admin) return 'You are not an admin of this repository. Its admin can add it.';
    if (repo.private) return 'It is private. Mods on EDGEmods live in public repositories.';
    if (repo.archived) return 'It is archived, so it cannot get updates. Unarchive it on GitHub first.';
    if (this.d.site.isBlocked('repo', repo.id) || this.d.site.isBlocked('github', repo.owner.id)) return 'It cannot be published on EDGEmods. Contact the EDGEmods admins if you think this is a mistake.';
    return undefined;
  }

  /** The repository again, from GitHub, with the person's rights now; refuses anyone who may not publish it. */
  private async adminRepo(user: User, repoId: number): Promise<AppRepo> {
    const repo = await this.d.app.userRepo(await this.token(user), repoId);
    if (!repo) throw new PublishError('EDGEmods cannot see this repository any more. Give the EDGEmods App access to it on GitHub, then try again.', 403);
    const why = this.whyNot(repo);
    if (why) throw new PublishError(why, 403);
    const link = this.d.links.get(user.id);
    if (link && this.d.site.isBlocked('github', link.githubId)) throw new PublishError('This GitHub account cannot publish on EDGEmods.', 403);
    return repo;
  }

  // ---- drafts ----

  drafts(user: User): Draft[] {
    return (this.db.prepare('SELECT * FROM drafts WHERE user_id = ? ORDER BY updated_at DESC').all(user.id) as Row[]).map(toDraft);
  }

  /** The person's own draft, or a PublishError (404) for anyone else's. */
  draft(user: User, id: string): Draft {
    const r = this.db.prepare('SELECT * FROM drafts WHERE id = ? AND user_id = ?').get(id, user.id) as Row | undefined;
    if (!r) throw new PublishError('This draft is not there. It was published or discarded, or belongs to another account.', 404);
    return toDraft(r);
  }

  /** Starts a draft for a repository, filled in from what is there, or returns the one already started. */
  async start(user: User, repoId: number): Promise<Draft> {
    const existing = this.db.prepare('SELECT * FROM drafts WHERE user_id = ? AND repo_id = ?').get(user.id, repoId) as Row | undefined;
    if (existing) return toDraft(existing);
    const repo = await this.adminRepo(user, repoId);
    const registered = this.d.registry.byRepoId(repo.id);
    if (registered) throw new PublishError(`${repo.fullName} is on EDGEmods already, as "${registered.modId}".`, 409);
    const client = await this.d.app.repo(repo.installationId, repo.id, repo.fullName);
    const baseBytes = await client.file(repo.defaultBranch, MANIFEST_FILE);
    let base: Record<string, any> | undefined;
    try {
      base = baseBytes ? JSON.parse(new TextDecoder().decode(baseBytes)) : undefined;
      if (base === null || typeof base !== 'object' || Array.isArray(base)) base = undefined;
    } catch {
      base = undefined;
    }
    const hasReadme = Boolean(await client.file(repo.defaultBranch, 'README.md'));
    const link = this.d.links.get(user.id);
    const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
    const data: DraftData = {
      id: str(base?.id, repo.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.id.max)),
      name: str(base?.name, repo.name.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())).slice(0, LIMITS.name.max),
      summary: str(base?.summary, repo.description ?? '').slice(0, LIMITS.summary.max),
      type: str(base?.type, 'other'),
      tags: Array.isArray(base?.tags) ? base.tags.filter((t: unknown): t is string => typeof t === 'string').slice(0, LIMITS.tags.max)
        : repo.topics.filter((t) => t.length >= LIMITS.tag.min && t.length <= LIMITS.tag.max).slice(0, LIMITS.tags.max),
      license: str(base?.license, repo.license ?? ''),
      version: nextVersion(str(base?.version), (await client.releases()).map((r) => r.tag)),
      authorName: str(base?.author?.name, link?.login ?? repo.owner.login),
      adult: base?.adult === true,
      gameVersion: str(base?.gameVersion),
      links: typeof base?.links === 'object' && base.links ? Object.fromEntries(LINK_KEYS.filter((k) => typeof base!.links[k] === 'string').map((k) => [k, base!.links[k]])) : {},
      files: [],
      requirements: Array.isArray(base?.requirements) ? base.requirements.slice(0, LIMITS.requirements.max) : [],
      pageSource: 'editor',
      base,
      hasReadme,
      defaultBranch: repo.defaultBranch,
      ownerLogin: repo.owner.login,
      ownerId: repo.owner.id,
    };
    let page = '';
    if (typeof base?.page === 'string' && base.page !== 'README.md') {
      const bytes = await client.file(repo.defaultBranch, base.page);
      if (bytes && bytes.length <= LIMITS.readmeBytes) page = new TextDecoder().decode(bytes);
    }
    if (base?.page === 'README.md' || (base && base.page === undefined && hasReadme)) data.pageSource = 'readme';
    const id = randomBytes(12).toString('base64url');
    const at = this.now().toISOString();
    this.db.prepare('INSERT INTO drafts (id, user_id, repo_id, repo, installation_id, data, page, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, user.id, repo.id, repo.fullName, repo.installationId, JSON.stringify(data), page, at, at);
    return this.draft(user, id);
  }

  private save(draft: Draft): void {
    this.db.prepare('UPDATE drafts SET data = ?, page = ?, release_id = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(draft.data), draft.page, draft.releaseId ?? null, this.now().toISOString(), draft.id);
  }

  /** The details section of the form. Values are kept as typed; the checklist says what is wrong. */
  saveDetails(draft: Draft, f: Record<string, string>): void {
    const d = draft.data;
    const line = (v: string | undefined, max: number): string => (v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
    d.id = line(f.id, LIMITS.id.max).toLowerCase();
    d.name = line(f.name, LIMITS.name.max);
    d.summary = line(f.summary, LIMITS.summary.max);
    d.type = (MOD_TYPES as readonly string[]).includes(f.type) ? f.type : d.type;
    d.tags = [...new Set((f.tags ?? '').toLowerCase().split(/[,\s]+/).map((t) => t.trim()).filter(Boolean))].slice(0, LIMITS.tags.max);
    d.license = line(f.license, LIMITS.license.max);
    d.version = line(f.version, 40).replace(/^v/, '');
    d.authorName = line(f.authorName, LIMITS.authorName.max);
    d.adult = f.adult === '1';
    d.gameVersion = line(f.gameVersion, 12);
    d.links = Object.fromEntries(LINK_KEYS.map((k) => [k, line(f[`link-${k}`], LIMITS.url.max)]).filter(([, v]) => v));
    this.save(draft);
  }

  /** The card image, cropped to 2:1 by the page's script; checked here. */
  saveCard(draft: Draft, bytes: Uint8Array): void {
    if (bytes.length > LIMITS.imageBytes) throw new PublishError('The picture is larger than 5 MB. Use a smaller one.');
    const info = readImageInfo(bytes);
    if (!info) throw new PublishError('That file is not a PNG, JPEG or WebP picture.');
    const c = LIMITS.card;
    if (info.width < c.minWidth || info.height < c.minHeight) throw new PublishError(`The card must be at least ${c.minWidth} × ${c.minHeight} pixels; this one is ${info.width} × ${info.height}.`);
    if (Math.abs(info.width / info.height - c.ratio) > c.ratioTolerance) throw new PublishError(`The card must be twice as wide as it is tall (2:1); this one is ${info.width} × ${info.height}.`);
    const type = info.format === 'jpeg' ? 'image/jpeg' : `image/${info.format}`;
    this.putImage(draft.id, 'card', type, bytes);
    draft.data.card = { name: 'card', type, width: info.width, height: info.height };
    this.save(draft);
  }

  /** A picture for the page, from the editor; answers the address the editor shows it at. */
  addPageImage(draft: Draft, original: string, bytes: Uint8Array): string {
    if (bytes.length > LIMITS.imageBytes) throw new PublishError('The picture is larger than 5 MB. Use a smaller one.');
    const info = readImageInfo(bytes);
    if (!info) throw new PublishError('That file is not a PNG, JPEG or WebP picture.');
    const count = (this.db.prepare("SELECT count(*) AS n FROM draft_images WHERE draft_id = ? AND name <> 'card'").get(draft.id) as Row).n as number;
    if (count >= 40) throw new PublishError('A page can have up to 40 pictures added here.');
    const stem = original.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'picture';
    const name = `${stem}-${randomBytes(3).toString('hex')}.${info.format === 'jpeg' ? 'jpg' : info.format}`;
    this.putImage(draft.id, name, info.format === 'jpeg' ? 'image/jpeg' : `image/${info.format}`, bytes);
    return `/publish/${draft.id}/images/${name}`;
  }

  image(draftId: string, name: string): { type: string; bytes: Uint8Array } | undefined {
    const r = this.db.prepare('SELECT type, bytes FROM draft_images WHERE draft_id = ? AND name = ?').get(draftId, name) as Row | undefined;
    return r && { type: r.type, bytes: r.bytes };
  }

  private putImage(draftId: string, name: string, type: string, bytes: Uint8Array): void {
    this.db.prepare('INSERT INTO draft_images VALUES (?, ?, ?, ?) ON CONFLICT (draft_id, name) DO UPDATE SET type = excluded.type, bytes = excluded.bytes')
      .run(draftId, name, type, bytes);
  }

  savePage(draft: Draft, markdown: string, source: string): void {
    draft.page = markdown.replace(/\r\n/g, '\n').slice(0, LIMITS.readmeBytes);
    draft.data.pageSource = source === 'readme' ? 'readme' : 'editor';
    this.save(draft);
  }

  /** The README as the start of a page written on EDGEmods (a copy: the page stays its own file). */
  async copyReadme(user: User, draft: Draft): Promise<void> {
    const repo = await this.adminRepo(user, draft.repoId);
    const client = await this.client(repo);
    const bytes = await client.file(repo.defaultBranch, 'README.md');
    if (!bytes) throw new PublishError('The repository has no README.md.');
    draft.page = new TextDecoder().decode(bytes).slice(0, LIMITS.readmeBytes);
    draft.data.pageSource = 'editor';
    this.save(draft);
  }

  saveRequirements(draft: Draft, f: Record<string, string>): void {
    const out: DraftRequirement[] = [];
    for (let i = 0; i < LIMITS.requirements.max; i++) {
      const mod = (f[`req-${i}-mod`] ?? '').trim().toLowerCase();
      const version = (f[`req-${i}-version`] ?? '').trim().replace(/^v/, '');
      const name = (f[`req-${i}-name`] ?? '').trim().slice(0, LIMITS.requirementName.max);
      const url = (f[`req-${i}-url`] ?? '').trim().slice(0, LIMITS.url.max);
      if (mod || version) out.push({ mod, version, ...(f[`req-${i}-exact`] === '1' ? { exact: true } : {}) });
      else if (name || url) out.push({ name, url });
    }
    draft.data.requirements = out;
    this.save(draft);
  }

  /** The files' roles, titles, groups and notes; files ticked for removal leave the draft release too. */
  async saveFiles(user: User, draft: Draft, f: Record<string, string>): Promise<void> {
    const keep: DraftFile[] = [];
    const drop: DraftFile[] = [];
    draft.data.files.forEach((file, i) => {
      if (f[`file-${i}-remove`] === '1') return void drop.push(file);
      const role = (FILE_ROLES as readonly string[]).includes(f[`file-${i}-role`]) ? (f[`file-${i}-role`] as DraftFile['role']) : file.role;
      const clean = (v: string | undefined, max: number): string | undefined => (v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max) || undefined;
      keep.push({
        ...file, role,
        group: role === 'choose-one' ? clean(f[`file-${i}-group`], LIMITS.fileGroup.max) : undefined,
        title: clean(f[`file-${i}-title`], LIMITS.fileTitle.max),
        note: clean(f[`file-${i}-note`], LIMITS.fileNote.max),
      });
    });
    if (drop.length) {
      const client = await this.client(await this.adminRepo(user, draft.repoId));
      for (const file of drop) await client.deleteAsset(file.assetId);
    }
    draft.data.files = keep;
    this.save(draft);
  }

  /** The repository's own releases' files, to pick from (drafts left out). */
  async releaseFiles(user: User, draft: Draft): Promise<{ release: string; id: number; name: string; size: number }[]> {
    const client = await this.client(await this.adminRepo(user, draft.repoId));
    return (await client.releases()).filter((r) => !r.draft).flatMap((r) => r.assets.filter((a) => FILE_NAME_PATTERN.test(a.name)).map((a) => ({ release: r.tag, id: a.id, name: a.name, size: a.size })));
  }

  /** A file uploaded on the page (a temporary file here), streamed into the draft release, then deleted. */
  async addUpload(user: User, draft: Draft, name: string, path: string): Promise<void> {
    try {
      this.fileNameOk(draft, name);
      const size = statSync(path).size;
      if (size <= 0) throw new PublishError(`${name} is empty.`);
      const client = await this.client(await this.adminRepo(user, draft.repoId));
      const release = await this.draftRelease(client, draft);
      const asset = await client.uploadAsset(release.id, name, size, Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>, contentType(name));
      this.addFile(draft, asset);
    } finally {
      rmSync(path, { force: true });
    }
  }

  /** A file from one of the repository's releases, copied into the draft release. */
  async copyFile(user: User, draft: Draft, assetId: number): Promise<void> {
    const client = await this.client(await this.adminRepo(user, draft.repoId));
    const found = (await client.releases()).filter((r) => !r.draft).flatMap((r) => r.assets).find((a) => a.id === assetId);
    if (!found) throw new PublishError('That file is not on a release of this repository any more.');
    this.fileNameOk(draft, found.name);
    const release = await this.draftRelease(client, draft);
    const { body } = await client.downloadAsset(found.id);
    const asset = await client.uploadAsset(release.id, found.name, found.size, body, contentType(found.name));
    this.addFile(draft, asset);
  }

  private fileNameOk(draft: Draft, name: string): void {
    if (!FILE_NAME_PATTERN.test(name) || name.length > LIMITS.fileName.max) {
      throw new PublishError(`"${name}" is not a file name EDGEmods takes: a .zip or .7z, with letters, digits, dots, dashes, underscores and + only (GitHub renames anything else).`);
    }
    if (draft.data.files.some((f) => f.name === name)) throw new PublishError(`${name} is in the list already.`);
    if (draft.data.files.length >= LIMITS.files.max) throw new PublishError(`A release can list up to ${LIMITS.files.max} files.`);
  }

  private addFile(draft: Draft, asset: { id: number; name: string; size: number }): void {
    const first = draft.data.files.length === 0;
    draft.data.files.push({ assetId: asset.id, name: asset.name, size: asset.size, role: first ? 'required' : 'optional', title: first ? 'Main file' : undefined });
    this.save(draft);
  }

  /** The draft release that holds the files, made the first time a file is added. Its tag is set at Publish. */
  private async draftRelease(client: RepoClient, draft: Draft): Promise<AppRelease> {
    if (draft.releaseId) {
      const known = await client.release(draft.releaseId);
      if (known?.draft) return known;
    }
    const made = await client.createDraft(`edgemods-draft-${draft.id.slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`, `${draft.data.name || draft.repo} (draft on EDGEmods)`, draft.data.defaultBranch);
    draft.releaseId = made.id;
    draft.data.files = [];
    this.save(draft);
    return made;
  }

  private client(repo: AppRepo): Promise<RepoClient> {
    return this.d.app.repo(repo.installationId, repo.id, repo.fullName);
  }

  // ---- the checklist and Publish ----

  /** edgemods.json as Publish would write it, with everything still wrong with the draft. */
  manifest(draft: Draft): { manifest: Record<string, unknown>; issues: Issue[] } {
    const d = draft.data;
    const base = { ...(d.base ?? {}) };
    delete base.$schema;
    const ext = d.card ? (d.card.type === 'image/jpeg' ? 'jpg' : d.card.type.slice(6)) : 'png';
    const manifest: Record<string, unknown> = {
      $schema: SCHEMA_URL,
      ...base,
      schemaVersion: 1,
      id: d.id,
      name: d.name,
      summary: d.summary,
      version: d.version,
      author: { name: d.authorName, github: d.ownerLogin },
      license: d.license,
      type: d.type,
      ...(d.tags.length ? { tags: d.tags } : {}),
      ...(d.gameVersion ? { gameVersion: d.gameVersion } : {}),
      ...(d.adult ? { adult: true } : {}),
      images: { ...((base.images as object) ?? {}), card: d.card ? `${CARD_BASE}.${ext}` : (base.images as any)?.card ?? '' },
      page: d.pageSource === 'readme' ? 'README.md' : PAGE_PATH,
      files: d.files.map(({ assetId: _a, size: _s, ...f }) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined))),
      requirements: d.requirements.map((r) => ('mod' in r ? { mod: r.mod, version: r.version, ...(r.exact ? { exact: true } : {}) } : { name: r.name, url: r.url })) as Requirement[],
      ...(Object.keys(d.links).length ? { links: d.links } : {}),
    };
    if (!(manifest.requirements as unknown[]).length) delete manifest.requirements;
    if ('adult' in manifest && !d.adult) delete manifest.adult;
    let issues = validateManifest(manifest).issues;
    // What the format cannot see from edgemods.json alone; no card yet is one thing to do, not three.
    if (!d.card && !(base.images as any)?.card) {
      issues = issues.filter((i) => i.path !== 'images.card');
      issues.unshift({ level: 'error', path: 'images.card', message: 'Add a card picture.' });
    }
    if (!d.files.length) {
      issues = issues.filter((i) => !i.path.startsWith('files'));
      issues.unshift({ level: 'error', path: 'files', message: 'Add the mod\'s files: at least one zip.' });
    }
    if (d.pageSource === 'readme' && !d.hasReadme) issues.push({ level: 'error', path: 'page', message: 'The repository has no README.md: write the page here instead.' });
    if (d.pageSource === 'editor' && !draft.page.trim()) issues.push({ level: 'error', path: 'page', message: 'Write the mod page.' });
    if (d.id && ID_PATTERN.test(d.id)) {
      const taken = this.d.registry.get(d.id);
      if (taken && taken.repoId !== draft.repoId) issues.push({ level: 'error', path: 'id', message: `The mod id "${d.id}" is used by another mod on EDGEmods. Pick another.` });
      const close = this.d.registry.ids().filter((x) => x !== d.id && idDistance(x, d.id) <= 1);
      if (close.length) issues.push({ level: 'warning', path: 'id', message: `The id "${d.id}" is very close to ${close.map((x) => `"${x}"`).join(', ')}. EDGEmods admins may ask about it.` });
    }
    for (const r of d.requirements) {
      if ('mod' in r && r.mod && !this.d.registry.get(r.mod)) issues.push({ level: 'error', path: 'requirements', message: `"${r.mod}" is not a mod on EDGEmods. Check its id on its page, or add it as a link instead.` });
    }
    return { manifest, issues };
  }

  /**
   * Publishes the draft: one commit, the release, the registry, the index, the check. Returns the mod's id. Every
   * step before the commit can fail without leaving anything behind on GitHub but the draft release.
   */
  async publish(user: User, draft: Draft): Promise<string> {
    const { manifest, issues } = this.manifest(draft);
    const errors = issues.filter((i) => i.level === 'error');
    if (errors.length) throw new PublishError(`Not yet: ${errors[0].message}`);
    if (!isVersion(draft.data.version)) throw new PublishError('The version is not a version number such as 1.0.0.');
    const repo = await this.adminRepo(user, draft.repoId);
    if (this.d.registry.byRepoId(repo.id)) throw new PublishError(`${repo.fullName} is on EDGEmods already.`, 409);
    const client = await this.client(repo);
    const tag = `v${draft.data.version}`;
    if (await client.hasTag(tag)) throw new PublishError(`The repository has a tag ${tag} already. Pick a new version number, such as the next one up.`);
    if (!draft.releaseId) throw new PublishError('Add the mod\'s files first.');
    const release = await client.release(draft.releaseId);
    if (!release?.draft) throw new PublishError('The draft release with the files is gone from GitHub. Add the files again.');
    const missing = draft.data.files.filter((f) => !release.assets.some((a) => a.id === f.assetId));
    if (missing.length) throw new PublishError(`${missing[0].name} is no longer on the draft release. Remove it here and add it again.`);

    const files: { path: string; bytes: Uint8Array }[] = [];
    let page = draft.page;
    if (draft.data.pageSource === 'editor') {
      const prefix = `/publish/${draft.id}/images/`;
      for (const r of this.db.prepare("SELECT name, bytes FROM draft_images WHERE draft_id = ? AND name <> 'card'").all(draft.id) as Row[]) {
        if (!page.includes(prefix + r.name)) continue;
        files.push({ path: `${PAGE_IMAGES}/${r.name}`, bytes: r.bytes });
        page = page.split(prefix + r.name).join(`../${PAGE_IMAGES}/${r.name}`);
      }
      files.push({ path: PAGE_PATH, bytes: new TextEncoder().encode(page.endsWith('\n') ? page : `${page}\n`) });
    }
    if (draft.data.card) {
      const card = this.image(draft.id, 'card')!;
      files.push({ path: (manifest.images as { card: string }).card, bytes: card.bytes });
    }
    files.push({ path: MANIFEST_FILE, bytes: new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`) });

    const link = this.d.links.get(user.id);
    const author = link ? { name: link.login, email: `${link.githubId}+${link.login}@users.noreply.github.com` } : undefined;
    const sha = await client.commit(repo.defaultBranch, files, `Publish ${draft.data.name} ${draft.data.version} on EDGEmods`, author);
    await client.updateRelease(release.id, {
      tag, target: sha, draft: false, name: `${draft.data.name} ${draft.data.version}`,
      prerelease: draft.data.version.includes('-'), body: draft.data.summary,
    });

    const refused = this.d.registry.add({
      modId: draft.data.id, repo: repo.fullName, repoId: repo.id, ownerId: repo.owner.id, ownerLogin: repo.owner.login,
      addedBy: user.id, publisherId: link?.githubId, publisherLogin: link?.login,
    });
    if (refused) throw new PublishError(refused === 'id-taken' ? `The mod id "${draft.data.id}" was taken a moment ago. The release is made; ask the EDGEmods admins to finish it.` : `${repo.fullName} is on EDGEmods already.`, 409);
    this.db.prepare('DELETE FROM drafts WHERE id = ?').run(draft.id);
    this.d.site.log(user.username ?? user.id, 'Published a mod', `${draft.data.id} ${draft.data.version} from ${repo.fullName}`);

    // Read into the index at once, so the page shows now, then start the check.
    const token = await this.d.app.repoToken(repo.installationId, repo.id);
    await this.indexNow(draft.data.id, token);
    await this.d.startCheck(draft.data.id, draft.data.version, token).catch((err) => console.error(`release check for ${draft.data.id}: ${err instanceof Error ? err.message : err}`));
    return draft.data.id;
  }

  /** Reads a registered mod into the index now, with a token that can read its repository. */
  async indexNow(modId: string, token?: string): Promise<{ indexed: boolean; problems: { message: string }[] }> {
    const row = this.d.registry.get(modId);
    if (!row) return { indexed: false, problems: [{ message: 'not on the registry' }] };
    const db = this.d.catalog.writable();
    try {
      return await indexOne(db, toRegistered(row), githubApi(token, this.d.fetch), this.now);
    } finally {
      db.close();
    }
  }

  // ---- Edit page (PW5): a published mod's page, changed in the editor and committed ----

  /** Whether a person may be offered Edit page on a mod: they published it, or own its repository. GitHub decides at Start. */
  mayEdit(user: User, modId: string): boolean {
    const row = this.d.registry.get(modId);
    const link = this.d.links.get(user.id);
    return Boolean(row && (row.addedBy === user.id || (link && (link.githubId === row.publisherId || link.githubId === row.ownerId)) || user.githubId === row.ownerId));
  }

  /** Starts editing a published mod's page: the page's file on the default branch, its pictures shown by EDGEmods. */
  async startEdit(user: User, modId: string): Promise<Draft> {
    const row = this.d.registry.get(modId);
    if (!row) throw new PublishError('That mod is not on EDGEmods.', 404);
    const existing = this.db.prepare('SELECT * FROM drafts WHERE user_id = ? AND repo_id = ?').get(user.id, row.repoId) as Row | undefined;
    if (existing) {
      const d = toDraft(existing);
      if (d.data.editOf === modId) return d;
      throw new PublishError('You have a draft for this repository already. Finish or discard it on Add a mod first.', 409);
    }
    const repo = await this.adminRepo(user, row.repoId);
    const client = await this.client(repo);
    let pagePath = 'README.md';
    const manifestBytes = await client.file(repo.defaultBranch, MANIFEST_FILE);
    let base: Record<string, any> | undefined;
    try {
      const m = manifestBytes ? JSON.parse(new TextDecoder().decode(manifestBytes)) : undefined;
      if (typeof m?.page === 'string') pagePath = m.page;
      // The mod's face (name, summary, type, tags, links, adult, card) is edited too, from this edgemods.json, when it
      // is a good one; a broken one leaves only the page to edit (the owner, 2027-01-01: upkeep is not a release).
      if (m && typeof m === 'object' && !Array.isArray(m) && validateManifest(m).issues.every((i) => i.level !== 'error')) base = m;
    } catch {
      // The default branch's edgemods.json is broken: edit the README, as the format's default.
    }
    const bytes = await client.file(repo.defaultBranch, pagePath);
    const text = bytes ? new TextDecoder().decode(bytes).slice(0, LIMITS.readmeBytes) : '';
    const page = text.replace(PICTURE_LINK, (all, before: string, target: string, after: string) => {
      const path = resolveInRepo(pagePath, target);
      return path ? `${before}/mods/${modId}/images/${path}${after}` : all;
    });
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const data: DraftData = {
      id: modId, name: str(base?.name) || modId, summary: str(base?.summary), type: str(base?.type) || 'other',
      tags: Array.isArray(base?.tags) ? base.tags.filter((t: unknown): t is string => typeof t === 'string') : [],
      license: str(base?.license), version: str(base?.version), authorName: str(base?.author?.name), adult: base?.adult === true, gameVersion: str(base?.gameVersion),
      links: base?.links && typeof base.links === 'object' ? Object.fromEntries(LINK_KEYS.filter((k) => typeof base!.links[k] === 'string').map((k) => [k, base!.links[k]])) : {},
      files: [], requirements: [], pageSource: pagePath === 'README.md' ? 'readme' : 'editor', hasReadme: pagePath === 'README.md',
      defaultBranch: repo.defaultBranch, ownerLogin: repo.owner.login, ownerId: repo.owner.id, editOf: modId, pagePath, base,
    };
    const id = randomBytes(12).toString('base64url');
    const at = this.now().toISOString();
    this.db.prepare('INSERT INTO drafts (id, user_id, repo_id, repo, installation_id, data, page, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, user.id, repo.id, repo.fullName, repo.installationId, JSON.stringify(data), page, at, at);
    return this.draft(user, id);
  }

  /**
   * The face's fields from an edit form (name, summary, type, tags, links, adult) into the draft, when the draft can
   * edit them (the default branch's edgemods.json is a good one). The rest of edgemods.json is the release's business.
   */
  saveFace(draft: Draft, f: Record<string, string>): void {
    if (!draft.data.base) return;
    const d = draft.data;
    const line = (v: string | undefined, max: number): string => (v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
    d.name = line(f.name, LIMITS.name.max);
    d.summary = line(f.summary, LIMITS.summary.max);
    d.type = (MOD_TYPES as readonly string[]).includes(f.type) ? f.type : d.type;
    d.tags = [...new Set((f.tags ?? '').toLowerCase().split(/[,\s]+/).map((t) => t.trim()).filter(Boolean))].slice(0, LIMITS.tags.max);
    d.adult = f.adult === '1';
    d.links = Object.fromEntries(LINK_KEYS.map((k) => [k, line(f[`link-${k}`], LIMITS.url.max)]).filter(([, v]) => v));
    this.save(draft);
  }

  /**
   * The default branch's edgemods.json with the face changed (name, summary, type, tags, links, adult, a new card), the
   * rest as it is; with what is wrong. Undefined when the draft cannot edit the face.
   */
  faceManifest(draft: Draft): { manifest: Record<string, any>; changed: boolean; issues: Issue[] } | undefined {
    const d = draft.data;
    if (!d.base) return undefined;
    const ext = d.card ? (d.card.type === 'image/jpeg' ? 'jpg' : d.card.type.slice(6)) : undefined;
    const m: Record<string, any> = { ...d.base, name: d.name, summary: d.summary, type: d.type };
    if (d.tags.length) m.tags = d.tags; else delete m.tags;
    if (Object.keys(d.links).length) m.links = d.links; else delete m.links;
    if (d.adult) m.adult = true; else delete m.adult;
    if (ext) m.images = { ...(d.base.images ?? {}), card: `${CARD_BASE}.${ext}` };
    const issues = validateManifest(m).issues.filter((i) => i.level === 'error');
    return { manifest: m, changed: JSON.stringify(m) !== JSON.stringify(d.base), issues };
  }

  /**
   * Commits the edited page, its new pictures, and the face's changes in edgemods.json (and a new card) to the default
   * branch in one commit, taking away pictures in images/edgemods/ that nothing shows any more; then reads the mod again
   * so it shows now. No release and no version: upkeep (the owner, 2027-01-01).
   */
  async saveEdit(user: User, draft: Draft, markdown: string): Promise<string> {
    const modId = draft.data.editOf;
    const pagePath = draft.data.pagePath;
    if (!modId || !pagePath) throw new PublishError('This draft is not a page edit.');
    const repo = await this.adminRepo(user, draft.repoId);
    const dir = posix.dirname(pagePath);
    const rel = (path: string): string => posix.relative(dir === '.' ? '' : dir, path) || path;
    let page = markdown.replace(/\r\n/g, '\n').slice(0, LIMITS.readmeBytes);
    const files: CommitFile[] = [];
    const prefix = `/publish/${draft.id}/images/`;
    for (const r of this.db.prepare('SELECT name, bytes FROM draft_images WHERE draft_id = ?').all(draft.id) as Row[]) {
      if (!page.includes(prefix + r.name)) continue;
      files.push({ path: `${PAGE_IMAGES}/${r.name}`, bytes: r.bytes });
      page = page.split(prefix + r.name).join(rel(`${PAGE_IMAGES}/${r.name}`));
    }
    // Pictures already in the repository were shown through EDGEmods; back to paths beside the page.
    page = page.split(`/mods/${modId}/images/`).join('\u0000').replace(/\u0000([^\s)"'>]+)/g, (_all, path: string) => rel(decodeURIComponent(path)));
    files.push({ path: pagePath, bytes: new TextEncoder().encode(page.endsWith('\n') ? page : `${page}\n`) });
    // The face, in edgemods.json: only what changed, the rest as the modder has it.
    const face = this.faceManifest(draft);
    if (face?.issues.length) throw new PublishError(`The details are not right yet: ${face.issues[0].message}`);
    if (face?.changed) {
      files.push({ path: MANIFEST_FILE, bytes: new TextEncoder().encode(`${JSON.stringify(face.manifest, null, 2)}\n`) });
      if (draft.data.card) files.push({ path: face.manifest.images.card, bytes: this.image(draft.id, 'card')!.bytes });
    }
    const client = await this.client(repo);
    // Pictures EDGEmods saved for the page (images/edgemods/) that the page and the card no longer show: taken away.
    const keep = new Set([...files.map((f) => f.path), (face?.manifest ?? draft.data.base)?.images?.card, ...((face?.manifest ?? draft.data.base)?.images?.gallery ?? []).map((g: { path: string }) => g.path)]);
    const shown = (path: string): boolean => keep.has(path) || page.includes(rel(path));
    for (const path of await client.paths(repo.defaultBranch, PAGE_IMAGES)) if (!shown(path)) files.push({ path, remove: true });
    const link = this.d.links.get(user.id);
    const author = link ? { name: link.login, email: `${link.githubId}+${link.login}@users.noreply.github.com` } : undefined;
    const removed = files.filter((f) => f.remove).length;
    await client.commit(repo.defaultBranch, files, face?.changed ? 'Update the mod page and details on EDGEmods' : 'Update the mod page on EDGEmods', author);
    this.db.prepare('DELETE FROM drafts WHERE id = ?').run(draft.id);
    this.d.site.log(user.username ?? user.id, 'Edited a mod page', `${modId} in ${repo.fullName}${face?.changed ? ', with its details' : ''}${removed ? `, ${removed} unused picture${removed === 1 ? '' : 's'} taken away` : ''}`);
    await this.indexNow(modId, await this.d.app.repoToken(repo.installationId, repo.id));
    return modId;
  }

  /**
   * The App's webhook (PW5): a release published, or a push to the default branch, in a repository on the registry.
   * The mod is read again at once (a new release shows as soon as it passes; a page pushed shows now), and a new
   * release's check starts. Repositories not on the registry are ignored.
   */
  async refresh(repoId: number, installationId: number, e: { fullName?: string; ownerLogin?: string; version?: string }): Promise<string | undefined> {
    const row = this.d.registry.byRepoId(repoId);
    if (!row) return undefined;
    if (e.fullName && e.ownerLogin && e.fullName !== row.repo) this.d.registry.rename(row.modId, e.fullName, e.ownerLogin);
    const token = await this.d.app.repoToken(installationId, repoId);
    await this.indexNow(row.modId, token);
    if (e.version && isVersion(e.version)) await this.d.startCheck(row.modId, e.version, token);
    return row.modId;
  }

  /** Drops a draft, and its draft release on GitHub with the files in it. */
  async discard(user: User, draft: Draft): Promise<void> {
    if (draft.releaseId) {
      try {
        const client = await this.client(await this.adminRepo(user, draft.repoId));
        const release = await client.release(draft.releaseId);
        if (release?.draft) await client.deleteRelease(release.id);
      } catch (err) {
        console.error(`discarding draft ${draft.id}: the draft release stays on GitHub: ${err instanceof Error ? err.message : err}`);
      }
    }
    this.db.prepare('DELETE FROM drafts WHERE id = ?').run(draft.id);
  }
}

/** A markdown picture or an HTML img's src: the text before the address, the address, the text after. */
const PICTURE_LINK = /(!\[[^\]]*\]\(\s*<?|<img\b[^>]*?\bsrc\s*=\s*["'])([^)\s"'<>]+)(\s*>?\)|["'])/gi;

/** A picture's address in a page, as a path in the repository; undefined for one elsewhere, or that climbs out. */
function resolveInRepo(pagePath: string, target: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//') || target.startsWith('#')) return undefined;
  const dir = posix.dirname(pagePath);
  const path = posix.normalize(target.startsWith('/') ? target.slice(1) : posix.join(dir === '.' ? '' : dir, target));
  return !path || path.startsWith('..') || path.startsWith('/') ? undefined : path;
}

/** The version a new release would have: one up from what edgemods.json or the tags say, or 1.0.0. */
export function nextVersion(fromManifest: string, tags: string[]): string {
  const versions = [fromManifest, ...tags.map((t) => t.replace(/^v/, ''))].filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  if (!versions.length) return '1.0.0';
  const [a, b, c] = versions.map((v) => v.split('.').map(Number)).sort((x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2])[0];
  return `${a}.${b}.${c + 1}`;
}

function contentType(name: string): string {
  return name.toLowerCase().endsWith('.7z') ? 'application/x-7z-compressed' : 'application/zip';
}
