// What the website shows: index.db (from the indexer) read together with site.db (check results, moderation),
// attached to the same connection. One rule decides what anyone sees, in shownSql(): a release shows once it has
// passed EDGEmods' release checks; a mod shows with its newest such release that is not a pre-release (or its
// newest pre-release if it has nothing else), unless an admin hid or blocked it. A mod with no passing release yet
// shows its unchecked releases as "New: checking files", with nothing to download (docs/design.md, "Publishing on
// the website").

import { existsSync, renameSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Requirement } from '@edgemodders/edgemods-format';
import { INDEX_SCHEMA_VERSION } from '@edgemodders/edgemods-indexer';
// reviews.ts imports only Catalog's type, so this is no import cycle when the code runs.
import { bandOf, MIN_REVIEWS, type Band } from './reviews.js';

export const SORTS = ['relevance', 'updated', 'new', 'downloads', 'likes', 'rated', 'name'] as const;
export type Sort = (typeof SORTS)[number];
export const PAGE_SIZE = 24;
/** The Score filter: a mod's score band, or no score yet (fewer than MIN_REVIEWS reviews). */
export const SCORE_FILTERS = ['good', 'mixed', 'bad', 'none'] as const;
export type ScoreFilter = (typeof SCORE_FILTERS)[number];

export interface ReleaseFile {
  name: string;
  role: 'required' | 'optional' | 'choose-one';
  group?: string;
  title?: string;
  note?: string;
  size: number;
  assetId: number;
  url?: string;
  requirements?: Requirement[];
}

export interface DownloadCheck {
  name: string;
  size: number;
  sha256: string;
  contents: {
    files: number; size: number; kinds: Record<string, number>; runsCode: string[];
    /** From the release check (packages/checks, RednodeContents). */
    rednode?: { only: boolean; packages: RednodePackage[] };
    /** Whether Browser Deck can install it (packages/checks, BrowserContents). Missing from checks before 2026-12-09. */
    browser?: BrowserVerdict;
  };
  scan?: { scanner: string; clean: boolean; findings: string[] };
}

/** Browser Deck can put the download in the game folder, or why it needs EDGEdeck; plugins are .dll files it leaves out. */
export interface BrowserVerdict {
  deploys: boolean;
  needs?: string;
  plugins: number;
}

/** A REDnode package in a download, as the release check reads it from its rednode-app.json. */
export interface RednodePackage {
  id: string;
  name: string;
  version: string;
  folder: string;
  window: boolean;
  hud: boolean;
  node: boolean;
  service: boolean;
  permissions: string[];
  rednode?: string;
}

export interface ReleaseView {
  version: string;
  tag: string;
  prerelease: boolean;
  publishedAt?: string;
  gameVersion?: string;
  notesHtml: string;
  files: ReleaseFile[];
  requirements: Requirement[];
  size: number;
  check?: { ok: boolean; checkedAt: string; downloads: DownloadCheck[] };
  /** Not checked yet: shown on a new mod's page, with nothing to download until it passes. */
  checking: boolean;
}

export interface Card {
  id: string;
  name: string;
  summary: string;
  author: string;
  type: string;
  tags: string[];
  version: string;
  size: number;
  firstPublished?: string;
  lastUpdated?: string;
  adult: boolean;
  runsCode: boolean;
  /** The shown release has a file that is REDnode packages only, so REDnode's in-game browser can install it. */
  inGame: boolean;
  /**
   * Browser Deck can install a file of the shown release (true), none of them (false: it needs EDGEdeck), or the
   * release check that recorded it is older than the question (null).
   */
  browser: boolean | null;
  /** A new mod whose release is still being checked: it shows, and nothing downloads yet. */
  checking: boolean;
  card: string;
  likes: number;
  downloads: number;
  /** EDGEmod Reviews: the rounded average once there are MIN_REVIEWS reviews, null before. */
  score: number | null;
  band: Band | null;
  /** How many shown reviews. */
  reviews: number;
}

/** A mod in a person's download history: the version they got last, and what shows now. */
export interface DownloadedMod {
  id: string;
  /** Missing when the mod is no longer in the index at all. */
  name?: string;
  version: string;
  downloadedAt: string;
  /** The version players see now; missing when the mod no longer shows. */
  shownVersion?: string;
}

/** A mod in the Admin page's list: every mod in the index, showing or not, and why not. */
export interface AdminMod {
  id: string;
  name: string;
  ownerLogin: string;
  ownerId: number;
  repo: string;
  repoId: number;
  latest?: string;
  shownVersion?: string;
  /** The modder's adult flag, and an admin's override if there is one. */
  adult: boolean;
  adultOverride?: boolean;
  moderation?: 'hidden' | 'blocked';
  moderationReason?: string;
  /** Hidden because its GitHub account or repository is on the blocklist. */
  blockedBy?: 'github' | 'repo';
  openReports: number;
  downloads: number;
  runsCode: boolean;
}

