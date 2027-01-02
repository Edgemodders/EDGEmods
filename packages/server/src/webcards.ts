// From the web, stored (docs/design.md, "Stored cards first, live search later"; the owner, 2027-01-01): a scheduled
// job runs one Perplexity Search query per taxonomy entry (packages/format, searchQueries) and keeps each result as a
// card: its address, title and description as the search gave them, the site's name, the entries it was found under,
// when it was first and last seen. Visitors search only these cards; no visitor's search reaches Perplexity. Nexus
// Mods is never kept (its terms), nor a site on the do-not-refer list, nor a page that reads as adult. A card the
// searches stop finding is hidden after three runs, and removed after six.
//
// Before any of it shows on edgemods.ai, the owner asks Perplexity whether keeping results and searching them on our own
// site is allowed; until then EDGEMODS_WEB_CARDS stays off there.

import type { DatabaseSync } from 'node:sqlite';

export const WEB_CARDS_MIGRATION = `CREATE TABLE web_cards (
     url TEXT PRIMARY KEY,
     site TEXT NOT NULL,                  -- the address's host, without www.
     title TEXT NOT NULL,
     snippet TEXT NOT NULL,               -- the description as the search gave it
     first_seen TEXT NOT NULL,
     last_seen TEXT NOT NULL
   );
   CREATE TABLE web_card_entries (
     url TEXT NOT NULL REFERENCES web_cards (url) ON DELETE CASCADE,
     entry TEXT NOT NULL,                 -- a taxonomy key: a type (clothing) or a subcategory (clothing/shoes)
     missed INTEGER NOT NULL DEFAULT 0,   -- runs of this entry's search since it last found the card
     PRIMARY KEY (url, entry)
   );
   CREATE INDEX web_card_entries_entry ON web_card_entries (entry);
   CREATE VIRTUAL TABLE web_cards_fts USING fts5 (url UNINDEXED, title, snippet, site);`;

/** A search result as the search API gave it. */
export interface WebResult {
  url: string;
  title: string;
  snippet: string;
}

export interface WebCard {
  url: string;
  site: string;
  title: string;
  snippet: string;
  entries: string[];
  firstSeen: string;
  lastSeen: string;
}

/** Hidden after this many runs without it, removed after twice as many. */
export const MISSED_HIDE = 3;
const MISSED_REMOVE = MISSED_HIDE * 2;
const TITLE_MAX = 200;
const SNIPPET_MAX = 300;

/** Never kept, whatever the search gives: Nexus Mods' terms forbid it (the owner, 2027-01-01). */
export const NEVER = ['nexusmods.com'];

/**
 * Words that mark a page as adult. Perplexity's Search API has no safe-search setting, so the job leaves such pages out
 * itself; a first list, to grow with what the runs find.
 */
const ADULT = /\b(nsfw|nude|nudity|naked|porn|hentai|sex|sexy|lewd|erotic|xxx|18\+)\b/i;

const clip = (s: string, max: number): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

