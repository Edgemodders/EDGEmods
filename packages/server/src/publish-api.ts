// Publishing from VS Code (the owner, 2026-12-26: "the EDGEmods extension puts a mod on EDGEmods, through the same steps
// as the website's Add a mod"; docs/design.md, "Publishing from VS Code"). The same drafts, checks and Publish as Add
// a mod (src/publish.ts), as JSON, for the extension's access token only: a browser uses the website's own forms.
// Fields have the website's names, so one set of rules reads both; files and pictures come as multipart, as there.

import { join } from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import { LINK_KEYS, MOD_TYPES, type Issue } from '@edgemodders/edgemods-format';
import type { Accounts } from './accounts.js';
import type { Config } from './config.js';
import { GitHubAppError, type GitHubApp } from './github-app.js';
import type { GitHubLinks } from './github-links.js';
import { readUpload, UploadError } from './multipart.js';
import { PublishError, type Draft, type Publishing } from './publish.js';
import type { User } from './site-store.js';
import { typeLabel } from './words.js';

export interface PublishApiDeps {
  config: Config;
  accounts: Accounts;
  publishing?: Publishing;
  links?: GitHubLinks;
  ghApp?: GitHubApp;
}

/** A draft as the extension sees it: the form, the page, and what is still wrong. */
export function draftJson(draft: Draft, p: Publishing): Record<string, unknown> {
  const { base: _base, ...data } = draft.data;
  const { manifest, issues } = p.manifest(draft);
  return {
    id: draft.id, repo: draft.repo, repoId: draft.repoId, updatedAt: draft.updatedAt,
    data, page: draft.page, hasFiles: Boolean(draft.releaseId),
    issues: issues.map((i: Issue) => ({ level: i.level, path: i.path, message: i.message })),
    ready: !issues.some((i) => i.level === 'error'),
    manifest,
    // The website's words for the form's choices, so VS Code shows the same.
    choices: {
      types: MOD_TYPES.map((t) => [t, typeLabel(t)]),
      roles: [['required', 'Required'], ['optional', 'Optional'], ['choose-one', 'Choose one of a group']],
      links: LINK_KEYS.map((k) => [k, { homepage: 'Homepage', nexus: 'Nexus Mods page', discord: 'Discord', donate: 'Support or donate' }[k]]),
    },
  };
}

