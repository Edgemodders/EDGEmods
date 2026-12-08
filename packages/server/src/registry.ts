// The EDGEmods registry: every mod on EDGEmods and the GitHub repository it lives in. Since 2026-12-07 it lives here,
// in site.db, instead of the EDGEmods repository (docs/design.md, "Publishing on the website"): a mod joins it when
// it is published, and the website reads the mod at once. EDGEmods' workflows ask for entries through
// POST /api/v1/registry/lookup (signed); admins on the server use bin/edgemods-registry.mjs.
//
// The numeric ids are what count: GitHub keeps a repository's id through renames and transfers, so the index finds a
// renamed repository, and a repository deleted and made again under the same name is not the one published.

import type { DatabaseSync } from 'node:sqlite';
import type { RegisteredMod } from '@edgemodders/edgemods-checks';

export const REGISTRY_MIGRATION = `CREATE TABLE registry (
     mod_id TEXT PRIMARY KEY,
     repo TEXT NOT NULL,                  -- owner/name when it was published; repo_id follows renames
     repo_id INTEGER NOT NULL UNIQUE,     -- one repository is one mod
     owner_id INTEGER NOT NULL,           -- the repository's owner: a person or an organisation
     owner_login TEXT NOT NULL,
     added_at TEXT NOT NULL,
     added_by TEXT REFERENCES users (id) ON DELETE SET NULL,  -- the EDGEmods account that published it
     publisher_id INTEGER,                -- the GitHub user who published it (an admin of the repository)
     publisher_login TEXT
   );
   CREATE INDEX registry_owner ON registry (owner_id);
   CREATE INDEX registry_publisher ON registry (publisher_id);`;

export interface RegistryRow {
  modId: string;
  repo: string;
  repoId: number;
  ownerId: number;
  ownerLogin: string;
  addedAt: string;
  addedBy?: string;
  publisherId?: number;
  publisherLogin?: string;
}

type Row = Record<string, any>;

const toRow = (r: Row): RegistryRow => ({
  modId: r.mod_id,
  repo: r.repo,
  repoId: r.repo_id,
  ownerId: r.owner_id,
  ownerLogin: r.owner_login,
  addedAt: r.added_at,
  addedBy: r.added_by ?? undefined,
  publisherId: r.publisher_id ?? undefined,
  publisherLogin: r.publisher_login ?? undefined,
});

/** A registry row as EDGEmods' workflows and the indexer read it. */
export function toRegistered(r: RegistryRow): RegisteredMod {
  return { id: r.modId, owner: r.ownerLogin, entry: { schemaVersion: 1, repo: `https://github.com/${r.repo}`, repoId: r.repoId, ownerId: r.ownerId } };
}

export class Registry {
  constructor(private readonly db: DatabaseSync, private readonly now: () => Date = () => new Date()) {}

  get(modId: string): RegistryRow | undefined {
    const r = this.db.prepare('SELECT * FROM registry WHERE mod_id = ?').get(modId) as Row | undefined;
    return r && toRow(r);
  }

  byRepoId(repoId: number): RegistryRow | undefined {
    const r = this.db.prepare('SELECT * FROM registry WHERE repo_id = ?').get(repoId) as Row | undefined;
    return r && toRow(r);
  }

  /** Every mod, or those with these ids. */
  list(ids?: string[]): RegistryRow[] {
    if (ids && !ids.length) return [];
    const rows = ids
      ? this.db.prepare(`SELECT * FROM registry WHERE mod_id IN (${ids.map(() => '?').join(', ')}) ORDER BY mod_id`).all(...ids)
      : this.db.prepare('SELECT * FROM registry ORDER BY mod_id').all();
    return (rows as Row[]).map(toRow);
  }

  /** The ids of every mod, for the warning about a new id very close to one already used. */
  ids(): string[] {
    return (this.db.prepare('SELECT mod_id FROM registry').all() as Row[]).map((r) => r.mod_id);
  }

  /** The mods a person published, by their EDGEmods account or their GitHub id. */
  publishedBy(userId: string, githubId?: number): RegistryRow[] {
    const rows = this.db.prepare('SELECT * FROM registry WHERE added_by = ? OR (? IS NOT NULL AND publisher_id = ?) ORDER BY added_at DESC')
      .all(userId, githubId ?? null, githubId ?? null) as Row[];
    return rows.map(toRow);
  }

  /**
   * Adds a mod. Refused (returns the reason) when the id or the repository is already on the registry: ids are
   * unique across EDGEmods because requirements point at them, and one repository is one mod.
   */
  add(e: Omit<RegistryRow, 'addedAt'> & { addedAt?: string }): 'id-taken' | 'repo-taken' | undefined {
    if (this.get(e.modId)) return 'id-taken';
    if (this.byRepoId(e.repoId)) return 'repo-taken';
    this.db.prepare(`INSERT INTO registry (mod_id, repo, repo_id, owner_id, owner_login, added_at, added_by, publisher_id, publisher_login)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(e.modId, e.repo, e.repoId, e.ownerId, e.ownerLogin, e.addedAt ?? this.now().toISOString(),
      e.addedBy ?? null, e.publisherId ?? null, e.publisherLogin ?? null);
    return undefined;
  }

  /** Keeps the repository's current name and owner login, as GitHub reports them (the ids do not change). */
  rename(modId: string, repo: string, ownerLogin: string): void {
    this.db.prepare('UPDATE registry SET repo = ?, owner_login = ? WHERE mod_id = ?').run(repo, ownerLogin, modId);
  }

  remove(modId: string): boolean {
    return this.db.prepare('DELETE FROM registry WHERE mod_id = ?').run(modId).changes > 0;
  }
}