/** A release that merged by itself and no admin has looked over yet. */
export interface SpotReview {
  id: string;
  name: string;
  version: string;
  ownerLogin: string;
  publishedAt?: string;
  firstPublished?: string;
  runsCode: boolean;
  adult: boolean;
}

/** A mod in its owner's list, whether or not it shows yet. */
export interface OwnedMod {
  id: string;
  name: string;
  latest?: string;
  /** The version players see; missing while no release has passed its checks. */
  shownVersion?: string;
  moderation?: 'hidden' | 'blocked';
  likes: number;
  lastUpdated?: string;
  /** New, its files still being checked. */
  checking?: boolean;
  /** Why it does not show, in plain words: its check failed, or it could not be read. */
  why?: string;
}

export interface ModView extends Card {
  ownerLogin: string;
  repo: string;
  license: string;
  pageHtml: string;
  gallery: { path: string; caption?: string }[];
  links: Record<string, string>;
  credits: { name: string; for?: string }[];
  /** Every release that shows, newest first; the first that is not a pre-release is `shown`. */
  releases: ReleaseView[];
  shown: ReleaseView;
}

/** The browse page's filters, on the mod. Recently reviewed uses them too, on the reviewed mod. */
export interface Filters {
  type: string[];
  tag: string[];
  needs: string[];
  nocode: boolean;
  /** Score bands, any of them (RV3). */
  score?: ScoreFilter[];
  /** Only mods REDnode's in-game browser can install (Card.inGame). */
  ingame?: boolean;
  /** Adult mods are left out unless the person opted in (never for visitors). */
  adult: boolean;
}

export interface Query extends Filters {
  q: string;
  sort: Sort;
  page: number;
}

/** Facets the filters column counts; each count leaves out its own filter, so a ticked box keeps its siblings. */
export type FacetKey = 'type' | 'tag' | 'needs' | 'nocode' | 'score';

/** Conditions on the view `shown s` (and whatever the list joins to it), with named parameters. */
export interface Clause {
  parts: string[];
  params: Params;
}

/** What a filtered list counts: mods (`shown s`, by s.id) or reviews joined to their mod (by r.id). */
export interface Scope {
  from: string;
  unit: string;
  base: Clause;
}

export interface Facet {
  value: string;
  label: string;
  count: number;
}

export interface SearchResult {
  total: number;
  page: number;
  pages: number;
  cards: Card[];
  facets: Facets;
}

export interface Facets {
  type: Facet[];
  tag: Facet[];
  needs: Facet[];
  nocode: number;
  score: Facet[];
}

type Row = Record<string, any>;
export type Params = Record<string, string | number>;

/** The SQL for each Score filter, on the shown view's review_score. */
const SCORE_SQL: Record<ScoreFilter, string> = {
  good: 's.review_score >= 75',
  mixed: 's.review_score >= 50 AND s.review_score < 75',
  bad: 's.review_score < 50',
  none: 's.review_score IS NULL',
};

export class Catalog {
  private db: DatabaseSync;
  private builtAt = '';

  constructor(readonly indexPath: string, readonly sitePath: string, readonly options: { showUnchecked: boolean }) {
    this.db = this.open(indexPath);
  }

  /** Opens an index, checks it, and attaches site.db. Throws if the index cannot be used. */
  private open(path: string): DatabaseSync {
    if (!existsSync(path)) throw new Error(`There is no index at ${path}. Build one with edgemods-index.`);
    const db = new DatabaseSync(path);
    try {
      db.exec('PRAGMA query_only = ON');
      const meta = Object.fromEntries((db.prepare('SELECT key, value FROM meta').all() as Row[]).map((r) => [r.key, r.value]));
      if (meta.schemaVersion !== String(INDEX_SCHEMA_VERSION)) {
        throw new Error(`The index at ${path} has format ${meta.schemaVersion}; this website reads format ${INDEX_SCHEMA_VERSION}.`);
      }
      db.prepare('ATTACH DATABASE ? AS site').run(this.sitePath);
      this.builtAt = meta.builtAt ?? '';
      return db;
    } catch (err) {
      db.close();
      throw err;
    }
  }

  /** Swaps in a new index file, keeping the old one if the new one cannot be opened. */
  reload(path = this.indexPath): void {
    const next = this.open(path);
    const old = this.db;
    this.db = next;
    old.close();
  }

