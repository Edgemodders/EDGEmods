// Browser Deck's deploy (docs/browser-deck.md, part 3): the difference between the mods that are on and what the
// manifest says is in the game, then the writes and removals. It works on a small folder interface, so the browser
// passes the game folder it was given and the tests pass a folder in memory.
//
// Rules: only files in the manifest are ever removed, and only while they still match what was written; a file
// that is already there and not the deck's is kept as a backup and put back when the mod comes out.
//
// interface Folder {
//   read(path): Promise<Uint8Array | undefined>
//   write(path, bytes): Promise<void>         // makes the folders on the way
//   remove(path): Promise<void>               // the file, then its folders while they are empty (not the KEEP ones)
//   exists(path): Promise<boolean>
// }

export const MANIFEST = 'edgemods.deployment.json';
export const BACKUPS = 'edgemods-deck/backups';
export const MANAGER = 'Browser Deck';

/** Folders the deck never removes, even when it empties them. */
export const KEEP = new Set(['archive', 'archive/pc', 'archive/pc/mod', 'r6', 'r6/scripts', 'r6/tweaks', 'r6/config', 'r6/storages',
  'bin', 'bin/x64', 'bin/x64/plugins', 'bin/x64/plugins/cyber_engine_tweaks', 'bin/x64/plugins/cyber_engine_tweaks/mods',
  'red4ext', 'red4ext/plugins', 'red4ext/plugins/REDnode', 'red4ext/plugins/REDnode/apps', 'mods', 'engine', 'engine/config', 'edgemods-deck']);

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const text = new TextDecoder();
const utf8 = new TextEncoder();

/** The deck's manifest in this folder, or an empty one. A manifest the deck cannot read is a problem, not empty. */
export async function readManifest(folder) {
  const bytes = await folder.read(MANIFEST);
  if (!bytes) return emptyManifest();
  const m = JSON.parse(text.decode(bytes));
  if (!m || m.manager !== MANAGER || !Array.isArray(m.files)) throw new Error(`${MANIFEST} is not Browser Deck's`);
  return { ...emptyManifest(), ...m, backups: Array.isArray(m.backups) ? m.backups : [] };
}

export function emptyManifest() {
  return { manager: MANAGER, format: 1, deployedAt: null, mods: [], files: [], backups: [] };
}

/**
 * Which mod gets each game path: mods top first, the first to claim a path wins (EDGEdeck's rule: higher wins).
 * @param {{ id: string, version: string, name: string, files: { to: string, bytes: Uint8Array }[] }[]} mods
 */
export function resolve(mods) {
  const byPath = new Map();
  const conflicts = [];
  for (const m of mods) {
    for (const f of m.files) {
      const key = f.to.toLowerCase();
      const had = byPath.get(key);
      if (had) {
        if (had.mod !== m.id) conflicts.push({ path: f.to, winner: had.mod, loser: m.id });
        continue;
      }
      byPath.set(key, { path: f.to, mod: m.id, version: m.version, bytes: f.bytes });
    }
  }
  return { files: [...byPath.values()], conflicts };
}

/**
 * What a deploy would do, without doing it.
 * @param {ReturnType<typeof emptyManifest>} manifest
 * @param {{ path: string, sha256: string }[]} wanted Each with its hash.
 */
export function difference(manifest, wanted) {
  const had = new Map(manifest.files.map((f) => [f.path.toLowerCase(), f]));
  const want = new Map(wanted.map((f) => [f.path.toLowerCase(), f]));
  const write = wanted.filter((f) => had.get(f.path.toLowerCase())?.sha256 !== f.sha256);
  const remove = manifest.files.filter((f) => !want.has(f.path.toLowerCase()));
  return { write, remove, same: wanted.length - write.length };
}

/**
 * Deploys: removes what is no longer wanted, writes what is new or changed, records it all in the manifest.
 * The manifest is written even when a step fails, so it stays true to what is in the folder.
 * @param {*} folder
 * @param {{ path: string, mod: string, version: string, bytes: Uint8Array }[]} files From resolve().
 * @param {{ mods: { id: string, version: string, name: string }[], onStep?: (done: number, total: number, path: string) => void }} opts
 */
