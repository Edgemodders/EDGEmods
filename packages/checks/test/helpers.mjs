// Test helpers: zip files built in memory, a fake GitHub holding a modder's repository made from the example mod,
// and a fake scanner.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

export const exampleDir = fileURLToPath(new URL('../../../examples/example-mod/', import.meta.url));

/** A zip with stored (uncompressed) entries. `encrypted` sets the flag only; it is enough for the listing. */
export function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.path, 'utf8');
    const data = Buffer.from(e.data ?? '');
    // e.deflate packs the data as most zip tools do (method 8); otherwise it is stored.
    const packed = e.deflate ? deflateRawSync(data) : data;
    const method = e.deflate ? 8 : 0;
    const flags = 0x800 | (e.encrypted ? 1 : 0);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + packed.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** Every file of a folder, as path -> bytes. */
export function readFolder(dir, rel = '') {
  const files = new Map();
  for (const name of readdirSync(join(dir, rel))) {
    const path = rel ? `${rel}/${name}` : name;
    if (statSync(join(dir, path)).isDirectory()) for (const [p, b] of readFolder(dir, path)) files.set(p, b);
    else files.set(path, readFileSync(join(dir, path)));
  }
  return files;
}

export const MODDER = { login: 'octo-modder', id: 1001, type: 'User' };

const registered = (id, owner, repo, repoId, ownerId) => ({ id, owner, entry: { schemaVersion: 1, repo: `https://github.com/${repo}`, repoId, ownerId } });

/**
 * A world where everything is right: edgemods-example is on the registry as octo-modder/example-mod, which has the
 * example mod and a v1.0.0 release with its four files. Tests change one thing and expect one failure.
 */
export function goodWorld() {
  const modFiles = readFolder(exampleDir);
  const manifest = JSON.parse(modFiles.get('edgemods.json').toString('utf8'));
  manifest.author.github = MODDER.login;
  modFiles.set('edgemods.json', Buffer.from(JSON.stringify(manifest, null, 2)));

  const entry = { schemaVersion: 1, repo: 'https://github.com/octo-modder/example-mod', repoId: 5005, ownerId: MODDER.id };
  const assets = manifest.files.map((f, i) => {
    const bytes = makeZip([
      { path: `archive/pc/mod/${f.name.replace('.zip', '')}.archive`, data: 'archive bytes' },
      { path: `r6/tweaks/${i}.yaml`, data: 'tweak: 1' },
    ]);
    return { id: 9000 + i, name: f.name, size: bytes.length, bytes };
  });

  return {
    registry: [
      { id: 'edgemods-example', owner: MODDER.login, entry },
      registered('better-car-radio', 'someone-else', 'someone-else/radio', 77, 2002),
      // The example's requirements on EDGEmods: Core (1.2.0 or newer) for the whole mod, Body Kit (exactly 2.0.0) for Body B.
      registered('edgemods-example-core', 'core-dev', 'core-dev/core', 88, 3003),
      registered('edgemods-example-body-kit', 'kit-dev', 'kit-dev/body-kit', 99, 4004),
    ],
    /** Other mods' repositories: full name -> their release tags. */
    others: new Map([['core-dev/core', ['v1.0.0', 'v1.2.0', 'v1.3.0']], ['kit-dev/body-kit', ['v2.0.0']]]),
    repo: {
      id: 5005, name: 'example-mod', fullName: 'octo-modder/example-mod', owner: { ...MODDER },
      private: false, archived: false, disabled: false, fork: false, defaultBranch: 'main', htmlUrl: 'https://github.com/octo-modder/example-mod',
    },
    refs: { main: modFiles, 'v1.0.0': new Map(modFiles) },
    release: { tag: 'v1.0.0', draft: false, prerelease: false, assets },
  };
}

/** The registry of a world from goodWorld(). */
export function fakeRegistry(w) {
  return { async find(ids) { return w.registry.filter((m) => ids.includes(m.id)); } };
}

/** A GitHub over a world from goodWorld(). */
export function fakeGitHub(w) {
  return {
    async repo(fullName) {
      return w.repo && fullName.toLowerCase() === w.repo.fullName.toLowerCase() ? w.repo : undefined;
    },
    async file(fullName, ref, path) {
      return w.refs[ref]?.get(path);
    },
    async tree(fullName, ref) {
      const files = w.refs[ref];
      return { files: [...(files ?? new Map())].map(([path, b]) => ({ path, size: b.length })), truncated: false };
    },
    async releaseByTag(fullName, tag) {
      if (w.others.has(fullName)) return w.others.get(fullName).includes(tag) ? { tag, draft: false, prerelease: false, assets: [] } : undefined;
      return w.release && w.release.tag === tag ? { ...w.release, assets: w.release.assets.map(({ bytes, ...a }) => a) } : undefined;
    },
    async downloadAsset(fullName, assetId, destination) {
      writeFileSync(destination, w.release.assets.find((a) => a.id === assetId).bytes);
    },
  };
}

/** Finds "EICAR" in a file, like a real scanner finds its test signature. */
export const fakeScanner = {
  name: 'TestScan',
  async scan(file) {
    return readFileSync(file).includes('EICAR') ? { clean: false, findings: ['Eicar-Test-Signature'] } : { clean: true, findings: [] };
  },
};