  /**
   * Checks a new index file and moves it over the current one (the index handover, POST /api/v1/admin/index). The
   * file must open, be this website's format, and keep at least half the mods that show now (a broken rebuild that
   * lost most of the registry is refused). On any failure the current index stays and the file is left for the
   * caller to delete. Both databases are closed before the move, as Windows cannot replace an open file; no request
   * runs in between, because this is synchronous.
   */
  replace(file: string): { mods: number; builtAt: string; before: number } {
    const before = this.info().mods;
    const next = this.open(file);
    let mods: number;
    let builtAt: string;
    try {
      mods = (next.prepare(`${this.shownSql()} SELECT count(*) AS n FROM shown`).get() as Row).n as number;
      builtAt = (next.prepare("SELECT value FROM meta WHERE key = 'builtAt'").get() as Row | undefined)?.value as string ?? '';
    } finally {
      next.close();
      this.builtAt = (this.db.prepare("SELECT value FROM meta WHERE key = 'builtAt'").get() as Row | undefined)?.value as string ?? '';
    }
    if (before >= 4 && mods * 2 < before) throw new Error(`The new index shows ${mods} mods; this one shows ${before}. Refused: more than half would drop off.`);
    this.db.close();
    try {
      renameSync(file, this.indexPath);
    } finally {
      this.db = this.open(this.indexPath);
    }
    return { mods, builtAt, before };
  }

  close(): void {
    this.db.close();
  }

  /**
   * Releases in the index with no release check recorded, newest first: the index rebuild starts the release check
   * for each (docs/registry.md, "The release check"). Mods the admins blocked are left out.
   */
  unchecked(limit = 20): { mod: string; version: string }[] {
    return this.db.prepare(`SELECT r.mod_id AS mod, r.version FROM releases r
      LEFT JOIN site.release_checks c ON c.mod_id = r.mod_id AND c.version = r.version
      LEFT JOIN site.moderation m ON m.mod_id = r.mod_id
      WHERE c.mod_id IS NULL AND coalesce(m.status, 'visible') <> 'blocked'
      ORDER BY r.rank, r.published_at DESC, r.mod_id, r.version LIMIT ?`).all(limit) as { mod: string; version: string }[];
  }

  /** Counts of what shows; adult mods only when the viewer opted in (health checks count everything). */
  info(adult = true): { builtAt: string; mods: number; modders: number } {
    const row = this.db.prepare(`${this.shownSql()} SELECT count(*) AS mods, count(DISTINCT owner_id) AS modders FROM shown ${adult ? '' : 'WHERE adult_now = 0'}`).get() as Row;
    return { builtAt: this.builtAt, mods: row.mods, modders: row.modders };
  }

  /**
   * The release rule. Every query that shows mods starts from these two views. A mod drops off when an admin hid or
   * blocked it, or blocked its GitHub account or repository (R3e). `adult_now` is the adult flag with an admin's
   * override applied; every query uses it, never `adult`.
   */
  private shownSql(): string {
    // Each release's check: 1 passed, 0 failed, NULL not checked yet. A mod with no passing release shows its releases
    // still being checked, as "New: checking files", with nothing to download (docs/design.md, "Publishing on the
    // website"); once one passes, only passing releases show.
    const state = this.options.showUnchecked
      ? '1'
      : '(SELECT c.ok FROM site.release_checks c WHERE c.mod_id = r.mod_id AND c.version = r.version)';
    return `WITH checked AS (
        SELECT r.*, ${state} AS check_state FROM releases r
      ), visible AS (
        SELECT k.*, (k.check_state IS NULL) AS checking, ROW_NUMBER() OVER (PARTITION BY k.mod_id ORDER BY k.prerelease, k.rank) AS pick
        FROM checked k WHERE k.check_state = 1
          OR (k.check_state IS NULL AND NOT EXISTS (SELECT 1 FROM checked p WHERE p.mod_id = k.mod_id AND p.check_state = 1))
      ), shown AS (
        SELECT m.*, v.version, v.size, v.published_at AS shown_at, v.requirements AS reqs, v.checking,
          EXISTS (SELECT 1 FROM site.release_checks c, json_each(c.downloads) d
                  WHERE c.mod_id = m.id AND c.version = v.version AND json_array_length(d.value, '$.contents.runsCode') > 0) AS runs_code,
          EXISTS (SELECT 1 FROM site.release_checks c, json_each(c.downloads) d
                  WHERE c.mod_id = m.id AND c.version = v.version AND json_extract(d.value, '$.contents.rednode.only') = 1) AS in_game,
          (SELECT max(json_extract(d.value, '$.contents.browser.deploys')) FROM site.release_checks c, json_each(c.downloads) d
                  WHERE c.mod_id = m.id AND c.version = v.version) AS in_browser,
          (SELECT count(*) FROM site.likes l WHERE l.mod_id = m.id) AS likes,
          (SELECT count(*) FROM site.downloads d WHERE d.mod_id = m.id) AS downloads,
          coalesce((SELECT o.adult FROM site.mod_overrides o WHERE o.mod_id = m.id), m.adult) AS adult_now,
          coalesce(rs.count, 0) AS review_count, coalesce(rs.total, 0) AS review_total,
          CASE WHEN rs.count >= ${MIN_REVIEWS} THEN CAST(round(CAST(rs.total AS REAL) / rs.count) AS INTEGER) END AS review_score
        FROM mods m JOIN visible v ON v.mod_id = m.id AND v.pick = 1
        LEFT JOIN site.review_scores rs ON rs.mod_id = m.id
        WHERE NOT EXISTS (SELECT 1 FROM site.moderation x WHERE x.mod_id = m.id AND x.status <> 'visible')
          AND NOT EXISTS (SELECT 1 FROM site.blocklist b WHERE (b.kind = 'github' AND b.value = CAST(m.owner_id AS TEXT))
                                                         OR (b.kind = 'repo' AND b.value = CAST(m.repo_id AS TEXT)))
      )`;
  }

