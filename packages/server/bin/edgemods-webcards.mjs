#!/usr/bin/env node
// From the web, stored (docs/design.md, "Stored cards first, live search later"): the scheduled job that fills the
// cards, one Perplexity Search query per taxonomy entry (packages/format, searchQueries), on the machine that runs the
// website.
//
//   node packages/server/bin/edgemods-webcards.mjs fill --dry-run      the queries it would send, and their cost
//   node packages/server/bin/edgemods-webcards.mjs fill [--entry <key>] [--max <n>]
//   node packages/server/bin/edgemods-webcards.mjs list [--entry <key>] [--words <words>] [--json]
//
// It works on site.db in EDGEMODS_DATA (default ./data), as the website does, and may run while the website runs.
// `fill` needs EDGEMODS_PERPLEXITY_KEY; EDGEMODS_WEB_BLOCKED is the do-not-refer list (sites, comma separated). Nexus
// Mods is never kept. 80 searches a run; weekly to start (about 350 a month, under $2 at $5 per 1,000).
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { searchQueries } from '@edgemodders/edgemods-format';
import { SiteStore, WebCards, searchWeb } from '../dist/index.js';

const envFile = process.env.EDGEMODS_ENV_FILE ?? '.env';
if (existsSync(envFile)) {
  const before = { ...process.env };
  process.loadEnvFile(envFile);
  Object.assign(process.env, before);
}

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => rest.includes(`--${name}`);
const value = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const fail = (message) => { console.error(message); process.exit(1); };

const entry = value('entry');
const queries = searchQueries().filter((q) => !entry || q.entry === entry || q.entry.startsWith(`${entry}/`));
const max = value('max') ? Number(value('max')) : queries.length;

if (cmd === 'fill' && flag('dry-run')) {
  const chosen = queries.slice(0, max);
  for (const q of chosen) console.log(`${q.entry.padEnd(30)} ${q.query}`);
  console.log(`\n${chosen.length} searches, about $${(chosen.length * 0.005).toFixed(2)} at $5 per 1,000. Nothing was sent.`);
  process.exit(0);
}

const data = resolve(process.env.EDGEMODS_DATA ?? 'data');
const store = new SiteStore(join(data, 'site.db'));
const cards = new WebCards(store.db);

if (cmd === 'fill') {
  const key = process.env.EDGEMODS_PERPLEXITY_KEY?.trim();
  if (!key) fail('fill needs EDGEMODS_PERPLEXITY_KEY (or --dry-run to see the queries).');
  const blocked = (process.env.EDGEMODS_WEB_BLOCKED ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  let kept = 0;
  let removed = 0;
  let failed = 0;
  for (const q of queries.slice(0, max)) {
    try {
      const results = await searchWeb(q.query, { key });
      const r = cards.record(q.entry, results, blocked);
      kept += r.kept;
      removed += r.removed;
      console.log(`${q.entry}: ${results.length} found, ${r.kept} kept${r.leftOut.length ? `, ${r.leftOut.length} left out (${[...new Set(r.leftOut.map((x) => x.why))].join('; ')})` : ''}`);
    } catch (err) {
      failed++;
      console.error(`${q.entry}: ${err instanceof Error ? err.message : err}`);
      if (err?.status === 401) break;
    }
    // Gently: one search a second.
    await new Promise((res) => setTimeout(res, 1000));
  }
  const c = cards.counts();
  console.log(`\nDone: ${kept} kept in this run, ${removed} removed, ${failed} searches failed; ${c.shown} cards show now.`);
  process.exit(failed && !kept ? 1 : 0);
}

if (cmd === 'list') {
  const shown = cards.search({ words: value('words'), entries: entry ? [entry] : undefined, limit: 100 });
  if (flag('json')) console.log(JSON.stringify(shown, null, 1));
  else for (const c of shown) console.log(`${c.site.padEnd(24)} ${c.title}\n${''.padEnd(24)} ${c.url}  [${c.entries.join(', ')}]`);
  if (!flag('json')) console.log(`\n${shown.length} shown of ${cards.counts().shown}.`);
  process.exit(0);
}

fail('Usage: edgemods-webcards.mjs fill [--dry-run] [--entry <key>] [--max <n>] | list [--entry <key>] [--words <words>] [--json]');
