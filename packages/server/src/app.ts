// The website and API as an Express app. Pages are built here as HTML (the owner's choice, 2026-10-23: search
// engines and link previews read them as they are); a little JavaScript in /assets/site.js improves them.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createWriteStream, existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { isVersion } from '@edgemodders/edgemods-format';
import { Accounts, methodOf, parseCookies, safeReturn, sameOrigin, signedInFrom } from './accounts.js';
import { THEME_COOKIE, themeCookie, themeOf } from './themes.js';
import { CONNECTIONS, type Fetch, type Method } from './auth0.js';
import { fetchFromGitHub, serveDownload } from './downloads.js';
import { ADMIN_NOTES, ADMIN_TABS, adminPage, type AdminNote, type AdminTab } from './pages/admin.js';
import { githubAppDone, githubAppPage } from './pages/github-app.js';
import { convertManifest, manifestFor, newAppUrl, saveApp, savedApp } from './github-app-setup.js';
import { githubRepo, githubUser } from './github-lookup.js';
import { REPORT_REASONS, toUser, type ReportReason, type User } from './site-store.js';
import { HOLD_MS, USERNAME_PROBLEMS, Usernames } from './usernames.js';
import { SCORE_FILTERS, SORTS, type Catalog, type ModView, type Query, type ScoreFilter, type Sort } from './catalog.js';
import type { Config } from './config.js';
import { html, type Html } from './html.js';
import type { ImageCache } from './images.js';
import { ACCOUNT_TABS, accountPage, deletedPage, NOTES, signInPage, welcomePage, type AccountTab, type Note } from './pages/account.js';
import { browsePage, defaultSort, homePage } from './pages/browse.js';
import { Decks, parseDeck } from './decks.js';
import { News, NEWS_LIMITS, parseStory, type NewsItem } from './news.js';
import { NEWS_NOTES, newsPage, storyEditPage, storyPage, type NewsNote } from './pages/news.js';
import { readUpload, UploadError } from './multipart.js';
import { SteamLinks, steamOwnership, steamSignInUrl, verifySteamAnswer } from './steam.js';
import { EdgedbPasses, passOf } from './edgedb.js';
import { deckPage } from './pages/deck.js';
import { editorRoutes, editorState } from './editor.js';
import { editorPage } from './pages/editor.js';
import { message, siteHeader, type PageContext, type Viewer } from './pages/layout.js';
import { MOD_TABS, modPage, type ModTab } from './pages/mod.js';
import { publishRoutes } from './publish-routes.js';
import type { Publishing } from './publish.js';
import { privacyPage, termsPage } from './pages/legal.js';
import { releaseBrowser, resolvePlan } from './plan.js';
import { Registry, toRegistered } from './registry.js';
import { HIDDEN_WORDS, isReviewReportReason, PROBLEMS, Reviews, type Band, type ModRef, type Problem, type RecentQuery } from './reviews.js';
import {
  howPage, latestPage, modReviewsPage, REVIEW_NOTES, REVIEW_SORTS, reviewerPage, reviewPage, topPage, writePage,
  type ReviewChoices, type ReviewNote, type ReviewSort, type Side,
} from './pages/reviews.js';
import type { SiteStore } from './site-store.js';

export interface AppDeps {
  config: Config;
  catalog: Catalog;
  site: SiteStore;
  images: ImageCache;
  /** Sign-in and sessions. Without it, or with sign-in off, everyone is a visitor. */
  accounts?: Accounts;
  /** For tests of pages: who is signed in, instead of a session. */
  viewer?: (req: Request) => Viewer | undefined;
  /** For tests: stands in for GitHub when asking for a file's address (nginx downloads). */
  githubFetch?: Fetch;
  /** For tests: stands in for GitHub behind the EDGEmods GitHub App (Add a mod). */
  githubAppFetch?: typeof fetch;
  /** Steam's OpenID and Web API (tests use a stand-in). */
  steamFetch?: typeof fetch;
}

const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(here, '..', 'public');
const require = createRequire(import.meta.url);
const FONTS = ['chakra-petch', 'rajdhani', 'jetbrains-mono'].map((name) => [name, join(dirname(require.resolve(`@fontsource/${name}/package.json`)), 'files')]);
const SCHEMA = require.resolve('@edgemodders/edgemods-format/schema');

/** Only the site's own files; no inline scripts or styles, no frames, no plugins. Forms post to this site, and
 *  Sign out's form ends at the Auth0 tenant (browsers apply form-action to the redirect after a form). */
const csp = (signInDomain?: string): string => [
  "default-src 'self'",
  "img-src 'self'",
  "style-src 'self'",
  "script-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  signInDomain ? `form-action 'self' https://${signInDomain}` : "form-action 'self'",
].join('; ');