  /**
   * The browse filters as SQL on `shown s`, added to `base` (a list's own conditions). `skip` leaves one filter out,
   * for that facet's counts. Browse lists mods with it; Recently reviewed lists reviews of the mods it lets through.
   */
  filterClause(f: Filters, skip?: FacetKey, base: Clause = { parts: [], params: {} }): Clause {
    const parts = [...base.parts];
    const params: Params = { ...base.params };
    if (!f.adult) parts.push('s.adult_now = 0');
    if (skip !== 'type' && f.type.length) {
      parts.push(`s.type IN (${f.type.map((_, i) => `:type${i}`).join(', ')})`);
      f.type.forEach((t, i) => (params[`type${i}`] = t));
    }
    if (skip !== 'tag') {
      f.tag.forEach((t, i) => {
        parts.push(`EXISTS (SELECT 1 FROM json_each(s.tags) t WHERE t.value = :tag${i})`);
        params[`tag${i}`] = t;
      });
    }
    if (skip !== 'needs') {
      f.needs.forEach((n, i) => {
        parts.push(`EXISTS (SELECT 1 FROM json_each(s.reqs) q WHERE coalesce(q.value ->> 'mod', q.value ->> 'name') = :need${i})`);
        params[`need${i}`] = n;
      });
    }
    if (skip !== 'nocode' && f.nocode) parts.push('s.runs_code = 0');
    if (skip !== 'score' && f.score?.length) parts.push(`(${f.score.map((b) => `(${SCORE_SQL[b]})`).join(' OR ')})`);
    if (f.ingame) parts.push('s.in_game = 1');
    return { parts, params };
  }

  /** Runs SQL after the views `visible` and `shown`, with named parameters. */
  readNamed(sql: string, params: Params): Row[] {
    return this.db.prepare(`${this.shownSql()} ${sql}`).all(params) as Row[];
  }

