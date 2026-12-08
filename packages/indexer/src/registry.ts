// The registry, read straight from the website's site.db (its `registry` table, packages/server/src/registry.ts):
// for an index built on the same machine as the website, such as a PC. EDGEmods' workflows ask the website instead
// (registryApi in packages/checks).

import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { RegistryMod } from './build.js';

/** Every mod in site.db's registry. A site.db that is not there yet, or has no registry yet, is an empty registry. */
export function readRegistryDb(sitePath: string): RegistryMod[] {
  if (!existsSync(sitePath)) return [];
  const db = new DatabaseSync(sitePath, { readOnly: true });
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'registry'").get()) return [];
    const rows = db.prepare('SELECT mod_id, repo, repo_id, owner_id, owner_login FROM registry ORDER BY mod_id').all() as Record<string, any>[];
    return rows.map((r) => ({ id: r.mod_id, owner: r.owner_login, entry: { schemaVersion: 1, repo: `https://github.com/${r.repo}`, repoId: r.repo_id, ownerId: r.owner_id } }));
  } finally {
    db.close();
  }
}
