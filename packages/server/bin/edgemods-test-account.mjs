#!/usr/bin/env node
// A throwaway account for scripted hand tests on a PC's site (the owner's yes, 2026-12-29): a made-up person and a
// session written straight into this PC's site.db, so a script can run the steps that need someone signed in without
// a real account or any sign-in service. Never on the server: it refuses the server's data folder.
//
//   node packages/server/bin/edgemods-test-account.mjs add [--name <username>] [--admin]   prints the id and the cookie
//   node packages/server/bin/edgemods-test-account.mjs remove <id>               deletes the person and their sessions
//   node packages/server/bin/edgemods-test-account.mjs list                      the throwaway accounts there are
//
// The cookie goes in a browser as edgemods_session on http://localhost:8800 (or sent as a Cookie header). The person
// signs in with "Email and password" as far as the site can tell, is not an admin (their email is not verified) and
// has the username given, or Tester<4 hex>. With --admin their email counts as verified, so they are an admin on a
// site started with EDGEMODS_ADMINS set to that email (printed), and on no other. Removing them deletes their likes, reviews, deck and sessions, as deleting
// any account does; their downloads stay counted with no person.

import { createHash, randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { SESSION_COOKIE, SESSION_LIFE_MS, SiteStore } from '../dist/index.js';

const PREFIX = 'auth0|edgemods-test-';
const [command, ...rest] = process.argv.slice(2);
const data = resolve(process.env.EDGEMODS_DATA ?? 'data');
const fail = (text) => { console.error(`edgemods-test-account: ${text}`); process.exitCode = 1; };

if (data.replace(/\\/g, '/').startsWith('/var/lib/edgemods') || process.env.EDGEMODS_DOWNLOADS === 'nginx') {
  fail(`${data} looks like the server's data folder: throwaway accounts are for a PC's site only`);
} else if (!['add', 'remove', 'list'].includes(command)) {
  fail('add [--name <username>] | remove <id> | list');
} else {
  const site = new SiteStore(join(data, 'site.db'));
  if (command === 'add') {
    const i = rest.indexOf('--name');
    const tag = randomBytes(2).toString('hex');
    const username = i >= 0 ? rest[i + 1] : `Tester${tag}`;
    if (!/^[A-Za-z][A-Za-z0-9_]{2,19}$/.test(username ?? '')) {
      fail('--name takes 3 to 20 letters, digits or _, starting with a letter');
    } else {
      const id = `${PREFIX}${randomBytes(6).toString('hex')}`;
      const admin = rest.includes('--admin');
      const email = `${id.slice(6)}@example.invalid`;
      site.upsertUser({ id, name: `Throwaway tester ${tag}`, email, emailVerified: admin });
      if (!site.setUsername(id, username, 0)) {
        site.deleteUser(id);
        fail(`the username ${username} is taken`);
      } else {
        const sid = randomBytes(32).toString('base64url');
        site.createSession(createHash('sha256').update(sid).digest('hex'), id, SESSION_LIFE_MS);
        console.log(JSON.stringify({ id, username, email, ...(admin ? { admin: `start the site with EDGEMODS_ADMINS=${email}` } : {}), cookie: `${SESSION_COOKIE}=${sid}`, remove: `node packages/server/bin/edgemods-test-account.mjs remove "${id}"` }, null, 2));
      }
    }
  } else if (command === 'remove') {
    const id = rest[0] ?? '';
    if (!id.startsWith(PREFIX)) fail(`only throwaway accounts (${PREFIX}...) can be removed here`);
    else if (!site.user(id)) fail(`no account ${id}`);
    else {
      site.deleteUser(id);
      console.log(`removed ${id}`);
    }
  } else {
    const rows = site.db.prepare('SELECT id, username, created_at FROM users WHERE id LIKE ? ORDER BY created_at').all(`${PREFIX}%`);
    for (const r of rows) console.log(`${r.id}  ${r.username ?? '-'}  ${r.created_at}`);
    if (!rows.length) console.log('no throwaway accounts');
  }
}
