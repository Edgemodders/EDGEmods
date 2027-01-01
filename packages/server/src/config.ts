// The service's settings, from the environment (on the server: /etc/edgemods.env). Every setting has a default
// that runs on a developer's PC.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { edgedbAccess, type EdgedbAccess } from './edgedb.js';
import { savedApp } from './github-app-setup.js';

export interface Config {
  /** The address to listen on. 127.0.0.1 behind nginx. */
  host: string;
  port: number;
  /** site.db and the image cache. */
  dataDir: string;
  /** index.db, built by packages/indexer. */
  indexPath: string;
  /** The site's own address, for links in pages and feeds. */
  publicUrl: string;
  /** Signs the release check results EDGEmods' workflow sends (POST /api/v1/checks). Unset: the endpoint is off. */
  checksSecret?: string;
  /**
   * Signs a new index.db from the index rebuild on the owner's runner (POST /api/v1/admin/index). Its own secret,
   * so the runner never holds the release check's one. Unset: the endpoint is off.
   */
  indexSecret?: string;
  /**
   * Shows releases that have no release check result yet. For a developer's PC only: on the live site, a release
   * shows once it has passed.
   */
  showUnchecked: boolean;
  /** How long a cached image is kept by browsers, in seconds. */
  imageMaxAge: number;
  /** Sign-in through Auth0. Unset: the website runs without accounts, and says so. */
  auth?: AuthConfig;
  /** What stops sign-in from working, as sentences: empty when it is on, or when nothing about it is set. */
  authProblems: string[];
  /** How downloads are served (docs/design.md, "Subscriptions and download speed"). */
  downloads: DownloadConfig;
  /** Admins' email addresses, lower case. An email counts only once Auth0 has verified it. */
  admins: string[];
  /** The EDGEmods GitHub App, for publishing on the website (docs/github-app-setup.md). Unset: Add a mod says so. */
  githubApp?: GitHubAppConfig;
  /** What stops the GitHub App from working, as sentences: empty when it is on, or when nothing about it is set. */
  githubAppProblems: string[];
  /**
   * Where the release check runs when a mod is published or gets a release (docs/design.md, "Publishing on the
   * website"): `github` starts release-check.yml with EDGEMODS_DISPATCH_TOKEN, `local` runs it on this machine,
   * `off` leaves it to the hourly index rebuild.
   */
  releaseCheck: 'github' | 'local' | 'off';
  /** A token that may start EDGEmods' release-check.yml (Actions: read and write on Edgemodders/EDGEmods). */
  dispatchToken?: string;
  /** The largest file a modder uploads on Add a mod, in bytes (EDGEMODS_UPLOAD_MAX_MB; 2048, GitHub's limit). */
  uploadMax: number;
  /** ClamAV for a release check on this machine (EDGEMODS_RELEASE_CHECK=local). Unset: the check runs without a scan. */
  clamscan?: string;
  /**
   * The Editor (docs/editor.md): Code - OSS's web build (the vscode-web folder, with edgekit/ from editor/setup.mjs).
   * Unset: /editor says it is not set up here.
   */
  editorDir?: string;
  /**
   * Where the Editor's extensions and webviews run, each on an address of its own: a host with `{{uuid}}` in it,
   * such as `{{uuid}}.editor.edgemods.ai` (a wildcard name and certificate). Unset: `{{uuid}}.localhost:<port>` when
   * the site is on localhost, and the Editor is off on any other address.
   */
  editorOrigins?: string;
  /**
   * The link /editor's Open my EDGEkit follows (docs/editor.md, S3): the one EDGEkit Remote registers on a player's
   * PC, such as `edgekit-remote://open`. Unset until an EDGEkit release carries it; the page then says it is coming.
   */
  edgekitLink?: string;
  /** Steam's Web API key, to see whether a connected Steam account owns Cyberpunk 2077 (Connect Steam). */
  steamApiKey?: string;
  /** Who may use EDGEdb (src/edgedb.ts): admins (the default), signed-in, or off. */
  edgedbAccess: EdgedbAccess;
  /** EDGEdb's address, given with each pass. Default: <publicUrl>/edgedb. */
  edgedbUrl: string;
  /** EDGEdb's allow list: email addresses (counted once Auth0 verified them) that may use EDGEdb besides the admins. */
  edgedbUsers: string[];
}

