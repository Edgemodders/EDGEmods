// EDGEmod Reviews, RV1: the rules, the data and the score (docs/design.md, "Mod reviews"). A review is a score from
// 1 to 100 and some plain text, by someone who downloaded the mod at least 5 hours before. Every save adds a
// revision; revisions are never changed or deleted, so the original and every edit stay public. Writes go to
// site.db; lists are read through the catalog, so a review shows only while its mod does.

import type { DatabaseSync } from 'node:sqlite';
import type { Catalog, Clause, Facets, Filters, Params } from './catalog.js';
import type { User } from './site-store.js';

export const MIN_REVIEWS = 3;
export const WAIT_MS = 5 * 3_600_000;
export const TEXT_MIN = 50;
export const TEXT_MAX = 5000;
export const DAY_LIMIT = 10;
export const EDIT_GAP_MS = 60_000;
export const REVIEWS_PAGE = 20;

/** The site.db migration that adds reviews (SiteStore's MIGRATIONS, step 7). */
export const REVIEWS_MIGRATION = `
  CREATE TABLE reviews (
    id INTEGER PRIMARY KEY,
    mod_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'shown' CHECK (status IN ('shown', 'withdrawn', 'hidden')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,              -- the newest revision's time
    revisions INTEGER NOT NULL,            -- how many; the newest one's fields are copied here for lists
    score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 100),
    version TEXT NOT NULL,
    text TEXT NOT NULL,
    withdrawn_at TEXT,
    hidden_reason TEXT,                    -- RV4: the kind of reason an admin hid it for
    hidden_by TEXT,
    hidden_at TEXT
  );
  CREATE UNIQUE INDEX reviews_one ON reviews (user_id, mod_id);
  CREATE INDEX reviews_mod ON reviews (mod_id, status, updated_at);
  CREATE INDEX reviews_recent ON reviews (status, updated_at);
  CREATE TABLE review_revisions (
    review_id INTEGER NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
    n INTEGER NOT NULL,                    -- 1 is the original
    at TEXT NOT NULL,
    score INTEGER NOT NULL,
    version TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (review_id, n)
  );
  -- A mod's score, kept up to date in the same transaction as every change, for cards and the Highest rated sort.
  CREATE TABLE review_scores (
    mod_id TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    total INTEGER NOT NULL,
    good INTEGER NOT NULL,
    mixed INTEGER NOT NULL,
    bad INTEGER NOT NULL
  );`;

export type Band = 'good' | 'mixed' | 'bad';
/** Metacritic's three colours: 75 and up favourable, 50 to 74 mixed, below 50 unfavourable. */
export const bandOf = (score: number): Band => (score >= 75 ? 'good' : score >= 50 ? 'mixed' : 'bad');
export const BANDS: Record<Band, string> = { good: 'Favourable', mixed: 'Mixed', bad: 'Unfavourable' };
const BAND_SQL: Record<Band, string> = { good: 'r.score >= 75', mixed: 'r.score >= 50 AND r.score < 75', bad: 'r.score < 50' };

/** Recently reviewed's choices: the browse filters (on the reviewed mod), the review's score bands, words. */
export interface RecentQuery {
  q?: string;
  band?: Band[];
  type?: string[];
  tag?: string[];
  needs?: string[];
  nocode?: boolean;
  page?: number;
  size?: number;
}

