// The routes of Connect GitHub and Add a mod (docs/design.md, "Publishing on the website"). Every form posts here and
// comes back to a page with a fixed note, or the reason it could not be done; forms are checked to come from EDGEmods'
// own pages, like every other write through the session cookie.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import type { Accounts } from './accounts.js';
import type { Catalog } from './catalog.js';
import type { Config } from './config.js';
import { GitHubApp, GitHubAppError, type Fetch } from './github-app.js';
import { GitHubLinks } from './github-links.js';
import type { Html } from './html.js';
import { readUpload, UploadError } from './multipart.js';
import type { PageContext } from './pages/layout.js';
import { draftPage, editPage, PUBLISH_NOTES, publishHome, publishProblem, type PublishNote } from './pages/publish.js';
import { publishApiRoutes } from './publish-api.js';
import { PublishError, Publishing, type Draft } from './publish.js';
import type { Registry } from './registry.js';
import { releaseCheckStarter } from './release-check.js';
import type { SiteStore, User } from './site-store.js';

const STATE_COOKIE = 'edgemods_github';

export interface PublishRouteDeps {
  config: Config;
  site: SiteStore;
  accounts: Accounts;
  catalog: Catalog;
  registry: Registry;
  ctxOf: (req: Request) => PageContext;
  send: (res: Response, body: Html, status?: number) => void;
  refuse: (req: Request, res: Response) => boolean;
  /** Stands in for GitHub in tests. */
  fetch?: Fetch;
  /** This website's address on its own machine, for a release check run here. */
  localSite: () => string;
}

