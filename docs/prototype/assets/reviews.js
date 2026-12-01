// EDGEmods Reviews, the prototype (docs/design.md, "Mod reviews"): a review site inside the website. Scores from 1 to
// 100 by people who downloaded the mod at least 5 hours ago, public edit history, a mod's score once it has 3 reviews.
// Invented reviews; what you write is kept in this browser only. Loads before app.js and registers as an add-on.
(function () {
  'use strict';
  (window.EDGEMODS_ADDONS = window.EDGEMODS_ADDONS || []).push(install);

  const MIN_REVIEWS = 3; // a mod's score shows once it has this many reviews
  const WAIT_HOURS = 5; // hours after the first download before a review can be written
  const TEXT_MIN = 50, TEXT_MAX = 5000;

  function install(P) {
    const { D, $, esc, store, me, role, num, ago, date, TYPES, art, toast, signInModal, signInPage, visibleMods, byId, pages, hooks, SORTS, FACETS } = P;
    const HOUR = 3600000, DAY = 86400000;

    // ---- the score bands, as Metacritic's colours: green, yellow, red ----
    const BANDS = { good: 'Favourable', mixed: 'Mixed', bad: 'Unfavourable' };
    const band = (s) => (s >= 75 ? 'good' : s >= 50 ? 'mixed' : 'bad');
    const box = (s, size = '', extra = '') => `<span class="ms ${s == null ? 'none' : band(s)} ${size}" ${extra}>${s == null ? '–' : s}</span>`;

    // ---- invented reviews ----
    const USERS = ['kiroshi_eyes', 'pacifica-ghost', 'nomad-rae', 'chromebeat', 'delamain-fan', 'glitch-saint', 'maxtac-mo', 'heywood-hustle',
      'santo-d', 'vik-ripper', 'corpo-rat', 'braindance-bea', 'netrunner88', 'afterlife-regular', 'badlands-jo', 'scav-hunter', 'kabuki-kid',
      'jig-jig-jack', 'solo-sam', 'neon-ono', 'ripperdoc-ray', 'tyger-claw', 'valentino-vic', 'mox-mags', 'trauma-tee', 'dogtown-dee', 'watson-wil'];
    const SAY = {
      good: ['Exactly what the page says. {name} works with everything else in my load order.', 'Installed through EDGEdeck in one click, and it has been in every playthrough since.',
        'The best {tag} mod I have tried. Clean, fast, and the author answers issues on GitHub.', 'Night City feels new again. I did not expect this much from one mod.',
        'Twenty hours in and not one crash. The settings are sensible out of the box.', 'Small details everywhere. You notice something new each session.'],
      mixed: ['Good idea, rough edges. A few {tag} bits clash with other mods I run.', 'It works, but it needs a lighter option for older PCs.',
        'I like it, but the last update changed things I liked about the old version.', 'Fun for a few hours, then the novelty wears off.',
        'A solid base. The settings need better explanations.'],
      bad: ['Crashed on start with game 2.31 until I removed it.', 'Does not do what the page says, at least not with my setup.',
        'Broke my {tag} setup; I rolled back with EDGEdeck\'s undo.', 'Too heavy: my frame rate halved in the city centre.'],
      end: { good: ['Easy recommend.', 'Thanks to the author.', 'Would install again.', ''], mixed: ['Worth a look.', 'I will check back after the next update.', ''], bad: ['Not for me.', 'Waiting for a fix.', ''] },
    };
    const MEANS = { 'smart-gun-rework': 52, 'dense-crowds': 61, 'chrome-skin-shaders': 70, 'loadout-saver': 84, 'clean-hud': 90, 'neon-rain-weather': 86 };

    function rng(seed) {
      let h = 2166136261;
      for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
      return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
    }
    const pick = (r, list) => list[Math.floor(r() * list.length)];
    const versionAt = (m, at) => (m.releases.find((x) => Date.parse(x.date) <= at) ?? m.releases[m.releases.length - 1]).version;
    const words = (r, m, s) => {
      const b = band(s);
      const fill = (t) => t.replace('{name}', m.name).replace('{tag}', m.tags[0] ?? 'mod');
      const first = fill(pick(r, SAY[b]));
      let second = fill(pick(r, SAY[b]));
      if (second === first) second = '';
      return [first, second, pick(r, SAY.end[b])].filter(Boolean).join(' ');
    };

    const seeded = [];
    let nextId = 1;
    for (const m of D.mods) {
      const r = rng(m.id);
      const start = Date.parse(m.publishedAt) + 6 * HOUR;
      const span = D.NOW - start;
      const n = m.id === 'kabuki-night-market' ? 2 : Math.min(16, Math.max(1, Math.round(Math.sqrt(m.downloads) / 16 + r() * 3)));
      const mean = MEANS[m.id] ?? 55 + Math.round(r() * 35);
      const users = [...USERS].sort(() => r() - 0.5).slice(0, n);
      for (const user of users) {
        const at = start + Math.round(r() * span);
        const score = Math.max(1, Math.min(100, Math.round(mean + (r() + r() + r() - 1.5) * 26)));
        const revisions = [{ at, score, version: versionAt(m, at), text: words(r, m, score) }];
        if (r() < 0.22 && D.NOW - at > 2 * DAY) {
          const later = at + Math.round(r() * (D.NOW - at));
          const v = versionAt(m, later);
          const up = r() < 0.7;
          const s2 = Math.max(1, Math.min(100, score + (up ? 8 + Math.round(r() * 18) : -(6 + Math.round(r() * 14)))));
          const note = up ? `Edit, ${v}: ${v === revisions[0].version ? 'the setting I wanted is there after all.' : 'the problem I had is fixed.'} Raising my score.`
            : `Edit, ${v}: ${v === revisions[0].version ? 'after more hours, the shine wore off.' : 'this version brought back a crash for me.'} Lowering my score.`;
          revisions.push({ at: later, score: s2, version: v, text: `${revisions[0].text}\n\n${note}` });
        }
        seeded.push({ id: nextId++, mod: m.id, user, revisions });
      }
    }

    // ---- the people in the "view as" strip: their usernames, downloads and reviews ----
    const USERNAME = { player: 'vee-morales', modder: 'octo-modder', admin: 'edge-admin' };
    const SEEN_DOWNLOADS = { // days before "now" of each person's first download of a mod
      player: { 'neon-rain-weather': 10, 'street-cred-overhaul': 30, 'kabuki-night-market': 2 / 24, 'clean-hud': 3, 'loadout-saver': 12 },
      modder: { 'neon-rain-weather': 20, 'smart-gun-rework': 1.2 / 24, 'nc-core-lib': 60 },
      admin: {},
    };
    const SEEN_REVIEWS = {
      player: {
        'neon-rain-weather': [{ at: D.NOW - 9 * DAY, score: 64, version: '2.3.1', text: 'Beautiful rain, but puddles showed up inside the Afterlife, which broke the mood every time I went for a drink. Lighter puddles helped my frame rate.' },
          { at: D.NOW - 1.5 * DAY, score: 81, version: '2.4.0', text: 'Beautiful rain, but puddles showed up inside the Afterlife, which broke the mood every time I went for a drink. Lighter puddles helped my frame rate.\n\nEdit, 2.4.0: the Afterlife is dry now and dawn looks lovely. Raising my score.' }],
        'clean-hud': [{ at: D.NOW - 2 * DAY, score: 92, version: '1.3.0', text: 'Everything I do not need is gone, and the bits I do need are where my eyes already are. Works with controller and keyboard.' }],
      },
      modder: { 'neon-rain-weather': [{ at: D.NOW - 15 * DAY, score: 77, version: '2.3.1', text: 'As a modder I appreciate how tidy the files are. As a player I appreciate that it rains like it means it.' }] },
      admin: {},
    };
    const fakeDownloads = store.get('rv-downloads', {}); // the "pretend I downloaded it" button
    const written = store.get('rv-written', {}); // reviews written in this browser: { role: { mod: [revisions] } }
    const downloadedDaysAgo = (who, mod) => fakeDownloads[who]?.[mod] ?? SEEN_DOWNLOADS[who]?.[mod];

    function allReviews() {
      const list = [...seeded];
      for (const who of Object.keys(USERNAME)) {
        const mine = { ...SEEN_REVIEWS[who], ...(written[who] ?? {}) };
        for (const [mod, revisions] of Object.entries(mine)) if (revisions.length) list.push({ id: `${who}:${mod}`, mod, user: USERNAME[who], revisions, persona: who });
      }
      const shown = new Set(visibleMods().map((m) => m.id));
      return list.filter((v) => shown.has(v.mod));
    }
    const current = (v) => v.revisions[v.revisions.length - 1];
    const reviewsOf = (id) => allReviews().filter((v) => v.mod === id);
    function scoreOf(id) {
      const list = reviewsOf(id);
      if (list.length < MIN_REVIEWS) return { score: null, count: list.length, list };
      return { score: Math.round(list.reduce((n, v) => n + current(v).score, 0) / list.length), count: list.length, list };
    }
    const myReview = (id) => (role() !== 'visitor' ? allReviews().find((v) => v.persona === role() && v.mod === id) : undefined);

    /** What the person looking may do about reviewing this mod. */
    function canReview(m) {
      const who = me();
      if (!who) return { state: 'signin' };
      if (who.github && m.author.github === who.github) return { state: 'own' };
      if (myReview(m.id)) return { state: 'edit' };
      const days = downloadedDaysAgo(role(), m.id);
      if (days == null) return { state: 'download' };
      const left = WAIT_HOURS * HOUR - days * DAY;
      if (left > 0) return { state: 'wait', left, at: D.NOW + left };
      return { state: 'can' };
    }
    const hm = (ms) => { const mins = Math.ceil(ms / 60000); return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min`; };
    const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

    // ---- pieces ----
    const userLink = (u) => `<a class="rv-user" href="reviews-by.html?u=${encodeURIComponent(u)}">${esc(u)}</a>`;
    const paragraphs = (t) => t.split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('');

    function editHistory(v) {
      if (v.revisions.length < 2) return '';
      const items = v.revisions.map((x, i) => {
        const prev = v.revisions[i - 1];
        const what = i === 0 ? 'Original' : `Edit ${i}`;
        const change = prev && prev.score !== x.score ? `score ${prev.score} → ${x.score}` : `score ${x.score}`;
        return `<li><div class="rv-histhead">${box(x.score, 'sm')}<b>${what}</b><span class="dim">${esc(date(new Date(x.at).toISOString()))} · ${change} · version ${esc(x.version)}</span></div>${paragraphs(x.text)}</li>`;
      }).reverse();
      return `<details class="rv-hist"><summary>Edited ${v.revisions.length - 1} time${v.revisions.length > 2 ? 's' : ''} · see the original and every edit</summary><ol>${items.join('')}</ol></details>`;
    }

    function reviewItem(v, { withMod = false } = {}) {
      const c = current(v);
      const m = byId(v.mod);
      const mine = v.persona && v.persona === role();
      return `<article class="rv-item${mine ? ' mine' : ''}" id="${mine ? 'mine' : `r${esc(v.id)}`}">
        ${box(c.score, 'md')}
        <div class="rv-body">
          ${withMod ? `<a class="rv-mod" href="reviews-mod.html?id=${esc(m.id)}">${esc(m.name)}</a> <span class="tag">${esc(TYPES[m.type][0])}</span>` : ''}
          <div class="rv-meta">${userLink(v.user)}${mine ? ' <span class="tag c">You</span>' : ''}<span>·</span><span title="${esc(new Date(v.revisions[0].at).toISOString())}">${esc(ago(new Date(v.revisions[0].at).toISOString()))}</span>
            <span>·</span><span class="tag">version ${esc(c.version)}</span>${v.revisions.length > 1 ? `<span class="tag y">Edited ${esc(ago(new Date(c.at).toISOString()))}</span>` : ''}</div>
          <div class="rv-text">${paragraphs(c.text)}</div>
          ${editHistory(v)}
          <div class="rv-acts">${mine ? `<a class="btn sm" href="reviews-write.html?id=${esc(v.mod)}">Edit</a>` : `<button class="btn sm" data-rv-report>Report</button>`}</div>
        </div></article>`;
    }

    function writeBox(m) {
      const c = canReview(m);
      const go = (label) => `<a class="btn go" href="reviews-write.html?id=${esc(m.id)}">${label}</a>`;
      const pretend = `<button class="btn sm" data-rv-pretend="${esc(m.id)}" title="Prototype only">Prototype: pretend I downloaded it 6 hours ago</button>`;
      const body = {
        signin: `<button class="btn go" data-signin>Sign in to review</button><p class="gate">Reviews come from players who downloaded the mod and played it for a while.</p>`,
        own: `<button class="btn" disabled>Write a review</button><p class="gate">You made this mod, so you cannot review it. Players' reviews show here.</p>`,
        download: `<button class="btn" disabled>Write a review</button><p class="gate">Download the mod first. You can review it ${WAIT_HOURS} hours after your first download, so you have time to play it. <a href="mod.html?id=${esc(m.id)}">Get the mod</a></p>${pretend}`,
        wait: `<button class="btn" disabled>Write a review</button><p class="gate">You downloaded it recently. You can review it in <b>${c.left ? hm(c.left) : ''}</b>, at ${c.at ? clock(c.at) : ''} (UTC), ${WAIT_HOURS} hours after your first download.</p>${pretend}`,
        can: `${go('Write a review')}<p class="gate">A score from 1 to 100 and a few words. Your review shows your username and the version you have.</p>`,
        edit: `${go('Edit your review')}<p class="gate">Edits are public: everyone can see your original review and each change.</p>`,
      }[c.state];
      return `<div class="panel rv-write"><p class="label">Your review</p><div class="actions">${body}</div></div>`;
    }

    function scoreHead(m, { big = true } = {}) {
      const s = scoreOf(m.id);
      const latest = m.releases[0].version;
      const thisVersion = s.list.filter((v) => current(v).version === latest);
      const tv = thisVersion.length >= MIN_REVIEWS ? Math.round(thisVersion.reduce((n, v) => n + current(v).score, 0) / thisVersion.length) : null;
      const counts = { good: 0, mixed: 0, bad: 0 };
      for (const v of s.list) counts[band(current(v).score)]++;
      const bar = Object.entries(counts).map(([b, n]) => `<div class="rv-dist-row"><span>${BANDS[b]}</span><span class="rv-dist-bar"><i class="${b}" style="width:${s.count ? (n / s.count) * 100 : 0}%"></i></span><b>${n}</b></div>`).join('');
      return `<div class="rv-scorehead">
        ${box(s.score, big ? 'lg' : 'md')}
        <div><p class="rv-verdict ${s.score == null ? '' : band(s.score)}">${s.score == null ? 'Not rated yet' : BANDS[band(s.score)]}</p>
          <p class="dim" style="margin:0">${s.score == null ? `${s.count} of ${MIN_REVIEWS} reviews needed for a score` : `Based on ${s.count} reviews`}${tv != null ? ` · version ${esc(latest)}: <b>${tv}</b> from ${thisVersion.length}` : ''}</p></div>
        <div class="rv-dist">${bar}</div></div>`;
    }

    const modMini = (m) => `<a class="rv-mini" href="mod.html?id=${esc(m.id)}"><span class="img">${art(m)}</span><span><b>${esc(m.name)}</b><small>${esc(TYPES[m.type][0])} · by ${esc(m.author.name)} · v${esc(m.version)}</small></span></a>`;

    // ---- the sub-site's own header ----
    hooks.header = (page, account) => {
      if (!page.startsWith('reviews')) return null;
      const nav = [['reviews.html', 'Reviews', 'reviews'], ['reviews-recent.html', 'Recently reviewed', 'reviews-recent'], ['reviews.html#top', 'Top rated', 'top'], ['index.html', '← All mods', 'mods']];
      return `<header class="bar rv"><div class="wrap">
        <a class="logo" href="reviews.html"><span class="dot"></span>EDGE<span>mods</span><b class="rv-sub">Reviews</b></a>
        <nav aria-label="Reviews">${nav.map(([href, label, key]) => `<a href="${href}"${key === page ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
        <form action="reviews-recent.html" role="search"><label class="sr" for="topq">Search reviews</label>
          <input class="search" id="topq" name="q" type="search" placeholder="Search reviews"></form>
        <div class="account">${account}</div></div></header>`;
    };

    // ---- everywhere a mod shows ----
    hooks.cardScore = (m) => {
      const s = scoreOf(m.id);
      const title = s.score == null ? `Not rated yet: ${s.count} of ${MIN_REVIEWS} reviews` : `${s.score}, ${BANDS[band(s.score)].toLowerCase()}, from ${s.count} reviews`;
      return `<a class="ms ${s.score == null ? 'none' : band(s.score)} card-score" href="reviews-mod.html?id=${esc(m.id)}" title="${esc(title)}" aria-label="Reviews: ${esc(title)}">${s.score ?? '–'}</a>`;
    };
    hooks.modScore = (m) => {
      const s = scoreOf(m.id);
      return `<a class="rv-modscore" href="reviews-mod.html?id=${esc(m.id)}">${box(s.score, 'sm')}<span>${s.score == null ? `Not rated yet · ${s.count} review${s.count === 1 ? '' : 's'}` : `${BANDS[band(s.score)]} · ${s.count} reviews`}</span><span class="go">Reviews →</span></a>`;
    };
    hooks.homeRails = () => {
      const recent = allReviews().sort((a, b) => current(b).at - current(a).at).slice(0, 3);
      return `<section><div class="sechead"><h2><span class="id">04</span>Recently reviewed</h2><a href="reviews-recent.html">See all →</a></div><div class="rule"></div>
        <div class="rv-list">${recent.map((v) => reviewItem(v, { withMod: true })).join('')}</div></section>`;
    };
    SORTS.score = ['Highest rated', (a, b) => (scoreOf(b.id).score ?? -1) - (scoreOf(a.id).score ?? -1)];
    FACETS.push(['score', 'Score', (m) => { const s = scoreOf(m.id).score; return [s == null ? 'none' : band(s)]; }, (v) => (v === 'none' ? 'Not rated yet' : BANDS[v])]);

    hooks.meTabs = (who) => {
      const mine = allReviews().filter((v) => v.persona === role()).sort((a, b) => current(b).at - current(a).at);
      const ready = visibleMods().filter((m) => canReview(m).state === 'can');
      const waiting = visibleMods().filter((m) => canReview(m).state === 'wait');
      const body = `<div class="row" style="margin-bottom:14px"><p class="dim" style="margin:0">Your reviews are public, under your username <b>${esc(USERNAME[role()])}</b>, with their edit history.</p>
          <a class="btn sm" href="reviews-by.html?u=${esc(USERNAME[role()])}" style="margin-left:auto">Your public reviews page</a></div>
        ${ready.length || waiting.length ? `<div class="panel note" style="margin-bottom:16px"><p class="label">Ready to review</p>
          ${ready.map((m) => `<div class="row"><span>${esc(m.name)}</span><a class="btn sm go" href="reviews-write.html?id=${esc(m.id)}" style="margin-left:auto">Write a review</a></div>`).join('')}
          ${waiting.map((m) => `<div class="row"><span>${esc(m.name)}</span><span class="dim" style="margin-left:auto">in ${hm(canReview(m).left)}</span></div>`).join('')}</div>` : ''}
        ${mine.length ? `<div class="rv-list">${mine.map((v) => reviewItem(v, { withMod: true })).join('')}</div>` : '<p class="empty">Reviews you write show up here.</p>'}`;
      return [['reviews', `My reviews (${mine.length})`, body]];
    };

    // ---- the pages ----
    pages.reviews = () => {
      const all = allReviews();
      const rated = visibleMods().map((m) => ({ m, s: scoreOf(m.id) })).filter((x) => x.s.score != null).sort((a, b) => b.s.score - a.s.score);
      const recent = [...all].sort((a, b) => current(b).at - current(a).at).slice(0, 5);
      const byType = Object.keys(TYPES).map((t) => rated.find((x) => x.m.type === t)).filter(Boolean);
      return `<header class="hero wrap rv-hero">
          <div class="eyebrow">EDGEmods Reviews</div>
          <h1>Scored by <span>players</span></h1>
          <p class="lede">Every score comes from someone who downloaded the mod and had ${WAIT_HOURS} hours to play it. Scores run from 1 to 100; every edit stays visible.</p>
          <div class="cta"><a class="btn go" href="reviews-recent.html">Recently reviewed</a><a class="btn" href="#how">How scores work</a></div>
          <div class="stats"><span><b>${all.length}</b>reviews</span><span><b>${rated.length}</b>mods with a score</span><span><b>${new Set(all.map((v) => v.user)).size}</b>reviewers</span></div>
        </header>
        <main class="wrap">
          <section><div class="sechead"><h2><span class="id">01</span>Recently reviewed</h2><a href="reviews-recent.html">See all →</a></div><div class="rule"></div>
            <div class="rv-list">${recent.map((v) => reviewItem(v, { withMod: true })).join('')}</div></section>
          <section id="top"><div class="sechead"><h2><span class="id">02</span>Top rated</h2><a href="browse.html?sort=score">All by score →</a></div><div class="rule"></div>
            <div class="tw"><table class="rv-table"><thead><tr><th>#</th><th>Score</th><th>Mod</th><th>Type</th><th>Reviews</th></tr></thead><tbody>
            ${rated.slice(0, 10).map((x, i) => `<tr><td class="n">${i + 1}</td><td>${box(x.s.score, 'sm')}</td><td><a href="reviews-mod.html?id=${esc(x.m.id)}"><b>${esc(x.m.name)}</b></a><small>by ${esc(x.m.author.name)}</small></td>
              <td>${esc(TYPES[x.m.type][0])}</td><td class="n">${x.s.count}</td></tr>`).join('')}</tbody></table></div></section>
          <section><div class="sechead"><h2><span class="id">03</span>Best of each type</h2></div><div class="rule"></div>
            <div class="types">${byType.map((x) => `<a class="typetile rv-typetile" href="reviews-mod.html?id=${esc(x.m.id)}">${box(x.s.score, 'sm')}<span>${esc(TYPES[x.m.type][0])}<small>${esc(x.m.name)}</small></span></a>`).join('')}</div></section>
          <section id="how"><div class="sechead"><h2><span class="id">04</span>How scores work</h2></div><div class="rule"></div>
            <div class="types" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))">
              <div class="panel"><p class="label">The scale</p><p style="margin:0">${box(75, 'sm')} 75 to 100: favourable<br>${box(50, 'sm')} 50 to 74: mixed<br>${box(1, 'sm')} 1 to 49: unfavourable</p></div>
              <div class="panel"><p class="label">Who can review</p><p style="margin:0">Anyone with a free account who downloaded the mod, from ${WAIT_HOURS} hours after their first download. Not the mod's own author. One review per person per mod.</p></div>
              <div class="panel"><p class="label">A mod's score</p><p style="margin:0">The average of its reviews, shown once it has ${MIN_REVIEWS}. Each review notes the version it is about, and a version gets its own score too.</p></div>
              <div class="panel"><p class="label">Edits</p><p style="margin:0">You can edit your review at any time. The original and every edit stay public, with their dates and scores.</p></div>
            </div></section>
        </main>`;
    };

    pages['reviews-mod'] = () => {
      const m = byId(P.params.get('id') ?? '') ?? D.mods[0];
      if (!visibleMods().includes(m)) return signInPage('Adult content');
      const sort = P.params.get('sort') ?? 'new';
      const version = P.params.get('version') ?? '';
      const SORT = { new: ['Newest', (a, b) => current(b).at - current(a).at], high: ['Highest score', (a, b) => current(b).score - current(a).score], low: ['Lowest score', (a, b) => current(a).score - current(b).score] };
      const sorter = (SORT[sort] ?? SORT.new)[1];
      let list = reviewsOf(m.id).filter((v) => !version || current(v).version === version).sort(sorter);
      const mine = myReview(m.id);
      if (mine && list.some((v) => v.id === mine.id)) list = [mine, ...list.filter((v) => v.id !== mine.id)];
      const versions = [...new Set(reviewsOf(m.id).map((v) => current(v).version))];
      return `<main class="wrap">
        <div class="crumbs"><a href="reviews.html">Reviews</a> / <a href="reviews-recent.html?type=${esc(m.type)}">${esc(TYPES[m.type][0])}</a> / ${esc(m.name)}</div>
        <div class="rv-modhead">${modMini(m)}<a class="btn sm" href="mod.html?id=${esc(m.id)}">The mod's page</a></div>
        <div class="rv-top">
          <div class="panel">${scoreHead(m)}</div>
          ${writeBox(m)}
        </div>
        <div class="toolbar rv-toolbar">
          <span class="count">${list.length} review${list.length === 1 ? '' : 's'}</span>
          <label class="sr" for="rvVersion">Version</label>
          <select class="sort" id="rvVersion" data-rv-param="version"><option value="">All versions</option>${versions.map((v) => `<option value="${esc(v)}"${v === version ? ' selected' : ''}>Version ${esc(v)}</option>`).join('')}</select>
          <label class="sr" for="rvSort">Sort</label>
          <select class="sort" id="rvSort" data-rv-param="sort">${Object.entries(SORT).map(([k, [l]]) => `<option value="${k}"${k === sort ? ' selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="rv-list">${list.map((v) => reviewItem(v)).join('') || '<p class="empty">No reviews yet.</p>'}</div></main>`;
    };

    pages['reviews-write'] = () => {
      const m = byId(P.params.get('id') ?? '') ?? D.mods[0];
      const c = canReview(m);
      if (c.state === 'signin') return signInPage('Write a review');
      if (c.state !== 'can' && c.state !== 'edit') {
        return `<main class="wrap"><div class="crumbs"><a href="reviews.html">Reviews</a> / <a href="reviews-mod.html?id=${esc(m.id)}">${esc(m.name)}</a> / Write a review</div>
          <div class="rv-modhead">${modMini(m)}</div><div style="max-width:640px">${writeBox(m)}</div></main>`;
      }
      const mine = myReview(m.id);
      const last = mine ? current(mine) : null;
      const versions = m.releases.map((x) => x.version);
      const score = last?.score ?? 70;
      return `<main class="wrap">
        <div class="crumbs"><a href="reviews.html">Reviews</a> / <a href="reviews-mod.html?id=${esc(m.id)}">${esc(m.name)}</a> / ${mine ? 'Edit your review' : 'Write a review'}</div>
        <div class="rv-modhead">${modMini(m)}</div>
        <form class="panel rv-form" id="rvForm" data-mod="${esc(m.id)}">
          <p class="label">${mine ? 'Edit your review' : 'Your review'}</p>
          <div class="rv-scorepick">
            <span class="ms lg ${band(score)}" id="rvBox">${score}</span>
            <div><label for="rvScore">Score, from 1 to 100</label>
              <input type="range" id="rvScore" min="1" max="100" value="${score}">
              <div class="row"><input class="search rv-num" id="rvNum" type="number" min="1" max="100" value="${score}" aria-label="Score"><span class="rv-verdict ${band(score)}" id="rvVerdict">${BANDS[band(score)]}</span></div></div>
          </div>
          <label for="rvVersionPick">The version you played</label>
          <select class="sort" id="rvVersionPick" style="margin-left:0">${versions.map((v) => `<option${v === (last?.version ?? versions[0]) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <label for="rvText">Your review</label>
          <textarea id="rvText" rows="8" maxlength="${TEXT_MAX}" placeholder="What did you like, what did not work, and what else you run with it.">${esc(last?.text ?? '')}</textarea>
          <p class="dim rv-count" id="rvCount"></p>
          <div class="panel note" style="margin:6px 0 14px"><p class="label">Before you post</p><p style="margin:0">Your review shows your username, <b>${esc(USERNAME[role()])}</b>, and the version. ${mine
            ? 'Saving adds an edit: your original review and every earlier edit stay public, with their dates and scores.'
            : 'You can edit it later; edits are public, so people see your original review and each change.'} Plain text only: links are shown as text.</p></div>
          <div class="row"><button class="btn go" type="submit">${mine ? 'Save the edit' : 'Post the review'}</button><a class="btn" href="reviews-mod.html?id=${esc(m.id)}">Cancel</a></div>
        </form></main>`;
    };

    pages['reviews-recent'] = () => `<main class="wrap"><div class="pagehead"><div class="eyebrow">EDGEmods Reviews</div><h1>Recently <span>reviewed</span></h1>
        <p class="lede">Every new review and every edit, newest first. The filters pick by the reviewed mod and by the review's score.</p></div>
      <div class="browse" style="margin-top:12px">
        <aside class="facets" id="facets" aria-label="Filters"></aside>
        <div>
          <div class="toolbar">
            <label class="sr" for="rvq">Search</label><input class="search" id="rvq" type="search" placeholder="Search reviews and mod names" value="${esc(P.params.get('q') ?? '')}">
            <button class="btn sm filters-toggle" id="filtersToggle" aria-controls="facets" aria-expanded="false">Filters</button>
            <span class="count" id="rvCountAll"></span>
          </div>
          <div class="chips" id="rvChips"></div>
          <div class="rv-list" id="rvResults"></div>
          <div class="loadmore" id="rvMore"></div>
        </div></div></main>`;

    pages['reviews-by'] = () => {
      const u = P.params.get('u') ?? USERS[0];
      const list = allReviews().filter((v) => v.user === u).sort((a, b) => current(b).at - current(a).at);
      const avg = list.length ? Math.round(list.reduce((n, v) => n + current(v).score, 0) / list.length) : null;
      const isMe = role() !== 'visitor' && USERNAME[role()] === u;
      return `<main class="wrap"><div class="pagehead"><div class="eyebrow">Reviewer</div><h1>${esc(u)}</h1>
          <div class="stats" style="margin-top:12px"><span><b>${list.length}</b>reviews</span><span><b>${avg ?? '–'}</b>average score given</span><span><b>${list.filter((v) => v.revisions.length > 1).length}</b>edited</span></div>
          ${isMe ? '<p class="dim">This is your public page. Only your username shows: never your name, email or how you sign in.</p>' : ''}</div>
        <div class="rv-list">${list.map((v) => reviewItem(v, { withMod: true })).join('') || '<p class="empty">No reviews yet.</p>'}</div></main>`;
    };

    // ---- Recently reviewed: the browse page's filters, applied to the reviewed mod, plus the review's score ----
    const recentFacets = () => [...FACETS.filter(([k]) => k !== 'score'), ['band', 'Review score', null, (v) => BANDS[v]]];
    function recentState() {
      const p = new URLSearchParams(location.search);
      const list = (k) => (p.get(k) ? p.get(k).split(',').filter(Boolean) : []);
      return { q: p.get('q') ?? '', ...Object.fromEntries(recentFacets().map(([k]) => [k, list(k)])), nocode: p.get('nocode') === '1', shown: Number(p.get('shown')) || 10 };
    }
    function recentWrite(s) {
      const p = new URLSearchParams();
      if (s.q) p.set('q', s.q);
      for (const [k] of recentFacets()) if (s[k].length) p.set(k, s[k].join(','));
      if (s.nocode) p.set('nocode', '1');
      history.replaceState(null, '', `reviews-recent.html${p.toString() ? `?${p}` : ''}`);
    }
    const valuesOf = (v, key) => (key === 'band' ? [band(current(v).score)] : recentFacets().find(([k]) => k === key)[2](byId(v.mod)));
    function recentMatch(v, s, skip) {
      const m = byId(v.mod);
      const q = s.q.trim().toLowerCase();
      if (q && ![m.name, current(v).text, v.user, ...m.tags].join(' ').toLowerCase().includes(q)) return false;
      for (const [key] of recentFacets()) {
        if (key === skip || !s[key].length) continue;
        const has = (x) => valuesOf(v, key).includes(x);
        if (key === 'type' || key === 'band' ? !s[key].some(has) : !s[key].every(has)) return false;
      }
      if (s.nocode && m.runsCode.length) return false;
      return true;
    }
    function renderRecent() {
      const s = recentState();
      const all = allReviews().sort((a, b) => current(b).at - current(a).at);
      const hits = all.filter((v) => recentMatch(v, s));
      $('#rvCountAll').textContent = `${hits.length} review${hits.length === 1 ? '' : 's'}`;
      $('#rvResults').innerHTML = hits.slice(0, s.shown).map((v) => reviewItem(v, { withMod: true })).join('') || '<p class="empty">No reviews match. Try fewer filters.</p>';
      $('#rvMore').innerHTML = hits.length > s.shown ? `<button class="btn" data-rv-more>Show more (${hits.length - s.shown})</button>` : '';
      $("#facets").innerHTML = recentFacets().map(([key, title, , label]) => {
        const counts = new Map();
        for (const v of all.filter((x) => recentMatch(x, s, key))) for (const x of new Set(valuesOf(v, key))) counts.set(x, (counts.get(x) ?? 0) + 1);
        for (const x of s[key]) if (!counts.has(x)) counts.set(x, 0);
        const sorted = key === 'band' ? Object.keys(BANDS).map((b) => [b, counts.get(b) ?? 0]) : [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0]));
        return `<div class="facet"><h3>${title}</h3>${sorted.slice(0, 10).map(([x, n]) => `<label><input type="checkbox" data-rv-facet="${key}" value="${esc(x)}" ${s[key].includes(x) ? 'checked' : ''}>${esc(label(x))}<small>${n}</small></label>`).join('')}</div>`;
      }).join('') + `<div class="facet"><h3>Contents</h3><label><input type="checkbox" data-rv-nocode ${s.nocode ? 'checked' : ''}>No game plugins<small>${all.filter((v) => recentMatch(v, { ...s, nocode: false }) && !byId(v.mod).runsCode.length).length}</small></label></div>`;
      const chips = [];
      if (s.q) chips.push(['q', s.q, `“${s.q}”`]);
      for (const [key, , , label] of recentFacets()) for (const x of s[key]) chips.push([key, x, label(x)]);
      if (s.nocode) chips.push(['nocode', '1', 'No game plugins']);
      $('#rvChips').innerHTML = chips.map(([k, x, l]) => `<button class="chip" data-rv-unchip="${esc(k)}" data-value="${esc(x)}">${esc(l)} <span aria-label="Remove">×</span></button>`).join('');
      recentWrite(s);
    }
    function updateRecent(change) {
      const s = recentState();
      change(s);
      s.shown = 10;
      recentWrite(s);
      renderRecent();
    }

    // ---- events ----
    hooks.wires.push((page) => {
      if (page === 'reviews-recent') {
        let timer;
        $('#rvq').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => updateRecent((s) => { s.q = e.target.value; }), 150); });
        $("#facets").addEventListener('change', (e) => {
          const t = e.target;
          if (t.dataset.rvFacet) updateRecent((s) => { const k = t.dataset.rvFacet; s[k] = t.checked ? [...s[k], t.value] : s[k].filter((x) => x !== t.value); });
          if (t.hasAttribute('data-rv-nocode')) updateRecent((s) => { s.nocode = t.checked; });
        });
        renderRecent();
      }
      for (const sel of document.querySelectorAll('[data-rv-param]')) {
        sel.addEventListener('change', () => {
          const p = new URLSearchParams(location.search);
          if (sel.value) p.set(sel.dataset.rvParam, sel.value); else p.delete(sel.dataset.rvParam);
          location.search = p.toString();
        });
      }
      const form = $('#rvForm');
      if (form) {
        const range = $('#rvScore'), numBox = $('#rvNum'), text = $('#rvText');
        const show = (v, typed) => {
          const s = Math.max(1, Math.min(100, Math.round(Number(v) || 1)));
          if (typed && String(s) !== String(v).trim()) toast(`A score is a whole number from 1 to 100, so ${String(v).trim() || 'an empty box'} became ${s}.`);
          range.value = s; numBox.value = s;
          $('#rvBox').textContent = s; $('#rvBox').className = `ms lg ${band(s)}`;
          $('#rvVerdict').textContent = BANDS[band(s)]; $('#rvVerdict').className = `rv-verdict ${band(s)}`;
        };
        const count = () => {
          const n = text.value.trim().length;
          $('#rvCount').textContent = n < TEXT_MIN ? `${n} characters: at least ${TEXT_MIN}, please.` : `${n} of ${TEXT_MAX} characters.`;
        };
        range.addEventListener('input', () => show(range.value));
        numBox.addEventListener('change', () => show(numBox.value, true));
        text.addEventListener('input', count);
        count();
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const mod = form.dataset.mod;
          const t = text.value.trim();
          if (t.length < TEXT_MIN) return toast(`A review needs at least ${TEXT_MIN} characters.`);
          const revision = { at: D.NOW + (myReview(mod)?.revisions.length ?? 0) * 60000, score: Number(range.value), version: $('#rvVersionPick').value, text: t };
          const before = myReview(mod)?.revisions ?? [];
          const last = before[before.length - 1];
          if (last && last.score === revision.score && last.text === revision.text && last.version === revision.version) return toast('Nothing changed.');
          written[role()] = { ...(written[role()] ?? {}), [mod]: [...before, revision] };
          store.set('rv-written', written);
          location.href = `reviews-mod.html?id=${encodeURIComponent(mod)}#mine`;
        });
      }
    });

    hooks.clicks.push((e, t, d) => {
      if (d.rvPretend) {
        fakeDownloads[role()] = { ...(fakeDownloads[role()] ?? {}), [d.rvPretend]: 6 / 24 };
        store.set('rv-downloads', fakeDownloads);
        P.render(); // redraws the shell and its #toast, so the toast comes after
        toast('Pretending you downloaded it 6 hours ago. You can review it now.');
        return true;
      }
      if ('rvReport' in d) {
        if (!me()) { signInModal(); return true; }
        toast('Reported. Admins see it in Admin › Reports; a hidden review leaves the score, and its page says why.');
        return true;
      }
      if ('rvMore' in d) {
        const p = new URLSearchParams(location.search);
        p.set('shown', String(recentState().shown + 10));
        history.replaceState(null, '', `?${p}`);
        renderRecent();
        return true;
      }
      if (d.rvUnchip) {
        updateRecent((s) => { if (d.rvUnchip === 'q') { s.q = ''; $('#rvq').value = ''; } else if (d.rvUnchip === 'nocode') s.nocode = false; else s[d.rvUnchip] = s[d.rvUnchip].filter((x) => x !== d.value); });
        return true;
      }
      return false;
    });
  }
})();
