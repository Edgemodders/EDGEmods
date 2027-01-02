#!/usr/bin/env node
// News stories by hand, on the machine that runs the website. Stories are normally written in Admin › News; this adds
// stories written as files, in the order given (the last is the newest), under a person's name, as if they wrote them there.
//
//   node packages/server/bin/edgemods-news.mjs list
//   node packages/server/bin/edgemods-news.mjs add <story.md>... --author <username or GitHub login> [--publish] [--dry-run]
//
// A story file starts with a title and a summary between --- lines, then the story in markdown:
//
//   ---
//   title: Welcome to EDGEmods
//   summary: The card's and the home page's words.
//   ---
//   The story...
//
// A story whose title is on the site already is left alone, so running it again adds nothing twice. Without --publish
// the stories are drafts, for an admin to read and publish in Admin › News. Each one goes in the admin log.
// It works on site.db in EDGEMODS_DATA (default ./data), as the website does, and may run while the website runs.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { News, parseStory, SiteStore } from '../dist/index.js';

const envFile = process.env.EDGEMODS_ENV_FILE ?? '.env';
if (existsSync(envFile)) {
  const before = { ...process.env };
  process.loadEnvFile(envFile);
  Object.assign(process.env, before);
}

const [command, ...rest] = process.argv.slice(2);
const stop = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};
const option = (name) => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? rest[at + 1] : undefined;
};
const flag = (name) => rest.includes(`--${name}`);

const data = resolve(process.env.EDGEMODS_DATA ?? 'data');
const site = new SiteStore(join(data, 'site.db'));
const news = new News(site.db, data);

/** A story file's title, summary and markdown. */
export function readStoryFile(text) {
  const m = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return 'it does not start with a title and a summary between --- lines';
  const head = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) head[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, '$1');
  }
  return parseStory({ title: head.title, summary: head.summary, body: m[2] });
}

if (command === 'list') {
  const all = news.all();
  if (!all.length) console.log('No stories yet.');
  for (const s of all) console.log(`${s.id}  ${s.status.padEnd(9)} ${(s.publishedAt ?? s.updatedAt).slice(0, 16)}  /news/${s.slug}  by ${s.authorName}`);
} else if (command === 'add') {
  const valued = new Set(['--author']);
  const files = rest.filter((a, i) => !a.startsWith('--') && !valued.has(rest[i - 1]));
  const name = option('author');
  if (!files.length || !name) stop('usage: edgemods-news add <story.md>... --author <username or GitHub login> [--publish] [--dry-run]', 2);
  const people = site.db.prepare(`SELECT id, name, username FROM users WHERE status = 'active' AND (username_key = lower(?) OR lower(github_login) = lower(?))`).all(name, name);
  if (people.length !== 1) stop(people.length ? `"${name}" names ${people.length} accounts: use the username.` : `No active account has the username or GitHub login "${name}". They sign in once on the site first.`);
  const author = { id: people[0].id, name: people[0].username ?? people[0].name };
  const stories = files.map((file) => {
    const story = readStoryFile(readFileSync(file, 'utf8'));
    if (typeof story === 'string') stop(`${file}: ${story}`);
    return { file, story };
  });
  const taken = new Set(news.all().map((s) => s.title.toLowerCase()));
  for (const { file, story } of stories) {
    if (taken.has(story.title.toLowerCase())) {
      console.log(`left alone, on the site already: ${story.title}`);
      continue;
    }
    if (flag('dry-run')) {
      console.log(`would add${flag('publish') ? ' and publish' : ''}: ${story.title} (${file}, ${story.body.length} characters)`);
      continue;
    }
    const item = news.create(story, author);
    site.log(author.name, 'Wrote a news story', `${item.id}: ${item.title}`);
    if (flag('publish')) {
      news.setStatus(item.id, 'published');
      site.log(author.name, 'Published a news story', `${item.id}: ${item.title}`);
    }
    console.log(`${flag('publish') ? 'published' : 'draft'}: /news/${item.slug}  ${item.title}`);
  }
} else {
  stop('usage: edgemods-news list | add <story.md>... --author <username or GitHub login> [--publish] [--dry-run]', 2);
}