/** Adds the routes; returns the publishing logic, or undefined when the GitHub App is not set up (Add a mod says so). */
export function publishRoutes(app: Express, d: PublishRouteDeps): Publishing | undefined {
  const { config, accounts, ctxOf, send } = d;
  const ghApp = config.githubApp && new GitHubApp(config.githubApp, d.fetch);
  const secret = config.auth?.sessionSecret;
  const links = secret ? new GitHubLinks(d.site.db, secret) : undefined;
  const publishing = ghApp && links
    ? new Publishing({ site: d.site, registry: d.registry, catalog: d.catalog, app: ghApp, links, startCheck: releaseCheckStarter(config, d.localSite, d.fetch), fetch: d.fetch })
    : undefined;
  const form = express.urlencoded({ extended: false, limit: '256kb', parameterLimit: 300 });
  const callback = `${config.publicUrl}/github/callback`;
  const noStore = (res: Response): void => void res.set('Cache-Control', 'no-store');
  const fields = (req: Request): Record<string, string> => Object.fromEntries(Object.entries(req.body ?? {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  const userOf = (req: Request, res: Response): User | undefined => {
    const user = accounts.userOf(req);
    if (!user) res.redirect(303, `/signin?return=${encodeURIComponent(req.method === 'GET' ? req.originalUrl : '/publish')}`);
    return user;
  };
  /** Runs a step; a PublishError comes back as the reason on the page it came from. */
  const step = (fn: (req: Request, res: Response, user: User, p: Publishing) => Promise<void> | void) => async (req: Request, res: Response): Promise<void> => {
    noStore(res);
    if (req.method === 'POST' && d.refuse(req, res)) return;
    const user = userOf(req, res);
    if (!user) return;
    if (!publishing) return void send(res, publishProblem(ctxOf(req), 'Publishing on the website is not set up on this server.'), 503);
    try {
      await fn(req, res, user, publishing);
    } catch (err) {
      const why = err instanceof PublishError || err instanceof UploadError ? err.message
        : err instanceof GitHubAppError ? `GitHub said no (${err.status}): ${err.message}. Try again in a moment.`
        : 'Something went wrong. Try again in a moment.';
      if (!(err instanceof PublishError) && !(err instanceof UploadError)) console.error(`${req.method} ${req.originalUrl}:`, err);
      if (err instanceof PublishError && err.status === 401) return void res.redirect(303, '/publish');
      const draftId = typeof req.params.draft === 'string' ? req.params.draft : undefined;
      if (draftId && req.method === 'POST' && !(err instanceof PublishError && err.status === 404)) {
        return void res.redirect(303, `/publish/${encodeURIComponent(draftId)}?problem=${encodeURIComponent(why.slice(0, 300))}`);
      }
      send(res, publishProblem(ctxOf(req), why), err instanceof PublishError ? err.status : 502);
    }
  };
  const noteOf = (req: Request): PublishNote | undefined => (Object.keys(PUBLISH_NOTES).includes(String(req.query.note)) ? (req.query.note as PublishNote) : undefined);
  const problemOf = (req: Request): string | undefined => (typeof req.query.problem === 'string' ? req.query.problem.slice(0, 300) : undefined);
  const back = (res: Response, draft: Draft, note: PublishNote, anchor: string): void => res.redirect(303, `/publish/${draft.id}?note=${note}#${anchor}`);

  // ---- Connect GitHub: the App's own sign-in ----

  app.get('/github/connect', (req, res) => {
    noStore(res);
    const user = userOf(req, res);
    if (!user) return;
    if (!ghApp || !links) return void send(res, publishProblem(ctxOf(req), 'Publishing on the website is not set up on this server.'), 503);
    const state = randomBytes(24).toString('base64url');
    res.append('Set-Cookie', accounts.sealedCookie(STATE_COOKIE, { state, user: user.id }, 10 * 60_000, '/github'));
    res.redirect(302, ghApp.authorizeUrl(callback, state));
  });

  app.get('/github/callback', async (req, res) => {
    noStore(res);
    const user = userOf(req, res);
    if (!user) return;
    if (!ghApp || !links) return void send(res, publishProblem(ctxOf(req), 'Publishing on the website is not set up on this server.'), 503);
    const pending = accounts.openSealed<{ state: string; user: string }>(req, STATE_COOKIE);
    res.append('Set-Cookie', accounts.clearCookie(STATE_COOKIE, '/github'));
    const fail = (why: string, status = 400): void => send(res, publishProblem(ctxOf(req), why), status);
    if (typeof req.query.error === 'string') return fail('GitHub did not connect: it was cancelled, or GitHub said no. Try again from Add a mod.');
    if (!pending || pending.user !== user.id || req.query.state !== pending.state || typeof req.query.code !== 'string') {
      return fail('This connection has expired or was started in another window. Start again from Add a mod.');
    }
    try {
      const token = await ghApp.exchange(req.query.code, callback);
      const gh = await ghApp.user(token.accessToken);
      if (user.githubId !== undefined && user.githubId !== gh.id) {
        return fail(`You signed in to EDGEmods with the GitHub account ${user.githubLogin ?? ''}, so connect that one, not ${gh.login}. Sign out of GitHub in this browser first, or switch accounts there.`, 409);
      }
      const other = links.ownerOf(gh.id);
      if (other && other !== user.id) return fail(`The GitHub account ${gh.login} is connected to another EDGEmods account already.`, 409);
      if (d.site.isBlocked('github', gh.id)) return fail('This GitHub account cannot publish on EDGEmods.', 403);
      links.save(user.id, gh, token);
      d.site.log(user.username ?? user.id, 'Connected GitHub', gh.login);
      res.redirect(303, '/publish?note=connected');
    } catch (err) {
      console.error(`GitHub connect: ${err instanceof Error ? err.message : err}`);
      fail('GitHub\'s answer could not be used. Try again in a moment.', 502);
    }
  });

  app.post('/github/disconnect', (req, res) => {
    noStore(res);
    if (d.refuse(req, res)) return;
    const user = userOf(req, res);
    if (!user) return;
    links?.remove(user.id);
    res.redirect(303, '/publish?note=disconnected');
  });

  // ---- Add a mod ----

  app.get('/publish', async (req, res) => {
    noStore(res);
    const user = accounts.userOf(req);
    const base = { on: Boolean(publishing), signedIn: Boolean(user), note: noteOf(req), problem: problemOf(req) };
    if (!user || !publishing || !links) return void send(res, publishHome(ctxOf(req), base));
    const link = links.get(user.id);
    if (!link) return void send(res, publishHome(ctxOf(req), base));
    try {
      const choices = await publishing.choices(user);
      send(res, publishHome(ctxOf(req), { ...base, login: link.login, choices, drafts: publishing.drafts(user), installUrl: ghApp!.installUrl() }));
    } catch (err) {
      if (err instanceof PublishError && err.status === 401) {
        links.remove(user.id);
        return void send(res, publishHome(ctxOf(req), { ...base, problem: 'Your GitHub connection has ended. Connect GitHub again.' }));
      }
      console.error(`GET /publish: ${err instanceof Error ? err.message : err}`);
      send(res, publishHome(ctxOf(req), { ...base, login: link.login, drafts: publishing.drafts(user), installUrl: ghApp!.installUrl(), choices: [], problem: 'GitHub did not answer just now, so your repositories are not listed. Refresh in a moment.' }));
    }
  });

  app.post('/publish/start', form, step(async (req, res, user, p) => {
    const repoId = Number(fields(req).repo);
    if (!Number.isSafeInteger(repoId) || repoId <= 0) throw new PublishError('Pick a repository from the list.');
    const draft = await p.start(user, repoId);
    res.redirect(303, `/publish/${draft.id}`);
  }));

  // ---- Edit page (PW5) ----
  /**
   * The editor sets inline styles and draws its toolbar icons from data: pictures. On its pages only, the modder's
   * own drafts, styles may be inline and pictures data: or blob:; scripts stay the site's own files.
   */
  const editorPolicy = (res: Response): void => {
    res.set('Content-Security-Policy', (res.get('Content-Security-Policy') ?? '').replace("img-src 'self'", "img-src 'self' data: blob:").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"));
  };

  app.get('/mods/:id/edit', step(async (req, res, user, p) => {
    const draft = await p.startEdit(user, String(req.params.id));
    res.redirect(303, `/publish/${draft.id}/edit`);
  }));

  app.get('/publish/:draft/edit', step((req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    if (!draft.data.editOf) return void res.redirect(303, `/publish/${draft.id}`);
    editorPolicy(res);
    send(res, editPage(ctxOf(req), draft, problemOf(req)));
  }));

  const editForm = express.urlencoded({ extended: false, limit: '700kb', parameterLimit: 30 });
  app.post('/publish/:draft/edit', editForm, step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    // The face's fields come with the page when the form has them (a good edgemods.json on the default branch).
    const f = fields(req);
    if ('name' in f) p.saveFace(draft, f);
    const id = await p.saveEdit(user, draft, f.page ?? '');
    res.redirect(303, `/mods/${encodeURIComponent(id)}?edited=1`);
  }));

  app.get('/publish/:draft', step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    if (draft.data.editOf) return void res.redirect(303, `/publish/${draft.id}/edit`);
    let releaseFiles: Awaited<ReturnType<Publishing['releaseFiles']>> = [];
    try {
      releaseFiles = await p.releaseFiles(user, draft);
    } catch (err) {
      if (err instanceof PublishError) throw err;
    }
    const { issues } = p.manifest(draft);
    editorPolicy(res);
    send(res, draftPage(ctxOf(req), { draft, issues, releaseFiles, uploadMax: config.uploadMax, note: noteOf(req), problem: problemOf(req) }));
  }));

  app.post('/publish/:draft/details', form, step((req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    p.saveDetails(draft, fields(req));
    back(res, draft, 'saved', 'details');
  }));

  app.post('/publish/:draft/card', step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    const up = await readUpload(req, { field: 'card', max: 5 * 1024 * 1024 + 1, to: 'memory' });
    p.saveCard(draft, up.bytes!);
    back(res, draft, 'card', 'card');
  }));

  app.post('/publish/:draft/upload', step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    const up = await readUpload(req, { field: 'file', max: config.uploadMax, to: 'disk', dir: join(config.dataDir, 'uploads') });
    await p.addUpload(user, draft, up.name, up.path!);
    if (req.accepts(['html', 'json']) === 'json') return void res.json({ ok: true });
    back(res, draft, 'file', 'files');
  }));

  app.post('/publish/:draft/copy', form, step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    await p.copyFile(user, draft, Number(fields(req).asset));
    back(res, draft, 'file', 'files');
  }));

  app.post('/publish/:draft/files', form, step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    await p.saveFiles(user, draft, fields(req));
    back(res, draft, 'files', 'files');
  }));

  app.post('/publish/:draft/requirements', form, step((req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    p.saveRequirements(draft, fields(req));
    back(res, draft, 'requirements', 'needs');
  }));

  const pageForm = express.urlencoded({ extended: false, limit: '700kb', parameterLimit: 10 });
  app.post('/publish/:draft/page', pageForm, step((req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    const f = fields(req);
    p.savePage(draft, f.page ?? '', f.source ?? 'editor');
    back(res, draft, 'page', 'page');
  }));

  app.post('/publish/:draft/readme', pageForm, step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    await p.copyReadme(user, draft);
    back(res, draft, 'readme', 'page');
  }));

  // The editor's pictures: JSON in, JSON out (the editor puts the address in the page).
  app.post('/publish/:draft/images', async (req, res) => {
    noStore(res);
    if (d.refuse(req, res)) return;
    const user = accounts.userOf(req);
    if (!user || !publishing) return void res.status(401).json({ error: 'sign-in' });
    try {
      const draft = publishing.draft(user, String(req.params.draft));
      const up = await readUpload(req, { field: 'image', max: 5 * 1024 * 1024 + 1, to: 'memory' });
      res.json({ url: publishing.addPageImage(draft, up.name, up.bytes!) });
    } catch (err) {
      res.status(400).json({ error: err instanceof PublishError || err instanceof UploadError ? err.message : 'The picture could not be added.' });
    }
  });

  // The draft's own pictures, for its owner only (the card, and the editor's).
  app.get('/publish/:draft/images/:name', (req, res) => {
    const user = accounts.userOf(req);
    if (!user || !publishing) return void res.status(404).type('text').send('Not found');
    let draft: Draft;
    try {
      draft = publishing.draft(user, String(req.params.draft));
    } catch {
      return void res.status(404).type('text').send('Not found');
    }
    const image = publishing.image(draft.id, String(req.params.name));
    if (!image) return void res.status(404).type('text').send('Not found');
    res.set({ 'Content-Type': image.type, 'Cache-Control': 'private, no-cache', 'Content-Security-Policy': "default-src 'none'" }).send(Buffer.from(image.bytes));
  });

  app.post('/publish/:draft/publish', form, step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    const id = await p.publish(user, draft);
    res.redirect(303, `/mods/${encodeURIComponent(id)}?published=1`);
  }));

  app.post('/publish/:draft/discard', form, step(async (req, res, user, p) => {
    const draft = p.draft(user, String(req.params.draft));
    await p.discard(user, draft);
    res.redirect(303, '/publish?note=discarded');
  }));

  // ---- the App's webhook (PW5): new releases and pushes, signed with EDGEMODS_GITHUB_APP_WEBHOOK_SECRET ----
  app.post('/api/v1/github/webhook', express.raw({ type: 'application/json', limit: '5mb' }), (req, res) => {
    const secret = config.githubApp?.webhookSecret;
    if (!publishing || !secret) return void res.status(503).json({ error: 'not-configured' });
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const sig = /^sha256=([0-9a-f]{64})$/.exec(req.get('x-hub-signature-256') ?? '');
    const expected = createHmac('sha256', secret).update(body).digest();
    if (!sig || !timingSafeEqual(expected, Buffer.from(sig[1], 'hex'))) return void res.status(401).json({ error: 'bad-signature' });
    let e: any;
    try {
      e = JSON.parse(body.toString('utf8'));
    } catch {
      return void res.status(400).json({ error: 'not-json' });
    }
    const event = req.get('x-github-event');
    const repoId = Number(e?.repository?.id);
    const installationId = Number(e?.installation?.id);
    const repo = { fullName: typeof e?.repository?.full_name === 'string' ? e.repository.full_name : undefined, ownerLogin: typeof e?.repository?.owner?.login === 'string' ? e.repository.owner.login : undefined };
    let work: Promise<unknown> | undefined;
    if (event === 'release' && (e.action === 'published' || e.action === 'released') && typeof e.release?.tag_name === 'string' && !e.release.draft) {
      work = publishing.refresh(repoId, installationId, { ...repo, version: e.release.tag_name.replace(/^v/, '') });
    } else if (event === 'push' && typeof e.ref === 'string' && e.ref === `refs/heads/${e.repository?.default_branch}`) {
      work = publishing.refresh(repoId, installationId, repo);
    }
    // GitHub waits 10 seconds at most: answer now, read the mod after.
    res.status(202).json({ ok: true });
    work?.catch((err) => console.error(`webhook ${event} for repository ${repoId}: ${err instanceof Error ? err.message : err}`));
  });

  // The same steps as JSON, for the VS Code extension (src/publish-api.ts).
  publishApiRoutes(app, { config, accounts, publishing, links, ghApp: ghApp || undefined });

  return publishing;
}
