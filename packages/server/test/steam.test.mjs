// Connect Steam (src/steam.ts): Steam's OpenID sign-in confirmed with Steam, then whether Cyberpunk 2077 is in the
// library, against a stand-in for Steam.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { fakeTenant, ORIGIN, signIn, start } from './helpers.mjs';

const KEY = 'steam-key-for-tests';
const STEAM_ID = '76561197960287930';

/** A stand-in for steamcommunity.com's OpenID and api.steampowered.com. */
function fakeSteam() {
  const s = {
    valid: true,
    library: 'owns', // owns, not, private
    persona: '<b>V</b>',
    calls: [],
    async fetch(url, init = {}) {
      const u = new URL(String(url));
      s.calls.push(`${init.method ?? 'GET'} ${u.host}${u.pathname}`);
      if (u.host === 'steamcommunity.com' && u.pathname === '/openid/login' && init.method === 'POST') {
        const p = new URLSearchParams(String(init.body));
        assert.equal(p.get('openid.mode'), 'check_authentication');
        return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${s.valid}\n`);
      }
      if (u.host === 'api.steampowered.com') {
        assert.equal(u.searchParams.get('key'), KEY);
        if (u.pathname === '/ISteamUser/GetPlayerSummaries/v2/') {
          return Response.json({ response: { players: [{ steamid: u.searchParams.get('steamids'), personaname: s.persona }] } });
        }
        if (u.pathname === '/IPlayerService/GetOwnedGames/v1/') {
          assert.equal(u.searchParams.get('steamid'), STEAM_ID);
          if (s.library === 'private') return Response.json({ response: {} });
          return Response.json({ response: { game_count: 2, games: [{ appid: 10 }, ...(s.library === 'owns' ? [{ appid: 1091500 }] : [])] } });
        }
      }
      return new Response('not found', { status: 404 });
    },
  };
  return s;
}

/** What Steam sends the browser back with, for the return address the site asked for. */
function steamAnswer(returnTo, { steamId = STEAM_ID, mode = 'id_res', age = 0, change = {} } = {}) {
  const claimed = `https://steamcommunity.com/openid/id/${steamId}`;
  const q = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': mode,
    'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': claimed,
    'openid.identity': claimed,
    'openid.return_to': returnTo,
    'openid.response_nonce': `${new Date(Date.now() - age).toISOString().slice(0, 19)}Zx1y2z3`,
    'openid.assoc_handle': '1234567890',
    'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig': 'c2lnbmF0dXJl',
    ...change,
  });
  // The return address's own query (the state) comes first, as Steam sends it.
  return `${returnTo}&${q}`.replace('https://edgemods.test', '');
}

describe('Connect Steam', () => {
  let t, tenant, steam;
  before(async () => {
    tenant = fakeTenant();
    steam = fakeSteam();
    t = await start({ tenant, steamApiKey: KEY, steamFetch: (u, i) => steam.fetch(u, i) });
  });
  after(() => t.close());

  /** Starts Connect Steam: the session's cookies for the way back, and the return address Steam is given. */
  const connect = async (cookie) => {
    const go = await t.get('/steam/connect', { headers: { cookie } });
    assert.equal(go.status, 302);
    const to = new URL(go.headers.get('location'));
    assert.equal(`${to.origin}${to.pathname}`, 'https://steamcommunity.com/openid/login');
    assert.equal(to.searchParams.get('openid.mode'), 'checkid_setup');
    assert.equal(to.searchParams.get('openid.realm'), 'https://edgemods.test/');
    const state = go.headers.getSetCookie().find((c) => c.startsWith('edgemods_steam=')).split(';')[0];
    return { cookies: `${cookie}; ${state}`, returnTo: to.searchParams.get('openid.return_to') };
  };
  const back = async (cookies, path) => {
    const res = await t.get(path, { headers: { cookie: cookies } });
    assert.equal(res.status, 303);
    return new URL(res.headers.get('location'), 'https://edgemods.test').searchParams.get('note');
  };
  const post = (cookie, path, origin = ORIGIN) => t.get(path, { method: 'POST', headers: { cookie, origin, 'content-type': 'application/x-www-form-urlencoded' }, body: '' });
  const page = async (cookie) => (await t.get('/me?tab=profile', { headers: { cookie } })).text();

  test('connects a Steam account Steam confirms, and finds the game in its library', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|s1', name: 'S', email: 's1@example.com', email_verified: true }, { method: 'google', username: 'steamer1' });
    assert.match(await page(cookie), /Connect Steam/);
    const { cookies, returnTo } = await connect(cookie);
    assert.match(returnTo, /^https:\/\/edgemods\.test\/steam\/callback\?state=/);
    assert.equal(await back(cookies, steamAnswer(returnTo)), 'steam-owned');
    const html = await page(cookie);
    assert.match(html, /Cyberpunk 2077 is in your library/);
    assert.match(html, /&lt;b&gt;V&lt;\/b&gt;/, 'the Steam name is the person\'s own text, escaped');
    assert.match(html, new RegExp(`steamcommunity\\.com/profiles/${STEAM_ID}`));
    const data = await (await t.get('/me/data', { headers: { cookie } })).json();
    assert.equal(data.steam.steamId, STEAM_ID);
    assert.equal(data.steam.ownsCyberpunk2077, 1);
  });

  test('says when Steam hides the games, and Check again asks once more', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|s2', name: 'S', email: 's2@example.com', email_verified: true }, { method: 'google', username: 'steamer2' });
    steam.library = 'private';
    const { cookies, returnTo } = await connect(cookie);
    assert.equal(await back(cookies, steamAnswer(returnTo, { steamId: '76561197960287931' })), 'steam-check-failed', 'the stand-in only knows one SteamID');
    // With the right account: the games are private, then public.
    await post(cookie, '/me/steam/disconnect');
    const again = await connect(cookie);
    await t.site.db.prepare('DELETE FROM steam_links WHERE steam_id = ?').run(STEAM_ID);
    assert.equal(await back(again.cookies, steamAnswer(again.returnTo)), 'steam-private');
    assert.match(await page(cookie), /Steam did not show your games/);
    steam.library = 'not';
    assert.equal(new URL((await post(cookie, '/me/steam/check')).headers.get('location'), ORIGIN).searchParams.get('note'), 'steam-not-owned');
    assert.match(await page(cookie), /Steam does not list Cyberpunk 2077/);
    steam.library = 'owns';
    assert.equal((await post(cookie, '/me/steam/check', 'https://evil.example')).status, 403, 'a cross-site form is refused');
    assert.equal(new URL((await post(cookie, '/me/steam/check')).headers.get('location'), ORIGIN).searchParams.get('note'), 'steam-owned');
  });

  test('refuses an answer Steam does not confirm, or one that is not this sign-in\'s', async () => {
    const { cookie } = await signIn(t, tenant, { sub: 'google-oauth2|s3', name: 'S', email: 's3@example.com', email_verified: true }, { method: 'google', username: 'steamer3' });
    const linked = () => t.site.db.prepare("SELECT count(*) AS n FROM steam_links l JOIN users u ON u.id = l.user_id WHERE u.username = 'steamer3'").get().n;
    let c = await connect(cookie);
    steam.valid = false;
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo, { steamId: '76561197960287932' })), 'steam-failed');
    steam.valid = true;
    c = await connect(cookie);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo, { change: { 'openid.return_to': 'https://elsewhere.example/steam/callback' } })), 'steam-failed', 'signed for another address');
    c = await connect(cookie);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo, { change: { 'openid.op_endpoint': 'https://steam.example/openid/login' } })), 'steam-failed', 'not from Steam');
    c = await connect(cookie);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo, { age: 60 * 60_000 })), 'steam-failed', 'an hour old');
    c = await connect(cookie);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo, { change: { 'openid.signed': 'signed,op_endpoint,claimed_id' } })), 'steam-failed', 'not fully signed');
    c = await connect(cookie);
    assert.equal(await back(cookie, steamAnswer(c.returnTo)), 'steam-expired', 'without the connection\'s own cookie');
    c = await connect(cookie);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo, { mode: 'cancel' })), 'steam-cancelled');
    assert.equal(linked(), 0);
    assert.match(await page(cookie), /Connect Steam/);
  });

  test('connects one Steam account to one EDGEmods account, and Disconnect deletes it', async () => {
    const { cookie: a } = await signIn(t, tenant, { sub: 'google-oauth2|s4', name: 'A', email: 's4@example.com', email_verified: true }, { method: 'google', username: 'steamer4' });
    const { cookie: b } = await signIn(t, tenant, { sub: 'google-oauth2|s5', name: 'B', email: 's5@example.com', email_verified: true }, { method: 'google', username: 'steamer5' });
    await t.site.db.prepare('DELETE FROM steam_links WHERE steam_id = ?').run(STEAM_ID);
    let c = await connect(a);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo)), 'steam-owned');
    c = await connect(b);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo)), 'steam-taken');
    assert.match(await page(b), /Connect Steam/);
    assert.equal(new URL((await post(a, '/me/steam/disconnect')).headers.get('location'), ORIGIN).searchParams.get('note'), 'steam-disconnected');
    assert.match(await page(a), /Connect Steam/);
    assert.equal((await (await t.get('/me/data', { headers: { cookie: a } })).json()).steam, undefined);
    c = await connect(b);
    assert.equal(await back(c.cookies, steamAnswer(c.returnTo)), 'steam-owned', 'free for another account once disconnected');
  });

  test('without a Steam Web API key it connects, and says it cannot look at the library', async () => {
    const plain = await start({ tenant, steamFetch: (u, i) => steam.fetch(u, i) });
    try {
      const { cookie } = await signIn(plain, tenant, { sub: 'google-oauth2|s6', name: 'S', email: 's6@example.com', email_verified: true }, { method: 'google', username: 'steamer6' });
      const go = await plain.get('/steam/connect', { headers: { cookie } });
      const state = go.headers.getSetCookie().find((x) => x.startsWith('edgemods_steam=')).split(';')[0];
      const returnTo = new URL(go.headers.get('location')).searchParams.get('openid.return_to');
      const before = steam.calls.length;
      const res = await plain.get(steamAnswer(returnTo, { steamId: '76561197960287933' }), { headers: { cookie: `${cookie}; ${state}` } });
      assert.equal(new URL(res.headers.get('location'), ORIGIN).searchParams.get('note'), 'steam-connected');
      assert.deepEqual(steam.calls.slice(before), ['POST steamcommunity.com/openid/login'], 'Steam confirmed the sign-in; the Web API was not asked');
      assert.match(await (await plain.get('/me?tab=profile', { headers: { cookie } })).text(), /cannot ask Steam about libraries yet/);
    } finally {
      await plain.close();
    }
  });
});
