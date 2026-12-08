#!/usr/bin/env node
// The release check: one release of a mod on the EDGEmods registry (docs/registry.md, "The release check"). Used by
// .github/workflows/release-check.yml, by the website itself on a PC (EDGEMODS_RELEASE_CHECK=local), and by hand.
//
//   GITHUB_TOKEN=… node packages/checks/bin/release-check.mjs --mod <id> --version <1.2.0>
//     [--report report.md] [--result result.json] [--scanner <path to clamscan>] [--no-scan]
//     [--mod-repo owner/name]
//
// EDGEMODS_SITE and EDGEMODS_CHECKS_SECRET: the mod is looked up in that site's registry, and the result, passing or
// failing, is recorded there (the website then shows the release, or keeps showing the one before). On a PC both can
// sit in the checkout's .env, as for the website (EDGEMODS_ENV_FILE reads another file; the environment wins).
// Without a site, --mod-repo names the mod's repository and the check only reports; requirements on other EDGEmods
// mods then fail, as there is no registry to find them in.
// --no-scan leaves out the malware scan, allowed only for a site on this machine (localhost), for a PC without ClamAV.
// Exit code 0 when the release passed, 1 when it did not, 2 when the check could not run or finish (nothing recorded).
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { blocklistApi, clamav, githubApi, registryApi, registryOf, renderReport, runReleaseCheck, sendReleaseCheck } from '../dist/index.js';

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const stop = (message) => {
  console.error(`The release check could not run: ${message}`);
  process.exit(2);
};

const envFile = process.env.EDGEMODS_ENV_FILE ?? '.env';
if (!process.env.GITHUB_ACTIONS && existsSync(envFile)) {
  const before = { ...process.env };
  process.loadEnvFile(envFile);
  Object.assign(process.env, before);
}

const mod = arg('mod');
const version = arg('version');
const modRepo = arg('mod-repo');
if (!mod || !version) {
  console.error('usage: release-check --mod <id> --version <version> [--report file] [--result file] [--scanner clamscan] [--no-scan] [--mod-repo owner/name]');
  process.exit(2);
}

const { EDGEMODS_SITE: site, EDGEMODS_CHECKS_SECRET: secret } = process.env;
let siteUrl;
if (site) {
  try {
    siteUrl = new URL(site);
  } catch {
    stop(`EDGEMODS_SITE is not a web address: ${site}`);
  }
  if (!secret) stop('EDGEMODS_SITE is set but EDGEMODS_CHECKS_SECRET is not, so the registry cannot be asked.');
} else if (!modRepo) {
  stop('without EDGEMODS_SITE there is no registry to find the mod in: name its repository with --mod-repo owner/name to only report.');
}
const noScan = args.includes('--no-scan');
const local = siteUrl && ['localhost', '127.0.0.1', '[::1]'].includes(siteUrl.hostname);
if (noScan && site && !local) stop('--no-scan is only for a website on this machine (localhost). Every other site gets scanned releases.');

const github = githubApi(process.env.GITHUB_TOKEN);
let registry;
if (site) {
  registry = registryApi(site, secret);
} else {
  const repo = await github.repo(modRepo).catch((err) => stop(err.message));
  if (!repo) stop(`${modRepo} was not found on GitHub.`);
  registry = registryOf([{ id: mod, owner: repo.owner.login, entry: { schemaVersion: 1, repo: repo.htmlUrl, repoId: repo.id, ownerId: repo.owner.id } }]);
}

try {
  const result = await runReleaseCheck({
    github,
    registry,
    mod,
    version,
    scanner: noScan ? undefined : clamav(arg('scanner') ?? 'clamscan'),
    noScan,
    blocklist: site ? blocklistApi(site, secret) : undefined,
  });
  const report = renderReport(result);
  if (arg('report')) writeFileSync(arg('report'), report);
  if (arg('result')) writeFileSync(arg('result'), JSON.stringify(result, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  console.log(report);
  if (result.incomplete) {
    console.error('The release check could not finish, so nothing was recorded.');
    process.exit(2);
  }
  if (site && result.mod) {
    await sendReleaseCheck(site, secret, result);
    console.log(`The ${result.ok ? 'passing' : 'failing'} result is recorded on ${siteUrl.host}.`);
  } else if (site) {
    console.log(`Nothing recorded on ${siteUrl.host}: "${mod}" is not on its registry.`);
  }
  process.exit(result.ok ? 0 : 1);
} catch (err) {
  stop(err instanceof Error ? err.message : String(err));
}
