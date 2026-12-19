#!/usr/bin/env node
// Sends a fresh index.db to the EDGEmods website (the index handover, POST /api/v1/admin/index), signed with
// EDGEMODS_INDEX_SECRET together with the time, as the service checks it. Used by .github/workflows/index.yml.
//
//   EDGEMODS_INDEX_SECRET=... node packages/indexer/bin/edgemods-index-send.mjs <index.db> <site> [--unchecked <file>]
//
// --unchecked writes the releases the site has no release check for, one "<mod> <version>" per line, so the workflow
// can start the release check for each. Exits 1 if the site refused the index; the site keeps its current index then.
import { createHmac } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const flag = argv.indexOf('--unchecked');
const uncheckedFile = flag >= 0 ? argv[flag + 1] : undefined;
if (flag >= 0) argv.splice(flag, 2);
const [file, site] = argv;
const secret = process.env.EDGEMODS_INDEX_SECRET;
if (!file || !site) {
  console.error('Usage: edgemods-index-send <index.db> <site address>');
  process.exit(2);
}
if (!secret) {
  console.error('EDGEMODS_INDEX_SECRET is not set.');
  process.exit(2);
}
let url;
try {
  url = new URL('/api/v1/admin/index', site);
} catch {
  console.error(`Not a web address: ${site}`);
  process.exit(2);
}
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
  console.error(`The index goes over HTTPS only (or to this machine): ${site}`);
  process.exit(2);
}

const body = readFileSync(file);
const ts = String(Math.floor(Date.now() / 1000));
const signature = `sha256=${createHmac('sha256', secret).update(`${ts}.`).update(body).digest('hex')}`;
// Checked before the site writes anything: the time and the length alone.
const uploadSignature = `sha256=${createHmac('sha256', secret).update(`upload.${ts}.${body.length}`).digest('hex')}`;
try {
  const res = await fetch(url, {
    method: 'POST',
    body,
    redirect: 'error',
    headers: { 'content-type': 'application/vnd.sqlite3', 'x-edgemods-timestamp': ts, 'x-edgemods-signature': signature, 'x-edgemods-upload-signature': uploadSignature },
  });
  const text = await res.text();
  let answer;
  try { answer = JSON.parse(text); } catch { answer = { message: text.slice(0, 300) }; }
  if (!res.ok) {
    console.error(`${url.host} refused the index (${res.status}): ${answer.message ?? answer.error ?? ''}`);
    process.exit(1);
  }
  console.log(`${url.host} took the index: ${answer.mods} mod(s) shown (${answer.before} before), built ${answer.indexBuiltAt}.`);
  // Only well-formed ids and versions reach the workflow's shell.
  const unchecked = (Array.isArray(answer.unchecked) ? answer.unchecked : [])
    .filter((u) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(u?.mod) && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(u?.version));
  if (unchecked.length) console.log(`Releases with no release check yet: ${unchecked.map((u) => `${u.mod} ${u.version}`).join(', ')}.`);
  if (uncheckedFile) writeFileSync(uncheckedFile, unchecked.map((u) => `${u.mod} ${u.version}\n`).join(''));
} catch (err) {
  console.error(`Could not send the index to ${url.host}: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
