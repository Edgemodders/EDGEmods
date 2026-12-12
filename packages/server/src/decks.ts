// BD3: Browser Deck saved with the account (docs/browser-deck.md, "BD3: the deck saved with the account"). The deck is
// a list of mods in order, each at the version the player chose and on or off. Everything else the page shows (names,
// sizes, requirements, whether the browser can install it) comes from the catalog when the page draws it, so nothing
// a browser sends is shown to anyone as the site's own words. What is deployed stays in the game folder's manifest.

import type { DatabaseSync } from 'node:sqlite';
import { ID_PATTERN, LIMITS, VERSION_PATTERN } from '@edgemodders/edgemods-format';

export const DECKS_MIGRATION = `CREATE TABLE decks (
     user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
     mods TEXT NOT NULL,                  -- JSON: [{ id, version, on }], higher in the list wins a conflict
     revision INTEGER NOT NULL,           -- one more at each save; a save from an older revision is refused
     saved_at TEXT NOT NULL
   );`;

/** The most mods one deck holds. EDGEdeck libraries of a few hundred mods exist; the deck is for fewer. */
export const DECK_MAX_MODS = 500;

export interface DeckEntry {
  id: string;
  version: string;
  on: boolean;
}

export interface SavedDeck {
  mods: DeckEntry[];
  /** 0 when nothing is saved yet. */
  revision: number;
  savedAt: string | null;
}

/** A deck as a browser sent it, checked; a string says what is wrong. */
export function parseDeck(body: unknown): DeckEntry[] | string {
  const mods = (body as { mods?: unknown } | null)?.mods;
  if (!Array.isArray(mods)) return 'mods must be a list';
  if (mods.length > DECK_MAX_MODS) return `a deck holds at most ${DECK_MAX_MODS} mods`;
  const seen = new Set<string>();
  const out: DeckEntry[] = [];
  for (const [i, m] of mods.entries()) {
    const { id, version, on } = (m ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || id.length < LIMITS.id.min || id.length > LIMITS.id.max || !ID_PATTERN.test(id)) return `mods[${i}].id is not a mod id`;
    if (typeof version !== 'string' || version.length > 64 || !VERSION_PATTERN.test(version)) return `mods[${i}].version is not a version`;
    if (typeof on !== 'boolean') return `mods[${i}].on must be true or false`;
    if (seen.has(id)) return `${id} is in the deck twice`;
    seen.add(id);
    out.push({ id, version, on });
  }
  return out;
}

type Row = Record<string, any>;

export class Decks {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = Date.now) {}

  get(userId: string): SavedDeck {
    const r = this.db.prepare('SELECT mods, revision, saved_at FROM decks WHERE user_id = ?').get(userId) as Row | undefined;
    return r ? { mods: JSON.parse(r.mods) as DeckEntry[], revision: r.revision, savedAt: r.saved_at } : { mods: [], revision: 0, savedAt: null };
  }

  /**
   * Saves the deck when `base` is the revision saved now, so two browsers cannot overwrite each other unseen.
   * Returns the new revision, or the deck as it is saved when another browser saved first.
   */
  save(userId: string, mods: DeckEntry[], base: number): { ok: true; revision: number; savedAt: string } | { ok: false; current: SavedDeck } {
    const savedAt = new Date(this.now()).toISOString();
    const json = JSON.stringify(mods);
    const changed = base === 0
      ? this.db.prepare('INSERT INTO decks (user_id, mods, revision, saved_at) VALUES (?, ?, 1, ?) ON CONFLICT (user_id) DO NOTHING').run(userId, json, savedAt).changes
      : this.db.prepare('UPDATE decks SET mods = ?, revision = revision + 1, saved_at = ? WHERE user_id = ? AND revision = ?').run(json, savedAt, userId, base).changes;
    if (!changed) return { ok: false, current: this.get(userId) };
    return { ok: true, revision: base + 1, savedAt };
  }
}