export function createApp(deps: AppDeps): express.Express {
  const { config, catalog, site, images } = deps;
  const accounts = deps.accounts ?? new Accounts(config, site);
  const auth0 = accounts.auth0;
  const viewerOf = deps.viewer ?? ((req: Request) => accounts.viewerOf(req));
  const CSP = csp(auth0?.config.domain);
  const usernames = new Usernames(site, (key) => catalog.modderId(key));
  const reviews = new Reviews(site.db, catalog);
  const decks = new Decks(site.db);
  const news = new News(site.db, config.dataDir);
  const steam = new SteamLinks(site.db);
  const steamFetch = deps.steamFetch ?? fetch;
  const registry = new Registry(site.db);
  const edgedbPasses = new EdgedbPasses(site.db, toUser);
  /** Add a mod's logic, once its routes are added (near the end); undefined without the GitHub App. */
  let publishing: Publishing | undefined;
  const assetVersion = createHash('sha256')
    .update(readFileSync(join(PUBLIC, 'site.css')))
    .update(readFileSync(join(PUBLIC, 'header.css')))
    .update(readFileSync(join(PUBLIC, 'site.js')))
    .update(readFileSync(join(PUBLIC, 'publish.js')))
    .update(readFileSync(join(PUBLIC, 'edgekit-web.js')))
    // Built by build-editor.mjs; missing only before the first build.
    .update(existsSync(join(PUBLIC, 'deck.js')) ? readFileSync(join(PUBLIC, 'deck.js')) : '')
    .digest('hex')
    .slice(0, 10);

  const app = express();
  app.disable('x-powered-by');
  // nginx on the same machine sets X-Forwarded-For and X-Forwarded-Proto; trust them from it only.
  app.set('trust proxy', 'loopback');
  app.set('query parser', 'simple');

  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    });
    next();
  });

  // The Editor (src/editor.ts): its workbench and files set their own headers; its own addresses get nothing else.
  const editor = editorState(config);
  editorRoutes(app, config, editor, assetVersion);

  // The VS Code extension's access token, on the API and downloads only; pages go by the cookie.
  app.use(async (req, res, next) => {
    if (!/^\/(api|download)\//.test(req.path)) return next();
    // EDGEdb's check reads its own passes (src/edgedb.ts); nothing else on the site takes them.
    if (req.path === '/api/v1/edgedb/check') return next();
    const problem = await accounts.acceptToken(req);
    if (!problem) return next();
    res.status(problem.status).set('Cache-Control', 'no-store');
    if (problem.status === 401) res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
    res.json({ error: problem.error });
  });

  // Someone signed in without a username picks one first; pages only, so files, the API and sign-out still work.
  // The extension asks for one in VS Code, so a download through a token answers with what is missing.
  app.use((req, res, next) => {
    if (req.method !== 'GET' || /^\/(assets|auth|api|welcome|schema|healthz)(\/|$)/.test(req.path) || /^\/mods\/[^/]+\/images\//.test(req.path)) return next();
    const user = accounts.userOf(req);
    if (user && !user.username) {
      if (accounts.viaToken(req)) {
        res.status(403).set('Cache-Control', 'no-store').json({ error: 'username' });
        return;
      }
      res.redirect(303, `/welcome?return=${encodeURIComponent(safeReturn(req.originalUrl))}`);
      return;
    }
    next();
  });

  const ctxOf = (req: Request, q?: string): PageContext => ({
    publicUrl: config.publicUrl,
    assetVersion,
    viewer: viewerOf(req),
    path: req.originalUrl,
    q,
    theme: themeOf(parseCookies(req.headers.cookie)[THEME_COOKIE]),
  });
  const send = (res: Response, body: Html, status = 200): void => {
    res.status(status).type('html').set('Cache-Control', 'no-cache').send(body.value);
  };

  // ---- files ----
  const longCache = { maxAge: '365d', immutable: true, index: false, fallthrough: false };
  // The VS Code extension's tabs use the site's stylesheet and fonts; fonts from another origin need CORS.
  app.use('/assets', (_req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    next();
  });
  app.use('/assets', express.static(PUBLIC, { maxAge: '1h', index: false }));
  for (const [name, dir] of FONTS) app.use(`/assets/fonts/${name}`, express.static(dir, longCache));
  app.get('/schema/edgemods-1.json', (_req, res) => {
    res.type('application/schema+json').set('Cache-Control', 'public, max-age=3600').sendFile(SCHEMA);
  });
  app.get('/healthz', (_req, res) => {
    const info = catalog.info();
    res.set('Cache-Control', 'no-store').json({ ok: true, mods: info.mods, indexBuiltAt: info.builtAt });
  });

  // ---- pages ----
  app.get('/', (req, res) => send(res, homePage(ctxOf(req), catalog, reviews.recent({ size: 3 }, Boolean(viewerOf(req)?.adult)).reviews, news.published(5))));

  app.get('/mods', (req, res) => {
    const query = parseQuery(req, Boolean(viewerOf(req)?.adult));
    send(res, browsePage(ctxOf(req, query.q), query, catalog.search(query)));
  });

  app.get('/deck', (req, res) => send(res, deckPage(ctxOf(req))));
  app.get('/editor', (req, res) => send(res, editorPage(ctxOf(req), editor, {
    elsewhere: req.query.note === 'address' || req.get('host') !== new URL(config.publicUrl).host,
    publicUrl: config.publicUrl,
    edgekitLink: config.edgekitLink,
  })));
  app.get('/privacy', (req, res) => send(res, privacyPage(ctxOf(req))));
  app.get('/terms', (req, res) => send(res, termsPage(ctxOf(req))));

  // ---- accounts ----
  const form = express.urlencoded({ extended: false, limit: '10kb', parameterLimit: 20 });
  const field = (req: Request, name: string): string => (typeof req.body?.[name] === 'string' ? req.body[name] : '');
  const noStore = (res: Response): void => {
    res.set('Cache-Control', 'no-store');
  };
  /** Writes through the cookie must come from EDGEmods' own pages (a token carries no cookie, so it may write from
   *  anywhere). True when the request was refused. */
  const refuse = (req: Request, res: Response): boolean => {
    if (accounts.viaToken(req) || sameOrigin(req, config.publicUrl)) return false;
    if (req.accepts(['html', 'json']) === 'json') res.status(403).json({ error: 'cross-site' });
    else send(res, message(ctxOf(req), { title: 'Refused', eyebrow: 'Accounts', heading: html`Not from <span>here</span>`, lede: 'That request did not come from an EDGEmods page, so it was refused.' }), 403);
    return true;
  };

  app.get('/signin', (req, res) => {
    if (viewerOf(req)) {
      res.redirect(303, safeReturn(req.query.return));
      return;
    }
    send(res, signInPage(ctxOf(req), safeReturn(req.query.return), accounts.on));
  });

  app.get('/auth/signin', (req, res) => {
    if (!auth0) {
      send(res, signInPage(ctxOf(req), '/', false), 503);
      return;
    }
    const method = Object.keys(CONNECTIONS).includes(String(req.query.method)) ? (req.query.method as Method) : undefined;
    const start = auth0.start(method);
    noStore(res);
    res.append('Set-Cookie', accounts.pendingCookie({ state: start.state, nonce: start.nonce, verifier: start.verifier, returnTo: safeReturn(req.query.return), until: Date.now() + 600_000 }));
    res.redirect(302, start.url);
  });

  app.get('/auth/callback', async (req, res) => {
    noStore(res);
    const fail = (lede: string, status = 400): void => send(res, message(ctxOf(req), {
      title: 'Sign-in did not finish', eyebrow: 'Accounts', heading: html`Sign-in did not <span>finish</span>`, lede,
      actions: html`<a class="btn go" href="/signin">Try again</a><a class="btn" href="/mods">Browse mods</a>`,
    }), status);
    if (!auth0) return fail('Sign-in is not set up on this server.', 503);
    const pending = accounts.pendingOf(req);
    res.append('Set-Cookie', accounts.clearPendingCookie());
    if (typeof req.query.error === 'string') {
      // The reason is Auth0's (or the sign-in provider's, passed on): logged so a misset key shows in the log.
      const why = typeof req.query.error_description === 'string' ? req.query.error_description : '';
      console.warn(`Sign-in refused by Auth0: ${req.query.error.slice(0, 60)}${why ? `: ${why.slice(0, 300)}` : ''}`.replace(/[\r\n\t]+/g, ' '));
      return fail(req.query.error === 'access_denied' ? 'The sign-in was cancelled, or the account did not let EDGEmods in.' : 'Auth0 could not sign you in. Try again in a moment.');
    }
    if (!pending || typeof req.query.state !== 'string' || req.query.state !== pending.state || typeof req.query.code !== 'string' || !req.query.code) {
      return fail('This sign-in has expired or was started in another window. Start again.');
    }
    let claims;
    try {
      claims = await auth0.finish(req.query.code, pending.verifier, pending.nonce);
    } catch (err) {
      console.error(`sign-in refused: ${err instanceof Error ? err.message : err}`);
      return fail('Auth0\'s answer could not be checked, so you are not signed in. Try again in a moment.', 502);
    }
    const user = site.upsertUser(signedInFrom(claims));
    if (user.status === 'blocked' || (user.githubId !== undefined && site.isBlocked('github', user.githubId))) return fail('This account is blocked on EDGEmods.', 403);
    res.append('Set-Cookie', accounts.startSession(user.id));
    res.redirect(303, pending.returnTo);
  });

  // The VS Code extension's sign-in comes back here (its Auth0 callback), and this page hands it on to the editor
  // that started it: a page in the browser that says what happened, rather than Auth0's. The state starts with the
  // editor's link scheme (vscode, cursor, …), only from the list below; the code is useless without the verifier only
  // the extension holds (PKCE).
  app.get('/auth/vscode', (req, res) => {
    noStore(res);
    res.set('Referrer-Policy', 'no-referrer');
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const scheme = /^([a-z][a-z0-9-]{1,30})\.[A-Za-z0-9_-]{16,128}$/.exec(state)?.[1];
    if (!scheme || !EDITOR_SCHEMES.includes(scheme)) {
      return send(res, message(ctxOf(req), {
        title: 'Not a VS Code sign-in', eyebrow: 'Accounts', heading: html`Not a VS Code <span>sign-in</span>`,
        lede: 'This address finishes a sign-in started in VS Code, and this one did not come from there. Start the sign-in again from VS Code.',
      }), 400);
    }
    const back = new URLSearchParams();
    const code = typeof req.query.code === 'string' && /^[A-Za-z0-9._~-]{1,512}$/.test(req.query.code) ? req.query.code : undefined;
    const error = typeof req.query.error === 'string' && /^[a-z_]{1,64}$/.test(req.query.error) ? req.query.error : undefined;
    if (code) back.set('code', code);
    if (error || !code) back.set('error', error ?? 'no_code');
    back.set('state', state);
    // Not send(): its no-cache would let a browser keep the page, and the code in it, for later.
    res.type('html').set('Cache-Control', 'no-store')
      .send(handoffPage(ctxOf(req), `${scheme}://edgemodders.edgemods/auth?${back}`, error === undefined && code !== undefined).value);
  });

  app.post('/auth/signout', (req, res) => {
    if (refuse(req, res)) return;
    noStore(res);
    res.append('Set-Cookie', accounts.endSession(req));
    // End the Auth0 session too, so the next sign-in can choose another account.
    res.redirect(303, auth0 ? auth0.logoutUrl(`${config.publicUrl}/`) : '/');
  });

  // The theme picker (themePicker() in pages/layout.ts): a cookie for anyone, signed in or not, kept in this browser.
  // A form comes back to its page; site.js asks for JSON and switches the page in place.
  app.post('/theme', form, (req, res) => {
    if (refuse(req, res)) return;
    noStore(res);
    const theme = themeOf(field(req, 'theme'));
    res.append('Set-Cookie', themeCookie(theme, config.publicUrl.startsWith('https:')));
    if (req.accepts(['html', 'json']) === 'json') {
      res.json({ theme });
      return;
    }
    res.redirect(303, safeReturn(field(req, 'return')));
  });

  /** The signed-in person for an account page or action; anyone else is sent to sign in. */
  const signedIn = (req: Request, res: Response) => {
    const user = accounts.userOf(req);
    if (!user) res.redirect(303, `/signin?return=${encodeURIComponent(req.method === 'GET' ? req.originalUrl : '/me')}`);
    return user;
  };
  const backTo = (res: Response, tab: AccountTab, note: Note): void => {
    res.redirect(303, `/me?tab=${tab}&note=${note}`);
  };

  app.get('/me', (req, res) => {
    const user = signedIn(req, res);
    if (!user) return;
    noStore(res);
    const tab = (ACCOUNT_TABS as readonly string[]).includes(String(req.query.tab)) ? (req.query.tab as AccountTab) : 'profile';
    const note = Object.keys(NOTES).includes(String(req.query.note)) ? (req.query.note as Note) : undefined;
    send(res, accountPage(ctxOf(req), tab, {
      user, method: methodOf(user.id), admin: accounts.isAdmin(user), note,
      nextChange: usernames.nextChange(user),
      liked: catalog.likedBy(user.id, user.adult),
      downloaded: catalog.downloadedBy(user.id),
      mine: (() => {
        // The mods this account published on the website, and those of its GitHub account from before.
        const published = catalog.ownedMods(registry.publishedBy(user.id, user.githubId).map((r) => r.modId));
        const older = user.githubId ? catalog.ownedBy(user.githubId).filter((m) => !published.some((p) => p.id === m.id)) : [];
        return [...published, ...older];
      })(),
      reviews: reviews.mine(user),
      canDelete: Boolean(auth0?.canManage),
      steam: steam.get(user.id),
      steamCanCheck: Boolean(config.steamApiKey),
    }));
  });

  // ---- Connect Steam (src/steam.ts): Steam's own sign-in, then whether Cyberpunk 2077 is in the library ----
  const STEAM_COOKIE = 'edgemods_steam';
  const steamReturn = (state: string): string => `${config.publicUrl}/steam/callback?state=${state}`;
  /** Asks Steam's Web API and records the answer; the note to show. */
  const checkSteam = async (userId: string, steamId: string): Promise<Note> => {
    if (!config.steamApiKey) return 'steam-connected';
    try {
      const o = await steamOwnership(config.steamApiKey, steamId, steamFetch);
      steam.record(userId, o);
      return o.ownsGame === true ? 'steam-owned' : o.ownsGame === false ? 'steam-not-owned' : 'steam-private';
    } catch (err) {
      console.error(`Steam library check: ${err instanceof Error ? err.message : err}`);
      return 'steam-check-failed';
    }
  };

  app.get('/steam/connect', (req, res) => {
    const user = signedIn(req, res);
    if (!user) return;
    noStore(res);
    const state = randomBytes(24).toString('base64url');
    res.append('Set-Cookie', accounts.sealedCookie(STEAM_COOKIE, { state, user: user.id }, 10 * 60_000, '/steam'));
    res.redirect(302, steamSignInUrl(`${config.publicUrl}/`, steamReturn(state)));
  });

  app.get('/steam/callback', async (req, res) => {
    const user = signedIn(req, res);
    if (!user) return;
    noStore(res);
    const pending = accounts.openSealed<{ state: string; user: string }>(req, STEAM_COOKIE);
    res.append('Set-Cookie', accounts.clearCookie(STEAM_COOKIE, '/steam'));
    if (!pending || pending.user !== user.id || req.query.state !== pending.state) return backTo(res, 'profile', 'steam-expired');
    let answer: Awaited<ReturnType<typeof verifySteamAnswer>>;
    try {
      answer = await verifySteamAnswer(req.query as Record<string, unknown>, steamReturn(pending.state), steamFetch);
    } catch (err) {
      console.error(`Connect Steam: ${err instanceof Error ? err.message : err}`);
      return backTo(res, 'profile', 'steam-failed');
    }
    if ('problem' in answer) {
      if (answer.problem !== 'cancelled') console.warn(`Connect Steam refused: ${answer.problem}`);
      return backTo(res, 'profile', answer.problem === 'cancelled' ? 'steam-cancelled' : 'steam-failed');
    }
    const other = steam.ownerOf(answer.steamId);
    if (other && other !== user.id) return backTo(res, 'profile', 'steam-taken');
    steam.link(user.id, answer.steamId);
    site.log(user.username ?? user.id, 'Connected Steam', answer.steamId);
    backTo(res, 'profile', await checkSteam(user.id, answer.steamId));
  });

  app.post('/me/steam/check', form, async (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    const link = steam.get(user.id);
    if (!link) return backTo(res, 'profile', 'steam-expired');
    backTo(res, 'profile', await checkSteam(user.id, link.steamId));
  });

  app.post('/me/steam/disconnect', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    steam.unlink(user.id);
    site.log(user.username ?? user.id, 'Disconnected Steam', '');
    backTo(res, 'profile', 'steam-disconnected');
  });

  app.get('/welcome', (req, res) => {
    const user = signedIn(req, res);
    if (!user) return;
    const returnTo = safeReturn(req.query.return);
    if (user.username) {
      res.redirect(303, returnTo);
      return;
    }
    noStore(res);
    send(res, welcomePage(ctxOf(req), { value: usernames.suggest(user), returnTo }));
  });

  app.post('/welcome', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    const returnTo = safeReturn(field(req, 'return'));
    const wanted = field(req, 'username').trim();
    const problem = user.username ? undefined : usernames.claim(wanted, user);
    if (problem) {
      noStore(res);
      send(res, welcomePage(ctxOf(req), { value: wanted.slice(0, 40), returnTo, problem }), 400);
      return;
    }
    res.redirect(303, returnTo);
  });

  app.post('/me/username', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    const problem = usernames.claim(field(req, 'username').trim(), user);
    backTo(res, 'profile', problem ? `username-${problem}` : 'username');
  });

  app.post('/me/settings', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    site.setAdult(user.id, field(req, 'adult') === '1');
    backTo(res, 'settings', 'settings');
  });

  app.post('/me/password', form, async (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    if (!auth0 || methodOf(user.id) !== 'email' || !user.email) return backTo(res, 'profile', 'password-failed');
    try {
      await auth0.sendPasswordReset(user.email);
      backTo(res, 'profile', 'password');
    } catch (err) {
      console.error(`password email: ${err instanceof Error ? err.message : err}`);
      backTo(res, 'profile', 'password-failed');
    }
  });

  app.get('/me/data', (req, res) => {
    const user = signedIn(req, res);
    if (!user) return;
    noStore(res);
    res.attachment('edgemods-my-data.json').type('application/json').send(JSON.stringify(site.dataOf(user.id), null, 2));
  });

  // Deletes the Auth0 account first: if that fails, nothing is removed here either. (R3f: cancel the Stripe
  // subscription before both.)
  app.post('/me/delete', form, async (req, res) => {
    if (refuse(req, res)) return;
    const user = signedIn(req, res);
    if (!user) return;
    if (field(req, 'confirm') !== '1') return backTo(res, 'profile', 'delete-confirm');
    if (!auth0?.canManage) return backTo(res, 'profile', 'delete-failed');
    try {
      await auth0.deleteUser(user.id);
    } catch (err) {
      console.error(`delete account: ${err instanceof Error ? err.message : err}`);
      return backTo(res, 'profile', 'delete-failed');
    }
    site.deleteUser(user.id, HOLD_MS);
    noStore(res);
    res.append('Set-Cookie', accounts.endSession(req));
    send(res, deletedPage({ ...ctxOf(req), viewer: undefined }));
  });

  // Likes: a form on cards and mod pages; site.js sends the same form and asks for JSON.
  app.post('/mods/:id/like', form, (req, res) => {
    if (refuse(req, res)) return;
    const wantsJson = req.accepts(['html', 'json']) === 'json';
    const user = accounts.userOf(req);
    if (!user) {
      if (wantsJson) res.status(401).json({ error: 'sign-in' });
      else res.redirect(303, `/signin?return=${encodeURIComponent(safeReturn(field(req, 'return')))}`);
      return;
    }
    const m = catalog.mod(String(req.params.id));
    if (!m || (m.adult && !user.adult)) {
      if (wantsJson) res.status(404).json({ error: 'not-found' });
      else send(res, notFound(ctxOf(req)), 404);
      return;
    }
    const liked = field(req, 'like') !== '0';
    site.setLike(user.id, m.id, liked);
    if (wantsJson) res.set('Cache-Control', 'no-store').json({ liked, likes: site.likeCount(m.id) });
    else res.redirect(303, safeReturn(field(req, 'return')));
  });

  const findMod = (req: Request, res: Response): ModView | undefined => {
    const m = catalog.mod(String(req.params.id));
    const viewer = viewerOf(req);
    if (!m) {
      send(res, notFound(ctxOf(req)), 404);
      return undefined;
    }
    if (m.adult && !viewer?.adult) {
      send(res, message(ctxOf(req), {
        title: 'Adult content',
        eyebrow: 'Adult content',
        heading: html`This mod is for <span>adults</span>`,
        lede: viewer ? 'Turn on adult mods in your settings to see it.' : 'Sign in, then turn on adult mods in your settings, to see it.',
        actions: viewer ? html`<a class="btn" href="/mods">Back to mods</a>` : html`<a class="btn go" href="/signin">Sign in</a><a class="btn" href="/mods">Back to mods</a>`,
      }), 403);
      return undefined;
    }
    return m;
  };

  app.get('/mods/:id', (req, res) => {
    const m = findMod(req, res);
    if (!m) return;
    const tab = (MOD_TABS as readonly string[]).includes(String(req.query.tab)) ? (req.query.tab as ModTab) : 'about';
    const reported = req.query.reported === '1' ? 'sent' : req.query.reported === 'already' ? 'already' : undefined;
    const user = accounts.userOf(req);
    send(res, modPage(ctxOf(req), catalog, m, tab, reported, {
      canEdit: Boolean(user && publishing?.mayEdit(user, m.id)),
      done: req.query.published === '1' ? 'published' : req.query.edited === '1' ? 'edited' : undefined,
    }));
  });

  // A signed-in player reports a mod to the admins; one open report per person and mod.
  app.post('/mods/:id/report', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = accounts.userOf(req);
    if (!user) {
      res.redirect(303, `/signin?return=${encodeURIComponent(`/mods/${encodeURIComponent(String(req.params.id))}`)}`);
      return;
    }
    const m = catalog.mod(String(req.params.id));
    const reason = field(req, 'reason');
    if (!m || (m.adult && !user.adult) || !(reason in REPORT_REASONS)) {
      send(res, notFound(ctxOf(req)), 404);
      return;
    }
    const note = field(req, 'note').replace(/[^\P{C}\n]/gu, '').trim().slice(0, 1000);
    const sent = site.report(user.id, m.id, reason as ReportReason, note);
    res.redirect(303, `/mods/${encodeURIComponent(m.id)}?reported=${sent ? '1' : 'already'}`);
  });

  app.get('/mods/:id/images/*path', async (req, res) => {
    const path = (req.params as unknown as { path: string[] }).path.join('/');
    const found = catalog.image(String(req.params.id), path);
    const image = found && (await images.get(found.repo, found.ref, path));
    if (!image) {
      res.status(404).type('text').send('Not found');
      return;
    }
    res.set({
      'Content-Type': image.type,
      'Cache-Control': `public, max-age=${config.imageMaxAge}`,
      'Content-Security-Policy': "default-src 'none'",
    }).send(Buffer.from(image.bytes));
  });

  // Links in a mod's page that point into its repository. Visitors are asked to sign in (the soft gate).
  app.get('/mods/:id/source/*path', (req, res) => {
    const m = findMod(req, res);
    if (!m) return;
    const path = (req.params as unknown as { path: string[] }).path.map(encodeURIComponent).join('/');
    if (viewerOf(req)) {
      res.redirect(302, `https://github.com/${m.repo}/blob/${encodeURIComponent(m.shown.tag)}/${path}`);
      return;
    }
    send(res, message(ctxOf(req), {
      title: 'Sign in to see the source',
      eyebrow: m.name,
      heading: html`Sign in to see <span>the source</span>`,
      lede: 'This link opens a file in the mod\'s repository. Seeing where a mod comes from needs a free account.',
      actions: html`<a class="btn go" href="/signin">Sign in</a><a class="btn" href="/mods/${m.id}">Back to ${m.name}</a>`,
    }), 403);
  });

  // ---- admin (R3d: the overview and the log; the rest is R3e) ----
  /** The signed-in admin, or undefined after answering: sign in, or "admins only". */
  const adminOf = (req: Request, res: Response) => {
    const user = signedIn(req, res);
    if (!user) return undefined;
    if (accounts.isAdmin(user)) return user;
    send(res, message(ctxOf(req), {
      title: 'Admins only', eyebrow: 'Admin', heading: html`Admins <span>only</span>`,
      lede: 'This page is for EDGEmods admins: the verified email addresses in the server\'s settings.',
    }), 403);
    return undefined;
  };

  // ---- Admin › GitHub App (github-app-setup.ts; MD13): made on GitHub in one step, its keys kept here ----
  const APP_STATE_COOKIE = 'edgemods_ghapp';
  const APP_ORG = 'Edgemodders';
  app.get('/admin/github-app', (req, res) => {
    const user = adminOf(req, res);
    if (!user) return;
    noStore(res);
    const state = randomBytes(18).toString('base64url');
    res.append('Set-Cookie', accounts.sealedCookie(APP_STATE_COOKIE, { state }, 60 * 60_000, '/admin/github-app'));
    // This page's forms post to GitHub: its policy allows that one address for forms.
    res.set('Content-Security-Policy', CSP.replace(/form-action [^;]*/, (m) => `${m} https://github.com`));
    const saved = savedApp(config.dataDir);
    send(res, githubAppPage(ctxOf(req), {
      live: config.githubApp ? { slug: config.githubApp.slug } : undefined,
      saved: saved && !config.githubApp ? saved : undefined,
      problems: config.githubAppProblems,
    }, { manifest: JSON.stringify(manifestFor(config.publicUrl)), orgUrl: newAppUrl({ org: APP_ORG }, state), userUrl: newAppUrl({}, state), org: APP_ORG, onPc: !config.publicUrl.startsWith('https://') }));
  });
  app.get('/admin/github-app/done', async (req, res) => {
    const user = adminOf(req, res);
    if (!user) return;
    noStore(res);
    const sealed = accounts.openSealed<{ state: string }>(req, APP_STATE_COOKIE);
    res.append('Set-Cookie', accounts.clearCookie(APP_STATE_COOKIE, '/admin/github-app'));
    const done = (r: Parameters<typeof githubAppDone>[1], status = 200) => send(res, githubAppDone(ctxOf(req), r), status);
    if (!sealed || typeof req.query.state !== 'string' || req.query.state !== sealed.state) return done({ ok: false, why: 'This does not follow the Make button on this site (or it is more than an hour old). Nothing was made here: open the GitHub App page and press the button again.' }, 400);
    if (config.githubApp || savedApp(config.dataDir)) return done({ ok: false, why: 'This site has a GitHub App already, so GitHub\'s new one was not kept. Delete the extra App on GitHub.' }, 409);
    try {
      const made = await convertManifest(String(req.query.code ?? ''), deps.githubAppFetch ?? fetch);
      saveApp(config.dataDir, made);
      site.log(user.id, 'github-app', `made ${made.slug} (${made.id})${made.owner?.login ? ` under ${made.owner.login}` : ''}; restart to use it`);
      done({ ok: true, name: made.name, htmlUrl: made.html_url });
    } catch (err) {
      done({ ok: false, why: err instanceof Error ? err.message : String(err) }, 502);
    }
  });

  app.get('/admin', (req, res) => {
    const user = adminOf(req, res);
    if (!user) return;
    noStore(res);
    const tab = (ADMIN_TABS as readonly string[]).includes(String(req.query.tab)) ? (req.query.tab as AdminTab) : 'overview';
    const note = Object.keys(ADMIN_NOTES).includes(String(req.query.note)) ? (req.query.note as AdminNote) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const reports = site.reports('all');
    const reviewReports = reviews.reports();
    const reviewList = reviews.adminList(tab === 'reviews' ? q : '');
    const bursts = reviews.bursts();
    const modIds = new Set([...reports.map((r) => r.modId), ...reviewReports.map((r) => r.mod), ...reviewList.map((r) => r.mod), ...bursts.map((b) => b.mod)]);
    send(res, adminPage(ctxOf(req), {
      tab, q, note, me: user.id, githubApp: config.githubApp?.slug,
      totals: site.totals(), mods: catalog.info().mods, downloads: config.downloads,
      spot: catalog.spotReviews(),
      modList: catalog.adminMods(tab === 'mods' ? q : ''),
      users: site.adminUsers(tab === 'users' ? q : ''),
      reports, reviewReports, reviews: reviewList, bursts,
      names: new Map([...modIds].map((id) => [id, catalog.indexed(id)?.name ?? id])),
      blocklist: site.blocklist(),
      audit: site.auditLog(),
      news: news.all(),
    }));
  });

  // ---- News (the owner, 2027-01-02): the News page, a story's page, its picture, and Admin's story editor ----
  const NEWS_PAGE = 12;
  app.get('/news', (req, res) => {
    const total = news.countPublished();
    const pages = Math.max(1, Math.ceil(total / NEWS_PAGE));
    const n = Math.min(Math.max(Number.parseInt(String(req.query.page ?? '1'), 10) || 1, 1), pages);
    send(res, newsPage(ctxOf(req), news.published(NEWS_PAGE, (n - 1) * NEWS_PAGE), { page: n, pages }));
  });
  /** A story by its address: published for everyone, a draft for admins only (else not found). */
  const storyFor = (req: Request): NewsItem | undefined => {
    const item = news.bySlug(String(req.params.slug));
    if (!item) return undefined;
    if (item.status === 'published') return item;
    const viewer = accounts.userOf(req);
    return viewer && accounts.isAdmin(viewer) ? item : undefined;
  };
  app.get('/news/:slug', (req, res) => {
    const item = storyFor(req);
    if (!item) return send(res, notFound(ctxOf(req)), 404);
    if (item.status !== 'published') noStore(res);
    const viewer = accounts.userOf(req);
    send(res, storyPage(ctxOf(req), item, { admin: Boolean(viewer && accounts.isAdmin(viewer)) }));
  });
  app.get('/news/:slug/picture', (req, res) => {
    const item = storyFor(req);
    const pic = item && news.picture(item);
    if (!pic) {
      res.status(404).end();
      return;
    }
    res.set({ 'Content-Type': pic.type, 'Cache-Control': item.status === 'published' ? 'public, max-age=86400' : 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(pic.bytes);
  });

  const storyForm = express.urlencoded({ extended: false, limit: '96kb', parameterLimit: 10 });
  const newsNoteOf = (req: Request): NewsNote | undefined => (Object.keys(NEWS_NOTES).includes(String(req.query.note)) ? (req.query.note as NewsNote) : undefined);
  app.get('/admin/news/new', (req, res) => {
    if (!adminOf(req, res)) return;
    noStore(res);
    send(res, storyEditPage(ctxOf(req), undefined, {}));
  });
  app.get('/admin/news/:id', (req, res) => {
    if (!adminOf(req, res)) return;
    noStore(res);
    const item = news.byId(Number(req.params.id));
    if (!item) return backToAdmin(res, 'news', 'unknown');
    send(res, storyEditPage(ctxOf(req), item, { note: newsNoteOf(req) }));
  });
  app.post('/admin/news', storyForm, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const values = { title: field(req, 'title'), summary: field(req, 'summary'), body: field(req, 'body') };
    const story = parseStory(values);
    if (typeof story === 'string') return send(res, storyEditPage(ctxOf(req), undefined, { problem: story, values }), 400);
    const item = news.create(story, { id: user.id, name: user.username ?? user.name });
    site.log(who(user), 'Wrote a news story', `${item.id}: ${item.title}`);
    res.redirect(303, `/admin/news/${item.id}?note=created`);
  });
  app.post('/admin/news/:id', storyForm, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const item = news.byId(Number(req.params.id));
    if (!item) return backToAdmin(res, 'news', 'unknown');
    const back = (note: NewsNote): void => res.redirect(303, `/admin/news/${item.id}?note=${note}`);
    switch (field(req, 'action')) {
      case 'save': {
        const values = { title: field(req, 'title'), summary: field(req, 'summary'), body: field(req, 'body') };
        const story = parseStory(values);
        if (typeof story === 'string') return send(res, storyEditPage(ctxOf(req), item, { problem: story, values }), 400);
        news.update(item.id, story);
        site.log(who(user), 'Changed a news story', `${item.id}: ${story.title}`);
        return back('saved');
      }
      case 'publish':
        news.setStatus(item.id, 'published');
        site.log(who(user), 'Published a news story', `${item.id}: ${item.title}`);
        return back('published');
      case 'unpublish':
        news.setStatus(item.id, 'draft');
        site.log(who(user), 'Took a news story back to a draft', `${item.id}: ${item.title}`);
        return back('unpublished');
      case 'picture-remove':
        news.removePicture(item.id);
        site.log(who(user), 'Took a news story\'s picture away', String(item.id));
        return back('picture-removed');
      case 'delete':
        if (field(req, 'sure') !== 'yes') return back('saved');
        news.remove(item.id);
        site.log(who(user), 'Deleted a news story', `${item.id}: ${item.title}`);
        return backToAdmin(res, 'news', 'story-deleted');
      default:
        return backToAdmin(res, 'news', 'unknown');
    }
  });
  app.post('/admin/news/:id/picture', async (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const item = news.byId(Number(req.params.id));
    if (!item) return backToAdmin(res, 'news', 'unknown');
    let problem: string | undefined;
    try {
      const up = await readUpload(req, { field: 'picture', max: NEWS_LIMITS.picture + 1, to: 'memory' });
      problem = news.setPicture(item.id, up.bytes!);
    } catch (err) {
      problem = err instanceof UploadError ? err.message : 'The picture did not arrive. Try again.';
    }
    if (problem) return send(res, storyEditPage(ctxOf(req), item, { problem }), 400);
    site.log(who(user), 'Gave a news story a picture', String(item.id));
    res.redirect(303, `/admin/news/${item.id}?note=picture`);
  });

  // The news and Trending for assistants and the extension: published stories only, and what anyone sees.
  const storyJson = (n: NewsItem, full: boolean) => ({
    slug: n.slug, title: n.title, summary: n.summary, publishedAt: n.publishedAt, url: `${config.publicUrl}/news/${encodeURIComponent(n.slug)}`,
    ...(full ? { text: n.body } : {}),
  });
  app.get('/api/v1/news', (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? '10'), 10) || 10, 1), 50);
    res.json({ news: news.published(limit).map((n) => storyJson(n, false)) });
  });
  app.get('/api/v1/news/:slug', (req, res) => {
    const item = news.bySlug(String(req.params.slug));
    if (!item || item.status !== 'published') {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.json(storyJson(item, true));
  });
  app.get('/api/v1/trending', (req, res) => {
    const viewer = viewerOf(req);
    const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? '10'), 10) || 10, 1), 50);
    res.json({ days: 7, mods: catalog.trending(limit, Boolean(viewer?.adult)).map((c) => ({ id: c.id, name: c.name, type: c.type, summary: c.summary, downloadsThisWeek: c.recent, downloads: c.downloads })) });
  });

  /** Who an admin is in the log: their username, or their user id. */
  const who = (u: User): string => u.username ?? u.id;
  const reasonOf = (req: Request): string => field(req, 'reason').replace(/\p{C}/gu, '').trim().slice(0, 300);
  const backToAdmin = (res: Response, tab: AdminTab, note: AdminNote): void => {
    res.redirect(303, `/admin?tab=${tab}&note=${note}`);
  };

  // A mod: hide, block, show again, the adult flag, block its GitHub account or repository, or mark a release reviewed.
  app.post('/admin/mods/:id', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const m = catalog.indexed(String(req.params.id));
    if (!m) return backToAdmin(res, 'mods', 'unknown');
    const by = who(user);
    const reason = reasonOf(req);
    switch (field(req, 'action')) {
      case 'hide':
        site.setModeration(m.id, 'hidden', by, reason);
        site.log(by, 'Hid a mod', `${m.id}${reason ? `: ${reason}` : ''}`);
        return backToAdmin(res, 'mods', 'hidden');
      case 'block':
        site.setModeration(m.id, 'blocked', by, reason);
        site.log(by, 'Blocked a mod', `${m.id}${reason ? `: ${reason}` : ''}`);
        return backToAdmin(res, 'mods', 'blocked');
      case 'show':
        site.setModeration(m.id, 'visible', by, reason);
        site.log(by, 'Showed a mod again', m.id);
        return backToAdmin(res, 'mods', 'shown');
      case 'adult-yes':
      case 'adult-no':
      case 'adult-auto': {
        const value = { 'adult-yes': true, 'adult-no': false, 'adult-auto': undefined }[field(req, 'action') as 'adult-yes'];
        site.setAdultOverride(m.id, value, by);
        site.log(by, 'Changed a mod\'s adult flag', `${m.id}: ${value === undefined ? 'as the modder says' : value ? '18+' : 'not 18+'}`);
        return backToAdmin(res, 'mods', 'adult');
      }
      case 'block-github':
        site.block('github', m.ownerId, m.ownerLogin, by, reason);
        site.log(by, 'Blocked a GitHub account', `${m.ownerLogin} (id ${m.ownerId}), from ${m.id}${reason ? `: ${reason}` : ''}`);
        return backToAdmin(res, 'mods', 'github-blocked');
      case 'block-repo':
        site.block('repo', m.repoId, m.repo, by, reason);
        site.log(by, 'Blocked a repository', `${m.repo} (id ${m.repoId})${reason ? `: ${reason}` : ''}`);
        return backToAdmin(res, 'mods', 'repo-blocked');
      case 'reviewed': {
        const version = field(req, 'version');
        if (!isVersion(version)) return backToAdmin(res, 'overview', 'unknown');
        site.markReviewed(m.id, version, by);
        site.log(by, 'Reviewed a release', `${m.id} ${version}`);
        return backToAdmin(res, 'overview', 'reviewed');
      }
      default:
        return backToAdmin(res, 'mods', 'unknown');
    }
  });

  // An EDGEmods account: block (signed out everywhere, sign-in refused) or unblock. Never your own.
  app.post('/admin/users/:id', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const target = site.user(String(req.params.id));
    if (!target) return backToAdmin(res, 'users', 'unknown');
    const by = who(user);
    const action = field(req, 'action');
    if (action === 'block') {
      if (target.id === user.id) return backToAdmin(res, 'users', 'not-yourself');
      const reason = reasonOf(req);
      site.setStatus(target.id, 'blocked', by, reason);
      site.log(by, 'Blocked an account', `${target.username ?? target.id}${reason ? `: ${reason}` : ''}`);
      return backToAdmin(res, 'users', 'user-blocked');
    }
    if (action === 'unblock') {
      site.setStatus(target.id, 'active', by);
      site.log(by, 'Unblocked an account', target.username ?? target.id);
      return backToAdmin(res, 'users', 'user-unblocked');
    }
    backToAdmin(res, 'users', 'unknown');
  });

  // The blocklist: add a GitHub account or repository by name (GitHub gives its id), or take one off.
  app.post('/admin/blocklist', form, async (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const by = who(user);
    const kind = field(req, 'kind');
    if (kind !== 'github' && kind !== 'repo') return backToAdmin(res, 'blocklist', 'unknown');
    if (field(req, 'action') === 'remove') {
      const value = field(req, 'value');
      if (!site.unblock(kind, value)) return backToAdmin(res, 'blocklist', 'unknown');
      site.log(by, kind === 'github' ? 'Unblocked a GitHub account' : 'Unblocked a repository', `id ${value}`);
      return backToAdmin(res, 'blocklist', 'unblocked');
    }
    const name = field(req, 'name').trim();
    const reason = reasonOf(req);
    let found: { id: number; label: string } | undefined;
    try {
      const token = config.downloads.githubToken;
      if (kind === 'github') {
        const u = await githubUser(name, deps.githubFetch, token);
        found = u && { id: u.id, label: u.login };
      } else {
        const r = await githubRepo(name, deps.githubFetch, token);
        found = r && { id: r.id, label: r.fullName };
      }
    } catch (err) {
      console.error(`blocklist lookup ${name}: ${err instanceof Error ? err.message : err}`);
      return backToAdmin(res, 'blocklist', 'github-down');
    }
    if (!found) return backToAdmin(res, 'blocklist', 'not-found');
    site.block(kind, found.id, found.label, by, reason);
    site.log(by, kind === 'github' ? 'Blocked a GitHub account' : 'Blocked a repository', `${found.label} (id ${found.id})${reason ? `: ${reason}` : ''}`);
    backToAdmin(res, 'blocklist', kind === 'github' ? 'github-blocked' : 'repo-blocked');
  });

  app.post('/admin/reports/:id', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const id = Number(req.params.id);
    const note = field(req, 'note').replace(/\p{C}/gu, '').trim().slice(0, 500);
    const closed = field(req, 'action') === 'close' && Number.isInteger(id) ? site.closeReport(id, who(user), note) : undefined;
    if (!closed) return backToAdmin(res, 'reports', 'unknown');
    site.log(who(user), 'Closed a report', `#${id} on ${closed.modId}${note ? `: ${note}` : ''}`);
    backToAdmin(res, 'reports', 'closed');
  });

  // RV4: a review: hide it (it leaves the score; its place says why) or show it again. Back to the tab it came from.
  app.post('/admin/reviews/:id', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const from: AdminTab = field(req, 'from') === 'reports' ? 'reports' : 'reviews';
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) return backToAdmin(res, from, 'unknown');
    const by = who(user);
    const note = field(req, 'note').replace(/\p{C}/gu, '').trim().slice(0, 300);
    const action = field(req, 'action');
    if (action === 'hide') {
      const reason = field(req, 'reason');
      if (!isReviewReportReason(reason)) return backToAdmin(res, from, 'unknown');
      const done = reviews.hide(id, reason, by, note);
      if (!done) return backToAdmin(res, from, 'unknown');
      site.log(by, 'Hid a review', `#${id} by ${done.author} on ${done.mod}: ${HIDDEN_WORDS[reason]}${note ? ` (${note})` : ''}`);
      return backToAdmin(res, from, 'review-hidden');
    }
    if (action === 'show') {
      const done = reviews.show(id);
      if (!done) return backToAdmin(res, from, 'unknown');
      site.log(by, 'Showed a review again', `#${id} by ${done.author} on ${done.mod}`);
      return backToAdmin(res, from, 'review-shown');
    }
    backToAdmin(res, from, 'unknown');
  });

  app.post('/admin/review-reports/:id', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = adminOf(req, res);
    if (!user) return;
    const id = Number(req.params.id);
    const note = field(req, 'note').replace(/\p{C}/gu, '').trim().slice(0, 500);
    const closed = field(req, 'action') === 'close' && Number.isSafeInteger(id) ? reviews.closeReport(id, who(user), note) : undefined;
    if (!closed) return backToAdmin(res, 'reports', 'unknown');
    site.log(who(user), 'Closed a review report', `#${id} on review #${closed.reviewId} (${closed.mod})${note ? `: ${note}` : ''}`);
    backToAdmin(res, 'reports', 'review-closed');
  });

  // Every download, from the website or (R4) the extension, comes through here: it needs a sign-in, counts the download
  // once per person, file and day, and serves the file (src/downloads.ts). Only files of releases that show.
  app.get('/download/:id/:version/:file', async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    const id = String(req.params.id);
    const user = accounts.userOf(req);
    if (!user) {
      res.redirect(303, `/signin?return=${encodeURIComponent(`/mods/${encodeURIComponent(id)}?tab=files`)}`);
      return;
    }
    const m = catalog.mod(id);
    // A release still being checked shows on a new mod's page, but nothing of it downloads until it passes.
    const release = m && (!m.adult || user.adult) ? m.releases.find((r) => r.version === req.params.version && !r.checking) : undefined;
    const file = release?.files.find((f) => f.name === req.params.file);
    if (!m || !release || !file) {
      if (accounts.viaToken(req)) res.status(404).json({ error: 'not-found' });
      else send(res, notFound(ctxOf(req)), 404);
      return;
    }
    // No limit on how many: every mod stays free to download (CD Projekt RED allows no paywalls on mods; the owner
    // dropped a monthly limit for that reason, 2026-11-21). Free downloads are limited in speed only, by nginx.
    let served;
    try {
      served = await serveDownload(config.downloads, { repo: m.repo, tag: release.tag, name: file.name, assetId: file.assetId, url: file.url }, deps.githubFetch);
    } catch (err) {
      console.error(`download ${m.id} ${release.version} ${file.name}: ${err instanceof Error ? err.message : err}`);
      if (accounts.viaToken(req)) {
        res.status(502).json({ error: 'github' });
        return;
      }
      send(res, message(ctxOf(req), {
        title: 'Download did not start', eyebrow: m.name, heading: html`Download did not <span>start</span>`,
        lede: 'GitHub, where the file lives, did not answer just now. Try again in a moment.',
        actions: html`<a class="btn go" href="${req.originalUrl}">Try again</a><a class="btn" href="/mods/${m.id}?tab=files">Back to ${m.name}</a>`,
      }), 502);
      return;
    }
    // HEAD asks about the file without fetching it, so it does not count.
    if (req.method === 'GET') site.recordDownload(user.id, m.id, release.version, file.name);
    if (served.kind === 'redirect') {
      // Browser Deck's page fetches the file itself and may only fetch from this site: pass it on (downloads.ts).
      // It says so with its own header, which another site's page cannot send here (no CORS for it).
      if (!accounts.viaToken(req) && req.get('x-browser-deck') === '1') {
        try {
          const up = await fetchFromGitHub(served.location, deps.githubFetch);
          const length = up.headers.get('content-length');
          res.set({ 'Content-Type': 'application/octet-stream', ...(length ? { 'Content-Length': length } : {}) });
          await pipeline(Readable.fromWeb(up.body as import('node:stream/web').ReadableStream), res);
        } catch (err) {
          console.error(`download ${m.id} ${release.version} ${file.name} for Browser Deck: ${err instanceof Error ? err.message : err}`);
          if (res.headersSent) res.destroy();
          else res.status(502).json({ error: 'github' });
        }
        return;
      }
      res.redirect(302, served.location);
      return;
    }
    res.set({
      'X-Accel-Redirect': served.accelRedirect,
      'X-Accel-Limit-Rate': String(served.limitRate),
      'Content-Disposition': `attachment; filename="${served.filename.replace(/["\\\r\n]/g, '_')}"`,
    }).end();
  });

  // ---- API ----
  // How the VS Code extension signs in: the tenant, its own application and the API. Not secret.
  app.get('/api/v1/auth', (_req, res) => {
    if (!auth0?.acceptsTokens) {
      res.status(404).set('Cache-Control', 'no-cache').json({ error: 'no-sign-in' });
      return;
    }
    res.set('Cache-Control', 'no-cache').json({
      domain: auth0.config.domain,
      clientId: auth0.config.extensionClientId,
      audience: auth0.config.audience,
      scope: 'openid profile email offline_access',
      connections: CONNECTIONS,
      // The in-game browser signs in with a code shown in the game (Auth0's device flow).
      ...(auth0.config.deviceClientId ? { device: { clientId: auth0.config.deviceClientId } } : {}),
    });
  });

  // ---- EDGEdb's sign-in (src/edgedb.ts) ----
  // nginx asks before passing a request to EDGEdb (auth_request): 204 with who it is, 401 nobody, 403 not allowed.
  // A browser's session cookie or an EDGEdb pass counts; the extension's own access token does not.
  app.get('/api/v1/edgedb/check', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const pass = passOf(req.get('authorization'));
    const user = pass ? edgedbPasses.userOf(pass, new Date()) : req.get('authorization') ? undefined : accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const admin = accounts.isAdmin(user);
    const why = accounts.edgedbWhy(user);
    if (why !== 'ok') {
      res.status(403).json({ error: why });
      return;
    }
    res.set({ 'X-EDGEdb-User': user.id, 'X-EDGEdb-Admin': admin ? '1' : '0' }).status(204).end();
  });

  // A pass for EDGEdb, for the EDGEmods extension when the EDGEdb extension asks VS Code for a session (the player
  // agreed in VS Code's own prompt). Only through the extension's access token: a browser goes by its cookie.
  app.post('/api/v1/edgedb/pass', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const user = accounts.viaToken(req) ? accounts.userOf(req) : undefined;
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const why = accounts.edgedbWhy(user);
    if (why !== 'ok') {
      res.status(403).json({ error: why, message: why === 'off' ? 'EDGEdb is not open on this site.' : 'EDGEdb is open to EDGEmods admins only for now.' });
      return;
    }
    res.json({ ...edgedbPasses.issue(user.id, new Date()), url: config.edgedbUrl });
  });

  // The site's header row as HTML, for EDGEdb's pages at /edgedb/ (the owner, 2027-01-01: they are pages of this
  // site, with its own header): their script puts it in place of the copy they carry, so the account menu is the
  // signed-in person's. Database is marked as the page. By the cookie only; a token gets nothing.
  app.get('/api/v1/header', (req, res) => {
    res.set({ 'Cache-Control': 'private, no-store', Vary: 'Cookie' });
    if (accounts.viaToken(req) || req.query.at !== 'database') {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    // With the theme picker (the owner, 2027-01-02: EDGEdb's pages follow the theme), which returns to the EDGEdb page
    // that asked (its script reloads the page instead, keeping the explorer's #/...).
    const ctx = ctxOf(req);
    const back = typeof req.query.return === 'string' ? req.query.return : '';
    const page = /^\/edgedb\/[^\s]*$/.test(back) && safeReturn(back) === back ? back : '/edgedb/';
    res.type('html').send(siteHeader({ ...ctx, path: page }, { title: 'Database', nav: 'database' }).value);
  });

  app.get('/api/v1/me', (req, res) => {
    const v = viewerOf(req);
    const user = accounts.userOf(req);
    res.set('Cache-Control', 'no-store').json(v
      ? {
        signedIn: true, id: v.id, username: user ? user.username ?? null : v.name, ...(user && !user.username ? { suggestion: usernames.suggest(user) } : {}),
        name: v.name, via: v.via, github: v.github, admin: v.admin, adult: v.adult, likes: [...(v.liked ?? [])],
      }
      : { signedIn: false, signIn: accounts.on });
  });

  // The first username, or a new one, from the extension (the website uses /welcome and /me/username).
  app.post('/api/v1/me/username', express.json({ limit: '2kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const wanted = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const problem = usernames.claim(wanted, user);
    if (problem) {
      res.status(400).json({ error: problem, message: USERNAME_PROBLEMS[problem] });
      return;
    }
    res.json({ username: site.user(user.id)?.username ?? wanted });
  });

  // The mods this person likes, as cards: the extension's Liked list.
  app.get('/api/v1/me/likes', (req, res) => {
    const user = accounts.userOf(req);
    res.set('Cache-Control', 'no-store');
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    res.json({ cards: catalog.likedBy(user.id, user.adult) });
  });

  // BD3: Browser Deck saved with the account. The page sends the whole deck with the revision it started from; a save
  // from an older revision (another browser saved first) is refused with the deck as it is saved now.
  app.get('/api/v1/me/deck', (req, res) => {
    const user = accounts.userOf(req);
    res.set('Cache-Control', 'no-store');
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    res.json(decks.get(user.id));
  });

  app.put('/api/v1/me/deck', express.json({ limit: '64kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const mods = parseDeck(req.body);
    const base = req.body?.revision;
    if (typeof mods === 'string' || !Number.isInteger(base) || base < 0) {
      res.status(400).json({ error: 'deck', message: typeof mods === 'string' ? mods : 'revision must be the revision the deck was read at' });
      return;
    }
    const saved = decks.save(user.id, mods, base);
    if (!saved.ok) {
      res.status(409).json({ error: 'changed', message: 'Your deck was changed in another browser.', ...saved.current });
      return;
    }
    res.json({ revision: saved.revision, savedAt: saved.savedAt });
  });

  app.get('/api/v1/mods', (req, res) => {
    const query = parseQuery(req, Boolean(viewerOf(req)?.adult));
    res.set('Cache-Control', 'no-cache').json(catalog.search(query));
  });

  app.get('/api/v1/mods/:id', (req, res) => {
    const m = catalog.mod(String(req.params.id));
    const viewer = viewerOf(req);
    if (!m || (m.adult && !viewer?.adult)) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    // browser: whether Browser Deck can install the shown release, null when its check is older than the question.
    res.set('Cache-Control', 'no-cache').json({ ...(viewer ? m : forVisitors(m)), browser: releaseBrowser(m.shown) ?? null });
  });

  // A mod's page for the extension's editor tab: the website's own page without its frame, for the person signed in.
  app.get('/api/v1/mods/:id/view', (req, res) => {
    const m = catalog.mod(String(req.params.id));
    const viewer = viewerOf(req);
    res.set('Cache-Control', 'no-store');
    if (!m) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    if (m.adult && !viewer?.adult) {
      res.status(403).json({ error: 'adult', message: viewer ? 'This mod is for adults. Turn on adult mods in your settings on the website to see it.' : 'This mod is for adults. Sign in, then turn on adult mods in your settings, to see it.' });
      return;
    }
    const tab = (MOD_TABS as readonly string[]).includes(String(req.query.tab)) ? (req.query.tab as ModTab) : 'about';
    const reported = req.query.reported === 'sent' || req.query.reported === 'already' ? req.query.reported : undefined;
    const ctx = { ...ctxOf(req), path: `/mods/${encodeURIComponent(m.id)}`, embed: true };
    res.json({ id: m.id, name: m.name, version: m.shown.version, tab, html: modPage(ctx, catalog, m, tab, reported).value });
  });

  app.post('/api/v1/mods/:id/like', express.json({ limit: '1kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const m = catalog.mod(String(req.params.id));
    if (!m || (m.adult && !user.adult)) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    const liked = req.body?.like !== false;
    site.setLike(user.id, m.id, liked);
    res.json({ liked, likes: site.likeCount(m.id) });
  });

  app.post('/api/v1/mods/:id/report', express.json({ limit: '4kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const m = catalog.mod(String(req.params.id));
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    if (!m || (m.adult && !user.adult)) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    if (!(reason in REPORT_REASONS)) {
      res.status(400).json({ error: 'reason', message: 'Choose why you are reporting this mod.' });
      return;
    }
    const note = (typeof req.body?.note === 'string' ? req.body.note : '').replace(/[^\P{C}\n]/gu, '').trim().slice(0, 1000);
    res.json({ sent: site.report(user.id, m.id, reason as ReportReason, note) });
  });

  // ---- EDGEmod Reviews, RV1: the API (docs/design.md, "Mod reviews"); RV2's pages follow ----
  const modRef = (m: ModView): ModRef => ({ id: m.id, ownerId: catalog.indexed(m.id)?.ownerId, versions: m.releases.map((r) => r.version) });
  const pageOf = (v: unknown): number => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
  };
  const problemStatus = (p: Problem | 'not-found'): number =>
    p === 'not-found' ? 404 : ['score', 'text-short', 'text-long', 'version'].includes(p) ? 400 : p.startsWith('limit-') ? 429 : 403;
  const problemBody = (p: Problem | 'not-found', readyAt?: string) => ({
    error: p,
    message: p === 'not-found' ? 'There is no such review.'
      : p === 'wait' && readyAt ? `You downloaded it recently. You can review it at ${readyAt.slice(0, 16).replace('T', ' ')} (UTC), 5 hours after your first download.`
        : PROBLEMS[p],
    ...(readyAt ? { readyAt } : {}),
  });
  /** A mod the person may see, or a 404 sent. */
  const reviewedMod = (req: Request, res: Response): ModView | undefined => {
    const m = catalog.mod(String(req.params.id));
    if (m && (!m.adult || viewerOf(req)?.adult)) return m;
    res.status(404).json({ error: 'not-found' });
    return undefined;
  };

  const REPORT_PROBLEMS = {
    'not-found': { status: 404, message: 'There is no such review, or it is not shown.' },
    own: { status: 403, message: 'That is your own review. Edit or withdraw it instead.' },
    reason: { status: 400, message: 'Choose why you are reporting this review.' },
  } as const;
  /** A report of a review the person can see (and, from a page, of the mod in the address); the note is plain text. */
  const reportReview = (user: User, id: number, reason: unknown, note: unknown, mod?: string) => {
    const r = Number.isSafeInteger(id) ? reviews.one(id, user.adult) : undefined;
    if (!r || r.status === 'hidden' || (mod !== undefined && r.mod !== mod)) return { problem: 'not-found' as const };
    const text = typeof note === 'string' ? note.replace(/[^\P{C}\n]/gu, '').trim().slice(0, 1000) : '';
    return reviews.report(user, id, reason, text);
  };

  /** A mod's score, its shown reviews with their history, and what the person signed in may do. */
  app.get('/api/v1/mods/:id/reviews', (req, res) => {
    const user = accounts.userOf(req);
    res.set('Cache-Control', user ? 'no-store' : 'no-cache');
    const m = reviewedMod(req, res);
    if (!m) return;
    const version = typeof req.query.version === 'string' && m.releases.some((r) => r.version === req.query.version) ? req.query.version : undefined;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : undefined;
    const listed = reviews.forMod(m.id, { sort, version, page: pageOf(req.query.page) }, Boolean(viewerOf(req)?.adult));
    res.json({ mod: m.id, name: m.name, score: reviews.score(m.id, m.shown.version), ...listed, you: user ? reviews.standing(user, modRef(m)) : { status: 'sign-in' } });
  });

  /** Writes a review, or edits the person's own: { score, version, text }. */
  app.post('/api/v1/mods/:id/review', express.json({ limit: '32kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const m = reviewedMod(req, res);
    if (!m) return;
    const done = reviews.write(user, modRef(m), req.body ?? {});
    if ('problem' in done) {
      res.status(problemStatus(done.problem)).json(problemBody(done.problem, done.readyAt));
      return;
    }
    res.json({ ...done, score: reviews.score(m.id, m.shown.version) });
  });

  app.post('/api/v1/reviews/:id/withdraw', express.json({ limit: '1kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const id = Number(req.params.id);
    const done = Number.isSafeInteger(id) ? reviews.withdraw(user, id) : { problem: 'not-found' as const };
    if ('problem' in done) res.status(problemStatus(done.problem)).json(problemBody(done.problem));
    else res.json(done);
  });

  /** RV4: reports a review to the admins: { reason, note }. `sent` is false when this person's report is still open. */
  app.post('/api/v1/reviews/:id/report', express.json({ limit: '4kb' }), (req, res) => {
    if (refuse(req, res)) return;
    res.set('Cache-Control', 'no-store');
    const user = accounts.userOf(req);
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    const done = reportReview(user, Number(req.params.id), req.body?.reason, req.body?.note);
    if ('problem' in done) res.status(REPORT_PROBLEMS[done.problem].status).json({ error: done.problem, message: REPORT_PROBLEMS[done.problem].message });
    else res.json(done);
  });

  /**
   * Latest reviews: newest revision first, or `sort` oldest, highest, lowest. `band` (good, mixed, bad; repeat for
   * several) picks by the review's score; type, tag, needs and nocode=1 by the reviewed mod, as on Browse; q searches
   * mod names and review text.
   */
  app.get('/api/v1/reviews/recent', (req, res) => {
    res.set('Cache-Control', 'no-cache').json(reviews.recent(parseReviews(req), Boolean(viewerOf(req)?.adult)));
  });

  /** One review at its own address, with its history; a withdrawn or hidden one says so. */
  app.get('/api/v1/reviews/:id', (req, res) => {
    const id = Number(req.params.id);
    const review = Number.isSafeInteger(id) ? reviews.one(id, Boolean(viewerOf(req)?.adult)) : undefined;
    res.set('Cache-Control', 'no-cache');
    if (review) res.json(review);
    else res.status(404).json({ error: 'not-found' });
  });

  /** A reviewer's page: their username, their shown reviews, how many and their average score. */
  app.get('/api/v1/users/:username/reviews', (req, res) => {
    const id = site.usernameHolder(String(req.params.username).toLowerCase());
    const who = id ? site.user(id) : undefined;
    res.set('Cache-Control', 'no-cache');
    if (!who?.username || who.status !== 'active') {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    const listed = reviews.byUser(who.id, { page: pageOf(req.query.page) }, Boolean(viewerOf(req)?.adult));
    res.json({ username: who.username, ...listed });
  });

  /** My reviews: every review of mine, the mods I can review now and the ones still waiting. */
  app.get('/api/v1/me/reviews', (req, res) => {
    const user = accounts.userOf(req);
    res.set('Cache-Control', 'no-store');
    if (!user) {
      res.status(401).json({ error: 'sign-in' });
      return;
    }
    res.json(reviews.mine(user));
  });

  // ---- EDGEmod Reviews, RV2: the review site's pages. Forms work without JavaScript and come back with a note. ----
  const reviewForm = express.urlencoded({ extended: false, limit: '64kb', parameterLimit: 10 });
  const adultOf = (req: Request): boolean => Boolean(viewerOf(req)?.adult);
  const toSignIn = (res: Response, path: string): void => {
    res.redirect(303, `/signin?return=${encodeURIComponent(path)}`);
  };

  /** The frame's counts on pages that are not a list: the sub-bar's numbers and the filters column with nothing ticked. */
  const sideOf = (req: Request): Side => {
    const adult = adultOf(req);
    const all = reviews.recent({ size: 1 }, adult);
    return { stats: reviews.stats(adult), facets: all.facets, bands: all.bands };
  };

  // The review site's views, in the browse layout (the owner, 2026-12-08): Latest reviews, Top rated, How scores work.
  app.get('/reviews', (req, res) => {
    const adult = adultOf(req);
    if (req.query.view === 'how') {
      send(res, howPage(ctxOf(req), sideOf(req)));
      return;
    }
    const c = parseReviews(req);
    if (c.view === 'top') {
      const result = catalog.search({
        q: c.q, type: c.type, tag: c.tag, needs: c.needs, nocode: c.nocode, score: c.score.length ? c.score : ['good', 'mixed', 'bad'], sort: 'rated', page: c.page, adult,
      });
      send(res, topPage(ctxOf(req), { ...c, page: result.page }, result, reviews.stats(adult)));
      return;
    }
    const result = reviews.recent(c, adult);
    send(res, latestPage(ctxOf(req), { ...c, page: result.page }, result, reviews.stats(adult)));
  });

  // RV2 and RV3's Recently reviewed is Latest reviews now.
  app.get('/reviews/recent', (req, res) => {
    const at = req.originalUrl.indexOf('?');
    res.redirect(301, at < 0 ? '/reviews' : `/reviews${req.originalUrl.slice(at)}`);
  });

  app.get('/reviews/by/:username', (req, res) => {
    const asked = String(req.params.username);
    const id = site.usernameHolder(asked.toLowerCase());
    const who = id ? site.user(id) : undefined;
    if (!who?.username || who.status !== 'active') {
      send(res, notFound(ctxOf(req)), 404);
      return;
    }
    // Other capitals, or a username given up in the last 30 days: the page's one address.
    if (who.username !== asked) {
      res.redirect(301, `/reviews/by/${encodeURIComponent(who.username)}`);
      return;
    }
    const me = accounts.userOf(req);
    send(res, reviewerPage(ctxOf(req), sideOf(req), who.username, reviews.byUser(who.id, { page: pageOf(req.query.page) }, adultOf(req)), me?.id === who.id));
  });

  app.get('/reviews/:id', (req, res) => {
    const m = findMod(req, res);
    if (!m) return;
    const user = accounts.userOf(req);
    const sort = typeof req.query.sort === 'string' && Object.hasOwn(REVIEW_SORTS, req.query.sort) ? (req.query.sort as ReviewSort) : 'newest';
    const version = typeof req.query.version === 'string' && m.releases.some((r) => r.version === req.query.version) ? req.query.version : undefined;
    const note = typeof req.query.note === 'string' && Object.hasOwn(REVIEW_NOTES, req.query.note) ? (req.query.note as ReviewNote) : undefined;
    send(res, modReviewsPage(ctxOf(req), sideOf(req), m, {
      score: reviews.score(m.id, m.shown.version),
      listed: reviews.forMod(m.id, { sort, version, page: pageOf(req.query.page) }, adultOf(req)),
      you: user ? reviews.standing(user, modRef(m)) : { status: 'sign-in' },
      mine: user ? reviews.yours(user.id, m.id) : undefined,
      sort, version, note,
    }));
  });

  app.get('/reviews/:id/write', (req, res) => {
    const user = signedIn(req, res);
    if (!user) return;
    const m = findMod(req, res);
    if (!m) return;
    send(res, writePage(ctxOf(req), sideOf(req), m, { you: reviews.standing(user, modRef(m)), mine: reviews.yours(user.id, m.id), username: user.username ?? '' }));
  });

  app.post('/reviews/:id/write', reviewForm, (req, res) => {
    if (refuse(req, res)) return;
    const user = accounts.userOf(req);
    if (!user) return toSignIn(res, `/reviews/${encodeURIComponent(String(req.params.id))}/write`);
    const m = findMod(req, res);
    if (!m) return;
    const values = { score: field(req, 'score').trim(), version: field(req, 'version'), text: field(req, 'text') };
    const before = reviews.yours(user.id, m.id);
    const done = reviews.write(user, modRef(m), values);
    if ('problem' in done) {
      send(res, writePage(ctxOf(req), sideOf(req), m, {
        you: reviews.standing(user, modRef(m)), mine: before, values: { ...values, text: values.text.slice(0, 20_000) },
        problem: problemBody(done.problem, done.readyAt).message, username: user.username ?? '',
      }), problemStatus(done.problem));
      return;
    }
    const note: ReviewNote = !done.changed ? 'unchanged' : before && before.status === 'shown' ? 'edited' : 'posted';
    res.redirect(303, `/reviews/${encodeURIComponent(m.id)}?note=${note}#mine`);
  });

  app.post('/reviews/:id/withdraw', form, (req, res) => {
    if (refuse(req, res)) return;
    const user = accounts.userOf(req);
    if (!user) return toSignIn(res, `/reviews/${encodeURIComponent(String(req.params.id))}`);
    const m = findMod(req, res);
    if (!m) return;
    const base = `/reviews/${encodeURIComponent(m.id)}`;
    const mine = reviews.yours(user.id, m.id);
    if (!mine || field(req, 'confirm') !== '1') {
      res.redirect(303, mine ? `${base}/write` : base);
      return;
    }
    const done = reviews.withdraw(user, mine.id);
    if ('problem' in done) {
      send(res, message(ctxOf(req), { title: 'Not withdrawn', eyebrow: 'EDGEmod Reviews', heading: html`Not <span>withdrawn</span>`, lede: problemBody(done.problem).message,
        actions: html`<a class="btn" href="${base}">Back to the reviews</a>` }), problemStatus(done.problem));
      return;
    }
    res.redirect(303, `${base}?note=withdrawn`);
  });

  // RV4: Report on a review, from any page that lists it; back to the review's own page with a note.
  app.post('/reviews/:id/:review/report', form, (req, res) => {
    if (refuse(req, res)) return;
    const rid = String(req.params.review);
    const back = `/reviews/${encodeURIComponent(String(req.params.id))}/${encodeURIComponent(rid)}`;
    const user = accounts.userOf(req);
    if (!user) return toSignIn(res, back);
    const done = /^\d{1,15}$/.test(rid) ? reportReview(user, Number(rid), field(req, 'reason'), field(req, 'note'), String(req.params.id)) : { problem: 'not-found' as const };
    if ('problem' in done) {
      if (done.problem === 'not-found') send(res, notFound(ctxOf(req)), 404);
      else send(res, message(ctxOf(req), { title: 'Not reported', eyebrow: 'EDGEmod Reviews', heading: html`Not <span>reported</span>`, lede: REPORT_PROBLEMS[done.problem].message,
        actions: html`<a class="btn" href="${back}">Back to the review</a>` }), REPORT_PROBLEMS[done.problem].status);
      return;
    }
    res.redirect(303, `${back}?note=${done.sent ? 'reported' : 'report-already'}`);
  });

  /** One review at its own address: a link to it, and a withdrawn one's history. */
  app.get('/reviews/:id/:review', (req, res) => {
    const rid = String(req.params.review);
    const m = /^\d{1,15}$/.test(rid) ? findMod(req, res) : undefined;
    if (!m) {
      if (!res.headersSent) send(res, notFound(ctxOf(req)), 404);
      return;
    }
    const r = reviews.one(Number(rid), adultOf(req));
    if (!r || r.mod !== m.id) {
      send(res, notFound(ctxOf(req)), 404);
      return;
    }
    const user = accounts.userOf(req);
    const note = req.query.note === 'reported' || req.query.note === 'report-already' ? req.query.note : undefined;
    send(res, reviewPage(ctxOf(req), sideOf(req), m, r, Boolean(user && reviews.yours(user.id, m.id)?.id === r.id), note));
  });

  app.get('/api/v1/mods/:id/install-plan', (req, res) => {
    const viewer = viewerOf(req);
    const version = typeof req.query.version === 'string' && isVersion(req.query.version) ? req.query.version : undefined;
    const files = list(req.query.files, 50, 128);
    const plan = resolvePlan(
      (id) => {
        const m = catalog.releasesOf(id);
        return m && (!m.adult || viewer?.adult) ? m : undefined;
      },
      { mod: String(req.params.id), version, files },
      // Download links only for people who are signed in, like any download.
      viewer ? (mod, v, file) => `${config.publicUrl}/download/${encodeURIComponent(mod)}/${encodeURIComponent(v)}/${encodeURIComponent(file)}` : undefined,
    );
    res.set('Cache-Control', 'no-cache').status(plan.mods.length ? 200 : 404).json(plan);
  });

  // Release check results from EDGEmods' own workflows, signed with the shared secret (docs/design.md,
  // "Where an update is checked"). A release shows on the website once a passing result is recorded.
  app.post('/api/v1/checks', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    if (!config.checksSecret) {
      res.status(503).json({ error: 'not-configured' });
      return;
    }
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!signatureOk(config.checksSecret, body, req.get('x-edgemods-signature'))) {
      res.status(401).json({ error: 'bad-signature' });
      return;
    }
    let result: any;
    try {
      result = JSON.parse(body.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'not-json' });
      return;
    }
    if (typeof result?.mod !== 'string' || typeof result.version !== 'string' || !isVersion(result.version) || typeof result.ok !== 'boolean'
      || !Array.isArray(result.downloads)) {
      res.status(400).json({ error: 'bad-result' });
      return;
    }
    const checkedAt = typeof result.checkedAt === 'string' && !Number.isNaN(Date.parse(result.checkedAt)) ? new Date(result.checkedAt).toISOString() : new Date().toISOString();
    site.recordCheck({ mod: result.mod, version: result.version, ok: result.ok, checkedAt, downloads: result.downloads, report: result.steps ?? [] });
    res.status(204).end();
  });

  // The registry, for EDGEmods' workflows (the index rebuild, the release check), signed like the checks' results.
  // { mods: [ids] } answers those on the registry; { all: true } every mod.
  app.post('/api/v1/registry/lookup', express.raw({ type: 'application/json', limit: '64kb' }), (req, res) => {
    if (!config.checksSecret) {
      res.status(503).json({ error: 'not-configured' });
      return;
    }
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!signatureOk(config.checksSecret, body, req.get('x-edgemods-signature'))) {
      res.status(401).json({ error: 'bad-signature' });
      return;
    }
    let q: any;
    try {
      q = JSON.parse(body.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'not-json' });
      return;
    }
    const ids = Array.isArray(q?.mods) ? q.mods.filter((x: unknown): x is string => typeof x === 'string').slice(0, 500) : undefined;
    if (q?.all !== true && !ids) {
      res.status(400).json({ error: 'bad-query' });
      return;
    }
    res.set('Cache-Control', 'no-store').json({ mods: registry.list(q.all === true ? undefined : ids).map(toRegistered) });
  });

  app.post('/api/v1/blocklist/check', express.raw({ type: 'application/json', limit: '10kb' }), (req, res) => {
    if (!config.checksSecret) {
      res.status(503).json({ error: 'not-configured' });
      return;
    }
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!signatureOk(config.checksSecret, body, req.get('x-edgemods-signature'))) {
      res.status(401).json({ error: 'bad-signature' });
      return;
    }
    let q: any;
    try {
      q = JSON.parse(body.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'not-json' });
      return;
    }
    const github = Number.isSafeInteger(q?.github) && site.isBlocked('github', q.github);
    const repo = Number.isSafeInteger(q?.repo) && site.isBlocked('repo', q.repo);
    res.set('Cache-Control', 'no-store').json({ blocked: github || repo, github, repo });
  });

  // The index handover (docs/design.md, "Runners"): the rebuild on the owner's runner sends a fresh index.db. The
  // body goes to a file beside the index, never into memory. X-EDGEmods-Timestamp (Unix seconds) and the body are
  // signed together, so an old index cannot be sent again later; the service checks the file and swaps it in, or
  // keeps the current one. X-EDGEmods-Upload-Signature signs the timestamp and the length alone, and is checked
  // before a byte is written, so a caller without the secret cannot make the server write anything; and one upload
  // runs at a time.
  let indexUploading = false;
  app.post('/api/v1/admin/index', (req, res, next) => {
    if (!config.indexSecret) {
      res.status(503).json({ error: 'not-configured' });
      return;
    }
    const secret = config.indexSecret;
    const ts = req.get('x-edgemods-timestamp') ?? '';
    if (!/^\d{1,12}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > INDEX_CLOCK_SKEW_S) {
      res.status(401).json({ error: 'bad-timestamp' });
      return;
    }
    if (req.get('content-type') !== 'application/vnd.sqlite3') {
      res.status(415).json({ error: 'not-sqlite' });
      return;
    }
    const length = Number(req.get('content-length'));
    if (!(length > 0) || length > INDEX_MAX_BYTES) {
      res.status(413).json({ error: 'size', max: INDEX_MAX_BYTES });
      return;
    }
    const pre = /^sha256=([0-9a-f]{64})$/.exec(req.get('x-edgemods-upload-signature') ?? '');
    const preWant = createHmac('sha256', secret).update(`upload.${ts}.${length}`).digest();
    if (!pre || !timingSafeEqual(preWant, Buffer.from(pre[1], 'hex'))) {
      res.set('Connection', 'close').status(401).json({ error: 'bad-signature' });
      return;
    }
    if (indexUploading) {
      res.set('Connection', 'close').status(409).json({ error: 'busy', message: 'Another index is being sent.' });
      return;
    }
    indexUploading = true;
    res.on('close', () => { indexUploading = false; });
    const file = join(dirname(config.indexPath), `index.db.upload-${randomBytes(6).toString('hex')}`);
    const hmac = createHmac('sha256', secret).update(`${ts}.`);
    const out = createWriteStream(file, { flags: 'wx' });
    let size = 0;
    const drop = () => rmSync(file, { force: true });
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > length) req.destroy();
      hmac.update(chunk);
    });
    pipeline(req, out).then(() => {
      const sig = /^sha256=([0-9a-f]{64})$/.exec(req.get('x-edgemods-signature') ?? '');
      if (size !== length || !sig || !timingSafeEqual(hmac.digest(), Buffer.from(sig[1], 'hex'))) {
        drop();
        res.status(401).json({ error: 'bad-signature' });
        return;
      }
      try {
        const done = catalog.replace(file);
        site.log('index rebuild', 'index replaced', `${done.before} mods shown before, ${done.mods} now; built ${done.builtAt}`);
        console.log(`Index replaced: ${done.before} mods shown before, ${done.mods} now (built ${done.builtAt}).`);
        // The releases still to check, so the rebuild can start the release check for each.
        res.set('Cache-Control', 'no-store').json({ ok: true, mods: done.mods, before: done.before, indexBuiltAt: done.builtAt, unchecked: catalog.unchecked() });
      } catch (err) {
        drop();
        const why = err instanceof Error ? err.message : String(err);
        console.error(`Index refused: ${why}`);
        res.status(422).json({ error: 'refused', message: why });
      }
    }, (err: unknown) => {
      drop();
      if (!res.headersSent) next(err);
    });
  });

  // ---- Add a mod: Connect GitHub, drafts, Publish (src/publish-routes.ts) ----
  publishing = publishRoutes(app, {
    config, site, accounts, catalog, registry, ctxOf, send, refuse,
    fetch: deps.githubAppFetch,
    localSite: () => (app.locals.localSite as string | undefined) ?? `http://127.0.0.1:${config.port}`,
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not-found' });
  });

  app.use((req, res) => send(res, notFound(ctxOf(req)), 404));

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(`${req.method} ${req.originalUrl}:`, err);
    if (res.headersSent) return;
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'server' });
      return;
    }
    send(res, message(ctxOf(req), { title: 'Something went wrong', eyebrow: 'Error', heading: html`Something went <span>wrong</span>`, lede: 'The page could not be built. Try again in a moment.' }), 500);
  });

  return app;
}