/** A search box's words, at most 8: letters and digits only, so nothing else reaches LIKE. */
export function searchWords(q: string): string[] {
  return (q.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
}

export interface Revision {
  n: number;
  at: string;
  score: number;
  version: string;
  text: string;
}

export interface Review {
  id: number;
  mod: string;
  modName?: string;
  /** The reviewer's username; never their name, email or how they sign in. */
  by: string;
  status: 'shown' | 'withdrawn' | 'hidden';
  createdAt: string;
  updatedAt: string;
  /** How many times it was edited: revisions after the original. */
  edits: number;
  /** The newest revision. Left out of a hidden review. */
  score?: number;
  band?: Band;
  version?: string;
  text?: string;
  withdrawnAt?: string;
  hiddenAt?: string;
  hiddenReason?: string;
  /** The original and every edit, oldest first, when asked for. Left out of a hidden review. */
  history?: Revision[];
}

export interface Score {
  /** The rounded average, once there are MIN_REVIEWS reviews; null before. */
  score: number | null;
  band: Band | null;
  count: number;
  needed: number;
  bands: Record<Band, number>;
  /** The newest version's own score, from the reviews about it. */
  version?: { version: string; score: number | null; count: number };
}

/** A mod with a score, for the review home's tables. */
export interface RatedMod {
  id: string;
  name: string;
  type: string;
  author: string;
  count: number;
  score: number;
}

/** What a mod is to the rules: its id, its author's GitHub id and its versions, newest first. */
export interface ModRef {
  id: string;
  ownerId?: number;
  versions: string[];
}

export type Standing =
  | { status: 'username' | 'own' | 'download' | 'hidden'; review?: number }
  | { status: 'wait'; readyAt: string }
  | { status: 'can'; version: string }
  | { status: 'edit'; review: number; version: string };

export const PROBLEMS = {
  username: 'Pick a username first: reviews show it.',
  own: 'You made this mod, so you cannot review it.',
  download: 'Download the mod first. You can review it 5 hours after your first download.',
  wait: 'You downloaded it recently. You can review it 5 hours after your first download.',
  hidden: 'An admin hid your review of this mod, so it cannot be changed.',
  score: 'A score is a whole number from 1 to 100.',
  'text-short': `A review needs at least ${TEXT_MIN} characters.`,
  'text-long': `A review can have at most ${TEXT_MAX.toLocaleString('en-GB')} characters.`,
  version: 'Choose a version of this mod.',
  'limit-day': `You wrote ${DAY_LIMIT} reviews in the last day. Try again later.`,
  'limit-edit': 'You saved this review a moment ago. Wait a minute before the next edit.',
  'not-yours': 'That review is someone else\'s.',
} as const;
export type Problem = keyof typeof PROBLEMS;

export interface WriteInput {
  score: unknown;
  version?: unknown;
  text: unknown;
}

type Row = Record<string, any>;

/** Plain text as people typed it: Windows line ends made plain, control characters out, at most one blank line. */
export function cleanText(t: string): string {
  return t.replace(/\r\n?/g, '\n').replace(/[^\P{C}\n]/gu, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Characters as people count them, not UTF-16 units. */
const length = (t: string): number => [...t].length;

/** Brings a mod's row in review_scores up to date with its shown reviews. */
export function recomputeScore(db: DatabaseSync, mod: string): void {
  const r = db.prepare(`SELECT count(*) AS count, coalesce(sum(score), 0) AS total, coalesce(sum(score >= 75), 0) AS good,
      coalesce(sum(score >= 50 AND score < 75), 0) AS mixed, coalesce(sum(score < 50), 0) AS bad
    FROM reviews WHERE mod_id = ? AND status = 'shown'`).get(mod) as Row;
  if (!r.count) db.prepare('DELETE FROM review_scores WHERE mod_id = ?').run(mod);
  else db.prepare(`INSERT INTO review_scores VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (mod_id) DO UPDATE SET count = excluded.count,
      total = excluded.total, good = excluded.good, mixed = excluded.mixed, bad = excluded.bad`).run(mod, r.count, r.total, r.good, r.mixed, r.bad);
}

const average = (total: number, count: number): number => Math.round(total / count);

export class Reviews {
  constructor(private readonly db: DatabaseSync, private readonly catalog: Catalog) {}

  // ---- the rules ----

  /** When this person first downloaded any file of any version of the mod, if they did. */
  firstDownload(userId: string, mod: string): string | undefined {
    return (this.db.prepare('SELECT min(at) AS at FROM downloads WHERE user_id = ? AND mod_id = ?').get(userId, mod) as Row).at ?? undefined;
  }

  /** The newest of the mod's versions this person downloaded, or the mod's newest version. */
  private defaultVersion(userId: string, mod: ModRef): string {
    const got = new Set((this.db.prepare('SELECT DISTINCT version FROM downloads WHERE user_id = ? AND mod_id = ?').all(userId, mod.id) as Row[]).map((r) => r.version));
    return mod.versions.find((v) => got.has(v)) ?? mod.versions[0];
  }

  private reviewOf(userId: string, mod: string): Row | undefined {
    return this.db.prepare('SELECT * FROM reviews WHERE user_id = ? AND mod_id = ?').get(userId, mod) as Row | undefined;
  }

  /** Whether this person may review the mod, edit their review, or why not. */
  standing(user: User, mod: ModRef, now = new Date()): Standing {
    if (!user.username) return { status: 'username' };
    if (mod.ownerId !== undefined && user.githubId === mod.ownerId) return { status: 'own' };
    const mine = this.reviewOf(user.id, mod.id);
    if (mine) return mine.status === 'hidden' ? { status: 'hidden', review: mine.id } : { status: 'edit', review: mine.id, version: mine.version };
    const first = this.firstDownload(user.id, mod.id);
    if (!first) return { status: 'download' };
    const readyAt = Date.parse(first) + WAIT_MS;
    if (now.getTime() < readyAt) return { status: 'wait', readyAt: new Date(readyAt).toISOString() };
    return { status: 'can', version: this.defaultVersion(user.id, mod) };
  }

  /**
   * Writes a review, or a new revision of this person's review. A withdrawn review comes back with the new revision.
   * Returns the review, `changed: false` when the revision would be the same as the newest, or the problem.
   */
  write(user: User, mod: ModRef, input: WriteInput, now = new Date()): { review: Review; changed: boolean } | { problem: Problem; readyAt?: string } {
    const standing = this.standing(user, mod, now);
    if (standing.status === 'wait') return { problem: 'wait', readyAt: standing.readyAt };
    if (standing.status !== 'can' && standing.status !== 'edit') return { problem: standing.status };
    const score = typeof input.score === 'string' && /^\d+$/.test(input.score) ? Number(input.score) : input.score;
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 100) return { problem: 'score' };
    const version = input.version === undefined || input.version === '' ? standing.version : input.version;
    if (typeof version !== 'string' || !mod.versions.includes(version)) return { problem: 'version' };
    const text = cleanText(typeof input.text === 'string' ? input.text : '');
    if (length(text) < TEXT_MIN) return { problem: 'text-short' };
    if (length(text) > TEXT_MAX) return { problem: 'text-long' };
    const at = now.toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      let id: number;
      let changed = true;
      if (standing.status === 'edit') {
        const r = this.db.prepare('SELECT * FROM reviews WHERE id = ?').get(standing.review) as Row;
        id = r.id;
        if (r.status === 'shown' && r.score === score && r.version === version && r.text === text) changed = false;
        else if (now.getTime() - Date.parse(r.updated_at) < EDIT_GAP_MS) {
          this.db.exec('ROLLBACK');
          return { problem: 'limit-edit' };
        } else {
          const n = r.revisions + 1;
          this.db.prepare('INSERT INTO review_revisions VALUES (?, ?, ?, ?, ?, ?)').run(id, n, at, score, version, text);
          this.db.prepare(`UPDATE reviews SET status = 'shown', withdrawn_at = NULL, updated_at = ?, revisions = ?, score = ?, version = ?, text = ? WHERE id = ?`)
            .run(at, n, score, version, text, id);
        }
      } else {
        const today = (this.db.prepare('SELECT count(*) AS n FROM reviews WHERE user_id = ? AND created_at > ?')
          .get(user.id, new Date(now.getTime() - 86_400_000).toISOString()) as Row).n;
        if (today >= DAY_LIMIT) {
          this.db.exec('ROLLBACK');
          return { problem: 'limit-day' };
        }
        id = Number(this.db.prepare(`INSERT INTO reviews (mod_id, user_id, created_at, updated_at, revisions, score, version, text) VALUES (?, ?, ?, ?, 1, ?, ?, ?)`)
          .run(mod.id, user.id, at, at, score, version, text).lastInsertRowid);
        this.db.prepare('INSERT INTO review_revisions VALUES (?, 1, ?, ?, ?, ?)').run(id, at, score, version, text);
      }
      if (changed) recomputeScore(this.db, mod.id);
      this.db.exec('COMMIT');
      return { review: this.own(id)!, changed };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /** Withdraws this person's review: it leaves the score and the lists; its history stays at its address. */
  withdraw(user: User, id: number, now = new Date()): { review: Review } | { problem: Problem | 'not-found' } {
    const r = this.db.prepare('SELECT * FROM reviews WHERE id = ?').get(id) as Row | undefined;
    if (!r) return { problem: 'not-found' };
    if (r.user_id !== user.id) return { problem: 'not-yours' };
    if (r.status === 'hidden') return { problem: 'hidden' };
    if (r.status === 'shown') {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        this.db.prepare(`UPDATE reviews SET status = 'withdrawn', withdrawn_at = ? WHERE id = ?`).run(now.toISOString(), id);
        recomputeScore(this.db, r.mod_id);
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    }
    return { review: this.own(id)! };
  }

  // ---- reading ----

  /** A mod's score, and the newest version's own. */
  score(mod: string, newest?: string): Score {
    const r = this.db.prepare('SELECT * FROM review_scores WHERE mod_id = ?').get(mod) as Row | undefined;
    const count = r?.count ?? 0;
    const score = count >= MIN_REVIEWS ? average(r!.total, count) : null;
    const out: Score = { score, band: score === null ? null : bandOf(score), count, needed: MIN_REVIEWS, bands: { good: r?.good ?? 0, mixed: r?.mixed ?? 0, bad: r?.bad ?? 0 } };
    if (newest) {
      const v = this.db.prepare(`SELECT count(*) AS count, coalesce(sum(score), 0) AS total FROM reviews WHERE mod_id = ? AND status = 'shown' AND version = ?`).get(mod, newest) as Row;
      out.version = { version: newest, score: v.count >= MIN_REVIEWS ? average(v.total, v.count) : null, count: v.count };
    }
    return out;
  }

  private history(id: number): Revision[] {
    return (this.db.prepare('SELECT n, at, score, version, text FROM review_revisions WHERE review_id = ? ORDER BY n').all(id) as Row[])
      .map((r) => ({ n: r.n, at: r.at, score: r.score, version: r.version, text: r.text }));
  }

  private toReview(r: Row, withHistory: boolean): Review {
    const hidden = r.status === 'hidden';
    return {
      id: r.id, mod: r.mod_id, ...(r.mod_name ? { modName: r.mod_name } : {}), by: r.username ?? 'someone', status: r.status,
      createdAt: r.created_at, updatedAt: r.updated_at, edits: r.revisions - 1,
      ...(hidden ? { hiddenAt: r.hidden_at ?? undefined, hiddenReason: r.hidden_reason ?? undefined } : { score: r.score, band: bandOf(r.score), version: r.version, text: r.text }),
      ...(r.withdrawn_at ? { withdrawnAt: r.withdrawn_at } : {}),
      ...(withHistory && !hidden ? { history: this.history(r.id) } : {}),
    };
  }

  /** A review straight from site.db, whatever its mod: for the person who wrote it, right after a change. */
  private own(id: number): Review | undefined {
    const r = this.db.prepare('SELECT r.*, u.username FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.id = ?').get(id) as Row | undefined;
    return r && this.toReview(r, true);
  }

  /** Reads reviews of mods that show (adult ones only for people who opted in), newest revision first unless `order`. */
  private list(where: string, params: (string | number)[], adult: boolean, { order = 'r.updated_at DESC, r.id DESC', page = 1, size = REVIEWS_PAGE, history = false } = {}) {
    const from = `FROM site.reviews r JOIN shown s ON s.id = r.mod_id JOIN site.users u ON u.id = r.user_id WHERE ${where} AND (? OR s.adult_now = 0)`;
    const total = (this.catalog.readShown(`SELECT count(*) AS n ${from}`, ...params, adult ? 1 : 0)[0] as Row).n as number;
    const rows = this.catalog.readShown(`SELECT r.*, s.name AS mod_name, u.username ${from} ORDER BY ${order} LIMIT ? OFFSET ?`,
      ...params, adult ? 1 : 0, size, (page - 1) * size);
    return { total, page, pages: Math.max(1, Math.ceil(total / size)), reviews: rows.map((r) => this.toReview(r, history)) };
  }

  /** A mod's shown reviews. Sorts: newest (by the newest revision), oldest, highest, lowest. */
  forMod(mod: string, { sort = 'newest', version, page = 1 }: { sort?: string; version?: string; page?: number } = {}, adult = false) {
    const orders: Record<string, string> = { newest: 'r.updated_at DESC, r.id DESC', oldest: 'r.created_at, r.id', highest: 'r.score DESC, r.updated_at DESC', lowest: 'r.score, r.updated_at DESC' };
    // Own keys only: "constructor" and the like must not reach the SQL.
    const order = Object.hasOwn(orders, sort) ? orders[sort] : orders.newest;
    return version
      ? this.list(`r.mod_id = ? AND r.status = 'shown' AND r.version = ?`, [mod, version], adult, { order, page, history: true })
      : this.list(`r.mod_id = ? AND r.status = 'shown'`, [mod], adult, { order, page, history: true });
  }

  /**
   * Recently reviewed: every shown review, newest revision first, so an edit comes back to the top. The browse page's
   * filters pick by the reviewed mod; `band` by the review's own score (any of them); `q` searches the mod's name and
   * the review's text, every word needed. With the filters column's counts, in reviews.
   */
  recent(query: RecentQuery = {}, adult = false): { total: number; page: number; pages: number; reviews: Review[]; facets: Facets; bands: Record<Band, number> } {
    const { q = '', band = [], page = 1, size = REVIEWS_PAGE } = query;
    const filters: Filters = { type: query.type ?? [], tag: query.tag ?? [], needs: query.needs ?? [], nocode: query.nocode ?? false, adult };
    const own = (withBand: boolean): Clause => {
      const parts = ["r.status = 'shown'"];
      const params: Params = {};
      searchWords(q).forEach((w, i) => {
        parts.push(`(s.name LIKE :w${i} ESCAPE '\\' OR r.text LIKE :w${i} ESCAPE '\\')`);
        params[`w${i}`] = `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      });
      if (withBand && band.length) parts.push(`(${band.map((b) => `(${BAND_SQL[b]})`).join(' OR ')})`);
      return { parts, params };
    };
    const from = 'site.reviews r JOIN shown s ON s.id = r.mod_id';
    const all = this.catalog.filterClause(filters, undefined, own(true));
    const where = `WHERE ${all.parts.join(' AND ')}`;
    const total = this.catalog.readNamed(`SELECT count(*) AS n FROM ${from} ${where}`, all.params)[0].n as number;
    const pages = Math.max(1, Math.ceil(total / size));
    const at = Math.min(Math.max(1, page), pages);
    const rows = this.catalog.readNamed(`SELECT r.*, s.name AS mod_name, u.username FROM ${from} JOIN site.users u ON u.id = r.user_id ${where}
      ORDER BY r.updated_at DESC, r.id DESC LIMIT ${size} OFFSET ${(at - 1) * size}`, all.params);
    const noBand = this.catalog.filterClause(filters, undefined, own(false));
    const counted = this.catalog.readNamed(`SELECT CASE WHEN r.score >= 75 THEN 'good' WHEN r.score >= 50 THEN 'mixed' ELSE 'bad' END AS band, count(*) AS n
      FROM ${from} WHERE ${noBand.parts.join(' AND ')} GROUP BY band`, noBand.params);
    const bands = { good: 0, mixed: 0, bad: 0 };
    for (const r of counted) bands[r.band as Band] = r.n;
    return {
      total, page: at, pages, reviews: rows.map((r) => this.toReview(r, false)),
      facets: this.catalog.facets(filters, { from, unit: 'r.id', base: own(true) }, false),
      bands,
    };
  }

  /** One review with its history, at its own address: shown, withdrawn or hidden. */
  one(id: number, adult = false): Review | undefined {
    return this.list('r.id = ?', [id], adult, { history: true }).reviews[0];
  }

  /** A reviewer's page: their shown reviews, how many, and the average score they give. */
  byUser(userId: string, { page = 1 } = {}, adult = false) {
    const listed = this.list(`r.user_id = ? AND r.status = 'shown'`, [userId], adult, { page, history: true });
    const all = this.catalog.readShown(`SELECT count(*) AS n, coalesce(sum(r.score), 0) AS total FROM site.reviews r JOIN shown s ON s.id = r.mod_id
      WHERE r.user_id = ? AND r.status = 'shown' AND (? OR s.adult_now = 0)`, userId, adult ? 1 : 0)[0] as Row;
    return { ...listed, average: all.n ? average(all.total, all.n) : null };
  }

  /** This person's review of a mod, whatever its status, with its history: for their own box on the mod's reviews. */
  yours(userId: string, mod: string): Review | undefined {
    const r = this.reviewOf(userId, mod);
    return r ? this.own(r.id) : undefined;
  }

  /** The review home's counts: shown reviews, the people who wrote them, and the mods with a score. */
  stats(adult = false): { reviews: number; reviewers: number; rated: number } {
    const a = adult ? 1 : 0;
    const r = this.catalog.readShown(`SELECT count(*) AS reviews, count(DISTINCT r.user_id) AS reviewers FROM site.reviews r JOIN shown s ON s.id = r.mod_id
      WHERE r.status = 'shown' AND (? OR s.adult_now = 0)`, a)[0] as Row;
    const rated = (this.catalog.readShown(`SELECT count(*) AS n FROM site.review_scores rs JOIN shown s ON s.id = rs.mod_id
      WHERE rs.count >= ? AND (? OR s.adult_now = 0)`, MIN_REVIEWS, a)[0] as Row).n as number;
    return { reviews: r.reviews, reviewers: r.reviewers, rated };
  }

  /** Mods with a score, highest first; between equal averages, the one with more reviews. */
  topRated(adult = false, limit = 100): RatedMod[] {
    return (this.catalog.readShown(`SELECT s.id, s.name, s.type, s.author_name AS author, rs.count, rs.total FROM site.review_scores rs JOIN shown s ON s.id = rs.mod_id
      WHERE rs.count >= ? AND (? OR s.adult_now = 0) ORDER BY CAST(rs.total AS REAL) / rs.count DESC, rs.count DESC, s.name LIMIT ?`, MIN_REVIEWS, adult ? 1 : 0, limit) as Row[])
      .map((r) => ({ id: r.id, name: r.name, type: r.type, author: r.author, count: r.count, score: average(r.total, r.count) }));
  }

  /**
   * The Account page's My reviews: every review of this person's (withdrawn and hidden too), the downloaded mods they
   * can review now, and the ones still waiting with the time they can.
   */
  mine(user: User, now = new Date()) {
    const reviews = this.list('r.user_id = ?', [user.id], user.adult, { size: 500, history: true }).reviews;
    const rows = this.catalog.readShown(`SELECT d.mod_id, s.name, min(d.at) AS first, s.owner_id FROM site.downloads d JOIN shown s ON s.id = d.mod_id
      WHERE d.user_id = ? AND (? OR s.adult_now = 0) AND NOT EXISTS (SELECT 1 FROM site.reviews r WHERE r.user_id = d.user_id AND r.mod_id = d.mod_id)
      GROUP BY d.mod_id ORDER BY first DESC`, user.id, user.adult ? 1 : 0) as Row[];
    const mods = rows.filter((r) => user.githubId === undefined || r.owner_id !== user.githubId)
      .map((r) => ({ mod: r.mod_id as string, name: r.name as string, readyAt: new Date(Date.parse(r.first) + WAIT_MS).toISOString() }));
    return {
      reviews,
      ready: mods.filter((m) => Date.parse(m.readyAt) <= now.getTime()).map(({ mod, name }) => ({ mod, name })),
      waiting: mods.filter((m) => Date.parse(m.readyAt) > now.getTime()).sort((a, b) => a.readyAt.localeCompare(b.readyAt)),
    };
  }
}