export interface GitHubAppConfig {
  /** The App's name in its address, github.com/apps/<slug>. */
  slug: string;
  /** For the App's own sign-in (its user tokens) and its JSON Web Tokens. */
  clientId: string;
  clientSecret: string;
  /** The App's private key, PEM, read from EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE. */
  privateKey: string;
  /** Signs the App's webhook deliveries (PW5). Unset: webhooks are refused. */
  webhookSecret?: string;
}

export interface DownloadConfig {
  /**
   * `redirect` (a PC, and later subscribers): the browser is sent to the file on GitHub, at full speed. `nginx` (the
   * live server): nginx streams the file from GitHub at `freeSpeed`, through the internal location in
   * deploy/nginx/edgemods-downloads.conf.
   */
  mode: 'redirect' | 'nginx';
  /** The free download speed, in bytes a second (EDGEMODS_FREE_SPEED, in MB/s; 3 to start, the owner's to set). */
  freeSpeed: number;
  /** Raises GitHub's limit when asking it for a file's address (nginx mode): 5,000 an hour instead of 60. */
  githubToken?: string;
}

export interface AuthConfig {
  /** The tenant's domain, such as edgemods-dev.us.auth0.com (later login.edgemods.ai). */
  domain: string;
  /** The website application (a Regular Web Application). */
  clientId: string;
  clientSecret: string;
  /** The EDGEmods API's identifier, for the extension's tokens (R4). */
  audience?: string;
  /** The VS Code extension's Native application (docs/auth0-setup.md, step 9). With the audience, the API and
   *  downloads accept its access tokens. */
  extensionClientId?: string;
  /** The in-game browser's Native application, with the Device Code grant (docs/auth0-setup.md, step 10). With the
   *  audience, the API and downloads accept its access tokens too. */
  deviceClientId?: string;
  /** The Management API, for deleting accounts. Its domain is the tenant's own, even when sign-in uses a custom domain. */
  management?: { domain: string; clientId: string; clientSecret: string };
  /** Signs the short-lived cookie that carries a sign-in from /auth/signin to /auth/callback. */
  sessionSecret: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = resolve(env.EDGEMODS_DATA ?? 'data');
  // 8800: TheLostRealms uses 8787 and 8790 to 8794 on the same server.
  const port = Number(env.EDGEMODS_PORT ?? 8800);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`EDGEMODS_PORT is not a port: ${env.EDGEMODS_PORT}`);
  return {
    host: env.EDGEMODS_HOST ?? '127.0.0.1',
    port,
    dataDir,
    indexPath: resolve(env.EDGEMODS_INDEX ?? join(dataDir, 'index.db')),
    publicUrl: (env.EDGEMODS_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    checksSecret: env.EDGEMODS_CHECKS_SECRET || undefined,
    indexSecret: env.EDGEMODS_INDEX_SECRET || undefined,
    showUnchecked: env.EDGEMODS_SHOW_UNCHECKED === '1',
    imageMaxAge: 86400,
    ...authConfig(env),
    admins: (env.EDGEMODS_ADMINS ?? '').split(/[,\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean),
    downloads: downloadConfig(env),
    ...githubAppConfig(env, dataDir),
    releaseCheck: releaseCheckMode(env.EDGEMODS_RELEASE_CHECK),
    dispatchToken: env.EDGEMODS_DISPATCH_TOKEN || undefined,
    uploadMax: uploadMax(env.EDGEMODS_UPLOAD_MAX_MB),
    clamscan: env.EDGEMODS_CLAMSCAN || undefined,
    editorDir: env.EDGEMODS_EDITOR ? resolve(env.EDGEMODS_EDITOR) : undefined,
    editorOrigins: env.EDGEMODS_EDITOR_ORIGINS || undefined,
    edgekitLink: edgekitLink(env.EDGEMODS_EDGEKIT_LINK),
    steamApiKey: env.EDGEMODS_STEAM_API_KEY?.trim() || undefined,
    edgedbAccess: edgedbAccess(env.EDGEMODS_EDGEDB_ACCESS),
    edgedbUsers: (env.EDGEMODS_EDGEDB_USERS ?? '').split(/[,\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean),
    edgedbUrl: (env.EDGEMODS_EDGEDB_URL?.trim() || `${(env.EDGEMODS_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, '')}/edgedb`).replace(/\/$/, ''),
  };
}

/**
 * A link of a program's own scheme (`edgekit-remote://open`): not a web or script address, and nothing a page's
 * address could add to (no `?`, `#`, spaces or quotes). A wrong one stops the service, as other settings do.
 */
export function edgekitLink(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  const m = /^([a-z][a-z0-9+.-]*):\/\/[A-Za-z0-9._~\/-]*$/.exec(v);
  if (!m || ['http', 'https', 'javascript', 'data', 'file', 'vbscript'].includes(m[1])) {
    throw new Error(`EDGEMODS_EDGEKIT_LINK is not a program's link such as edgekit-remote://open: ${v}`);
  }
  return v;
}

function releaseCheckMode(value: string | undefined): Config['releaseCheck'] {
  const mode = (value ?? 'off').trim() || 'off';
  if (mode !== 'github' && mode !== 'local' && mode !== 'off') throw new Error(`EDGEMODS_RELEASE_CHECK is github, local or off, not ${mode}`);
  return mode;
}

function uploadMax(value: string | undefined): number {
  const mb = Number(value ?? 2048);
  if (!(mb >= 1 && mb <= 2048)) throw new Error(`EDGEMODS_UPLOAD_MAX_MB is from 1 to 2048 (GitHub's limit for a release file): ${value}`);
  return Math.floor(mb * 1024 * 1024);
}

function githubAppConfig(env: NodeJS.ProcessEnv, dataDir: string): { githubApp?: GitHubAppConfig; githubAppProblems: string[] } {
  // The settings, else the App made from the site's admin page (github-app-setup.ts), kept in the data folder.
  const saved = savedApp(dataDir);
  const fromSaved: Record<string, string | null | undefined> = saved
    ? { EDGEMODS_GITHUB_APP_SLUG: saved.slug, EDGEMODS_GITHUB_APP_CLIENT_ID: saved.clientId, EDGEMODS_GITHUB_APP_CLIENT_SECRET: saved.clientSecret, EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE: saved.keyFile, EDGEMODS_GITHUB_APP_WEBHOOK_SECRET: saved.webhookSecret }
    : {};
  const get = (name: string): string => (env[name] ?? '').trim() || (fromSaved[name] ?? '').trim();
  const needed = {
    EDGEMODS_GITHUB_APP_SLUG: get('EDGEMODS_GITHUB_APP_SLUG'),
    EDGEMODS_GITHUB_APP_CLIENT_ID: get('EDGEMODS_GITHUB_APP_CLIENT_ID'),
    EDGEMODS_GITHUB_APP_CLIENT_SECRET: get('EDGEMODS_GITHUB_APP_CLIENT_SECRET'),
    EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE: get('EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE'),
  };
  const missing = Object.entries(needed).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length === Object.keys(needed).length) return { githubAppProblems: [] };
  const problems = missing.map((k) => `${k} is not set, so publishing on the website is off.`);
  if (needed.EDGEMODS_GITHUB_APP_SLUG && !/^[a-z0-9-]{1,64}$/.test(needed.EDGEMODS_GITHUB_APP_SLUG)) problems.push('EDGEMODS_GITHUB_APP_SLUG is not an App\'s name in its address (github.com/apps/<slug>), so publishing on the website is off.');
  let privateKey = '';
  if (needed.EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE) {
    try {
      privateKey = readFileSync(needed.EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE, 'utf8');
    } catch {
      problems.push('EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE cannot be read, so publishing on the website is off.');
    }
    if (privateKey && !/-----BEGIN (RSA )?PRIVATE KEY-----/.test(privateKey)) problems.push('EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE is not a private key (.pem), so publishing on the website is off.');
  }
  if (problems.length) return { githubAppProblems: problems };
  return {
    githubApp: {
      slug: needed.EDGEMODS_GITHUB_APP_SLUG,
      clientId: needed.EDGEMODS_GITHUB_APP_CLIENT_ID,
      clientSecret: needed.EDGEMODS_GITHUB_APP_CLIENT_SECRET,
      privateKey,
      webhookSecret: get('EDGEMODS_GITHUB_APP_WEBHOOK_SECRET') || undefined,
    },
    githubAppProblems: get('EDGEMODS_GITHUB_APP_WEBHOOK_SECRET') ? [] : ['EDGEMODS_GITHUB_APP_WEBHOOK_SECRET is not set: publishing works; new releases show at the hourly index instead of at once.'],
  };
}

function downloadConfig(env: NodeJS.ProcessEnv): DownloadConfig {
  const mode = env.EDGEMODS_DOWNLOADS ?? 'redirect';
  if (mode !== 'redirect' && mode !== 'nginx') throw new Error(`EDGEMODS_DOWNLOADS is redirect or nginx, not ${mode}`);
  const mbps = Number(env.EDGEMODS_FREE_SPEED ?? 3);
  if (!(mbps > 0 && mbps <= 1000)) throw new Error(`EDGEMODS_FREE_SPEED is MB a second, from 0.1 to 1000: ${env.EDGEMODS_FREE_SPEED}`);
  return { mode, freeSpeed: Math.round(mbps * 1024 * 1024), githubToken: env.EDGEMODS_GITHUB_TOKEN || undefined };
}

function authConfig(env: NodeJS.ProcessEnv): { auth?: AuthConfig; authProblems: string[] } {
  const get = (name: string): string => (env[name] ?? '').trim();
  const domain = get('EDGEMODS_AUTH0_DOMAIN').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const needed = {
    EDGEMODS_AUTH0_DOMAIN: domain,
    EDGEMODS_AUTH0_CLIENT_ID: get('EDGEMODS_AUTH0_CLIENT_ID'),
    EDGEMODS_AUTH0_CLIENT_SECRET: get('EDGEMODS_AUTH0_CLIENT_SECRET'),
    EDGEMODS_SESSION_SECRET: get('EDGEMODS_SESSION_SECRET'),
  };
  const missing = Object.entries(needed).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length === Object.keys(needed).length) return { authProblems: [] };
  const problems = missing.map((k) => `${k} is not set, so sign-in is off.`);
  if (domain && !/^[a-z0-9.-]+$/i.test(domain)) problems.push('EDGEMODS_AUTH0_DOMAIN is not a domain name, so sign-in is off.');
  if (needed.EDGEMODS_SESSION_SECRET && needed.EDGEMODS_SESSION_SECRET.length < 32) problems.push('EDGEMODS_SESSION_SECRET is shorter than 32 characters, so sign-in is off.');
  if (problems.length) return { authProblems: problems };
  const mId = get('EDGEMODS_AUTH0_MANAGEMENT_CLIENT_ID');
  const mSecret = get('EDGEMODS_AUTH0_MANAGEMENT_CLIENT_SECRET');
  const mDomain = get('EDGEMODS_AUTH0_MANAGEMENT_DOMAIN').replace(/^https?:\/\//, '').replace(/\/+$/, '') || domain;
  return {
    auth: {
      domain,
      clientId: needed.EDGEMODS_AUTH0_CLIENT_ID,
      clientSecret: needed.EDGEMODS_AUTH0_CLIENT_SECRET,
      audience: get('EDGEMODS_AUTH0_AUDIENCE') || undefined,
      extensionClientId: (get('EDGEMODS_AUTH0_AUDIENCE') && get('EDGEMODS_AUTH0_EXTENSION_CLIENT_ID')) || undefined,
      deviceClientId: (get('EDGEMODS_AUTH0_AUDIENCE') && get('EDGEMODS_AUTH0_REDNODE_CLIENT_ID')) || undefined,
      management: mId && mSecret ? { domain: mDomain, clientId: mId, clientSecret: mSecret } : undefined,
      sessionSecret: needed.EDGEMODS_SESSION_SECRET,
    },
    authProblems: [
      ...(mId && mSecret ? [] : ['EDGEMODS_AUTH0_MANAGEMENT_CLIENT_ID or _SECRET is not set: sign-in works, deleting an account does not.']),
      // The Management API's address is always the tenant's own (….auth0.com), never a custom login domain.
      ...(mId && mSecret && !/\.auth0\.com$/i.test(mDomain)
        ? [`EDGEMODS_AUTH0_MANAGEMENT_DOMAIN is not the tenant's own domain (….auth0.com): with a custom login domain, set it, or deleting an account fails.`]
        : []),
      ...(get('EDGEMODS_AUTH0_EXTENSION_CLIENT_ID') && !get('EDGEMODS_AUTH0_AUDIENCE') ? ['EDGEMODS_AUTH0_EXTENSION_CLIENT_ID needs EDGEMODS_AUTH0_AUDIENCE, so VS Code sign-in is off.'] : []),
      ...(get('EDGEMODS_AUTH0_EXTENSION_CLIENT_ID') ? [] : ['EDGEMODS_AUTH0_EXTENSION_CLIENT_ID is not set: the website signs in, VS Code does not.']),
      ...(get('EDGEMODS_AUTH0_REDNODE_CLIENT_ID') && !get('EDGEMODS_AUTH0_AUDIENCE') ? ['EDGEMODS_AUTH0_REDNODE_CLIENT_ID needs EDGEMODS_AUTH0_AUDIENCE, so signing in from the game is off.'] : []),
    ],
  };
}
