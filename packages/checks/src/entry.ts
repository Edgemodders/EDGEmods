// A registry entry: one mod on EDGEmods, its repository and GitHub's numeric ids, which survive renames. Since
// 2026-12-07 the registry lives in the website's database (docs/design.md, "Publishing on the website"); EDGEmods'
// workflows ask the website for entries through a RegistryLookup (registryApi in site.ts).

export const ENTRY_SCHEMA_VERSION = 1;

export interface RegistryEntry {
  schemaVersion: typeof ENTRY_SCHEMA_VERSION;
  /** https://github.com/<owner>/<name>, as it was when the mod was published. */
  repo: string;
  /** GitHub's numeric repository id. */
  repoId: number;
  /** GitHub's numeric id of the repository's owner: a person or an organisation. */
  ownerId: number;
}

/** A mod on the registry: its id, its owner's login when it was published, and its entry. */
export interface RegisteredMod {
  id: string;
  owner: string;
  entry: RegistryEntry;
}

/** Finds mods on the registry by id. Ids that are not on it are left out of the answer. */
export interface RegistryLookup {
  find(ids: string[]): Promise<RegisteredMod[]>;
}

/** A registry held in memory: for tests, and for a check that only reports. */
export function registryOf(mods: RegisteredMod[]): RegistryLookup {
  return {
    async find(ids) {
      return mods.filter((m) => ids.includes(m.id));
    },
  };
}

const REPO_URL = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})\/([A-Za-z0-9._-]{1,100})$/;

/** owner/name from https://github.com/owner/name, or undefined. */
export function repoFromUrl(url: string): string | undefined {
  const match = REPO_URL.exec(url);
  if (!match || match[2] === '.' || match[2] === '..' || match[2].endsWith('.git')) return undefined;
  return `${match[1]}/${match[2]}`;
}

/** Whether a value is a well-formed registered mod, as the website sends it. */
export function isRegisteredMod(value: unknown): value is RegisteredMod {
  const v = value as RegisteredMod;
  return Boolean(v) && typeof v.id === 'string' && typeof v.owner === 'string' && Boolean(v.entry)
    && v.entry.schemaVersion === ENTRY_SCHEMA_VERSION && typeof v.entry.repo === 'string' && repoFromUrl(v.entry.repo) !== undefined
    && Number.isSafeInteger(v.entry.repoId) && v.entry.repoId > 0 && Number.isSafeInteger(v.entry.ownerId) && v.entry.ownerId > 0;
}
