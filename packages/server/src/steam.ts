// Connect Steam (asked by the owner 2026-12-19): an EDGEmods account's connected Steam account, and whether
// Cyberpunk 2077 is in its library. Steam signs people in with OpenID 2.0, which Auth0 does not support, so this is
// not a sign-in method: a signed-in person connects their Steam account from the Account page, and the server asks
// Steam's Web API (EDGEMODS_STEAM_API_KEY) which games it owns. Steam answers only when the account's game details
// are public; otherwise the answer is "unknown", never "no".
//
// The proof is Steam's: the browser comes back with Steam's signed answer, and the server asks Steam itself whether
// it is valid (check_authentication), so a made-up SteamID is refused.

import type { DatabaseSync } from 'node:sqlite';

export const STEAM_LINKS_MIGRATION = `CREATE TABLE steam_links (
     user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
     steam_id TEXT NOT NULL UNIQUE,   -- one Steam account is connected to one EDGEmods account
     persona TEXT,                    -- the Steam name when last checked (the person's own text)
     owns_game INTEGER,               -- 1 Cyberpunk 2077 in the library, 0 not, NULL Steam did not say
     checked_at TEXT,
     linked_at TEXT NOT NULL
   );`;

/** Cyberpunk 2077 on Steam. */
export const CYBERPUNK_APP_ID = 1091500;
export const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
const OPENID_NS = 'http://specs.openid.net/auth/2.0';
const IDENTIFIER_SELECT = 'http://specs.openid.net/auth/2.0/identifier_select';
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
const TIMEOUT_MS = 10_000;
/** How old Steam's answer may be when it comes back (its response_nonce starts with the time). */
const NONCE_MAX_AGE_MS = 10 * 60_000;

export interface SteamLink {
  steamId: string;
  persona?: string;
  /** true in the library, false not, undefined Steam did not say (game details private, or no key). */
  ownsGame?: boolean;
  checkedAt?: string;
  linkedAt: string;
}

export interface Ownership {
  persona?: string;
  ownsGame?: boolean;
}

type Row = Record<string, any>;

/** Where to send the browser to sign in on Steam; Steam comes back to `returnTo`. */
export function steamSignInUrl(realm: string, returnTo: string): string {
  const q = new URLSearchParams({
    'openid.ns': OPENID_NS,
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnTo,
    'openid.realm': realm,
    'openid.identity': IDENTIFIER_SELECT,
    'openid.claimed_id': IDENTIFIER_SELECT,
  });
  return `${STEAM_OPENID}?${q}`;
}

/**
 * Checks Steam's answer on the way back, then asks Steam whether it is genuine. Returns the SteamID, or a reason it
 * was refused. `query` is the callback's query; `returnTo` the address it was sent to, which Steam must have signed.
 */
export async function verifySteamAnswer(query: Record<string, unknown>, returnTo: string, fetchFn: typeof fetch = fetch, now = Date.now()): Promise<{ steamId: string } | { problem: string }> {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) if (k.startsWith('openid.') && typeof v === 'string') p[k] = v;
  if (p['openid.mode'] === 'cancel') return { problem: 'cancelled' };
  if (p['openid.mode'] !== 'id_res' || p['openid.ns'] !== OPENID_NS) return { problem: 'not a Steam sign-in answer' };
  if (p['openid.op_endpoint'] !== STEAM_OPENID) return { problem: 'not from Steam' };
  if (p['openid.return_to'] !== returnTo) return { problem: 'meant for another address' };
  const m = CLAIMED_ID.exec(p['openid.claimed_id'] ?? '');
  if (!m || p['openid.identity'] !== p['openid.claimed_id']) return { problem: 'no Steam account in the answer' };
  const signed = (p['openid.signed'] ?? '').split(',');
  if (!['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce'].every((f) => signed.includes(f))) return { problem: 'the answer is not fully signed' };
  const at = Date.parse((p['openid.response_nonce'] ?? '').slice(0, 20));
  if (!(at > now - NONCE_MAX_AGE_MS && at < now + 5 * 60_000)) return { problem: 'the answer is too old' };
  const body = new URLSearchParams({ ...p, 'openid.mode': 'check_authentication' });
  const res = await fetchFn(STEAM_OPENID, {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'edgemods' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Steam answered ${res.status} when asked to confirm a sign-in`);
  if (!/^is_valid\s*:\s*true\s*$/m.test(text)) return { problem: 'Steam did not confirm the answer' };
  return { steamId: m[1] };
}

/**
 * Asks Steam's Web API for the account's name and whether Cyberpunk 2077 is in its library. `ownsGame` is
 * undefined when Steam lists no games, which is what it does for game details that are not public.
 */
export async function steamOwnership(apiKey: string, steamId: string, fetchFn: typeof fetch = fetch): Promise<Ownership> {
  const get = async (path: string, params: Record<string, string>): Promise<Row> => {
    const url = `https://api.steampowered.com/${path}?${new URLSearchParams({ key: apiKey, ...params, format: 'json' })}`;
    const res = await fetchFn(url, { headers: { 'user-agent': 'edgemods' }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    // Never the address in a message: it holds the key.
    if (!res.ok) throw new Error(`Steam's Web API answered ${res.status} (${path.split('/')[0]})`);
    return (await res.json()) as Row;
  };
  const [summary, owned] = await Promise.all([
    get('ISteamUser/GetPlayerSummaries/v2/', { steamids: steamId }),
    get('IPlayerService/GetOwnedGames/v1/', { steamid: steamId, include_played_free_games: '1', include_appinfo: '0' }),
  ]);
  const player = Array.isArray(summary?.response?.players) ? summary.response.players[0] : undefined;
  const persona = typeof player?.personaname === 'string' ? player.personaname.slice(0, 64) : undefined;
  const games = owned?.response?.games;
  const ownsGame = Array.isArray(games) ? games.some((g: Row) => g?.appid === CYBERPUNK_APP_ID) : undefined;
  return { persona, ownsGame };
}

export class SteamLinks {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = Date.now) {}

  get(userId: string): SteamLink | undefined {
    const r = this.db.prepare('SELECT * FROM steam_links WHERE user_id = ?').get(userId) as Row | undefined;
    return r && {
      steamId: r.steam_id,
      persona: r.persona ?? undefined,
      ownsGame: r.owns_game === null ? undefined : r.owns_game === 1,
      checkedAt: r.checked_at ?? undefined,
      linkedAt: r.linked_at,
    };
  }

  /** The EDGEmods account a Steam account is connected to, if any. */
  ownerOf(steamId: string): string | undefined {
    return (this.db.prepare('SELECT user_id FROM steam_links WHERE steam_id = ?').get(steamId) as Row | undefined)?.user_id;
  }

  link(userId: string, steamId: string): void {
    const at = new Date(this.now()).toISOString();
    this.db.prepare(`INSERT INTO steam_links (user_id, steam_id, linked_at) VALUES (?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET steam_id = excluded.steam_id, persona = NULL, owns_game = NULL, checked_at = NULL, linked_at = excluded.linked_at`).run(userId, steamId, at);
  }

  record(userId: string, o: Ownership): void {
    this.db.prepare('UPDATE steam_links SET persona = ?, owns_game = ?, checked_at = ? WHERE user_id = ?')
      .run(o.persona ?? null, o.ownsGame === undefined ? null : o.ownsGame ? 1 : 0, new Date(this.now()).toISOString(), userId);
  }

  unlink(userId: string): void {
    this.db.prepare('DELETE FROM steam_links WHERE user_id = ?').run(userId);
  }
}
