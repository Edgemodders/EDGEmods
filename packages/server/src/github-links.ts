// An EDGEmods account's connected GitHub account, for publishing on the website (docs/design.md, "Publishing on the
// website"): who they are on GitHub, and the App's token for them, encrypted (AES-256-GCM, with a key made from the
// session secret), so a copy of site.db holds no usable token.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { GitHubApp, UserToken } from './github-app.js';

export const GITHUB_LINKS_MIGRATION = `CREATE TABLE github_links (
     user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
     github_id INTEGER NOT NULL UNIQUE,   -- one GitHub account is connected to one EDGEmods account
     login TEXT NOT NULL,
     token TEXT NOT NULL,                 -- the App's token for the person, encrypted
     token_expires_at TEXT,
     refresh TEXT,                        -- its refresh token, encrypted
     refresh_expires_at TEXT,
     linked_at TEXT NOT NULL
   );`;

export interface GitHubLink {
  userId: string;
  githubId: number;
  login: string;
  linkedAt: string;
}

type Row = Record<string, any>;

export class GitHubLinks {
  private readonly key: Buffer;

  constructor(private readonly db: DatabaseSync, secret: string, private readonly now: () => number = Date.now) {
    this.key = createHash('sha256').update(`edgemods-github-token:${secret}`).digest();
  }

  get(userId: string): GitHubLink | undefined {
    const r = this.db.prepare('SELECT user_id, github_id, login, linked_at FROM github_links WHERE user_id = ?').get(userId) as Row | undefined;
    return r && { userId: r.user_id, githubId: r.github_id, login: r.login, linkedAt: r.linked_at };
  }

  /** The EDGEmods account a GitHub account is connected to, if any. */
  ownerOf(githubId: number): string | undefined {
    return (this.db.prepare('SELECT user_id FROM github_links WHERE github_id = ?').get(githubId) as Row | undefined)?.user_id;
  }

  save(userId: string, user: { id: number; login: string }, token: UserToken): void {
    this.db.prepare(`INSERT INTO github_links (user_id, github_id, login, token, token_expires_at, refresh, refresh_expires_at, linked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET github_id = excluded.github_id, login = excluded.login, token = excluded.token,
        token_expires_at = excluded.token_expires_at, refresh = excluded.refresh, refresh_expires_at = excluded.refresh_expires_at`)
      .run(userId, user.id, user.login, this.seal(token.accessToken), token.expiresAt ?? null, token.refreshToken ? this.seal(token.refreshToken) : null,
        token.refreshExpiresAt ?? null, new Date(this.now()).toISOString());
  }

  remove(userId: string): void {
    this.db.prepare('DELETE FROM github_links WHERE user_id = ?').run(userId);
  }

  /**
   * The person's token, refreshed with GitHub when it is about to end. Undefined when there is none, or it ended and
   * cannot be refreshed: the person connects GitHub again.
   */
  async token(userId: string, app: GitHubApp): Promise<string | undefined> {
    const r = this.db.prepare('SELECT * FROM github_links WHERE user_id = ?').get(userId) as Row | undefined;
    if (!r) return undefined;
    const soon = this.now() + 60_000;
    if (!r.token_expires_at || Date.parse(r.token_expires_at) > soon) return this.open(r.token);
    if (!r.refresh || (r.refresh_expires_at && Date.parse(r.refresh_expires_at) <= soon)) return undefined;
    try {
      const fresh = await app.refresh(this.open(r.refresh));
      this.save(userId, { id: r.github_id, login: r.login }, fresh);
      return fresh.accessToken;
    } catch {
      return undefined;
    }
  }

  private seal(text: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
  }

  private open(sealed: string): string {
    const [iv, tag, data] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }
}