/** The host of an https or http address, lower case, without www.; undefined for anything else. */
export function siteOf(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

const under = (site: string, domain: string): boolean => site === domain || site.endsWith(`.${domain}`);

/** Why a result is not kept, or undefined when it is: Nexus, the do-not-refer list, not a web address, adult. */
export function leftOut(r: WebResult, blocked: readonly string[] = []): string | undefined {
  const site = siteOf(r.url);
  if (!site) return 'not a web address';
  if (NEVER.some((d) => under(site, d))) return 'Nexus Mods is never kept';
  if (blocked.some((d) => under(site, d.toLowerCase().replace(/^www\./, '')))) return 'on the do-not-refer list';
  if (!r.title.trim()) return 'no title';
  if (ADULT.test(`${r.title} ${r.snippet}`)) return 'reads as adult';
  return undefined;
}

type Row = Record<string, any>;

export class WebCards {
  constructor(private readonly db: DatabaseSync, private readonly now: () => Date = () => new Date()) {}

  /**
   * One run of one entry's search: keeps what may be kept, marks the entry's other cards missed once more, hides and
   * removes those missed too long. Answers what was kept and what was left out, with why.
   */
  record(entry: string, results: readonly WebResult[], blocked: readonly string[] = []): { kept: number; leftOut: { url: string; why: string }[]; removed: number } {
    const at = this.now().toISOString();
    const out: { url: string; why: string }[] = [];
    const seen = new Set<string>();
    const upsert = this.db.prepare(`INSERT INTO web_cards (url, site, title, snippet, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (url) DO UPDATE SET title = excluded.title, snippet = excluded.snippet, last_seen = excluded.last_seen`);
    const link = this.db.prepare(`INSERT INTO web_card_entries (url, entry, missed) VALUES (?, ?, 0)
      ON CONFLICT (url, entry) DO UPDATE SET missed = 0`);
    const ftsOut = this.db.prepare('DELETE FROM web_cards_fts WHERE url = ?');
    const ftsIn = this.db.prepare('INSERT INTO web_cards_fts (url, title, snippet, site) VALUES (?, ?, ?, ?)');
    this.db.exec('BEGIN');
    try {
      for (const r of results) {
        const url = String(r.url ?? '').trim();
        const why = leftOut({ url, title: String(r.title ?? ''), snippet: String(r.snippet ?? '') }, blocked);
        if (why) {
          out.push({ url, why });
          continue;
        }
        if (seen.has(url)) continue;
        seen.add(url);
        const site = siteOf(url)!;
        const title = clip(String(r.title), TITLE_MAX);
        const snippet = clip(String(r.snippet ?? ''), SNIPPET_MAX);
        upsert.run(url, site, title, snippet, at, at);
        link.run(url, entry);
        ftsOut.run(url);
        ftsIn.run(url, title, snippet, site);
      }
      const others = (this.db.prepare('SELECT url FROM web_card_entries WHERE entry = ?').all(entry) as Row[]).map((x) => x.url as string).filter((u) => !seen.has(u));
      const miss = this.db.prepare('UPDATE web_card_entries SET missed = missed + 1 WHERE url = ? AND entry = ?');
      for (const u of others) miss.run(u, entry);
      this.db.prepare('DELETE FROM web_card_entries WHERE entry = ? AND missed >= ?').run(entry, MISSED_REMOVE);
      const orphans = (this.db.prepare('SELECT url FROM web_cards WHERE url NOT IN (SELECT url FROM web_card_entries)').all() as Row[]).map((x) => x.url as string);
      for (const u of orphans) {
        ftsOut.run(u);
        this.db.prepare('DELETE FROM web_cards WHERE url = ?').run(u);
      }
      this.db.exec('COMMIT');
      return { kept: seen.size, leftOut: out, removed: orphans.length };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * The cards shown: those some entry's search found within the last MISSED_HIDE runs. `words` searches their title,
   * description and site; `entries` narrows to cards found under any of those taxonomy keys (a type also takes its
   * subcategories: `clothing` takes `clothing/shoes`). Newest first without words, best match first with them.
   */
  search(o: { words?: string; entries?: readonly string[]; limit?: number } = {}): WebCard[] {
    const limit = Math.min(Math.max(o.limit ?? 24, 1), 100);
    const params: (string | number)[] = [MISSED_HIDE];
    let where = 'e.missed < ?';
    if (o.entries?.length) {
      where += ` AND (${o.entries.map(() => '(e.entry = ? OR e.entry LIKE ?)').join(' OR ')})`;
      for (const x of o.entries) params.push(x, `${x}/%`);
    }
    let from = 'web_cards c';
    let order = 'c.last_seen DESC, c.url';
    const words = (o.words ?? '').match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
    if (words.length) {
      from = 'web_cards_fts f JOIN web_cards c ON c.url = f.url';
      where += ' AND web_cards_fts MATCH ?';
      params.push(words.map((w) => `"${w}"*`).join(' '));
      order = 'bm25(web_cards_fts), c.url';
    }
    const urls = (this.db.prepare(`SELECT DISTINCT c.url, ${words.length ? 'bm25(web_cards_fts) AS rank' : 'c.last_seen'} FROM ${from}
      JOIN web_card_entries e ON e.url = c.url WHERE ${where} ORDER BY ${order} LIMIT ${limit}`).all(...params) as Row[]).map((r) => r.url as string);
    return urls.map((u) => this.card(u)!).filter(Boolean);
  }

  card(url: string): WebCard | undefined {
    const c = this.db.prepare('SELECT * FROM web_cards WHERE url = ?').get(url) as Row | undefined;
    if (!c) return undefined;
    const entries = (this.db.prepare('SELECT entry FROM web_card_entries WHERE url = ? AND missed < ? ORDER BY entry').all(url, MISSED_HIDE) as Row[]).map((r) => r.entry as string);
    return { url: c.url, site: c.site, title: c.title, snippet: c.snippet, entries, firstSeen: c.first_seen, lastSeen: c.last_seen };
  }

  /** How many cards show, in all and per entry. */
  counts(): { shown: number; entries: Record<string, number> } {
    const shown = (this.db.prepare('SELECT count(DISTINCT url) AS n FROM web_card_entries WHERE missed < ?').get(MISSED_HIDE) as Row).n as number;
    const rows = this.db.prepare('SELECT entry, count(*) AS n FROM web_card_entries WHERE missed < ? GROUP BY entry ORDER BY entry').all(MISSED_HIDE) as Row[];
    return { shown, entries: Object.fromEntries(rows.map((r) => [r.entry, r.n])) };
  }
}

// ---- Perplexity's Search API (https://docs.perplexity.ai/api-reference/search-post, read 2027-01-01) ----

export class WebSearchError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/**
 * One query to Perplexity's Search API: POST https://api.perplexity.ai/search with the key as a Bearer token. Nexus Mods
 * is excluded in the call as well as when storing (some services loosen a filter when nothing matches). $5 per 1,000
 * requests on its price page that day; a refused or rate-limited request is not billed.
 */
export async function searchWeb(query: string, o: { key: string; maxResults?: number; fetch?: typeof fetch; timeoutMs?: number }): Promise<WebResult[]> {
  const res = await (o.fetch ?? fetch)('https://api.perplexity.ai/search', {
    method: 'POST',
    headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ query, max_results: Math.min(Math.max(o.maxResults ?? 20, 1), 20), search_domain_filter: NEVER.map((d) => `-${d}`) }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 30_000),
  });
  const data = (await res.json().catch(() => undefined)) as { results?: unknown; error?: { message?: string } } | undefined;
  if (!res.ok) throw new WebSearchError(res.status, data?.error?.message ?? `Perplexity answered HTTP ${res.status}`);
  if (!Array.isArray(data?.results)) throw new WebSearchError(502, 'Perplexity answered without results');
  return (data.results as Record<string, unknown>[]).map((r) => ({ url: String(r.url ?? ''), title: String(r.title ?? ''), snippet: String(r.snippet ?? '') }));
}