/** The largest index.db the handover takes, and how far its timestamp may be from the server's clock. */
export const INDEX_MAX_BYTES = 512 * 1024 * 1024;
const INDEX_CLOCK_SKEW_S = 600;

/** The link schemes of the editors the extension's sign-in may go back to (docs/auth0-setup.md, step 9). */
export const EDITOR_SCHEMES = ['vscode', 'vscode-insiders', 'vscodium', 'cursor', 'windsurf', 'edgekit'];

/** The VS Code sign-in's page in the browser: it opens the editor (site.js follows the data-handoff link). */
function handoffPage(ctx: PageContext, link: string, ok: boolean): Html {
  return message(ctx, {
    title: ok ? 'Back to VS Code' : 'Sign-in did not finish',
    eyebrow: 'Signing in from VS Code',
    heading: ok ? html`Back to <span>VS Code</span>` : html`Sign-in did not <span>finish</span>`,
    lede: ok
      ? 'Your browser is handing the sign-in to VS Code. If it asks, let it open VS Code, then go back to VS Code: it says when you are signed in. You can close this tab.'
      : 'The sign-in was cancelled, or Auth0 did not let it through. VS Code says why; start again from there. You can close this tab.',
    actions: html`<a class="btn go" href="${link}" data-handoff>Open VS Code</a>`,
  });
}

