// Starting the release check for a mod's release, where EDGEMODS_RELEASE_CHECK says (docs/design.md, "Publishing on
// the website"): on GitHub's runner (release-check.yml, started with EDGEMODS_DISPATCH_TOKEN), on this machine (a
// PC: the check command, recording its result back here), or not at all (the hourly index rebuild starts it).

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Config } from './config.js';

const WORKFLOW_REPO = 'Edgemodders/EDGEmods';
const require = createRequire(import.meta.url);

export type StartCheck = (mod: string, version: string, githubToken: string) => Promise<void>;

/** `localSite` is this website's own address on this machine, known once it listens. */
export function releaseCheckStarter(config: Config, localSite: () => string, fetchFn: typeof fetch = fetch): StartCheck {
  return async (mod, version, githubToken) => {
    if (config.releaseCheck === 'off') return;
    if (config.releaseCheck === 'github') {
      if (!config.dispatchToken) throw new Error('EDGEMODS_RELEASE_CHECK is github but EDGEMODS_DISPATCH_TOKEN is not set');
      const res = await fetchFn(`https://api.github.com/repos/${WORKFLOW_REPO}/actions/workflows/release-check.yml/dispatches`, {
        method: 'POST',
        headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'edgemods', Authorization: `Bearer ${config.dispatchToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main', inputs: { mod, version } }),
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status} when asked to start the release check`);
      console.log(`Release check started on GitHub: ${mod} ${version}`);
      return;
    }
    if (!config.checksSecret) throw new Error('EDGEMODS_RELEASE_CHECK is local but EDGEMODS_CHECKS_SECRET is not set, so the result could not be recorded');
    const bin = join(dirname(require.resolve('@edgemodders/edgemods-checks')), '..', 'bin', 'release-check.mjs');
    if (!existsSync(bin)) throw new Error(`the release check command is not at ${bin}`);
    const scan = config.clamscan ? ['--scanner', config.clamscan] : ['--no-scan'];
    const child = spawn(process.execPath, ['--no-warnings', bin, '--mod', mod, '--version', version, ...scan], {
      env: { ...process.env, EDGEMODS_SITE: localSite(), EDGEMODS_CHECKS_SECRET: config.checksSecret, GITHUB_TOKEN: githubToken, EDGEMODS_ENV_FILE: join(config.dataDir, 'no-env-file') },
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    let err = '';
    child.stderr.on('data', (c: Buffer) => (err = (err + c.toString('utf8')).slice(-2000)));
    child.on('exit', (code) => {
      console.log(`Release check on this machine: ${mod} ${version} ${code === 0 ? 'passed' : code === 1 ? 'did not pass' : `could not finish${err ? `: ${err.trim()}` : ''}`}`);
    });
  };
}
