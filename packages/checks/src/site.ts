// EDGEmods' workflows talk to the website with a secret only they hold (EDGEMODS_CHECKS_SECRET on both sides). Each
// body is signed with HMAC SHA-256 in X-EDGEmods-Signature (packages/server/src/app.ts):
//   POST <site>/api/v1/registry/lookup   { mods: [ids] } or { all: true } -> { mods: [{ id, owner, entry }] }
//   POST <site>/api/v1/blocklist/check   { github, repo } (GitHub's numeric ids) -> { blocked, github, repo }
//   POST <site>/api/v1/checks            a release check's result, passing or failing

import { createHmac } from 'node:crypto';
import type { Blocklist, CheckResult } from './checks.js';
import { isRegisteredMod, type RegisteredMod, type RegistryLookup } from './entry.js';

const signed = (secret: string, body: string): Record<string, string> => ({
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'X-EDGEmods-Signature': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
});

async function post(baseUrl: string, secret: string, path: string, value: unknown, what: string, fetchFn: typeof fetch): Promise<unknown> {
  const body = JSON.stringify(value);
  const res = await fetchFn(new URL(path, baseUrl), { method: 'POST', body, headers: signed(secret, body), redirect: 'error' });
  if (!res.ok) throw new Error(`the EDGEmods website answered ${res.status} when asked ${what}`);
  return res.status === 204 ? undefined : res.json();
}

export function blocklistApi(baseUrl: string, secret: string, fetchFn: typeof fetch = fetch): Blocklist {
  return {
    async check({ ownerId, repoId }) {
      const answer = (await post(baseUrl, secret, '/api/v1/blocklist/check', { github: ownerId, repo: repoId }, 'about the blocklist', fetchFn)) as { blocked?: unknown };
      if (typeof answer?.blocked !== 'boolean') throw new Error('the EDGEmods website gave an unexpected blocklist answer');
      return { blocked: answer.blocked };
    },
  };
}

/** The website's registry, asked by id. */
export function registryApi(baseUrl: string, secret: string, fetchFn: typeof fetch = fetch): RegistryLookup & { all(): Promise<RegisteredMod[]> } {
  const ask = async (query: { mods: string[] } | { all: true }): Promise<RegisteredMod[]> => {
    const answer = (await post(baseUrl, secret, '/api/v1/registry/lookup', query, 'about the registry', fetchFn)) as { mods?: unknown };
    if (!Array.isArray(answer?.mods) || !answer.mods.every(isRegisteredMod)) throw new Error('the EDGEmods website gave an unexpected registry answer');
    return answer.mods;
  };
  return {
    find: (ids) => (ids.length ? ask({ mods: ids }) : Promise.resolve([])),
    all: () => ask({ all: true }),
  };
}

/**
 * Records a release check on the website, passing or failing. The mod was found through the registry, so a failing
 * result is about that mod's own release: the website keeps showing the release before it. A result that could not
 * finish is never sent.
 */
export async function sendReleaseCheck(baseUrl: string, secret: string, result: CheckResult, fetchFn: typeof fetch = fetch, now = new Date()): Promise<void> {
  if (!result.mod || result.incomplete) throw new Error('only a finished result with its mod is sent');
  await post(baseUrl, secret, '/api/v1/checks', { mod: result.mod.id, version: result.mod.version, ok: result.ok, checkedAt: now.toISOString(), downloads: result.downloads, steps: result.steps }, 'to record the release check', fetchFn);
}
