// The EDGEmods side panel. It draws what the extension sends, with textContent only (mod names and summaries come
// from strangers), and asks the extension for everything else: it calls no site itself.
// Search and Filter as in every EDGE tool's side bar (src/browse.ts): Search asks EDGEmods and decides what is
// listed; Filter narrows what is listed, here, in place, by every typed word in a mod's name or id.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const $ = (s) => document.querySelector(s);
  // Each click flashes its button for 100 ms (EDGEfx's buttons, edgemods.css): it was pressed, at once.
  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button, .btn, .pill, .chip') : null;
    if (!b || b.disabled) return;
    b.classList.add('hit');
    setTimeout(() => b.classList.remove('hit'), 100);
  });
  const q = $('#q');
  const qx = $('#qx');
  const f = $('#f');
  const fx = $('#fx');
  const pills = $('.pills');
  const chips = $('.chips');
  const state = $('.state');
  const count = $('.count');
  const rows = $('.rows');
  const more = $('.more');

  // The site's stylesheet (webview.ts). If the site could not be reached when the panel opened, its colours are
  // missing (Chrome still gives a failed link an empty sheet, so the test is site.css's own --yellow); once the site
  // answers again (a list came), load it again in the same place, so the panel needs no Reload Window (EDGEweb's run
  // of test 10, 2026-12-24).
  function siteStyleAgain() {
    const link = document.getElementById('site-css');
    if (!link || link.dataset.trying || getComputedStyle(document.documentElement).getPropertyValue('--yellow').trim()) return;
    const fresh = link.cloneNode();
    link.dataset.trying = '1';
    fresh.addEventListener('load', () => link.remove());
    fresh.addEventListener('error', () => {
      fresh.remove();
      delete link.dataset.trying;
    });
    link.after(fresh);
  }

  const LISTS = [
    ['relevance', 'Best match'],
    ['updated', 'Updated'],
    ['new', 'New'],
    ['downloads', 'Most downloaded'],
    ['likes', 'Most liked'],
    ['rated', 'Highest rated'],
    ['liked', 'Your likes'],
  ];
  // The site's words for the types, from the extension (src/core/viewstate.ts, TYPE_WORDS).
  let TYPES = {};
  try { TYPES = JSON.parse(document.body.dataset.types || '{}'); } catch { /* the raw names, then */ }
  // A type the site does not know shows as it is: never a built-in of every object ('constructor').
  const typeWord = (t) => (Object.prototype.hasOwnProperty.call(TYPES, t) ? TYPES[t] : t);
  // The number of the extension's last state; a 'search' sent with an older one is ignored there.
  let gen = 0;

  let filters = { q: '', list: 'updated', type: [], tag: [] };
  let filter = '';
  let timer;
  let filterTimer;
  // The Search's hits so far (every page loaded), and what the last answer said.
  let cards = [];
  let last = { total: 0, page: 1, pages: 1, empty: '', searchOn: false };
  // What the list shows: the hits ('results'), or a note that the Filter must not draw over.
  let shown = 'busy';

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function send(moreToo) {
    clearTimeout(timer);
    vscode.postMessage({ type: 'search', filters, more: Boolean(moreToo), gen });
  }

  // ---- the Filter: every typed word, in any order, in the name or id; case ignored (as filterKeeps) ----
  function filterWords() {
    return filter.toLowerCase().split(/\s+/).filter(Boolean);
  }
  function keeps(c, words) {
    const text = (c.name + ' ' + c.id).toLowerCase();
    return words.every((w) => text.includes(w));
  }

  /** The two boxes' marks: each lit with its Clear while on. A type or tag alone is a Search too. */
  function marks() {
    const searching = Boolean(filters.q.trim() || filters.type.length || filters.tag.length);
    qx.hidden = !searching;
    q.classList.toggle('on', searching);
    fx.hidden = !filter.trim();
    f.classList.toggle('on', Boolean(filter.trim()));
    // Both states at once on a line above the rows (every tool's rule, 2026-12-26), as the view's header has them.
    const parts = [];
    if (searching) parts.push('Search: ' + [filters.q.trim() ? '"' + filters.q.trim() + '"' : '', ...filters.type.map(typeWord), ...filters.tag].filter(Boolean).join(', '));
    if (filter.trim()) parts.push('Filter: "' + filter.trim() + '"');
    state.textContent = parts.join(' · ');
  }

  function drawPills() {
    pills.replaceChildren();
    for (const [key, label] of LISTS) {
      if (key === 'relevance' && !filters.q.trim()) continue;
      const b = el('button', 'pill', label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(filters.list === key));
      b.addEventListener('click', () => {
        filters.list = key;
        drawPills();
        send();
      });
      pills.append(b);
    }
  }

  function drawChips() {
    chips.replaceChildren();
    const add = (label, drop) => {
      const c = el('button', 'chip', label + ' ×');
      c.type = 'button';
      c.title = 'Remove from the Search';
      c.addEventListener('click', () => { drop(); drawChips(); marks(); send(); });
      chips.append(c);
    };
    filters.type.forEach((t) => add(typeWord(t), () => { filters.type = filters.type.filter((x) => x !== t); }));
    filters.tag.forEach((t) => add(t, () => { filters.tag = filters.tag.filter((x) => x !== t); }));
  }

  function ago(iso) {
    const d = Date.parse(iso || '');
    if (isNaN(d)) return '';
    const days = Math.floor((Date.now() - d) / 86400000);
    if (days < 1) return 'today';
    if (days < 2) return 'yesterday';
    if (days < 30) return days + ' days ago';
    if (days < 365) return Math.floor(days / 30) + ' mo ago';
    return Math.floor(days / 365) + ' y ago';
  }

  function row(c) {
    const a = el('a', 'row');
    a.href = '#';
    a.title = c.name;
    a.addEventListener('click', (e) => { e.preventDefault(); vscode.postMessage({ type: 'open', id: c.id }); });
    const thumb = el('span', 'thumb');
    const img = el('img');
    img.alt = '';
    img.loading = 'lazy';
    img.src = c.image;
    img.addEventListener('error', () => img.remove());
    thumb.append(img);
    // The EDGEmod Reviews score, as on the website's cards; none until the mod has enough reviews.
    if (typeof c.score === 'number' && c.band) {
      const box = el('span', 'ms ' + c.band, String(c.score));
      box.title = 'EDGEmod Reviews: ' + c.score + ' from ' + c.reviews + ' reviews';
      thumb.append(box);
    }
    const txt = el('span', 'txt');
    const name = el('b', 'nm', c.name);
    const by = el('small', 'by', 'by ' + c.author);
    const sum = el('span', 'sum', c.summary);
    const stats = el('span', 'stats');
    const flags = [];
    if (c.runsCode) flags.push(el('span', 'tag r', 'Runs code'));
    if (c.adult) flags.push(el('span', 'tag r', '18+'));
    if (c.checking) flags.push(el('span', 'tag c', 'Checking files'));
    stats.append(...flags, el('span', '', 'v' + c.version), el('span', '', '↓ ' + c.downloads.toLocaleString('en')), el('span', '', '♥ ' + c.likes.toLocaleString('en')), el('span', '', ago(c.lastUpdated)));
    txt.append(name, by, sum, stats);
    a.append(thumb, txt);
    return a;
  }

  function note(text, button) {
    const p = el('p', 'empty', text);
    if (button) {
      const b = el('button', 'btn sm go', button.label);
      b.type = 'button';
      b.addEventListener('click', button.run);
      p.append(document.createElement('br'), b);
    }
    rows.replaceChildren(p);
  }

  /** A note in place of the list (signed out, an error): no hits to filter, no count, no More. */
  function block(state, text, button) {
    shown = state;
    cards = [];
    last = { total: 0, page: 1, pages: 1, empty: '', searchOn: false };
    count.textContent = '';
    more.hidden = true;
    note(text, button);
  }

  function clearSearch() {
    filters.q = '';
    filters.type = [];
    filters.tag = [];
    if (filters.list === 'relevance') filters.list = 'updated';
    q.value = '';
    drawPills();
    drawChips();
    marks();
    send();
  }

  function setFilter(text) {
    filter = text;
    f.value = text;
    marks();
    draw();
  }

  function clearFilter() {
    clearTimeout(filterTimer);
    setFilter('');
    vscode.postMessage({ type: 'filter', text: '' });
  }

  /** The list as it stands: the Search's hits, narrowed by the Filter; an empty list says which emptied it. */
  function draw() {
    if (shown === 'signedOut' || shown === 'error') return;
    const words = filterWords();
    const kept = words.length ? cards.filter((c) => keeps(c, words)) : cards;
    // A new Search on its way: the Filter still narrows the rows on screen, and 'Looking…' stays.
    if (shown === 'busy') {
      if (cards.length) rows.replaceChildren(...kept.map(row));
      return;
    }
    more.hidden = last.page >= last.pages;
    if (!cards.length) {
      count.textContent = '';
      return note(last.empty, last.searchOn ? { label: 'Clear the Search', run: clearSearch } : undefined);
    }
    const all = last.total === 1 ? '1 mod' : last.total.toLocaleString('en') + ' mods';
    count.textContent = words.length ? 'Filter: ' + kept.length + ' of the ' + cards.length + ' shown' + (last.total > cards.length ? ' (' + all + ' in all; More loads the next)' : '') : all;
    if (!kept.length) return note('The Filter "' + filter.trim() + '" hides every mod shown. Clear the Filter to see them.', { label: 'Clear the Filter', run: clearFilter });
    rows.replaceChildren(...kept.map(row));
  }

  q.addEventListener('input', () => {
    clearTimeout(timer);
    const had = filters.q.trim();
    filters.q = q.value;
    // Words typed: best match first, unless another list was picked; words gone: back from best match.
    if (!had && filters.q.trim() && filters.list === 'updated') filters.list = 'relevance';
    if (!filters.q.trim() && filters.list === 'relevance') filters.list = 'updated';
    drawPills();
    marks();
    timer = setTimeout(send, 250);
  });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !qx.hidden) { e.preventDefault(); clearSearch(); }
  });
  f.addEventListener('input', () => {
    setFilter(f.value);
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => vscode.postMessage({ type: 'filter', text: filter }), 150);
  });
  f.addEventListener('keydown', (e) => { if (e.key === 'Escape' && filter) { e.preventDefault(); clearFilter(); } });
  qx.addEventListener('click', clearSearch);
  fx.addEventListener('click', clearFilter);
  more.addEventListener('click', () => send(true));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="site"]');
    if (a) { e.preventDefault(); vscode.postMessage({ type: 'site' }); }
  });

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'filters') {
      // The Search and the Filter as the extension holds them (on start, or Search... from the title bar).
      clearTimeout(timer);
      if (typeof m.gen === 'number') gen = m.gen;
      filters = { q: m.filters.q || '', list: m.filters.list || 'updated', type: m.filters.type || [], tag: m.filters.tag || [] };
      q.value = filters.q;
      drawPills();
      drawChips();
      if (typeof m.filter === 'string') setFilter(m.filter);
      marks();
    } else if (m.type === 'filter') {
      // Filter... or Clear the Filter from the title bar: the Search is left as it is.
      clearTimeout(filterTimer);
      setFilter(typeof m.filter === 'string' ? m.filter : '');
    } else if (m.type === 'busy') {
      if (!m.more) { shown = 'busy'; count.textContent = 'Looking…'; }
      more.disabled = true;
    } else if (m.type === 'results') {
      siteStyleAgain();
      more.disabled = false;
      shown = 'results';
      cards = m.append ? cards.concat(m.cards) : m.cards;
      last = { total: m.total, page: m.page, pages: m.pages, empty: m.empty, searchOn: m.searchOn };
      draw();
    } else if (m.type === 'signedOut') {
      block('signedOut', 'Sign in to see the mods you like.', { label: 'Sign in', run: () => vscode.postMessage({ type: 'signIn' }) });
    } else if (m.type === 'error') {
      more.disabled = false;
      block('error', m.message, { label: 'Try again', run: () => send() });
    }
  });

  drawPills();
  marks();
  vscode.postMessage({ type: 'ready' });
})();
