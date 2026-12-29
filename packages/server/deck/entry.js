// Browser Deck, the page at /deck (docs/browser-deck.md). Bundled by build-editor.mjs into public/deck.js.
// Everything from the site (mod names, summaries) is drawn with textContent, never as HTML.
import { strFromU8, unzipSync, zipSync } from 'fflate';
// The placement rules live in the checks package, which runs them in the release check too (BD3).
import { browserCannotWrite, needsEdgedeck, place } from '@edgemodders/edgemods-checks/dist/place.js';
import { deploy, KEEP, readManifest, resolve, sha256, undo } from './deploy.mjs';
import { reconcile, saved, snapshot } from './sync.mjs';

const root = document.getElementById('deck');
if (root) start(root);

function start(root) {
  const KEY = 'edgemods.deck.v1';
  const CACHE = 'browser-deck-v1';
  const keep = new Set([...KEEP].map((s) => s.toLowerCase()));
  const can = 'showDirectoryPicker' in window;
  const $ = (id) => document.getElementById(id);
  const els = {
    support: $('deck-support'), folder: $('deck-folder'), q: $('deck-q'), results: $('deck-results'), deploy: $('deck-deploy'),
    undo: $('deck-undo'), progress: $('deck-progress'), note: $('deck-note'), list: $('deck-list'), empty: $('deck-empty'),
    frameworks: $('deck-frameworks'), cache: $('deck-cache'), dialog: $('deck-dialog'), saved: $('deck-saved'),
  };

  /**
   * The deck as this browser keeps it. account, revision and synced: the account it was last saved with, that save's
   * revision and what was saved (sync.mjs). missing: EDGEmods could not give this release when the deck came from the
   * account.
   * @type {{ mods: { id: string, name: string, version: string, on: boolean, requires: string[], links: { name: string, url: string }[], size: number, needs?: string, plugins?: number, latest?: string, missing?: string }[], account?: string, revision?: number, synced?: string }}
   */
  let deck = loadDeck();
  let me = { signedIn: false, loading: true };
  /** The deck saved with the account (BD3): on once it was read for the person signed in. */
  const sync = { on: false, savedAt: null, problem: '', timer: undefined, busy: false };
  /** @type {{ handle: FileSystemDirectoryHandle, granted: boolean, game?: boolean, others?: string[] } | undefined} */
  let folder;
  let manifest;
  let busy = false;

  // ---- storage ----
  function loadDeck() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? '');
      if (d && Array.isArray(d.mods)) return d;
    } catch { /* none yet, or storage is off */ }
    return { mods: [] };
  }
  /** Keeps the deck in this browser and, for a signed-in player, saves it with the account when its saved part changed. */
  function saveDeck() {
    keepLocal();
    if (sync.on && snapshot(deck.mods) !== deck.synced) {
      clearTimeout(sync.timer);
      sync.timer = setTimeout(push, 600);
    }
  }
  function keepLocal() {
    try {
      localStorage.setItem(KEY, JSON.stringify(deck));
    } catch { /* storage off: the deck lasts this visit */ }
  }
  function idb() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open('browser-deck', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async function kv(key, value) {
    const db = await idb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', value === undefined ? 'readonly' : 'readwrite');
      const r = value === undefined ? tx.objectStore('kv').get(key) : tx.objectStore('kv').put(value, key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  // ---- the game folder ----
  function wrap(dir) {
    const base = (p) => p.slice(p.lastIndexOf('/') + 1);
    const parentOf = async (path, create) => {
      let d = dir;
      for (const part of path.split('/').slice(0, -1)) d = await d.getDirectoryHandle(part, { create });
      return d;
    };
    return {
      async read(path) {
        try {
          const file = await (await (await parentOf(path, false)).getFileHandle(base(path))).getFile();
          return new Uint8Array(await file.arrayBuffer());
        } catch (err) {
          if (err?.name === 'NotFoundError' || err?.name === 'TypeMismatchError') return undefined;
          throw err;
        }
      },
      async write(path, bytes) {
        const handle = await (await parentOf(path, true)).getFileHandle(base(path), { create: true });
        const w = await handle.createWritable();
        await w.write(bytes);
        await w.close();
      },
      async remove(path) {
        const parts = path.split('/');
        const name = parts.pop();
        const dirs = [dir];
        for (const p of parts) dirs.push(await dirs[dirs.length - 1].getDirectoryHandle(p));
        await dirs[dirs.length - 1].removeEntry(name);
        // Folders the deck emptied go too, not the game's own. A folder holding a hidden .dll refuses, and stays.
        for (let i = parts.length; i > 0; i--) {
          if (keep.has(parts.slice(0, i).join('/').toLowerCase())) break;
          try {
            await dirs[i - 1].removeEntry(parts[i - 1]);
          } catch {
            break;
          }
        }
      },
      async exists(path) {
        try {
          await (await parentOf(path, false)).getFileHandle(base(path));
          return true;
        } catch {
          return false;
        }
      },
      async isDir(path) {
        try {
          let d = dir;
          for (const part of path.split('/')) d = await d.getDirectoryHandle(part);
          return true;
        } catch {
          return false;
        }
      },
    };
  }

  async function connect(handle) {
    const granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
    folder = { handle, granted };
    if (granted) await look();
    render();
  }
  async function look() {
    const f = wrap(folder.handle);
    folder.game = await f.exists('bin/x64/Cyberpunk2077.exe');
    folder.others = [];
    if (await f.exists('edgedeck.deployment.json')) folder.others.push('EDGEdeck');
    if ((await f.exists('vortex.deployment.json')) || (await f.exists('archive/pc/mod/vortex.deployment.json'))) folder.others.push('Vortex');
    try {
      manifest = await readManifest(f);
    } catch (err) {
      manifest = undefined;
      say(`${err.message}. Browser Deck will not touch this folder's files until that file is moved away.`, 'warn');
    }
    folder.frameworks = [];
    for (const fw of FRAMEWORKS) {
      let found = false;
      for (const p of fw.signs) if (!found && await f.exists(p)) found = true;
      for (const p of fw.dirs ?? []) if (!found && await f.isDir(p)) found = true;
      folder.frameworks.push({ name: fw.name, found: found ? 'yes' : fw.unsure && await f.isDir(fw.unsure) ? 'unsure' : 'no' });
    }
  }
  // Each framework by a file only the framework itself brings and Chrome lets a page see: Chrome hides .dll files
  // from a page entirely (not listed; getFileHandle says "Name is not allowed"), so EDGEdeck's .dll signatures cannot
  // be used (EDGEweb's run, 2026-12-29). The files are from each framework's own release packaging: RED4ext's
  // CMakeLists.txt install rules and release.yml (its licence files; config.ini and logs come at the first start),
  // ArchiveXL's tools/dist compose-bundle.ps1, TweakXL's and Codeware's compose-data.ps1. A folder alone is no sign:
  // a mod's files make bin/x64/plugins/cyber_engine_tweaks and an Undo leaves it empty. `unsure`: a folder that
  // means the framework may be there with none of its visible files (an older build, a hand install), shown as
  // "can't tell" rather than a cross. Cyber Engine Tweaks and redscript have none: their files are visible.
  const FRAMEWORKS = [
    { name: 'RED4ext', signs: ['red4ext/LICENSE.txt', 'red4ext/THIRD_PARTY_LICENSES.txt', 'red4ext/config.ini'], dirs: ['red4ext/logs'], unsure: 'red4ext/plugins' },
    { name: 'Cyber Engine Tweaks', signs: ['bin/x64/plugins/cyber_engine_tweaks.asi'] },
    { name: 'redscript', signs: ['engine/tools/scc.exe'] },
    { name: 'ArchiveXL', signs: ['red4ext/plugins/ArchiveXL/Bundle/ArchiveXL.archive'], unsure: 'red4ext/plugins/ArchiveXL' },
    { name: 'TweakXL', signs: ['red4ext/plugins/TweakXL/Data/ExtraFlats.dat'], unsure: 'red4ext/plugins/TweakXL' },
    { name: 'Codeware', signs: ['red4ext/plugins/Codeware/Data/KnownHashes.txt'], unsure: 'red4ext/plugins/Codeware' },
  ];

  async function pick() {
    try {
      const handle = await window.showDirectoryPicker({ id: 'cyberpunk', mode: 'readwrite' });
      await kv('folder', handle).catch(() => {});
      manifest = undefined;
      await connect(handle);
    } catch (err) {
      if (err?.name !== 'AbortError') say(`Chrome would not open that folder: ${err?.message ?? err}. Folders under Program Files need EDGEdeck.`, 'warn');
    }
  }
  async function reconnect() {
    if ((await folder.handle.requestPermission({ mode: 'readwrite' })) === 'granted') {
      folder.granted = true;
      await look();
    }
    render();
  }

  // ---- the site ----
  async function getJSON(url) {
    const res = await fetch(url, { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && !(body && body.mods)) throw new Error(body?.error === 'not-found' ? 'EDGEmods has no such mod' : `The site answered ${res.status}`);
    return body;
  }

  async function addMod(id) {
    if (deck.mods.some((m) => m.id === id)) {
      say('That mod is already in your deck.');
      return;
    }
    let plan;
    try {
      plan = await getJSON(`/api/v1/mods/${encodeURIComponent(id)}/install-plan`);
    } catch (err) {
      say(`Could not add it: ${err.message}.`, 'warn');
      return;
    }
    const picked = plan.mods.find((m) => m.id === id);
    if (!picked) {
      say(`Could not add it: ${plan.problems?.[0] ?? 'EDGEmods has no release of it to add'}.`, 'warn');
      return;
    }
    const entryOf = (m) => entryFrom(plan, m, id);
    deck.mods.unshift(entryOf(picked));
    const missing = plan.mods.filter((m) => m.id !== id && !deck.mods.some((d) => d.id === m.id));
    saveDeck();
    render();
    if (missing.length && await ask(`${picked.name} needs ${missing.length === 1 ? 'another mod' : `${missing.length} more mods`}`,
      [`${missing.map((m) => m.name).join(', ')}. Add ${missing.length === 1 ? 'it' : 'them'} to your deck too?`, 'Added mods start off. Turning a mod on turns on what it needs.'], 'Add them')) {
      deck.mods.splice(1, 0, ...missing.map(entryOf));
      saveDeck();
    }
    say(`${picked.name} is in your deck, off. Turn it on, then Deploy.`);
    render();
  }

  /** A deck entry, off, for one of an install plan's mods; the links outside EDGEmods go with the mod the plan is for. */
  function entryFrom(plan, m, id) {
    return {
      id: m.id, name: m.name, version: m.version, on: false,
      requires: plan.mods.filter((r) => r.neededBy.includes(m.id)).map((r) => r.id),
      links: m.id === id ? plan.links.map((l) => ({ name: l.name, url: l.url })) : [],
      size: m.files.reduce((n, f) => n + f.size, 0),
      ...verdictOf(m),
    };
  }

  /**
   * What the release check says about a plan's mod (BD3), before anything downloads: why it needs EDGEdeck, and how
   * many game plugins it leaves to unzip. A check older than the question says nothing; the deploy finds out then.
   */
  function verdictOf(pm) {
    const b = pm?.browser;
    if (!b) return { needs: undefined, plugins: undefined };
    return b.deploys ? { needs: undefined, plugins: b.plugins || undefined } : { needs: b.needs || 'the release check found nothing the browser can install', plugins: undefined };
  }

  async function checkUpdates() {
    for (const m of deck.mods) {
      try {
        const mod = await getJSON(`/api/v1/mods/${encodeURIComponent(m.id)}`);
        m.latest = mod.version && mod.version !== m.version ? mod.version : undefined;
      } catch { /* gone from EDGEmods, or the network: leave it */ }
    }
    saveDeck();
    render();
  }

  // ---- the deck saved with the account (BD3) ----
  /** The deck entries for a saved list: this browser's where it has the same release, the rest from EDGEmods. */
  async function entriesFor(list) {
    return Promise.all(list.map(async (s) => {
      const have = deck.mods.find((m) => m.id === s.id && m.version === s.version);
      if (have) return { ...have, on: s.on };
      try {
        const plan = await getJSON(`/api/v1/mods/${encodeURIComponent(s.id)}/install-plan?version=${encodeURIComponent(s.version)}`);
        const pm = plan.mods.find((m) => m.id === s.id);
        if (pm) return { ...entryFrom(plan, pm, s.id), on: s.on };
      } catch { /* gone from EDGEmods, or the network */ }
      return { id: s.id, name: s.id, version: s.version, on: s.on, requires: [], links: [], size: 0, missing: `EDGEmods could not give ${s.version} of this mod` };
    }));
  }

  /** Takes a saved list as this browser's deck, as saved at that revision. */
  async function adopt(list, revision, savedAt) {
    deck.mods = await entriesFor(list);
    Object.assign(deck, { account: me.id, revision, synced: snapshot(list) });
    sync.savedAt = savedAt;
    keepLocal();
  }

  /** Reads the account's deck when the page opens signed in, and settles it with this browser's (sync.mjs). */
  async function openAccount() {
    let server;
    try {
      server = await getJSON('/api/v1/me/deck');
    } catch (err) {
      sync.problem = `${err.message}`;
      return;
    }
    sync.on = true;
    sync.savedAt = server.savedAt;
    const r = reconcile(deck, server, me.id);
    if (r.action === 'adopt') {
      await adopt(r.mods, server.revision, server.savedAt);
      if (r.lost) say('Your deck was changed in another browser, so this is that deck now. Changes made here since its last save were not kept.', 'warn');
    } else if (r.action === 'merge') {
      deck.mods = await entriesFor(r.mods);
      Object.assign(deck, { account: me.id, revision: r.base, synced: snapshot(server.mods) });
      keepLocal();
      await push();
      say(`${r.added === 1 ? 'A mod' : `${r.added} mods`} from this browser's deck joined the deck saved with your account, at the bottom of the list.`);
    } else if (r.action === 'push') {
      const first = !deck.account;
      Object.assign(deck, { account: me.id, revision: r.base, synced: r.base ? deck.synced : undefined });
      await push();
      if (first) say('Your deck is now saved with your account: sign in on another computer and it is there too.');
    } else {
      Object.assign(deck, { account: me.id, revision: server.revision, synced: snapshot(server.mods) });
      keepLocal();
    }
  }

  /** Saves the deck with the account, from the revision this browser last saw. */
  async function push() {
    clearTimeout(sync.timer);
    if (!sync.on) return;
    if (sync.busy) {
      sync.timer = setTimeout(push, 600);
      return;
    }
    sync.busy = true;
    const list = saved(deck.mods);
    try {
      const res = await fetch('/api/v1/me/deck', {
        method: 'PUT', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ mods: list, revision: deck.revision ?? 0 }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        Object.assign(deck, { account: me.id, revision: body.revision, synced: JSON.stringify(list) });
        sync.savedAt = body.savedAt;
        sync.problem = '';
        keepLocal();
      } else if (res.status === 409) {
        await adopt(body.mods ?? [], body.revision, body.savedAt);
        sync.problem = '';
        say('Your deck was changed in another browser, so this is that deck now. The change you just made was not kept.', 'warn');
      } else if (res.status === 401) {
        sync.on = false;
        me = { signedIn: false };
        sync.problem = 'you are signed out';
      } else {
        sync.problem = body.message ?? `the site answered ${res.status}`;
      }
    } catch {
      sync.problem = 'EDGEmods did not answer';
    } finally {
      sync.busy = false;
      render();
    }
  }

  /** Back on the page after a while: takes the account's deck if another browser saved it meanwhile. */
  async function refresh() {
    if (!sync.on || sync.busy || busy || snapshot(deck.mods) !== deck.synced) return;
    const server = await getJSON('/api/v1/me/deck').catch(() => undefined);
    if (!server || server.revision === deck.revision || sync.busy || snapshot(deck.mods) !== deck.synced) return;
    await adopt(server.mods, server.revision, server.savedAt);
    render();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  // A window brought to the front while both were in view never changes its visibility (EDGEweb's run, 2026-12-29).
  window.addEventListener('focus', () => refresh());

  // ---- search ----
  let searchTimer;
  let searchFor = '';
  els.q.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 200);
  });
  els.q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideResults();
    if (e.key === 'Enter') {
      e.preventDefault();
      els.results.querySelector('button:not([disabled])')?.click();
    }
  });
  document.addEventListener('click', (e) => {
    if (!els.results.contains(e.target) && e.target !== els.q) hideResults();
  });
  function hideResults() {
    els.results.hidden = true;
  }
  async function search() {
    const q = els.q.value.trim();
    searchFor = q;
    if (!q) return hideResults();
    let found;
    try {
      found = await getJSON(`/api/v1/mods?q=${encodeURIComponent(q)}`);
    } catch {
      return;
    }
    if (searchFor !== q) return;
    els.results.replaceChildren();
    const cards = (found.cards ?? []).slice(0, 8);
    if (!cards.length) els.results.append(el('li', { class: 'none' }, 'No mods match.'));
    for (const c of cards) {
      const inDeck = deck.mods.some((m) => m.id === c.id);
      const add = el('button', { type: 'button', class: 'btn sm', ...(inDeck ? { disabled: '' } : {}) }, inDeck ? 'In your deck' : 'Add');
      add.addEventListener('click', () => {
        hideResults();
        els.q.value = '';
        addMod(c.id);
      });
      els.results.append(el('li', {},
        el('div', {}, el('b', {}, c.name), el('span', { class: 'dim' }, ` v${c.version} · ${c.author}${c.browser === false ? ' · needs EDGEdeck' : ''}`), el('p', {}, c.summary)),
        c.checking ? el('span', { class: 'dim' }, 'Being checked') : add));
    }
    els.results.hidden = false;
  }

  // ---- deploy ----
  async function downloadFile(file) {
    const key = `/__browser-deck/${file.sha256 ?? encodeURIComponent(file.download)}`;
    const cache = await caches.open(CACHE).catch(() => undefined);
    const hit = await cache?.match(key);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
    // The site's own address, whatever host the plan names: the page fetches only from its own site.
    const res = await fetch(new URL(file.download).pathname, { credentials: 'same-origin', headers: { 'x-browser-deck': '1' } });
    if (!res.ok) throw new Error(`${file.name} did not download (the site answered ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (file.sha256 && (await sha256(bytes)) !== file.sha256) throw new Error(`${file.name} is not the file EDGEmods checked, so it was not used`);
    await cache?.put(key, new Response(bytes, { headers: { 'x-size': String(bytes.byteLength) } })).catch(() => {});
    return bytes;
  }
  async function isCached(file) {
    const cache = await caches.open(CACHE).catch(() => undefined);
    return Boolean(await cache?.match(`/__browser-deck/${file.sha256 ?? encodeURIComponent(file.download)}`));
  }

  /** A mod's files from its downloads: where each goes, what the browser cannot write, or why it needs EDGEdeck. */
  function prepare(m, downloads) {
    const entries = {};
    const folders = [];
    for (const { file, bytes } of downloads) {
      if (/\.zip$/i.test(file.name)) {
        for (const [raw, data] of Object.entries(unzipSync(bytes))) {
          const path = raw.replace(/\\/g, '/');
          if (path.endsWith('/')) folders.push(path);
          else entries[path] = data;
        }
      } else if (/\.(7z|rar)$/i.test(file.name)) {
        return { needs: `${file.name} is not a zip, and Browser Deck unpacks zips only` };
      } else {
        entries[file.name] = bytes;
      }
    }
    const result = place([...Object.keys(entries), ...folders], m.name, (p) => strFromU8(entries[p]));
    const needs = needsEdgedeck(result);
    if (needs) return { needs };
    const files = [];
    const leftovers = [];
    for (const p of result.placements) (browserCannotWrite(p.to) ? leftovers : files).push({ to: p.to, bytes: entries[p.from] });
    return { files, leftovers, unplaced: result.unplaced };
  }

  async function runDeploy() {
    if (busy || !folder?.granted || !manifest) return;
    if (!me.signedIn) {
      await ask('Sign in to deploy', ['Downloads need an EDGEmods account, like every download on the site.'], 'Sign in', '/signin?return=%2Fdeck');
      return;
    }
    const on = deck.mods.filter((m) => m.on && !m.needs && !m.missing);
    const deployed = new Map(manifest.mods.map((m) => [m.id, m.version]));
    const coming = on.filter((m) => deployed.get(m.id) !== m.version);
    const going = manifest.mods.filter((d) => !on.some((m) => m.id === d.id));
    busy = true;
    render();
    try {
      progress('Asking EDGEmods for the files…');
      const plans = [];
      for (const m of on) {
        const plan = await getJSON(`/api/v1/mods/${encodeURIComponent(m.id)}/install-plan?version=${encodeURIComponent(m.version)}`);
        const pm = plan.mods.find((x) => x.id === m.id);
        if (!pm || pm.files.some((f) => !f.download)) throw new Error(`${m.name} ${m.version} has nothing to download yet${plan.problems?.length ? `: ${plan.problems[0]}` : ''}`);
        plans.push({ m, files: pm.files });
      }
      let toDownload = 0;
      for (const p of plans) for (const f of p.files) if (!(await isCached(f))) toDownload += f.size;
      progress();
      const lines = [];
      const sentence = [`${coming.length} ${coming.length === 1 ? 'mod' : 'mods'} in`, `${going.length} out`, toDownload ? `${size(toDownload)} to download` : 'nothing to download'].join(', ');
      lines.push(`${sentence}.`);
      if (!coming.length && !going.length) lines.push('Every mod that is on is in the game already; Deploy checks its files again.');
      if (!manifest.files.length && folder.others?.length) lines.push(`${folder.others.join(' and ')} also ${folder.others.length > 1 ? 'manage' : 'manages'} mods in this folder. Two managers in one folder can undo each other's work.`);
      if (!(await ask('Deploy', lines, 'Deploy'))) return;

      const prepared = [];
      const leftovers = [];
      const notes = [];
      let i = 0;
      for (const { m, files } of plans) {
        const downloads = [];
        for (const file of files) {
          progress(`Downloading ${m.name}: ${file.name} (${size(file.size)})`, ++i / (plans.length * 2));
          downloads.push({ file, bytes: await downloadFile(file) });
        }
        const p = prepare(m, downloads);
        if (p.needs) {
          m.needs = p.needs;
          notes.push(`${m.name} needs EDGEdeck: ${p.needs}. It stays in your deck and is not deployed.`);
          continue;
        }
        if (p.leftovers.length) leftovers.push({ m, files: p.leftovers });
        if (p.unplaced.length) notes.push(`${m.name}: ${p.unplaced.length} ${p.unplaced.length === 1 ? 'file has' : 'files have'} no place in the game and ${p.unplaced.length === 1 ? 'was' : 'were'} left out.`);
        prepared.push({ id: m.id, name: m.name, version: m.version, files: p.files });
      }
      saveDeck();
      const { files, conflicts } = resolve(prepared);
      const result = await deploy(wrap(folder.handle), files, {
        mods: prepared,
        onStep: (done, total, path) => progress(`Writing ${path}`, 0.5 + (done / Math.max(total, 1)) / 2),
      });
      manifest = result.manifest;
      const lost = new Map();
      for (const c of conflicts) lost.set(`${c.winner}>${c.loser}`, (lost.get(`${c.winner}>${c.loser}`) ?? 0) + 1);
      for (const [pair, n] of lost) {
        const [w, l] = pair.split('>').map((id) => deck.mods.find((m) => m.id === id)?.name ?? id);
        notes.push(`${w} wins over ${l} for ${n} ${n === 1 ? 'file' : 'files'}: it is higher in the list.`);
      }
      progress();
      say(`Deployed: ${result.written} ${result.written === 1 ? 'file' : 'files'} written, ${result.removed} removed${result.same ? `, ${result.same} already in place` : ''}.`, 'ok', [...notes, ...result.problems]);
      if (leftovers.length) offerLeftovers(leftovers);
    } catch (err) {
      progress();
      if (err.manifest) manifest = err.manifest;
      say(`Deploy stopped: ${err.message}. The manifest says what is in the game now.`, 'warn', err.problems ?? []);
    } finally {
      busy = false;
      await look().catch(() => {});
      render();
    }
  }

  function offerLeftovers(leftovers) {
    const zipped = zipSync(Object.fromEntries(leftovers.flatMap(({ files }) => files.map((f) => [f.to, f.bytes]))));
    const a = el('a', { class: 'btn sm', download: 'game-plugins.zip', href: URL.createObjectURL(new Blob([zipped], { type: 'application/zip' })) }, 'Download the game plugins (zip)');
    const names = leftovers.map(({ m }) => m.name).join(', ');
    els.note.append(el('div', { class: 'deck-left' },
      el('p', {}, `Chrome will not write .dll files, so ${names} ${leftovers.length === 1 ? 'has' : 'have'} game plugins left for you. Unzip this into the game folder. Browser Deck cannot remove them later: delete them by hand, or use EDGEdeck.`),
      a));
  }

  async function runUndo() {
    if (busy || !folder?.granted || !manifest?.files.length) return;
    if (!(await ask('Undo deploy', [`Takes out every file Browser Deck put in the game (${manifest.files.length}) and puts back what it replaced. Your deck stays as it is.`], 'Undo deploy'))) return;
    busy = true;
    render();
    try {
      const result = await undo(wrap(folder.handle), { onStep: (done, total, path) => progress(`Removing ${path}`, done / total) });
      say(`Undone: ${result.removed} ${result.removed === 1 ? 'file' : 'files'} taken out.`, 'ok', result.problems);
    } catch (err) {
      say(`Undo stopped: ${err.message}.`, 'warn');
    } finally {
      busy = false;
      progress();
      await look().catch(() => {});
      render();
    }
  }

  // ---- drawing ----
  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    for (const c of children) if (c !== undefined && c !== null && c !== false) e.append(c);
    return e;
  }
  function size(n) {
    if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
    if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
    return `${Math.max(1, Math.round(n / 1024))} KB`;
  }
  function say(text, kind = '', lines = []) {
    els.note.replaceChildren(el('p', { class: kind }, text), ...(lines.length ? [el('ul', {}, ...lines.map((l) => el('li', {}, l)))] : []));
    els.note.hidden = false;
  }
  function progress(text, part) {
    els.progress.hidden = !text;
    if (!text) return;
    els.progress.replaceChildren(el('span', {}, text), el('progress', part === undefined ? {} : { max: '1', value: String(part) }));
  }
  function ask(title, lines, ok, href) {
    const d = els.dialog;
    d.replaceChildren(el('form', { method: 'dialog' },
      el('h2', {}, title), ...lines.map((l) => el('p', {}, l)),
      el('div', { class: 'actions' },
        href ? el('a', { class: 'btn go', href }, ok) : el('button', { class: 'btn go', value: 'ok' }, ok),
        el('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
    d.showModal();
    return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true }));
  }

  function statusOf(m) {
    const deployed = manifest?.mods.find((d) => d.id === m.id);
    if (m.missing) return ['Not on EDGEmods now', 'warn', m.missing];
    if (m.needs) return ['Needs EDGEdeck', 'warn', m.needs];
    if (!m.on) return deployed ? ['Comes out at the next deploy', 'soon'] : ['Off', 'off'];
    if (!deployed) return ['Not deployed yet', 'soon'];
    if (deployed.version !== m.version) return [`${deployed.version} in the game, ${m.version} at the next deploy`, 'soon'];
    return ['In the game', 'ok'];
  }

  function turn(m, on) {
    m.on = on;
    const added = [];
    const absent = [];
    if (on) {
      const walk = (x) => {
        for (const id of x.requires) {
          const r = deck.mods.find((d) => d.id === id);
          if (!r) absent.push(id);
          else if (!r.on) {
            r.on = true;
            added.push(r.name);
            walk(r);
          }
        }
      };
      walk(m);
    }
    saveDeck();
    if (added.length) say(`${m.name} needs ${added.join(', ')}, so ${added.length === 1 ? 'it is' : 'they are'} on too.`);
    if (absent.length) say(`${m.name} needs ${absent.join(', ')}, which ${absent.length === 1 ? 'is' : 'are'} not in your deck.`, 'warn');
    render();
  }

  function render() {
    // The folder
    els.folder.replaceChildren();
    if (!can) {
      els.folder.append(el('p', {}, window.isSecureContext
        ? 'Browser Deck writes to your game folder with a feature only Chrome and Edge have on a computer. You can build your deck here; open this page in Chrome or Edge to deploy it.'
        : 'Browser Deck can write to your game folder only from a secure address: https, or http://localhost on this PC. You can build your deck here.'));
    } else if (!folder) {
      const b = el('button', { type: 'button', class: 'btn go' }, 'Pick your game folder');
      b.addEventListener('click', pick);
      els.folder.append(el('div', { class: 'deck-folder-row' }, b,
        el('p', {}, 'The folder with bin, archive and r6 in it, such as Steam\'s …\\steamapps\\common\\Cyberpunk 2077. Chrome asks whether EDGEmods may edit it. Folders under Program Files cannot be used: EDGEdeck can.')));
    } else if (!folder.granted) {
      const b = el('button', { type: 'button', class: 'btn go' }, `Reconnect ${folder.handle.name}`);
      b.addEventListener('click', reconnect);
      const other = el('button', { type: 'button', class: 'btn' }, 'Pick another folder');
      other.addEventListener('click', pick);
      els.folder.append(el('div', { class: 'deck-folder-row' }, b, other, el('p', {}, 'Chrome asks again at each visit before the page may change your game folder.')));
    } else {
      const change = el('button', { type: 'button', class: 'btn sm' }, 'Change');
      change.addEventListener('click', pick);
      els.folder.append(el('div', { class: 'deck-folder-row' },
        el('span', { class: 'label' }, 'Game folder'), el('b', {}, folder.handle.name),
        el('span', { class: folder.game ? 'ok' : 'warn' }, folder.game ? 'Cyberpunk 2077 found' : 'No Cyberpunk2077.exe in bin\\x64: is this the game folder?'),
        change));
      if (folder.others?.length) els.folder.append(el('p', { class: 'warn' }, `${folder.others.join(' and ')} also manage${folder.others.length > 1 ? '' : 's'} mods in this folder. Browser Deck only ever removes files it wrote itself.`));
    }
    els.folder.classList.toggle('connected', Boolean(folder?.granted && folder.game));

    // The list
    els.list.replaceChildren();
    els.empty.hidden = deck.mods.length > 0;
    deck.mods.forEach((m, i) => {
      const box = el('input', { type: 'checkbox', 'aria-label': `${m.name} on` });
      box.checked = m.on;
      box.disabled = busy;
      box.addEventListener('change', () => turn(m, box.checked));
      const [status, kind, why] = statusOf(m);
      const up = el('button', { type: 'button', class: 'ico', title: 'Higher: wins when two mods ship the same file', 'aria-label': `Move ${m.name} up` }, '▲');
      const down = el('button', { type: 'button', class: 'ico', title: 'Lower', 'aria-label': `Move ${m.name} down` }, '▼');
      const out = el('button', { type: 'button', class: 'ico', title: 'Take out of the deck', 'aria-label': `Take ${m.name} out of the deck` }, '✕');
      up.disabled = busy || i === 0;
      down.disabled = busy || i === deck.mods.length - 1;
      out.disabled = busy;
      up.addEventListener('click', () => move(i, -1));
      down.addEventListener('click', () => move(i, 1));
      out.addEventListener('click', () => {
        deck.mods.splice(i, 1);
        saveDeck();
        render();
      });
      let update;
      if (m.latest) {
        update = el('button', { type: 'button', class: 'btn sm' }, `Update to ${m.latest}`);
        update.addEventListener('click', async () => {
          m.version = m.latest;
          m.latest = undefined;
          Object.assign(m, { needs: undefined, plugins: undefined, missing: undefined });
          try {
            const plan = await getJSON(`/api/v1/mods/${encodeURIComponent(m.id)}/install-plan?version=${encodeURIComponent(m.version)}`);
            Object.assign(m, verdictOf(plan.mods.find((x) => x.id === m.id)));
          } catch { /* the deploy finds out */ }
          saveDeck();
          render();
        });
      }
      const needs = m.requires.map((id) => deck.mods.find((d) => d.id === id)?.name ?? id);
      els.list.append(el('li', { class: `deck-row${m.on ? ' on' : ''}` },
        el('span', { class: 'n mono' }, String(i + 1).padStart(2, '0')),
        box,
        el('div', { class: 'what' },
          el('a', { href: `/mods/${encodeURIComponent(m.id)}` }, m.name),
          el('span', { class: 'meta mono' }, `v${m.version} · ${size(m.size)}${needs.length ? ` · needs ${needs.join(', ')}` : ''}`),
          ...m.links.map((l) => el('span', { class: 'meta' }, 'Also needs ', el('a', { href: l.url, rel: 'noopener', target: '_blank' }, l.name), ' (not on EDGEmods)')),
          ...(m.missing ? [el('span', { class: 'meta' }, `${m.missing} now: it stays in your deck and is not deployed. Take it out, or update it if a newer version is offered.`)] : []),
          ...(m.needs ? [el('span', { class: 'meta' }, `Needs EDGEdeck: ${m.needs}.`)] : []),
          ...(m.plugins ? [el('span', { class: 'meta' }, `${m.plugins === 1 ? 'A game plugin (.dll)' : `${m.plugins} game plugins (.dll)`} to unzip by hand after deploying: Chrome will not write them.`)] : [])),
        el('div', { class: `dst ${kind}`, ...(why ? { title: why } : {}) }, status, update),
        el('div', { class: 'moves' }, up, down, out)));
    });

    // Buttons
    const ready = Boolean(folder?.granted && manifest);
    els.deploy.disabled = busy || !ready;
    els.undo.disabled = busy || !ready || !manifest?.files.length;
    els.deploy.title = !can ? 'Needs Chrome or Edge' : !ready ? 'Pick your game folder first' : '';

    // Frameworks and the cache
    els.frameworks.replaceChildren(el('span', { class: 'label' }, 'Frameworks in this game'));
    if (!folder?.granted) els.frameworks.append(el('p', { class: 'dim' }, 'Shown once the game folder is connected.'));
    else {
      const mark = { yes: ['ok', '✓', ''], unsure: ['note', '?', ": can't tell"], no: ['warn', '✕', ''] };
      els.frameworks.append(el('ul', {}, ...folder.frameworks.map((f) => { const [cls, sign, more] = mark[f.found]; return el('li', { class: cls }, `${sign} ${f.name}${more}`); })),
        el('p', { class: 'dim' }, "Seen by files each one brings, since Chrome hides their .dll files from a page. \"Can't tell\": its folder is there but none of the files Browser Deck can see. Most mods need these. Browser Deck cannot install them; get them with EDGEdeck or from their pages until the frameworks bundle comes."));
    }
    drawCache();
    drawSaved();
  }

  /** Where the deck is kept: this browser only, or with the account too (BD3). */
  function drawSaved() {
    const parts = [el('span', { class: 'label' }, 'Your deck')];
    if (me.loading) {
      parts.push(el('p', { class: 'dim' }, 'Looking for your account…'));
    } else if (!me.signedIn) {
      parts.push(el('p', {}, sync.problem === 'you are signed out'
        ? 'You are signed out, so your deck is kept in this browser only. Sign in again to save it with your account.'
        : 'Kept in this browser only. Sign in and it is saved with your account, so it follows you to any computer.'),
      el('a', { class: 'btn sm', href: '/signin?return=%2Fdeck' }, 'Sign in'));
    } else if (sync.problem) {
      parts.push(el('p', { class: 'warn' }, `Not saved with your account just now: ${sync.problem}. It is kept in this browser and saved with your account at your next change.`));
    } else if (sync.on) {
      const when = sync.savedAt ? new Date(sync.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
      parts.push(el('p', {}, `Saved with your account${when ? `, last on ${when}` : ''}: sign in on another computer and it is there too. What is deployed stays with each game folder.`));
    } else {
      parts.push(el('p', { class: 'dim' }, 'Reading the deck saved with your account…'));
    }
    els.saved.replaceChildren(...parts);
  }

  async function drawCache() {
    let total = 0;
    try {
      const cache = await caches.open(CACHE);
      for (const req of await cache.keys()) total += Number((await cache.match(req))?.headers.get('x-size') ?? 0);
    } catch { /* no cache in this browser */ }
    const clear = el('button', { type: 'button', class: 'btn sm' }, 'Clear');
    clear.disabled = !total;
    clear.addEventListener('click', async () => {
      await caches.delete(CACHE).catch(() => {});
      drawCache();
    });
    els.cache.replaceChildren(el('span', { class: 'label' }, 'Downloads kept'),
      el('p', {}, total ? `${size(total)} in this browser, so a mod turned off and on again does not download twice.` : 'Nothing yet. Downloads are kept in this browser, not in the game folder.'), clear);
  }

  function move(i, by) {
    const [m] = deck.mods.splice(i, 1);
    deck.mods.splice(i + by, 0, m);
    saveDeck();
    render();
  }

  els.deploy.addEventListener('click', runDeploy);
  els.undo.addEventListener('click', runUndo);

  (async () => {
    render();
    me = await getJSON('/api/v1/me').catch(() => ({ signedIn: false }));
    if (me.signedIn) await openAccount();
    render();
    if (can) {
      const handle = await kv('folder').catch(() => undefined);
      if (handle) await connect(handle);
    }
    const add = new URLSearchParams(location.search).get('add');
    if (add) {
      history.replaceState(null, '', '/deck');
      await addMod(add);
    }
    checkUpdates();
  })();
}
