// Making the EDGEmods GitHub App from the site (docs/github-app-setup.md; MD13, the owner: "Please continue with the
// github app", 2027-01-01). GitHub's App manifest flow: the admin page posts the App's whole setup to GitHub, the owner
// presses Create there, and GitHub sends them back here with a one-time code, which this server trades for the App's
// keys (its id, name, client id and secret, webhook secret and private key). They are kept in the data folder, readable
// by the service only, and read at the next start (config.ts); no secret passes through the owner or a chat. The
// settings in /etc/edgemods.env or .env, when set, win over the saved ones.

import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const APP_FILE = 'github-app.json';
export const KEY_FILE = 'github-app.pem';

/** What GitHub answers for a manifest's code (POST /app-manifests/{code}/conversions). */
export interface AppConversion {
  id: number;
  slug: string;
  name: string;
  html_url: string;
  client_id: string;
  client_secret: string;
  webhook_secret?: string | null;
  pem: string;
  owner?: { login?: string };
}

/**
 * The App's setup, as docs/github-app-setup.md has it: Contents read and write (Metadata read-only comes with it),
 * installable by any account, Connect GitHub's callback, Add a mod as the setup page, and the webhook (PW5) where the
 * site is https (GitHub cannot reach a PC). The name says which site it is for: "EDGEmods" for edgemods.ai, "EDGEmods
 * Dev" elsewhere, so the PC's App and the live one never mix.
 */
export function manifestFor(publicUrl: string): Record<string, unknown> {
  const live = publicUrl.startsWith('https://');
  const u = new URL(publicUrl);
  return {
    name: live && u.hostname === 'edgemods.ai' ? 'EDGEmods' : live ? `EDGEmods ${u.hostname}` : 'EDGEmods Dev',
    url: live ? publicUrl : 'https://edgemods.ai',
    description: 'Publishes your Cyberpunk 2077 mods on EDGEmods: writes edgemods.json and the mod page to the repositories you choose, and makes their releases. Nothing else.',
    hook_attributes: { url: `${publicUrl}/api/v1/github/webhook`, active: live },
    redirect_url: `${publicUrl}/admin/github-app/done`,
    callback_urls: [`${publicUrl}/github/callback`],
    setup_url: `${publicUrl}/publish`,
    setup_on_update: true,
    public: true,
    request_oauth_on_install: false,
    default_permissions: { contents: 'write', metadata: 'read' },
    default_events: live ? ['release', 'push'] : [],
  };
}

/** Where GitHub's form is: an organisation's App settings, or the signed-in person's own. */
export function newAppUrl(owner: { org?: string }, state: string): string {
  const q = `?state=${encodeURIComponent(state)}`;
  return owner.org ? `https://github.com/organizations/${encodeURIComponent(owner.org)}/settings/apps/new${q}` : `https://github.com/settings/apps/new${q}`;
}

/** Trades the one-time code for the App's keys. */
export async function convertManifest(code: string, fetchFn: typeof fetch = fetch): Promise<AppConversion> {
  if (!/^[A-Za-z0-9_-]{4,200}$/.test(code)) throw new Error('GitHub sent back no usable code.');
  const res = await fetchFn(`https://api.github.com/app-manifests/${code}/conversions`, {
    method: 'POST',
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'EDGEmods', 'x-github-api-version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(res.status === 404 ? 'GitHub did not know the code: it works once, for an hour. Make the App again from the start.' : `GitHub answered HTTP ${res.status}.`);
  const app = (await res.json()) as AppConversion;
  if (!app.slug || !app.client_id || !app.client_secret || !/-----BEGIN (RSA )?PRIVATE KEY-----/.test(app.pem ?? '')) throw new Error('GitHub\'s answer was missing the App\'s keys.');
  return app;
}

/** Keeps the keys in the data folder, the service's only (0600), written whole or not at all. */
export function saveApp(dataDir: string, app: AppConversion, now = new Date()): void {
  const put = (file: string, text: string) => {
    const path = join(dataDir, file);
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, text, { mode: 0o600 });
    try { chmodSync(tmp, 0o600); } catch { /* Windows */ }
    renameSync(tmp, path);
  };
  put(KEY_FILE, app.pem);
  put(APP_FILE, `${JSON.stringify({
    id: app.id, slug: app.slug, name: app.name, htmlUrl: app.html_url, owner: app.owner?.login ?? null,
    clientId: app.client_id, clientSecret: app.client_secret, webhookSecret: app.webhook_secret ?? null, madeAt: now.toISOString(),
  }, null, 2)}\n`);
}

export interface SavedApp { id: number; slug: string; name: string; htmlUrl: string; owner: string | null; clientId: string; clientSecret: string; webhookSecret: string | null; madeAt: string }

/** The saved App, or undefined; `keyFile` is where its private key is. */
export function savedApp(dataDir: string): (SavedApp & { keyFile: string }) | undefined {
  const file = join(dataDir, APP_FILE);
  if (!existsSync(file)) return undefined;
  try {
    const app = JSON.parse(readFileSync(file, 'utf8')) as SavedApp;
    return app.slug && app.clientId ? { ...app, keyFile: join(dataDir, KEY_FILE) } : undefined;
  } catch {
    return undefined;
  }
}
