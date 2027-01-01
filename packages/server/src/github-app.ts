// The EDGEmods GitHub App (docs/design.md, "Publishing on the website"; its setup: docs/github-app-setup.md). A
// modder installs it on the repositories they choose; EDGEmods can then write to those only.
//
// Two kinds of token:
// - The person's own, from the App's sign-in ("user-to-server"): who they are on GitHub, which repositories they
//   administer with the App installed. Every check of a person's rights uses it, so GitHub decides.
// - The installation's, scoped to one repository at a time: what EDGEmods writes there (a commit, a draft release, its
//   files). Asked with a short JSON Web Token signed with the App's private key.
//
// Everything read from GitHub about a repository is data. Nothing from a repository is run.

import { createSign } from 'node:crypto';
import type { GitHubAppConfig } from './config.js';

export type Fetch = typeof fetch;

const API = 'https://api.github.com';
const UPLOADS = 'https://uploads.github.com';
const WEB = 'https://github.com';

export class GitHubAppError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** The person's token from the App's sign-in, and when it and its refresh token end (both are optional on GitHub). */
export interface UserToken {
  accessToken: string;
  expiresAt?: string;
  refreshToken?: string;
  refreshExpiresAt?: string;
}

export interface GitHubUser {
  id: number;
  login: string;
  name?: string;
}

/** A repository the person can see through an installation of the App, with their own rights on it. */
export interface AppRepo {
  id: number;
  fullName: string;
  name: string;
  owner: { id: number; login: string; type: string };
  private: boolean;
  archived: boolean;
  fork: boolean;
  defaultBranch: string;
  description?: string;
  license?: string;
  topics: string[];
  htmlUrl: string;
  /** The person is an admin of the repository: only an admin may publish it. */
  admin: boolean;
  installationId: number;
}

export interface DraftAsset {
  id: number;
  name: string;
  size: number;
}

export interface AppRelease {
  id: number;
  tag: string;
  name?: string;
  draft: boolean;
  prerelease: boolean;
  assets: DraftAsset[];
}

/** A file written in a commit, or taken away (`remove`, for a picture the page no longer shows). */
export type CommitFile = { path: string; bytes: Uint8Array; remove?: undefined } | { path: string; remove: true; bytes?: undefined };

const toRepo = (r: any, installationId: number): AppRepo => ({
  id: r.id,
  fullName: r.full_name,
  name: r.name,
  owner: { id: r.owner.id, login: r.owner.login, type: r.owner.type },
  private: Boolean(r.private),
  archived: Boolean(r.archived),
  fork: Boolean(r.fork),
  defaultBranch: r.default_branch,
  description: r.description ?? undefined,
  license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : undefined,
  topics: Array.isArray(r.topics) ? r.topics.filter((t: unknown): t is string => typeof t === 'string') : [],
  htmlUrl: r.html_url,
  admin: Boolean(r.permissions?.admin),
  installationId,
});

const toRelease = (r: any): AppRelease => ({
  id: r.id,
  tag: r.tag_name,
  name: r.name ?? undefined,
  draft: Boolean(r.draft),
  prerelease: Boolean(r.prerelease),
  assets: (r.assets as any[] ?? []).map((a) => ({ id: a.id, name: a.name, size: a.size })),
});

const b64url = (data: string | Buffer): string => Buffer.from(data).toString('base64url');
const enc = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

export class GitHubApp {
  private jwtCache?: { token: string; until: number };
  private readonly tokens = new Map<string, { token: string; until: number }>();

  constructor(readonly config: GitHubAppConfig, private readonly fetchFn: Fetch = fetch, private readonly now: () => number = Date.now) {}

  /** GitHub's page to install the App on more repositories. */
  installUrl(): string {
    return `${WEB}/apps/${this.config.slug}/installations/new`;
  }

