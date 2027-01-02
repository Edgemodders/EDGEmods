// Themes (docs/themes.md): the picker in the footer and the account menu, POST /theme and its cookie, data-theme on
// <html> from the cookie, and the stylesheets that follow it.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const GITHUB = { sub: 'github|7001', nickname: 'Painter', name: 'Pai Nter', email: 'painter@example.com', email_verified: true };
const post = (body, headers = {}) => ({
  method: 'POST',
  headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams(body),
});
const themeOn = (h) => /<html lang="en" data-theme="([^"]+)">/.exec(h)?.[1];

describe('themes', () => {
  let t;
  let tenant;
  before(async () => {
    tenant = fakeTenant();
    tenant.profiles[GITHUB.sub] = GITHUB;
    t = await start({ tenant });
  });
  after(() => t.close());

  test('with no cookie, every page wears the Yellow HUD, and the footer offers both themes', async () => {
    const h = await t.text('/mods');
    assert.equal(themeOn(h), 'hud');
    const footer = h.slice(h.indexOf('<footer'));
    assert.match(footer, /<form class="themepick" method="post" action="\/theme">/);
    assert.match(footer, /<input type="hidden" name="return" value="\/mods">/);
    assert.match(footer, /<button type="submit" name="theme" value="hud" aria-pressed="true">Yellow HUD<\/button>/);
    assert.match(footer, /<button type="submit" name="theme" value="hud-red" aria-pressed="false">Red HUD<\/button>/);
  });

  test('the cookie picks the theme; anything unknown is the default', async () => {
    const red = await (await t.get('/mods/street-cred', { headers: { cookie: 'edgemods_theme=hud-red' } })).text();
    assert.equal(themeOn(red), 'hud-red');
    assert.match(red, /value="hud-red" aria-pressed="true">Red HUD/);
    assert.match(red, /value="hud" aria-pressed="false">Yellow HUD/);
    for (const cookie of ['edgemods_theme=pink', 'edgemods_theme="><script>', 'other=1']) {
      assert.equal(themeOn(await (await t.get('/', { headers: { cookie } })).text()), 'hud', cookie);
    }
  });

  test('POST /theme keeps the choice for a year and comes back to the page', async () => {
    const res = await t.get('/theme', post({ theme: 'hud-red', return: '/reviews?view=top' }));
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/reviews?view=top');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('edgemods_theme='));
    assert.equal(cookie, 'edgemods_theme=hud-red; Path=/; SameSite=Lax; Secure; Max-Age=31536000');
    // Back to yellow, and an unknown theme is the default.
    const back = await t.get('/theme', post({ theme: 'nope', return: '/' }));
    assert.match(back.headers.getSetCookie().join('\n'), /^edgemods_theme=hud;/m);
  });

  test('POST /theme: only back to this site, JSON for site.js, refused from another site', async () => {
    for (const bad of ['https://evil.test/', '//evil.test', '/auth/signout']) {
      assert.equal((await t.get('/theme', post({ theme: 'hud-red', return: bad }))).headers.get('location'), '/', bad);
    }
    const res = await t.get('/theme', post({ theme: 'hud-red' }, { accept: 'application/json' }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { theme: 'hud-red' });
    const cross = await t.get('/theme', post({ theme: 'hud-red', return: '/' }, { origin: 'https://evil.test' }));
    assert.equal(cross.status, 403);
    assert.equal(cross.headers.getSetCookie().length, 0);
  });

  test('the account menu has the picker too, and so does the header EDGEdb\'s pages fetch, back to their page', async () => {
    const { cookie } = await signIn(t, tenant, GITHUB);
    const page = await (await t.get('/mods', { headers: { cookie: `${cookie}; edgemods_theme=hud-red` } })).text();
    const menu = page.slice(page.indexOf('<details class="usermenu">'), page.indexOf('</details>'));
    assert.match(menu, /<div class="menutheme"><form class="themepick"[^>]*>.*value="hud-red" aria-pressed="true"/s);
    assert.equal(themeOn(page), 'hud-red');
    const header = await t.get('/api/v1/header?at=database&return=%2Fedgedb%2Fgraph%3Fcatalog%3Dstock251', { headers: { cookie: `${cookie}; edgemods_theme=hud-red` } });
    assert.equal(header.status, 200);
    const row = await header.text();
    assert.match(row, /<form class="themepick"[^>]*>.*name="return" value="\/edgedb\/graph\?catalog=stock251".*value="hud-red" aria-pressed="true"/s);
    // Only an EDGEdb page of this site; anything else goes back to EDGEdb's top.
    for (const bad of ['https%3A%2F%2Fevil.test%2Fedgedb%2F', '%2F%2Fevil.test%2Fedgedb%2F', '%2Fmods', '']) {
      const other = await (await t.get(`/api/v1/header?at=database&return=${bad}`, { headers: { cookie } })).text();
      assert.match(other, /name="return" value="\/edgedb\/"/, bad);
    }
  });

  test('the stylesheets follow data-theme: site.css and header.css default to yellow and carry the red theme', async () => {
    const site = await (await t.get('/assets/site.css')).text();
    const header = await (await t.get('/assets/header.css')).text();
    assert.match(site, /:root \{[^}]*--accent: #fcee0a;/);
    assert.match(site, /:root\[data-theme="hud-red"\] \{[^}]*--accent: #ff6158;/);
    // The header sets its own colours, so a page with no theme (EDGEdb's) gets the yellow ones.
    assert.match(header, /\.edgemods-header \{[^}]*--accent: #fcee0a;/);
    assert.match(header, /:root\[data-theme="hud-red"\] \.edgemods-header \{[^}]*--accent: #ff6158;/);
    // No rule names a hue: colours come from the roles (the theme blocks and the sub-bar's own fallbacks aside).
    for (const [name, css] of [['site.css', site], ['header.css', header]]) {
      assert.doesNotMatch(css, /var\(--(yellow|cyan|green|red)\)/, name);
    }
    assert.equal((await t.get('/assets/warn.svg')).status, 200);
  });
});
