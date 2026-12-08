#!/usr/bin/env node
// The EDGEmods registry, by hand, on the machine that runs the website (docs/registry.md). Mods normally join it
// when they are published on the website; this is for admins: to list it, add a mod for someone, or remove one.
//
//   node packages/server/bin/edgemods-registry.mjs list [--json]
//   node packages/server/bin/edgemods-registry.mjs add <owner/name> [--mod <id>]
//   node packages/server/bin/edgemods-registry.mjs remove <id>
//   node packages/server/bin/edgemods-registry.mjs import <registry folder>
//
// It works on site.db in EDGEMODS_DATA (default ./data), as the website does, and may run while the website runs.
// `add` looks the repository up on GitHub (GITHUB_TOKEN when set) and takes the mod id from its edgemods.json on the
// default branch, unless --mod names it. `import` reads a registry folder from before 2026-12-07
// (registry/<login>/<id>.json, one file per mod). A mod added or removed shows or goes at the next index rebuild.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { githubApi, isRegisteredMod, repoFromUrl } from '@edgemodders/edgemods-checks';
import { ID_PATTERN, MANIFEST_FILE, parseManifest } from '@edgemodders/edgemods-format';
import { Registry, SiteStore } from '../dist/index.js';

const envFile = process.env.EDGEMODS_ENV_FILE ?? '.env';
if (existsSync(envFile)) {
  const before = { ...process.env };
  process.loadEnvFile(envFile);
  Object.assign(process.env, before);
}

const [command, target, ...rest] = process.argv.slice(2);
const option = (name) => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? rest[at + 1] : undefined;
};
const stop = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};

const site = new SiteStore(join(resolve(process.env.EDGEMODS_DATA ?? 'data'), 'site.db'));
const registry = new Registry(site.db);
const WHY = { 'id-taken': 'that mod id is already on the registry', 'repo-taken': 'that repository is already on the registry' };

if (command === 'list') {
  const rows = registry.list();
  if (rest.includes('--json') || target === '--json') console.log(JSON.stringify(rows, null, 2));
  else if (!rows.length) console.log('The registry is empty.');
  else for (const r of rows) console.log(`${r.modId}  ${r.repo}  (repository ${r.repoId}, owner ${r.ownerLogin} ${r.ownerId}, added ${r.addedAt.slice(0, 10)}${r.publisherLogin ? ` by ${r.publisherLogin}` : ''})`);
} else if (command === 'add') {
  if (!target || !/^[^/\s]+\/[^/\s]+$/.test(target)) stop('usage: edgemods-registry add <owner/name> [--mod <id>]', 2);
  const github = githubApi(process.env.GITHUB_TOKEN || process.env.GH_TOKEN || undefined);
  const repo = await github.repo(target);
  if (!repo) stop(`${target} was not found on GitHub, or it is private.`);
  let id = option('mod');
  if (!id) {
    const bytes = await github.file(repo.fullName, repo.defaultBranch, MANIFEST_FILE);
    const manifest = bytes && parseManifest(new TextDecoder().decode(bytes)).manifest;
    if (!manifest) stop(`${repo.fullName} has no valid ${MANIFEST_FILE} on ${repo.defaultBranch}: name the mod id with --mod.`);
    id = manifest.id;
  }
  if (!ID_PATTERN.test(id)) stop(`"${id}" is not a mod id.`);
  const refused = registry.add({ modId: id, repo: repo.fullName, repoId: repo.id, ownerId: repo.owner.id, ownerLogin: repo.owner.login });
  if (refused) stop(`Not added: ${WHY[refused]}.`);
  console.log(`Added ${id}: ${repo.fullName} (repository ${repo.id}, owner ${repo.owner.login} ${repo.owner.id}).`);
} else if (command === 'remove') {
  if (!target) stop('usage: edgemods-registry remove <id>', 2);
  if (!registry.remove(target)) stop(`"${target}" is not on the registry.`);
  console.log(`Removed ${target}. Its page goes at the next index rebuild.`);
} else if (command === 'import') {
  if (!target || !existsSync(target)) stop('usage: edgemods-registry import <registry folder>', 2);
  let added = 0;
  for (const owner of readdirSync(target).sort()) {
    if (!statSync(join(target, owner)).isDirectory()) continue;
    for (const name of readdirSync(join(target, owner)).sort()) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -5);
      let entry;
      try {
        entry = JSON.parse(readFileSync(join(target, owner, name), 'utf8'));
      } catch {
        console.log(`  ${owner}/${name}: not JSON, skipped`);
        continue;
      }
      if (!isRegisteredMod({ id, owner, entry })) {
        console.log(`  ${owner}/${name}: not a registry file, skipped`);
        continue;
      }
      const refused = registry.add({ modId: id, repo: repoFromUrl(entry.repo), repoId: entry.repoId, ownerId: entry.ownerId, ownerLogin: owner });
      console.log(`  ${id}: ${refused ? `skipped, ${WHY[refused]}` : 'added'}`);
      if (!refused) added++;
    }
  }
  console.log(`Imported ${added} mod(s).`);
} else {
  stop('usage: edgemods-registry list [--json] | add <owner/name> [--mod <id>] | remove <id> | import <registry folder>', 2);
}