  /**
   * The filters column's counts for a list: mods on Browse, reviews on Recently reviewed. Each facet's counts leave
   * out its own filter. Selected values with nothing left still show, with 0, so they can be unticked.
   */
  facets(f: Filters, scope: Scope, withScore = true): Facets {
    const count = (sql: string, skip: FacetKey): Row[] => {
      const w = this.filterClause(f, skip, scope.base);
      return this.readNamed(sql.replaceAll('%FROM%', scope.from).replace('%WHERE%', w.parts.length ? `WHERE ${w.parts.join(' AND ')}` : ''), w.params);
    };
    const types = count(`SELECT s.type AS value, count(DISTINCT ${scope.unit}) AS n FROM %FROM% %WHERE% GROUP BY s.type ORDER BY n DESC, value`, 'type');
    const tags = count(`SELECT t.value AS value, count(DISTINCT ${scope.unit}) AS n FROM %FROM%, json_each(s.tags) t %WHERE% GROUP BY t.value ORDER BY n DESC, value LIMIT 60`, 'tag');
    // "need", not "value": json_each has its own value column, which GROUP BY would pick instead.
    const needs = count(`SELECT coalesce(q.value ->> 'mod', q.value ->> 'name') AS need, max(q.value ->> 'mod' IS NOT NULL) AS isMod, count(DISTINCT ${scope.unit}) AS n
      FROM %FROM%, json_each(s.reqs) q %WHERE% GROUP BY need ORDER BY n DESC, need LIMIT 60`, 'needs').map((r): Row => ({ ...r, value: r.need }));
    const noW = this.filterClause(f, 'nocode', { parts: [...scope.base.parts, 's.runs_code = 0'], params: scope.base.params });
    const nocode = (this.readNamed(`SELECT count(DISTINCT ${scope.unit}) AS n FROM ${scope.from} WHERE ${noW.parts.join(' AND ')}`, noW.params)[0]).n as number;
    const scores = withScore
      ? count(`SELECT CASE WHEN s.review_score IS NULL THEN 'none' WHEN s.review_score >= 75 THEN 'good' WHEN s.review_score >= 50 THEN 'mixed' ELSE 'bad' END AS value,
          count(DISTINCT ${scope.unit}) AS n FROM %FROM% %WHERE% GROUP BY value`, 'score')
      : [];

    const names = this.names(needs.filter((n) => n.isMod).map((n) => n.value));
    const withSelected = (list: Facet[], selected: string[], label: (v: string) => string): Facet[] => [
      ...list,
      ...selected.filter((v) => !list.some((x) => x.value === v)).map((v) => ({ value: v, label: label(v), count: 0 })),
    ];
    // The score bands keep their own order, best first.
    const score = withScore
      ? SCORE_FILTERS.map((b) => ({ value: b, label: b, count: (scores.find((r) => r.value === b)?.n as number | undefined) ?? 0 }))
        .filter((x) => x.count > 0 || f.score?.includes(x.value))
      : [];
    return {
      type: withSelected(types.map((r) => ({ value: r.value, label: r.value, count: r.n })), f.type, (v) => v),
      tag: withSelected(tags.map((r) => ({ value: r.value, label: r.value, count: r.n })), f.tag, (v) => v),
      needs: withSelected(needs.map((r) => ({ value: r.value, label: (r.isMod && names.get(r.value)) || r.value, count: r.n })), f.needs, (v) => names.get(v) ?? v),
      nocode,
      score,
    };
  }

