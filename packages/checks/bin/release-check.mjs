#!/usr/bin/env node
// The release check: one release of a mod already on the registry, checked as the merge checks checked its first
// (docs/registry.md, "The release check"). Used by .github/workflows/release-check.yml, and on a PC for its own site.
//
//   GITHUB_TOKEN=… node packages/checks/bin/release-check.mjs --mod <id> --version <1.2.0>
//     [--repo Edgemodders/EDGEmods] [--base main] [--report report.md] [--result result.json]
//     [--scanner <path to clamscan>] [--no-scan]
//
// EDGEMODS_SITE and EDGEMODS_CHECKS_SECRET: the result, passing or failing, is recorded on that site (the website
// then shows the release, or keeps showing the one before). Without EDGEMODS_SITE it only reports. On a PC both can
// sit in the checkout's .env, as for the website (EDGEMODS_ENV_FILE reads another file; the environment wins).
// --no-scan leaves out the malware scan, allowed only for a site on this machine (localhost), for a PC without ClamAV.
// Exit code 0 when the release passed, 1 when it did not, 2 when the check could not run or finish (nothing recorded).
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { blocklistApi, clamav, githubApi, renderReport, runReleaseCheck, sendReleaseCheck } from '../dist/index.js';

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
const registry = arg('repo') ?? process.env.GITHUB_REPOSITORY ?? 'Edgemodders/EDGEmods';
if (!mod || !version) {
  console.error('usage: release-check --mod <id> --version <version> [--repo owner/name] [--base main] [--report file] [--result file] [--scanner clamscan] [--no-scan]');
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
  if (!secret) stop('EDGEMODS_SITE is set but EDGEMODS_CHECKS_SECRET is not, so the result cannot be recorded.');
}
const noScan = args.includes('--no-scan');
const local = siteUrl && ['localhost', '127.0.0.1', '[::1]'].includes(siteUrl.hostname);
if (noScan && site && !local) stop('--no-scan is only for a website on this machine (localhost). Every other site gets scanned releases.');

try {
  const result = await runReleaseCheck({
    github: githubApi(process.env.GITHUB_TOKEN),
    registry,
    baseRef: arg('base') ?? 'main',
    mod,
    version,
    scanner: noScan ? undefined : clamav(arg('scanner') ?? 'clamscan'),
    noScan,
    blocklist: site ? blocklistApi(site, secret) : undefined,
  });
  const report = renderReport(result, { release: true });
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
    console.log(`Nothing recorded on ${siteUrl.host}: the mod's registry file could not be read.`);
  }
  process.exit(result.ok ? 0 : 1);
} catch (err) {
  stop(err instanceof Error ? err.message : String(err));
}
