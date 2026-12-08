#!/usr/bin/env node
// Builds the website's index.db from the EDGEmods registry and the mods' repositories on GitHub. The registry lives
// in the website's database (docs/design.md, "Publishing on the website"), so it is read from one of:
//
//   node packages/indexer/bin/edgemods-index.mjs --site-db data/site.db [--out index.db]     the website on this machine
//   node packages/indexer/bin/edgemods-index.mjs --site https://edgemods.ai [--out index.db] a website, asked over https
//
// --site signs its question with EDGEMODS_CHECKS_SECRET. GITHUB_TOKEN (or GH_TOKEN) is used when set: GitHub allows
// 60 reads an hour without one, 5,000 with one. Exits 1 if the index could not be built; mods left out are listed but
// are not a failure.
import { resolve } from 'node:path';
import { githubApi, registryApi } from '@edgemodders/edgemods-checks';
import { buildIndex, readRegistryDb } from '../dist/index.js';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const siteDb = option('site-db');
const site = option('site');
const out = resolve(option('out', 'index.db'));
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || undefined;

try {
  let mods;
  if (siteDb) {
    mods = readRegistryDb(resolve(siteDb));
  } else if (site) {
    if (!process.env.EDGEMODS_CHECKS_SECRET) throw new Error('--site needs EDGEMODS_CHECKS_SECRET, the same value as on the website.');
    mods = await registryApi(site, process.env.EDGEMODS_CHECKS_SECRET).all();
  } else {
    throw new Error('name the registry: --site-db <site.db> or --site <address>.');
  }
  console.log(`Registry: ${mods.length} mod(s) from ${siteDb ?? site}${token ? '' : ' (no GITHUB_TOKEN: 60 GitHub reads an hour)'}`);
  const started = Date.now();
  const result = await buildIndex({ github: githubApi(token), mods, out, log: (m) => console.log(`  ${m}`) });
  console.log(`Index: ${result.mods} mod(s), ${result.releases} release(s), in ${((Date.now() - started) / 1000).toFixed(1)} s: ${out}`);
  if (result.problems.length) {
    console.log('Left out:');
    for (const p of result.problems) console.log(`  ${p.mod}${p.version ? ` ${p.version}` : ''}: ${p.message}`);
  }
} catch (err) {
  console.error(`The index could not be built: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