  search(query: Query): SearchResult {
    const match = ftsQuery(query.q);
    const base: Clause = match
      ? { parts: ['s.id IN (SELECT id FROM mods_search WHERE mods_search MATCH :match)'], params: { match } }
      : { parts: [], params: {} };
    const all = this.filterClause(query, undefined, base);
    const where = all.parts.length ? `WHERE ${all.parts.join(' AND ')}` : '';
    const order = {
      relevance: match ? '(SELECT bm25(mods_search) FROM mods_search WHERE mods_search MATCH :match AND mods_search.id = s.id), s.shown_at DESC' : 's.shown_at DESC',
      updated: 's.shown_at DESC',
      new: 's.first_published DESC',
      downloads: 's.downloads DESC, s.shown_at DESC',
      likes: 's.likes DESC, s.shown_at DESC',
      // Mods with a score first, by their exact average as on the review home's Top rated; then the rest by reviews.
      rated: `CASE WHEN s.review_score IS NOT NULL THEN CAST(s.review_total AS REAL) / s.review_count END DESC, s.review_count DESC, s.shown_at DESC`,
      name: 's.name COLLATE NOCASE',
    }[query.sort];
    const total = (this.readNamed(`SELECT count(*) AS n FROM shown s ${where}`, all.params)[0]).n as number;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(Math.max(1, query.page), pages);
    const rows = this.readNamed(`SELECT s.* FROM shown s ${where} ORDER BY ${order}, s.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, all.params);
    return { total, page, pages, cards: rows.map(toCard), facets: this.facets(query, { from: 'shown s', unit: 's.id', base }) };
  }

  /** Cards for the home page's rails. */
  rail(sort: 'new' | 'updated' | 'rated', limit: number, adult: boolean): Card[] {
    return this.search({ q: '', type: [], tag: [], needs: [], nocode: false, sort, page: 1, adult }).cards.slice(0, limit);
  }

  /**
   * Trending (the owner, 2027-01-02): the mods with the most downloads in the last `days` days, most first, at most
   * `limit`; a mod nobody downloaded in that time is not listed. A download counts once per person, file and day, as
   * every count on the site does. Only mods that show, under the same rule as everywhere (shownSql).
   */
  trending(limit: number, adult: boolean, days = 7, now = new Date()): (Card & { recent: number })[] {
    const since = new Date(now.getTime() - days * 86_400_000).toISOString();
    const rows = this.db.prepare(`${this.shownSql()} SELECT s.*, t.n AS recent FROM shown s
      JOIN (SELECT mod_id, count(*) AS n FROM site.downloads WHERE at >= ? GROUP BY mod_id) t ON t.mod_id = s.id
      ${adult ? '' : 'WHERE s.adult_now = 0'} ORDER BY t.n DESC, s.downloads DESC, s.name LIMIT ?`).all(since, Math.min(Math.max(limit, 1), 50)) as Row[];
    return rows.map((r) => ({ ...toCard(r), recent: r.recent as number }));
  }

  typeCounts(adult: boolean): Facet[] {
    return this.search({ q: '', type: [], tag: [], needs: [], nocode: false, sort: 'updated', page: 1, adult }).facets.type;
  }

  /** The mods a person likes, most recently liked first. */
  likedBy(userId: string, adult: boolean): Card[] {
    const rows = this.db.prepare(`${this.shownSql()} SELECT s.* FROM shown s JOIN site.likes l ON l.mod_id = s.id AND l.user_id = ?
      ${adult ? '' : 'WHERE s.adult_now = 0'} ORDER BY l.created_at DESC LIMIT 200`).all(userId) as Row[];
    return rows.map(toCard);
  }

  /**
   * The mods a person downloaded, most recent first, with the version they got last and the one that shows now. Their
   * own history, so mods that no longer show stay in it, named if the index still has them.
   */
  downloadedBy(userId: string): DownloadedMod[] {
    const rows = this.db.prepare(`${this.shownSql()}, mine AS (
        SELECT mod_id, version, at, ROW_NUMBER() OVER (PARTITION BY mod_id ORDER BY at DESC) AS n FROM site.downloads WHERE user_id = ?
      )
      SELECT d.mod_id, d.version, d.at, m.name, s.version AS shown_version
      FROM mine d LEFT JOIN mods m ON m.id = d.mod_id LEFT JOIN shown s ON s.id = d.mod_id
      WHERE d.n = 1 ORDER BY d.at DESC LIMIT 200`).all(userId) as Row[];
    return rows.map((r) => ({ id: r.mod_id, name: r.name ?? undefined, version: r.version, downloadedAt: r.at, shownVersion: r.shown_version ?? undefined }));
  }

  /** Every mod in the index for the Admin page, matching a search on id, name or owner, with why any is not showing. */
  adminMods(q = '', limit = 200): AdminMod[] {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = this.db.prepare(`${this.shownSql()} SELECT m.id, m.name, m.owner_login, m.owner_id, m.repo, m.repo_id, m.latest, m.adult,
        s.version AS shown_version, coalesce(s.runs_code, 0) AS runs_code, x.status AS moderation, x.reason AS moderation_reason, o.adult AS adult_override,
        CASE WHEN EXISTS (SELECT 1 FROM site.blocklist b WHERE b.kind = 'github' AND b.value = CAST(m.owner_id AS TEXT)) THEN 'github'
             WHEN EXISTS (SELECT 1 FROM site.blocklist b WHERE b.kind = 'repo' AND b.value = CAST(m.repo_id AS TEXT)) THEN 'repo' END AS blocked_by,
        (SELECT count(*) FROM site.reports r WHERE r.mod_id = m.id AND r.status = 'open') AS open_reports,
        (SELECT count(*) FROM site.downloads d WHERE d.mod_id = m.id) AS downloads
      FROM mods m LEFT JOIN shown s ON s.id = m.id LEFT JOIN site.moderation x ON x.mod_id = m.id AND x.status <> 'visible'
        LEFT JOIN site.mod_overrides o ON o.mod_id = m.id
      WHERE ? = '' OR m.id LIKE ? ESCAPE '\\' OR m.name LIKE ? ESCAPE '\\' OR m.owner_login LIKE ? ESCAPE '\\'
      ORDER BY open_reports DESC, m.name COLLATE NOCASE LIMIT ?`).all(q, like, like, like, limit) as Row[];
    return rows.map((r) => ({
      id: r.id, name: r.name, ownerLogin: r.owner_login, ownerId: r.owner_id, repo: r.repo, repoId: r.repo_id, latest: r.latest ?? undefined,
      shownVersion: r.shown_version ?? undefined, adult: Boolean(r.adult), adultOverride: r.adult_override === null || r.adult_override === undefined ? undefined : Boolean(r.adult_override),
      moderation: r.moderation ?? undefined, moderationReason: r.moderation_reason || undefined, blockedBy: r.blocked_by ?? undefined,
      openReports: r.open_reports, downloads: r.downloads, runsCode: Boolean(r.runs_code),
    }));
  }

  /** One mod in the index by id, showing or not (for the Admin page's actions). */
  indexed(id: string): { id: string; name: string; ownerLogin: string; ownerId: number; repo: string; repoId: number } | undefined {
    const r = this.db.prepare('SELECT id, name, owner_login, owner_id, repo, repo_id FROM mods WHERE id = ?').get(id) as Row | undefined;
    return r && { id: r.id, name: r.name, ownerLogin: r.owner_login, ownerId: r.owner_id, repo: r.repo, repoId: r.repo_id };
  }

  /** Releases that show and no admin has marked reviewed, newest first: the spot review after auto-merge. */
  spotReviews(limit = 20): SpotReview[] {
    const rows = this.db.prepare(`${this.shownSql()} SELECT s.id, s.name, s.version, s.owner_login, s.shown_at, s.first_published, s.runs_code, s.adult_now
      FROM shown s WHERE NOT EXISTS (SELECT 1 FROM site.spot_reviews v WHERE v.mod_id = s.id AND v.version = s.version)
      ORDER BY s.shown_at DESC LIMIT ?`).all(limit) as Row[];
    return rows.map((r) => ({
      id: r.id, name: r.name, version: r.version, ownerLogin: r.owner_login, publishedAt: r.shown_at ?? undefined,
      firstPublished: r.first_published ?? undefined, runsCode: Boolean(r.runs_code), adult: Boolean(r.adult_now),
    }));
  }

  /** A modder's mods by their GitHub user id, including those that do not show yet. */
  ownedBy(githubId: number): OwnedMod[] {
    const rows = this.db.prepare(`${this.shownSql()} SELECT m.id, m.name, m.latest, m.last_updated, s.version AS shown_version,
        (SELECT status FROM site.moderation x WHERE x.mod_id = m.id AND x.status <> 'visible') AS moderation,
        (SELECT count(*) FROM site.likes l WHERE l.mod_id = m.id) AS likes
      FROM mods m LEFT JOIN shown s ON s.id = m.id WHERE m.owner_id = ? ORDER BY m.name COLLATE NOCASE`).all(githubId) as Row[];
    return rows.map((r) => ({
      id: r.id, name: r.name, latest: r.latest ?? undefined, shownVersion: r.shown_version ?? undefined,
      moderation: r.moderation ?? undefined, likes: r.likes, lastUpdated: r.last_updated ?? undefined,
    }));
  }

  /**
   * Mods by id, for My mods (the mods a person published on the website): each with how it stands and, when it does
   * not show, why: its check failed (the first problem the check found), or the index could not read it.
   */
  ownedMods(ids: string[]): OwnedMod[] {
    if (!ids.length) return [];
    const marks = ids.map(() => '?').join(', ');
    const rows = this.db.prepare(`${this.shownSql()} SELECT m.id, m.name, m.latest, m.last_updated, s.version AS shown_version, s.checking,
        (SELECT status FROM site.moderation x WHERE x.mod_id = m.id AND x.status <> 'visible') AS moderation,
        (SELECT count(*) FROM site.likes l WHERE l.mod_id = m.id) AS likes,
        (SELECT c.report FROM site.release_checks c WHERE c.mod_id = m.id AND c.ok = 0 ORDER BY c.checked_at DESC LIMIT 1) AS failed
      FROM mods m LEFT JOIN shown s ON s.id = m.id WHERE m.id IN (${marks})`).all(...ids) as Row[];
    const found = new Map(rows.map((r) => [r.id as string, r]));
    return ids.map((id): OwnedMod => {
      const r = found.get(id);
      if (!r) return { id, name: id, likes: 0, why: this.problems(id)[0]?.message ?? 'Not read yet: it shows after the next index rebuild.' };
      let why: string | undefined;
      if (!r.shown_version && r.failed) {
        const steps = JSON.parse(r.failed) as { status: string; title: string; issues: { level: string; message: string }[] }[];
        const step = steps.find((s) => s.status === 'fail');
        why = step ? `${step.title}: ${step.issues.find((i) => i.level === 'error')?.message ?? 'failed'}` : 'Its check failed.';
      }
      return {
        id, name: r.name, latest: r.latest ?? undefined, shownVersion: r.shown_version ?? undefined, checking: Boolean(r.checking),
        moderation: r.moderation ?? undefined, likes: r.likes, lastUpdated: r.last_updated ?? undefined, why,
      };
    });
  }

  /** The GitHub user id of the modder with this login (lower case), if any mod in the index is theirs. */
  modderId(login: string): number | undefined {
    const row = this.db.prepare('SELECT owner_id FROM mods WHERE lower(owner_login) = ? LIMIT 1').get(login) as Row | undefined;
    return row?.owner_id;
  }

  /** One mod as anyone may see it, or undefined if it does not show (missing, hidden, or nothing checked yet). */
  mod(id: string): ModView | undefined {
    const row = this.db.prepare(`${this.shownSql()} SELECT * FROM shown WHERE id = ?`).get(id) as Row | undefined;
    if (!row) return undefined;
    const releases = (this.db.prepare(`${this.shownSql()} SELECT v.*, c.ok AS check_ok, c.checked_at, c.downloads AS check_downloads
        FROM visible v LEFT JOIN site.release_checks c ON c.mod_id = v.mod_id AND c.version = v.version
        WHERE v.mod_id = ? ORDER BY v.rank`).all(id) as Row[]).map(toRelease);
    const shown = releases.find((r) => r.version === row.version)!;
    return {
      ...toCard(row),
      ownerLogin: row.owner_login,
      repo: row.repo,
      license: row.license,
      pageHtml: row.page_html,
      gallery: JSON.parse(row.gallery),
      links: JSON.parse(row.links),
      credits: JSON.parse(row.credits),
      releases,
      shown,
    };
  }

  /**
   * Reads site.db's tables through the release rule: `sql` follows the views `visible` and `shown`, so rows can be
   * joined to the mods that show. For reviews (src/reviews.ts), which must leave with their mod.
   */
  readShown(sql: string, ...params: (string | number | null)[]): Record<string, any>[] {
    return this.db.prepare(`${this.shownSql()} ${sql}`).all(...params) as Row[];
  }

  /** The names of mods by id, for requirements. Only mods that show. */
  names(ids: string[]): Map<string, string> {
    if (!ids.length) return new Map();
    const rows = this.db.prepare(`${this.shownSql()} SELECT id, name FROM shown WHERE id IN (${ids.map(() => '?').join(', ')})`).all(...ids) as Row[];
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  /** Every release of a mod that shows and has passed its check, newest first: for install plans. */
  releasesOf(id: string): { name: string; adult: boolean; releases: ReleaseView[] } | undefined {
    const mod = this.mod(id);
    const releases = mod?.releases.filter((r) => !r.checking) ?? [];
    return mod && releases.length ? { name: mod.name, adult: mod.adult, releases } : undefined;
  }

  /** A writable connection to index.db, for putting one mod in at once (indexOne); the caller closes it. */
  writable(): DatabaseSync {
    const db = new DatabaseSync(this.indexPath);
    db.exec('PRAGMA busy_timeout = 5000');
    return db;
  }

  /** Why a mod is not in the index, from its last read (the indexer's problems). */
  problems(id: string): { version?: string; message: string }[] {
    return (this.db.prepare('SELECT version, message FROM problems WHERE mod_id = ?').all(id) as Row[]).map((r) => ({ version: r.version ?? undefined, message: r.message }));
  }

  /** Whether the index has a mod at all, showing or not. */
  has(id: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM mods WHERE id = ?').get(id));
  }

  /** An image EDGEmods may serve for a mod that shows: the repository and the tag to read it at. */
  image(id: string, path: string): { repo: string; ref: string; size: number } | undefined {
    const row = this.db.prepare(`${this.shownSql()} SELECT s.repo, i.ref, i.size FROM images i JOIN shown s ON s.id = i.mod_id WHERE i.mod_id = ? AND i.path = ?`)
      .get(id, path) as Row | undefined;
    return row && { repo: row.repo, ref: row.ref, size: row.size };
  }
}

/** A search box's words as a full-text query: each word a prefix, all of them needed. No query syntax gets through. */
export function ftsQuery(q: string): string {
  const words = (q.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
  return words.map((w) => `"${w}"*`).join(' ');
}

function toCard(r: Row): Card {
  return {
    id: r.id,
    name: r.name,
    summary: r.summary,
    author: r.author_name,
    type: r.type,
    tags: JSON.parse(r.tags),
    version: r.version,
    size: r.size,
    firstPublished: r.first_published ?? undefined,
    lastUpdated: r.shown_at ?? undefined,
    adult: Boolean(r.adult_now ?? r.adult),
    runsCode: Boolean(r.runs_code),
    inGame: Boolean(r.in_game),
    browser: r.in_browser === null || r.in_browser === undefined ? null : Boolean(r.in_browser),
    checking: Boolean(r.checking),
    card: r.card,
    likes: r.likes ?? 0,
    downloads: r.downloads ?? 0,
    score: r.review_score ?? null,
    band: r.review_score === null || r.review_score === undefined ? null : bandOf(r.review_score),
    reviews: r.review_count ?? 0,
  };
}

function toRelease(r: Row): ReleaseView {
  return {
    version: r.version,
    tag: r.tag,
    prerelease: Boolean(r.prerelease),
    publishedAt: r.published_at ?? undefined,
    gameVersion: r.game_version ?? undefined,
    notesHtml: r.notes_html,
    files: JSON.parse(r.files),
    requirements: JSON.parse(r.requirements),
    size: r.size,
    checking: Boolean(r.checking),
    ...(r.check_ok === null || r.check_ok === undefined
      ? {}
      : { check: { ok: Boolean(r.check_ok), checkedAt: r.checked_at, downloads: JSON.parse(r.check_downloads) } }),
  };
}