function notFound(ctx: PageContext): Html {
  return message(ctx, { title: 'Not found', eyebrow: '404', heading: html`Nothing <span>here</span>`, lede: 'This page or mod is not on EDGEmods. It may have been removed, or it is waiting for its checks.' });
}

/** A mod as a visitor may see it: nothing that gives the repository away. */
function forVisitors(m: ModView): Omit<ModView, 'ownerLogin' | 'repo'> {
  const { ownerLogin: _o, repo: _r, ...rest } = m;
  const strip = (r: ModView['shown']) => ({ ...r, files: r.files.map(({ url: _u, assetId: _a, ...f }) => f) as ModView['shown']['files'] });
  return { ...rest, shown: strip(m.shown), releases: m.releases.map(strip) };
}

function parseQuery(req: Request, adult: boolean): Query {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '';
  const wanted = String(req.query.sort ?? '');
  const sort = (SORTS as readonly string[]).includes(wanted) && (wanted !== 'relevance' || q.trim()) ? (wanted as Sort) : defaultSort({ q });
  const page = Math.min(1000, Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1));
  const score = list(req.query.score, 4, 5).filter((s): s is ScoreFilter => (SCORE_FILTERS as readonly string[]).includes(s));
  return { q, type: list(req.query.type, 13, 40), tag: list(req.query.tag, 10, 40), needs: list(req.query.needs, 10, 100), nocode: req.query.nocode === '1', score, ingame: req.query.ingame === '1', sort, page, adult };
}

