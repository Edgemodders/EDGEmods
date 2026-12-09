// The Editor (docs/editor.md): puts EDGEkit's theme beside a Code - OSS web build. It downloads the REDnode HUD theme
// at the version EDGEkit pins (EDGEkit's extensions.json) from Open VSX, checks its SHA-256 against Open VSX's, and
// unpacks the extension into <web build>/edgekit/rednode-hud-theme, where the site serves it as a built-in extension.
// node packages/server/editor/setup.mjs <web build folder>
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, resolve, sep } from 'node:path';
import { unzipSync } from 'fflate';

const THEME = { publisher: 'edgemodders', name: 'rednode-hud-theme', version: '0.3.1' };

const dir = process.argv[2] && resolve(process.argv[2]);
if (!dir || !existsSync(join(dir, 'out', 'vs', 'workbench', 'workbench.web.main.internal.js'))) {
  console.error('Usage: node editor/setup.mjs <web build folder>  (the vscode-web folder from `npm run gulp vscode-web-min`)');
  process.exit(1);
}

const base = `https://open-vsx.org/api/${THEME.publisher}/${THEME.name}/${THEME.version}/file`;
const file = `${THEME.publisher}.${THEME.name}-${THEME.version}`;
const get = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};
const vsix = await get(`${base}/${file}.vsix`);
const expected = new TextDecoder().decode(await get(`${base}/${file}.sha256`)).trim().split(/\s+/)[0].toLowerCase();
const actual = createHash('sha256').update(vsix).digest('hex');
if (actual !== expected) throw new Error(`${file}.vsix: SHA-256 ${actual}, Open VSX says ${expected}`);

const target = join(dir, 'edgekit', THEME.name);
rmSync(target, { recursive: true, force: true });
let count = 0;
for (const [path, data] of Object.entries(unzipSync(vsix))) {
  if (!path.startsWith('extension/') || path.endsWith('/')) continue;
  const out = normalize(join(target, path.slice('extension/'.length)));
  if (!out.startsWith(target + sep)) throw new Error(`${path} leaves the theme's folder`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, data);
  count++;
}
console.log(`${file}: ${count} files in ${target} (SHA-256 ${actual.slice(0, 12)}…, as Open VSX's)`);
