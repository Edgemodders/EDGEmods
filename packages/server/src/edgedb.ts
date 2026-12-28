// EDGEdb's sign-in (EDGEdb's docs/design.md, "Signing in"; the owner's go for DB2, 2026-12-24). EDGEdb holds no
// accounts: nginx asks this server who a request belongs to before passing it on (`auth_request` to
// GET /api/v1/edgedb/check), and hands EDGEdb the answer in two headers.
//
// Two ways in:
// - a browser signed in on edgemods.ai: its session cookie rides along, as EDGEdb sits under the same address;
// - VS Code: the EDGEdb extension asks VS Code for an EDGEmods session for EDGEdb, the player agrees once, and the
//   EDGEmods extension fetches an EDGEdb pass (POST /api/v1/edgedb/pass) with its own access token. A pass is an
//   opaque key, good for 15 minutes and only for EDGEdb: nothing else on this site takes it, so a leaked pass cannot
//   touch the person's EDGEmods account. Its SHA-256 is kept in site.db, like a session's.
//
// Who may use EDGEdb is EDGEMODS_EDGEDB_ACCESS: `admins` (the default, while the site is private), `signed-in`, or
// `off`.

import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { User } from './site-store.js';

export const EDGEDB_PASSES_MIGRATION = `CREATE TABLE edgedb_passes (
     id TEXT PRIMARY KEY,              -- SHA-256 of the pass; the pass itself is never stored
     user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
     created_at TEXT NOT NULL,
     expires_at TEXT NOT NULL
   );
   CREATE INDEX edgedb_passes_user ON edgedb_passes (user_id, created_at);`;

export const PASS_LIFE_MS = 15 * 60_000;
/** Passes one person may hold at once (one per VS Code window that asked, give or take); older ones are dropped. */
export const PASSES_PER_PERSON = 20;
const PASS_PREFIX = 'edb_';
const PASS_PATTERN = /^edb_[A-Za-z0-9_-]{43}$/;

export type EdgedbAccess = 'off' | 'admins' | 'signed-in';

export function edgedbAccess(value: string | undefined): EdgedbAccess {
  const v = (value ?? '').trim().toLowerCase();
  if (v === '' || v === 'admins') return 'admins';
  if (v === 'off' || v === 'signed-in') return v;
  throw new Error(`EDGEMODS_EDGEDB_ACCESS is "${value}": use admins, signed-in or off.`);
}

/**
 * Whether a person may use EDGEdb under the setting; why not, if not. `listed`: on EDGEdb's own allow list
 * (EDGEMODS_EDGEDB_USERS, the owner's yes of 2026-12-28), which lets someone in while EDGEdb is for admins, without
 * making them an EDGEmods admin: the database admin now, CD Projekt RED later.
 */
export function mayUseEdgedb(access: EdgedbAccess, admin: boolean, listed = false): 'ok' | 'off' | 'admins-only' {
  if (access === 'off') return 'off';
  if (access === 'admins' && !admin && !listed) return 'admins-only';
  return 'ok';
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The pass a request carries in `Authorization: Bearer edb_…`, if any. */
export function passOf(authorization: string | undefined): string | undefined {
  const m = /^Bearer (\S+)$/.exec(authorization ?? '');
  return m && PASS_PATTERN.test(m[1]) ? m[1] : undefined;
}

export function isPass(token: string | undefined): boolean {
  return Boolean(token && PASS_PATTERN.test(token));
}

type Row = Record<string, any>;

export class EdgedbPasses {
  constructor(private readonly db: DatabaseSync, private readonly toUser: (row: Row) => User) {}

  /** A new pass for a person. Expired passes go, and so do the person's oldest beyond PASSES_PER_PERSON. */
  issue(userId: string, now = new Date()): { pass: string; expiresAt: string } {
    const pass = `${PASS_PREFIX}${randomBytes(32).toString('base64url')}`;
    const expiresAt = new Date(now.getTime() + PASS_LIFE_MS).toISOString();
    this.db.prepare('DELETE FROM edgedb_passes WHERE expires_at <= ?').run(now.toISOString());
    this.db.prepare('INSERT INTO edgedb_passes VALUES (?, ?, ?, ?)').run(sha256(pass), userId, now.toISOString(), expiresAt);
    this.db.prepare(`DELETE FROM edgedb_passes WHERE user_id = ? AND id NOT IN
      (SELECT id FROM edgedb_passes WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`).run(userId, userId, PASSES_PER_PERSON);
    return { pass, expiresAt };
  }

  /** The person a pass belongs to, if it is current and they are not blocked (the same rule as a session). */
  userOf(pass: string, now = new Date()): User | undefined {
    if (!PASS_PATTERN.test(pass)) return undefined;
    const r = this.db.prepare(`SELECT u.* FROM edgedb_passes p JOIN users u ON u.id = p.user_id
      WHERE p.id = ? AND p.expires_at > ? AND u.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM blocklist b WHERE b.kind = 'github' AND b.value = CAST(u.github_id AS TEXT))`).get(sha256(pass), now.toISOString()) as Row | undefined;
    return r ? this.toUser(r) : undefined;
  }

  /** Ends every pass a person holds. */
  endAll(userId: string): void {
    this.db.prepare('DELETE FROM edgedb_passes WHERE user_id = ?').run(userId);
  }
}