  /** The App's sign-in page; GitHub comes back to `redirectUri` with a code and the state. */
  authorizeUrl(redirectUri: string, state: string): string {
    const q = new URLSearchParams({ client_id: this.config.clientId, redirect_uri: redirectUri, state, allow_signup: 'true' });
    return `${WEB}/login/oauth/authorize?${q}`;
  }

  async exchange(code: string, redirectUri: string): Promise<UserToken> {
    return this.oauth({ client_id: this.config.clientId, client_secret: this.config.clientSecret, code, redirect_uri: redirectUri });
  }

  async refresh(refreshToken: string): Promise<UserToken> {
    return this.oauth({ client_id: this.config.clientId, client_secret: this.config.clientSecret, grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  private async oauth(params: Record<string, string>): Promise<UserToken> {
    const res = await this.fetchFn(`${WEB}/login/oauth/access_token`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'edgemods' },
      body: new URLSearchParams(params),
      redirect: 'error',
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok || typeof body.access_token !== 'string') throw new GitHubAppError(res.status === 200 ? 401 : res.status, `GitHub did not give a token: ${body.error ?? res.status}`);
    const at = (seconds: unknown): string | undefined => (typeof seconds === 'number' && seconds > 0 ? new Date(this.now() + seconds * 1000).toISOString() : undefined);
    return {
      accessToken: body.access_token,
      expiresAt: at(body.expires_in),
      refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : undefined,
      refreshExpiresAt: at(body.refresh_token_expires_in),
    };
  }

  // ---- as the person ----

  async user(token: string): Promise<GitHubUser> {
    const u = await this.json<any>('GET', '/user', token);
    return { id: u.id, login: u.login, name: u.name ?? undefined };
  }

  /** Every repository the person can see through an installation of the App, with their rights on each. */
  async userRepos(token: string): Promise<AppRepo[]> {
    const out: AppRepo[] = [];
    const installs = await this.json<any>('GET', '/user/installations?per_page=100', token);
    for (const inst of (installs.installations as any[] ?? []).slice(0, 50)) {
      for (let page = 1; page <= 10; page++) {
        const batch = await this.json<any>('GET', `/user/installations/${inst.id}/repositories?per_page=100&page=${page}`, token);
        const repos = (batch.repositories as any[] ?? []);
        out.push(...repos.map((r) => toRepo(r, inst.id)));
        if (repos.length < 100) break;
      }
    }
    return out.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  /** One repository through the App, by GitHub's numeric id, with the person's rights; undefined if they cannot see it. */
  async userRepo(token: string, repoId: number): Promise<AppRepo | undefined> {
    return (await this.userRepos(token)).find((r) => r.id === repoId);
  }

  // ---- as the App, on one repository ----

  /** The App's own short token (a JSON Web Token, RS256, 9 minutes), for asking installation tokens. */
  appJwt(): string {
    const now = Math.floor(this.now() / 1000);
    if (this.jwtCache && this.jwtCache.until > now + 60) return this.jwtCache.token;
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const body = b64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: this.config.clientId }));
    const signature = createSign('RSA-SHA256').update(`${head}.${body}`).sign(this.config.privateKey);
    const token = `${head}.${body}.${b64url(signature)}`;
    this.jwtCache = { token, until: now + 540 };
    return token;
  }

  /** A token for one repository of one installation, kept until a few minutes before GitHub ends it. */
  async repoToken(installationId: number, repoId: number): Promise<string> {
    const key = `${installationId}:${repoId}`;
    const cached = this.tokens.get(key);
    if (cached && cached.until > this.now() + 5 * 60_000) return cached.token;
    const res = await this.json<any>('POST', `/app/installations/${installationId}/access_tokens`, this.appJwt(), { repository_ids: [repoId] });
    const until = Date.parse(res.expires_at) || this.now() + 50 * 60_000;
    this.tokens.set(key, { token: res.token, until });
    return res.token;
  }