export async function deploy(folder, files, opts) {
  const manifest = await readManifest(folder);
  const wanted = [];
  for (const f of files) wanted.push({ ...f, size: f.bytes.byteLength, sha256: await sha256(f.bytes) });
  const plan = difference(manifest, wanted);
  const problems = [];
  const total = plan.write.length + plan.remove.length;
  let done = 0;
  const step = (path) => opts.onStep?.(++done, total, path);
  const entries = new Map(manifest.files.map((f) => [f.path.toLowerCase(), f]));
  const backups = new Map(manifest.backups.map((b) => [b.path.toLowerCase(), b]));
  let failed;
  try {
    for (const f of plan.remove) {
      await takeOut(folder, f, entries, backups, problems);
      step(f.path);
    }
    for (const f of plan.write) {
      const key = f.path.toLowerCase();
      if (!entries.has(key) && !backups.has(key)) {
        const existing = await folder.read(f.path);
        if (existing) {
          await folder.write(`${BACKUPS}/${f.path}`, existing);
          backups.set(key, { path: f.path, sha256: await sha256(existing) });
        }
      }
      try {
        await folder.write(f.path, f.bytes);
      } catch (err) {
        failed = new Error(`Could not write ${f.path}: ${messageOf(err)}`);
        break;
      }
      entries.set(key, { path: f.path, mod: f.mod, version: f.version, size: f.size, sha256: f.sha256 });
      step(f.path);
    }
  } finally {
    const next = {
      ...manifest,
      deployedAt: new Date().toISOString(),
      mods: opts.mods.filter((m) => [...entries.values()].some((e) => e.mod === m.id)).map(({ id, version, name }) => ({ id, version, name })),
      files: [...entries.values()].sort((a, b) => a.path.localeCompare(b.path)),
      backups: [...backups.values()],
    };
    await folder.write(MANIFEST, utf8.encode(`${JSON.stringify(next, null, 2)}\n`));
    if (failed) throw Object.assign(failed, { manifest: next, problems });
    return { manifest: next, written: plan.write.length, removed: plan.remove.length, same: plan.same, problems };
  }
}

/** Undo deploy: every file in the manifest out, the backups back, the manifest gone. */
export async function undo(folder, opts = {}) {
  const manifest = await readManifest(folder);
  const entries = new Map(manifest.files.map((f) => [f.path.toLowerCase(), f]));
  const backups = new Map(manifest.backups.map((b) => [b.path.toLowerCase(), b]));
  const problems = [];
  let done = 0;
  for (const f of manifest.files) {
    await takeOut(folder, f, entries, backups, problems);
    opts.onStep?.(++done, manifest.files.length, f.path);
  }
  if (backups.size) {
    // Backups whose file the manifest no longer lists: put back only where nothing is now.
    for (const b of backups.values()) {
      if (!(await folder.exists(b.path))) await restore(folder, b, backups);
    }
  }
  if (entries.size || backups.size) {
    await folder.write(MANIFEST, utf8.encode(`${JSON.stringify({ ...manifest, files: [...entries.values()], backups: [...backups.values()] }, null, 2)}\n`));
  } else {
    await folder.remove(MANIFEST);
  }
  return { removed: manifest.files.length - entries.size, problems };
}

async function takeOut(folder, f, entries, backups, problems) {
  const key = f.path.toLowerCase();
  const now = await folder.read(f.path);
  if (now && (await sha256(now)) !== f.sha256) {
    problems.push(`${f.path} changed since it was deployed, so it was left in place.`);
    entries.delete(key);
    return;
  }
  if (now) await folder.remove(f.path);
  entries.delete(key);
  const b = backups.get(key);
  if (b) await restore(folder, b, backups);
}

async function restore(folder, b, backups) {
  const saved = await folder.read(`${BACKUPS}/${b.path}`);
  if (saved) {
    await folder.write(b.path, saved);
    await folder.remove(`${BACKUPS}/${b.path}`);
  }
  backups.delete(b.path.toLowerCase());
}

function messageOf(err) {
  return err instanceof Error ? err.message : String(err);
}