/** Recently reviewed's choices from the address: the browse filters, the review score bands, the search words. */
function parseRecent(req: Request): Required<Pick<RecentQuery, 'q' | 'band' | 'type' | 'tag' | 'needs' | 'nocode' | 'page'>> {
  const band = list(req.query.band, 3, 5).filter((b): b is Band => b === 'good' || b === 'mixed' || b === 'bad');
  return {
    q: typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '',
    band, type: list(req.query.type, 13, 40), tag: list(req.query.tag, 10, 40), needs: list(req.query.needs, 10, 100),
    nocode: req.query.nocode === '1',
    page: Math.min(1000, Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)),
  };
}

/** The review lists' choices from the address: Recently reviewed's, plus the view, the sort and Top rated's Score. */
function parseReviews(req: Request): ReviewChoices {
  const bands = (value: unknown): Band[] => list(value, 3, 5).filter((b): b is Band => b === 'good' || b === 'mixed' || b === 'bad');
  const sort = typeof req.query.sort === 'string' && Object.hasOwn(REVIEW_SORTS, req.query.sort) ? (req.query.sort as ReviewSort) : 'newest';
  return { ...parseRecent(req), view: req.query.view === 'top' ? 'top' : 'latest', score: bands(req.query.score), sort };
}

/** A repeated query parameter as a list of distinct strings, bounded in count and length. */
function list(value: unknown, max: number, maxLength: number): string[] {
  const items = (Array.isArray(value) ? value : value === undefined ? [] : [value]).filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= maxLength);
  return [...new Set(items)].slice(0, max);
}

function signatureOk(secret: string, body: Buffer, header: string | undefined): boolean {
  const match = /^sha256=([0-9a-f]{64})$/.exec(header ?? '');
  if (!match) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(match[1], 'hex'));
}