  /** The App's installation on a repository, if it is installed there. */
  async installationOf(fullName: string): Promise<number | undefined> {
    const res = await this.request('GET', `/repos/${fullName}/installation`, this.appJwt());
    if (res.status === 404) return undefined;
    if (!res.ok) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for the App's installation on ${fullName}`);
    return ((await res.json()) as any).id;
  }

  /** A client for one repository, with an installation token. */
  async repo(installationId: number, repoId: number, fullName: string): Promise<RepoClient> {
    return new RepoClient(this, fullName, await this.repoToken(installationId, repoId));
  }

  // ---- plumbing ----

  async request(method: string, path: string, token: string, body?: unknown, extra: RequestInit = {}): Promise<Response> {
    const url = path.startsWith('https://') ? path : `${API}${path}`;
    return this.fetchFn(url, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'edgemods',
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && !(extra.body) ? { 'Content-Type': 'application/json' } : {}),
        ...((extra.headers as Record<string, string>) ?? {}),
      },
      body: body !== undefined ? JSON.stringify(body) : extra.body,
      ...(extra.body ? { duplex: 'half' } : {}),
      redirect: extra.redirect ?? 'follow',
    } as RequestInit);
  }

  async json<T>(method: string, path: string, token: string, body?: unknown): Promise<T> {
    const res = await this.request(method, path, token, body);
    if (!res.ok) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for ${method} ${path.replace(/\?.*$/, '')}`);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
}

/** What EDGEmods does in one repository through the App's installation. */
export class RepoClient {
  constructor(private readonly app: GitHubApp, readonly fullName: string, private readonly token: string) {}

  private json<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.app.json<T>(method, `/repos/${this.fullName}${path}`, this.token, body);
  }

  /** A file's bytes at a ref, or undefined if it is not there. */
  async file(ref: string, path: string): Promise<Uint8Array | undefined> {
    const res = await this.app.request('GET', `/repos/${this.fullName}/contents/${enc(path)}?ref=${encodeURIComponent(ref)}`, this.token, undefined, {
      headers: { Accept: 'application/vnd.github.raw+json' },
    });
    if (res.status === 404) return undefined;
    if (!res.ok) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for ${path}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  /** The files under a folder at a ref (its whole tree read once), such as the page's pictures. */
  async paths(ref: string, folder: string): Promise<string[]> {
    const res = await this.app.request('GET', `/repos/${this.fullName}/git/trees/${encodeURIComponent(ref)}?recursive=1`, this.token);
    if (res.status === 404) return [];
    if (!res.ok) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for the files of ${ref}`);
    const body = (await res.json()) as { tree?: { path: string; type: string }[] };
    const prefix = `${folder.replace(/\/+$/, '')}/`;
    return (body.tree ?? []).filter((e) => e.type === 'blob' && e.path.startsWith(prefix)).map((e) => e.path);
  }

  /** Every release, drafts included (the installation may see them), newest first. */
  async releases(): Promise<AppRelease[]> {
    const out: AppRelease[] = [];
    for (let page = 1; page <= 5; page++) {
      const batch = await this.json<any[]>('GET', `/releases?per_page=100&page=${page}`);
      out.push(...batch.map(toRelease));
      if (batch.length < 100) break;
    }
    return out;
  }

  async release(id: number): Promise<AppRelease | undefined> {
    const res = await this.app.request('GET', `/repos/${this.fullName}/releases/${id}`, this.token);
    if (res.status === 404) return undefined;
    if (!res.ok) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for release ${id}`);
    return toRelease(await res.json());
  }

  /** Whether a tag exists already. */
  async hasTag(tag: string): Promise<boolean> {
    const res = await this.app.request('GET', `/repos/${this.fullName}/git/ref/tags/${encodeURIComponent(tag)}`, this.token);
    if (res.status === 404) return false;
    if (!res.ok) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for the tag ${tag}`);
    return true;
  }

  async createDraft(tag: string, name: string, target: string): Promise<AppRelease> {
    return toRelease(await this.json('POST', '/releases', { tag_name: tag, name, target_commitish: target, draft: true }));
  }

  async updateRelease(id: number, change: { tag?: string; name?: string; body?: string; target?: string; draft?: boolean; prerelease?: boolean }): Promise<AppRelease> {
    const body: Record<string, unknown> = {};
    if (change.tag !== undefined) body.tag_name = change.tag;
    if (change.name !== undefined) body.name = change.name;
    if (change.body !== undefined) body.body = change.body;
    if (change.target !== undefined) body.target_commitish = change.target;
    if (change.draft !== undefined) body.draft = change.draft;
    if (change.prerelease !== undefined) body.prerelease = change.prerelease;
    return toRelease(await this.json('PATCH', `/releases/${id}`, body));
  }

  async deleteRelease(id: number): Promise<void> {
    const res = await this.app.request('DELETE', `/repos/${this.fullName}/releases/${id}`, this.token);
    if (!res.ok && res.status !== 404) throw new GitHubAppError(res.status, `GitHub answered ${res.status} when deleting release ${id}`);
  }

  /** Streams a file into a release. GitHub needs its size up front. */
  async uploadAsset(releaseId: number, name: string, size: number, body: ReadableStream<Uint8Array> | Uint8Array, type = 'application/octet-stream'): Promise<DraftAsset> {
    const res = await this.app.request('POST', `${UPLOADS}/repos/${this.fullName}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`, this.token, undefined, {
      headers: { 'Content-Type': type, 'Content-Length': String(size) },
      body: body as RequestInit['body'],
    });
    if (!res.ok) throw new GitHubAppError(res.status, res.status === 422 ? `A file named ${name} is on the release already.` : `GitHub answered ${res.status} when given ${name}`);
    const a = (await res.json()) as any;
    return { id: a.id, name: a.name, size: a.size };
  }

  async deleteAsset(assetId: number): Promise<void> {
    const res = await this.app.request('DELETE', `/repos/${this.fullName}/releases/assets/${assetId}`, this.token);
    if (!res.ok && res.status !== 404) throw new GitHubAppError(res.status, `GitHub answered ${res.status} when deleting a release file`);
  }

  /** A release file's bytes, as a stream (GitHub sends the browser on to its storage; fetch follows, without the token). */
  async downloadAsset(assetId: number): Promise<{ body: ReadableStream<Uint8Array>; size: number }> {
    const res = await this.app.request('GET', `/repos/${this.fullName}/releases/assets/${assetId}`, this.token, undefined, { headers: { Accept: 'application/octet-stream' } });
    if (!res.ok || !res.body) throw new GitHubAppError(res.status, `GitHub answered ${res.status} for a release file`);
    return { body: res.body, size: Number(res.headers.get('content-length')) || 0 };
  }

  /**
   * One commit on a branch with these files added or replaced, through Git's own objects (blobs, a tree, a commit,
   * the branch moved). The branch moves only if it is still where it was, so a push in between is never lost.
   */
  async commit(branch: string, files: CommitFile[], message: string, author?: { name: string; email: string }): Promise<string> {
    const ref = await this.json<any>('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
    const parent: string = ref.object.sha;
    const base = await this.json<any>('GET', `/git/commits/${parent}`);
    const tree = [];
    for (const f of files) {
      // A null sha takes the file out of the new tree.
      if (f.remove) {
        tree.push({ path: f.path, mode: '100644', type: 'blob', sha: null });
        continue;
      }
      const blob = await this.json<any>('POST', '/git/blobs', { content: Buffer.from(f.bytes).toString('base64'), encoding: 'base64' });
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await this.json<any>('POST', '/git/trees', { base_tree: base.tree.sha, tree });
    const commit = await this.json<any>('POST', '/git/commits', { message, tree: newTree.sha, parents: [parent], ...(author ? { author } : {}) });
    await this.json('PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha, force: false });
    return commit.sha;
  }
}