export function publishApiRoutes(app: Express, d: PublishApiDeps): void {
  const { config, accounts, publishing, links, ghApp } = d;
  const json = express.json({ limit: '800kb' });
  const fields = (req: Request): Record<string, string> => Object.fromEntries(Object.entries(req.body ?? {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>;

  /** One step: the extension's token, publishing set up, errors as `{ error, message }`. */
  const step = (fn: (req: Request, res: Response, user: User, p: Publishing) => Promise<void> | void) => async (req: Request, res: Response): Promise<void> => {
    res.set('Cache-Control', 'no-store');
    const user = accounts.viaToken(req) ? accounts.userOf(req) : undefined;
    if (!user) return void res.status(401).json({ error: 'sign-in', message: 'Sign in to EDGEmods in VS Code first.' });
    if (!publishing) return void res.status(503).json({ error: 'not-set-up', message: 'Publishing is not set up on this EDGEmods site yet.' });
    try {
      await fn(req, res, user, publishing);
    } catch (err) {
      if (err instanceof PublishError) {
        const error = err.status === 401 ? 'github' : err.status === 404 ? 'not-found' : err.status === 409 ? 'taken' : err.status === 403 ? 'refused' : 'invalid';
        return void res.status(err.status).json({ error, message: err.message });
      }
      if (err instanceof UploadError) return void res.status(400).json({ error: 'upload', message: err.message });
      if (err instanceof GitHubAppError) return void res.status(502).json({ error: 'github-said-no', message: `GitHub said no (${err.status}): ${err.message}. Try again in a moment.` });
      console.error(`${req.method} ${req.originalUrl}:`, err);
      res.status(500).json({ error: 'failed', message: 'Something went wrong. Try again in a moment.' });
    }
  };
  const draftOf = (req: Request, user: User, p: Publishing): Draft => p.draft(user, String(req.params.draft));
  // Every step changes the draft object it saves, so it answers with that object.
  const answer = (res: Response, draft: Draft, p: Publishing): void => void res.json(draftJson(draft, p));

  /** Where the person stands: GitHub connected or not, the repositories the App can reach, their drafts. */
  app.get('/api/v1/publish', step(async (_req, res, user, p) => {
    const link = links?.get(user.id);
    const base = { connectUrl: `${config.publicUrl}/publish`, installUrl: ghApp?.installUrl() };
    if (!link) return void res.json({ ...base, github: null, repos: [], drafts: [] });
    let repos: Awaited<ReturnType<Publishing['choices']>>;
    try {
      repos = await p.choices(user);
    } catch (err) {
      if (err instanceof PublishError && err.status === 401) {
        links!.remove(user.id);
        return void res.json({ ...base, github: null, repos: [], drafts: [], problem: 'Your GitHub connection has ended. Connect GitHub again.' });
      }
      throw err;
    }
    res.json({
      ...base,
      github: { login: link.login },
      repos: repos.map((c) => ({
        id: c.repo.id, fullName: c.repo.fullName, defaultBranch: c.repo.defaultBranch, htmlUrl: c.repo.htmlUrl,
        ...(c.why ? { why: c.why } : {}), ...(c.modId ? { modId: c.modId } : {}), ...(c.draftId ? { draftId: c.draftId } : {}),
      })),
      drafts: p.drafts(user).filter((x) => !x.data.editOf).map((x) => ({ id: x.id, repo: x.repo, name: x.data.name, updatedAt: x.updatedAt })),
    });
  }));

  /**
   * Upkeep of a published mod (the owner, 2027-01-01): its page and its face (name, summary, type, tags, links, adult,
   * card), in one commit to the default branch, with no release. The same edit draft as the website's Edit the page.
   */
  const editJson = (draft: Draft) => {
    const d = draft.data;
    const card = (d.base?.images as { card?: unknown } | undefined)?.card;
    return {
      id: draft.id, mod: d.editOf, repo: draft.repo, branch: d.defaultBranch, pagePath: d.pagePath, page: draft.page,
      canEditDetails: Boolean(d.base),
      details: { name: d.name, summary: d.summary, type: d.type, tags: d.tags, links: d.links, adult: d.adult },
      card: typeof card === 'string' ? card : null, newCard: Boolean(d.card),
    };
  };
  app.post('/api/v1/publish/edit/start', json, step(async (req, res, user, p) => {
    const mod = (fields(req).mod ?? '').trim().toLowerCase();
    if (!mod) throw new PublishError('Name the mod, by its id on EDGEmods.');
    res.json(editJson(await p.startEdit(user, mod)));
  }));
  app.get('/api/v1/publish/:draft/edit', step((req, res, user, p) => {
    const draft = draftOf(req, user, p);
    if (!draft.data.editOf) throw new PublishError('This draft is not an edit of a published mod.', 404);
    res.json(editJson(draft));
  }));
  /** Saves the page and, when given, the face's fields: one commit, the mod read again at once. */
  app.post('/api/v1/publish/:draft/edit', json, step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    if (!draft.data.editOf) throw new PublishError('This draft is not an edit of a published mod.', 404);
    const f = fields(req);
    if ('name' in f) p.saveFace(draft, f);
    const mod = await p.saveEdit(user, draft, f.page ?? draft.page);
    res.json({ mod, url: `${config.publicUrl}/mods/${encodeURIComponent(mod)}` });
  }));

  /** Starts (or finds) the draft for a repository: by its id, or by `owner/name` as the folder's git remote says. */
  app.post('/api/v1/publish/start', json, step(async (req, res, user, p) => {
    const f = fields(req);
    let repoId = Number(f.repo);
    if (!Number.isSafeInteger(repoId) || repoId <= 0) {
      const name = (f.fullName ?? '').trim().toLowerCase();
      const found = name ? (await p.choices(user)).find((c) => c.repo.fullName.toLowerCase() === name) : undefined;
      if (!found) throw new PublishError(name ? `EDGEmods cannot see ${f.fullName}. Give the EDGEmods App access to it on GitHub, then try again.` : 'Name the repository.', 404);
      repoId = found.repo.id;
    }
    answer(res, await p.start(user, repoId), p);
  }));

  app.get('/api/v1/publish/:draft', step((req, res, user, p) => answer(res, draftOf(req, user, p), p)));

  app.get('/api/v1/publish/:draft/release-files', step(async (req, res, user, p) => {
    res.json({ files: await p.releaseFiles(user, draftOf(req, user, p)) });
  }));

  app.post('/api/v1/publish/:draft/details', json, step((req, res, user, p) => {
    const draft = draftOf(req, user, p);
    p.saveDetails(draft, fields(req));
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/card', step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    const up = await readUpload(req, { field: 'card', max: 5 * 1024 * 1024 + 1, to: 'memory' });
    p.saveCard(draft, up.bytes!);
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/upload', step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    const up = await readUpload(req, { field: 'file', max: config.uploadMax, to: 'disk', dir: join(config.dataDir, 'uploads') });
    await p.addUpload(user, draft, up.name, up.path!);
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/copy', json, step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    await p.copyFile(user, draft, Number(fields(req).asset));
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/files', json, step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    await p.saveFiles(user, draft, fields(req));
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/requirements', json, step((req, res, user, p) => {
    const draft = draftOf(req, user, p);
    p.saveRequirements(draft, fields(req));
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/page', json, step((req, res, user, p) => {
    const draft = draftOf(req, user, p);
    const f = fields(req);
    p.savePage(draft, f.page ?? '', f.source ?? 'editor');
    answer(res, draft, p);
  }));

  app.post('/api/v1/publish/:draft/readme', step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    await p.copyReadme(user, draft);
    answer(res, draft, p);
  }));

  /** A picture the page shows: answers the address to put in the page in its place. */
  app.post('/api/v1/publish/:draft/images', step(async (req, res, user, p) => {
    const draft = draftOf(req, user, p);
    const up = await readUpload(req, { field: 'image', max: 5 * 1024 * 1024 + 1, to: 'memory' });
    res.json({ url: p.addPageImage(draft, up.name, up.bytes!) });
  }));

  app.post('/api/v1/publish/:draft/publish', step(async (req, res, user, p) => {
    const id = await p.publish(user, draftOf(req, user, p));
    res.json({ id, url: `${config.publicUrl}/mods/${encodeURIComponent(id)}` });
  }));

  app.post('/api/v1/publish/:draft/discard', step(async (req, res, user, p) => {
    await p.discard(user, draftOf(req, user, p));
    res.json({ discarded: true });
  }));
}
