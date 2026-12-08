// EDGEmod Reviews, RV2: the review site's pages (docs/design.md, "Mod reviews"). Since 2026-12-08 (the owner) they sit
// in the main site's frame with the browse page's layout: a sub-bar under the main bar, the filters column, and the
// page in the content area. Pages built on the server like the rest of the website; every form works without
// JavaScript, and site.js adds the score slider and the character count. Review text is plain text, escaped: links
// show as text, never as links.

import { PAGE_SIZE, type Card, type Facets, type ModView, type SearchResult } from '../catalog.js';
import { html, type Html } from '../html.js';
import {
  BANDS, bandOf, HIDDEN_WORDS, isReviewReportReason, MIN_REVIEWS, REVIEW_REPORT_REASONS, TEXT_MAX, TEXT_MIN,
  type Band, type Review, type Score, type Standing,
} from '../reviews.js';
import { ago, date, dateTime, plural, typeLabel } from '../words.js';
import { adultFacet, facetBox, imageUrl, page, signInHref, type PageContext } from './layout.js';

/** What a page may say after a form came back; fixed sentences, so nothing from the address is shown. */
export const REVIEW_NOTES = {
  posted: 'Your review is posted.',
  edited: 'Your edit is saved. Your original review and every earlier edit stay public.',
  unchanged: 'Nothing changed, so no edit was added.',
  withdrawn: 'Your review is withdrawn. It left the score and the lists; you can write it again any time.',
  reported: 'Thanks: your report went to the EDGEmod Reviews admins.',
  'report-already': 'You reported this review already, and an admin has not closed it yet.',
} as const;
export type ReviewNote = keyof typeof REVIEW_NOTES;

export const REVIEW_SORTS = { newest: 'Newest', oldest: 'Oldest', highest: 'Highest score', lowest: 'Lowest score' } as const;
export type ReviewSort = keyof typeof REVIEW_SORTS;

type YouStanding = Standing | { status: 'sign-in' };

export interface Listed {
  total: number;
  page: number;
  pages: number;
  reviews: Review[];
}

const BAND_KEYS: Band[] = ['good', 'mixed', 'bad'];
const reviewsMeta = (title: string, extra: { description?: string; noindex?: boolean } = {}) =>
  ({ title, site: 'reviews' as const, nav: 'reviews' as const, ...extra });

// ---- the frame: the main site's bar, the review site's sub-bar, the filters column, the page in the content area ----

/** The review site's counts, in the sub-bar. */
export interface Stats {
  reviews: number;
  reviewers: number;
  rated: number;
}

/** What every review page's frame shows besides the page: the counts and the filters column's counts. */
export interface Side {
  stats: Stats;
  /** In reviews; on Top rated, in mods. */
  facets: Facets;
  /** Review score's counts, in reviews (not on Top rated, whose Score is facets.score). */
  bands?: Record<Band, number>;
}

/** The sub-bar's views of /reviews. */
export type ReviewsView = 'latest' | 'top' | 'how';

/**
 * The review lists' choices, from the address. The browse filters pick by the reviewed mod on both lists; `band` is
 * the review's own score (Latest reviews), `score` the mod's (Top rated).
 */
export interface ReviewChoices {
  view: 'latest' | 'top';
  q: string;
  type: string[];
  tag: string[];
  needs: string[];
  nocode: boolean;
  band: Band[];
  score: Band[];
  sort: ReviewSort;
  page: number;
}

export const NO_CHOICES: ReviewChoices = { view: 'latest', q: '', type: [], tag: [], needs: [], nocode: false, band: [], score: [], sort: 'newest', page: 1 };

/** A review list's address for a set of choices, leaving out what is not set. */
export function reviewsUrl(c: ReviewChoices, change: Partial<ReviewChoices> = {}): string {
  const s = { ...c, ...change };
  const top = s.view === 'top';
  const p = new URLSearchParams();
  if (top) p.set('view', 'top');
  if (s.q) p.set('q', s.q);
  for (const t of s.type) p.append('type', t);
  for (const t of s.tag) p.append('tag', t);
  for (const t of s.needs) p.append('needs', t);
  for (const b of top ? s.score : s.band) p.append(top ? 'score' : 'band', b);
  if (s.nocode) p.set('nocode', '1');
  if (!top && s.sort !== 'newest') p.set('sort', s.sort);
  if (s.page > 1) p.set('page', String(s.page));
  return p.size ? `/reviews?${p}` : '/reviews';
}

/**
 * Every review page: the main site's bar (Reviews current), the review site's sub-bar, and the browse page's layout,
 * whose filters column is a form of its own (the content area may hold other forms) that opens the review list. The
 * sub-bar's links keep the filters both lists share.
 */
function frame(ctx: PageContext, meta: ReturnType<typeof reviewsMeta>, at: { view?: ReviewsView; choices?: ReviewChoices; side: Side }, content: Html): Html {
  if (ctx.embed) return page(ctx, meta, content);
  const c = at.choices ?? NO_CHOICES;
  const top = at.view === 'top';
  const keep = { ...NO_CHOICES, type: c.type, tag: c.tag, needs: c.needs, nocode: c.nocode };
  const links: [string, string, ReviewsView][] = [
    [reviewsUrl(keep), 'Latest reviews', 'latest'],
    [reviewsUrl(keep, { view: 'top' }), 'Top rated', 'top'],
    ['/reviews?view=how', 'How scores work', 'how'],
  ];
  const s = at.side.stats;
  const f = at.side.facets;
  const scoreFacet = top
    // Top rated asks for all three bands when none is ticked, so a band shows when it has mods or is ticked here.
    ? facetBox('score', 'Score', f.score.filter((x) => x.value !== 'none' && (x.count > 0 || c.score.includes(x.value as Band)))
      .map((x) => ({ ...x, label: BANDS[x.value as Band] })), c.score, (_, l) => l)
    : facetBox('band', 'Review score', BAND_KEYS.map((b) => ({ value: b, label: BANDS[b], count: at.side.bands?.[b] ?? 0 })), c.band, (_, l) => l);
  return page(ctx, meta, html`<nav class="subbar" aria-label="EDGEmod Reviews"><div class="wrap">
    <a class="rv-mark" href="/reviews">EDGEmod <b>Reviews</b></a>
    ${links.map(([href, label, key]) => html`<a href="${href}"${key === at.view ? html` aria-current="page"` : ''}>${label}</a>`)}
    ${ctx.viewer ? html`<a href="/me?tab=reviews">My reviews</a>` : ''}
    <span class="rv-stats">${plural(s.reviews, 'review')} · ${String(s.rated)} rated · ${plural(s.reviewers, 'reviewer')}</span>
    <button class="btn sm filters-toggle" type="button" aria-controls="facets" aria-expanded="false">Filters</button>
  </div></nav>
  <main class="wrap"><div class="browse">
    <form class="facets" id="facets" action="/reviews" method="get" aria-label="Filters" data-filters>
      ${top ? html`<input type="hidden" name="view" value="top">` : ''}
      ${scoreFacet}
      ${facetBox('type', 'Type', f.type, c.type, (v) => typeLabel(v))}
      ${facetBox('tag', 'Tags', f.tag, c.tag, (v) => v)}
      ${facetBox('needs', 'Needs', f.needs, c.needs, (_, l) => l)}
      <fieldset class="facet"><legend>Contents</legend><label><input type="checkbox" name="nocode" value="1"${c.nocode ? html` checked` : ''}>No game plugins<small>${f.nocode}</small></label></fieldset>
      ${adultFacet(ctx)}
      <button class="btn sm apply" type="submit">Apply filters</button>
    </form>
    <div class="rv-main">${content}</div>
  </div></main>`);
}

/** The chips over a list: each choice, with a link that drops it. */
function chipsOf(c: ReviewChoices, facets: Facets): [string, string][] {
  const top = c.view === 'top';
  const without = (key: 'type' | 'tag' | 'needs' | 'band' | 'score', value: string): string =>
    reviewsUrl(c, { [key]: (c[key] as string[]).filter((v) => v !== value), page: 1 });
  const needLabel = (v: string): string => facets.needs.find((f) => f.value === v)?.label ?? v;
  return [
    ...(c.q ? [[`“${c.q}”`, reviewsUrl(c, { q: '', page: 1 })] as [string, string]] : []),
    ...c.type.map((v) => [typeLabel(v), without('type', v)] as [string, string]),
    ...c.tag.map((v) => [v, without('tag', v)] as [string, string]),
    ...c.needs.map((v) => [needLabel(v), without('needs', v)] as [string, string]),
    ...(top ? c.score.map((v) => [`Score: ${BANDS[v]}`, without('score', v)] as [string, string]) : c.band.map((v) => [`${BANDS[v]} reviews`, without('band', v)] as [string, string])),
    ...(c.nocode ? [['No game plugins', reviewsUrl(c, { nocode: false, page: 1 })] as [string, string]] : []),
  ];
}

function chipRow(c: ReviewChoices, chips: [string, string][]): Html {
  return chips.length ? html`<div class="chips">${chips.map(([label, href]) => html`<a class="chip" href="${href}">${label} <span aria-label="Remove">×</span></a>`)}${
    chips.length > 1 ? html`<a class="chip clear" href="${c.view === 'top' ? '/reviews?view=top' : '/reviews'}">Clear all</a>` : ''}</div>` : html``;
}

// ---- pieces ----

/** A score box in Metacritic's colours; a grey dash when there is no score yet. */
export function scoreBox(score: number | null | undefined, size = ''): Html {
  return html`<span class="ms ${score == null ? 'none' : bandOf(score)}${size ? ` ${size}` : ''}">${score == null ? '–' : String(score)}</span>`;
}

/** In words: "82, favourable, from 5 reviews", or "Not rated yet: 1 of 3 reviews". */
function scoreWords(c: Pick<Card, 'score' | 'band' | 'reviews'>): string {
  return c.score === null || !c.band
    ? `Not rated yet: ${c.reviews} of ${MIN_REVIEWS} reviews`
    : `${c.score}, ${BANDS[c.band].toLowerCase()}, from ${plural(c.reviews, 'review')}`;
}

/** A card's score box, at the lower right of its picture, opening the mod's reviews (RV3). */
export function cardScore(c: Card): Html {
  const words = scoreWords(c);
  return html`<a class="ms ${c.band ?? 'none'} card-score" href="/reviews/${encodeURIComponent(c.id)}" title="${words}" aria-label="Reviews: ${words}">${c.score === null ? '–' : String(c.score)}</a>`;
}

/** The mod page's line under the name: the score, its verdict and how many reviews, opening the mod's reviews (RV3). */
export function modScoreLine(c: Card): Html {
  const said = c.score === null || !c.band ? `Not rated yet · ${plural(c.reviews, 'review')}` : `${BANDS[c.band]} · ${plural(c.reviews, 'review')}`;
  return html`<a class="rv-modscore" href="/reviews/${encodeURIComponent(c.id)}" title="${scoreWords(c)}">${scoreBox(c.score, 'sm')}<span>${said}</span><span class="go">Reviews →</span></a>`;
}

const userLink = (by: string): Html => html`<a class="rv-user" href="/reviews/by/${encodeURIComponent(by)}">${by}</a>`;
const modLink = (r: Review): string => `/reviews/${encodeURIComponent(r.mod)}`;

/** Plain text as paragraphs; a single line break stays a line break (CSS keeps it). */
function paragraphs(text: string): Html {
  return html`${text.split(/\n{2,}/).map((p) => html`<p>${p}</p>`)}`;
}

/** The original and every edit, newest first, with how the score moved. */
function history(r: Review): Html {
  const h = r.history ?? [];
  if (h.length < 2) return html``;
  const items = h.map((x, i) => {
    const prev = h[i - 1];
    const change = prev && prev.score !== x.score ? `score ${prev.score} → ${x.score}` : `score ${x.score}`;
    return html`<li><div class="rv-histhead">${scoreBox(x.score, 'sm')}<b>${i === 0 ? 'Original' : `Edit ${i}`}</b><span class="dim"><time datetime="${x.at}" title="${dateTime(x.at)}">${date(x.at)}</time> · ${change} · version ${x.version}</span></div>${paragraphs(x.text)}</li>`;
  }).reverse();
  return html`<details class="rv-hist"><summary>Edited ${plural(h.length - 1, 'time')} · see the original and every edit</summary><ol>${items}</ol></details>`;
}

/** Whether the person looking may report this review: signed in, not their own, and it shows. */
export function canReport(ctx: PageContext, r: Review): boolean {
  return Boolean(ctx.viewer && !ctx.embed && r.status === 'shown' && ctx.viewer.username !== r.by);
}

/** Why it was hidden, in the words its place shows. */
export const hiddenWords = (reason?: string): string => (reason && isReviewReportReason(reason) ? HIDDEN_WORDS[reason] : '');

/** Report a review to the admins: a form inside a <details>, so it works without JavaScript. */
function reportForm(r: Review): Html {
  const id = `rr${r.id}`;
  return html`<details class="report rv-report"><summary>Report</summary>
    <form method="post" action="${modLink(r)}/${r.id}/report">
      <fieldset><legend class="sr">Why</legend>
        ${Object.entries(REVIEW_REPORT_REASONS).map(([key, label], i) => html`<label class="toggle"><input type="radio" name="reason" value="${key}"${i === 0 ? html` required` : ''}> ${label}</label>`)}
      </fieldset>
      <label class="sr" for="${id}-note">What is wrong</label>
      <textarea class="search" id="${id}-note" name="note" maxlength="1000" rows="3" placeholder="What is wrong? (optional; only admins see it)"></textarea>
      <button class="btn sm danger" type="submit">Send report</button>
    </form></details>`;
}

/**
 * One review. `withMod` names the mod (lists across mods); `mine` marks the person's own, with Edit; `report` adds
 * Report (canReport). Withdrawn and hidden reviews say so in place of the score and text.
 */
export function reviewItem(r: Review, { withMod = false, mine = false, report = false } = {}): Html {
  // On a mod's page the person's own review is #mine (where a save comes back to); in lists, each is #r<id>.
  const anchor = mine && !withMod ? 'mine' : `r${r.id}`;
  const head = html`${withMod ? html`<a class="rv-mod" href="${modLink(r)}">${r.modName ?? r.mod}</a>` : ''}
    <div class="rv-meta">${userLink(r.by)}${mine ? html` <span class="tag c">You</span>` : ''}<span>·</span><a class="rv-when" href="${modLink(r)}/${r.id}" title="${dateTime(r.createdAt)}">${ago(r.createdAt)}</a>${
      r.version ? html`<span>·</span><span class="tag">version ${r.version}</span>` : ''}${r.edits ? html`<span class="tag y">Edited ${ago(r.updatedAt)}</span>` : ''}</div>`;
  if (r.status === 'hidden') {
    return html`<article class="rv-item off" id="${anchor}">${scoreBox(null, 'md')}<div class="rv-body">${head}
      <p class="rv-gone">Hidden by the EDGEmod Reviews admins${r.hiddenAt ? html` on ${date(r.hiddenAt)}` : ''}${hiddenWords(r.hiddenReason) ? html`: ${hiddenWords(r.hiddenReason)}` : ''}. It does not count in the score.</p></div></article>`;
  }
  const withdrawn = r.status === 'withdrawn';
  return html`<article class="rv-item${mine ? ' mine' : ''}${withdrawn ? ' off' : ''}" id="${anchor}">
    ${scoreBox(r.score, 'md')}
    <div class="rv-body">${head}
      ${withdrawn ? html`<p class="rv-gone">Withdrawn by its author${r.withdrawnAt ? html` on ${date(r.withdrawnAt)}` : ''}. It does not count in the score.</p>` : ''}
      <div class="rv-text">${paragraphs(r.text ?? '')}</div>
      ${history(r)}
      ${mine ? html`<div class="rv-acts"><a class="btn sm" href="${modLink(r)}/write">${withdrawn ? 'Write it again' : 'Edit'}</a></div>` : report && !mine ? html`<div class="rv-acts">${reportForm(r)}</div>` : ''}
    </div></article>`;
}

/** The big score, its verdict, the newest version's own score, and the favourable, mixed and unfavourable counts. */
function scoreHead(s: Score): Html {
  const line = s.score === null ? `${s.count} of ${s.needed} reviews needed for a score` : `Based on ${plural(s.count, 'review')}`;
  const v = s.version;
  const versionLine = v && v.count
    ? html` · version ${v.version}: ${v.score === null ? `${v.count} of ${s.needed} reviews` : html`<b>${String(v.score)}</b> from ${plural(v.count, 'review')}`}`
    : '';
  return html`<div class="rv-scorehead">
    ${scoreBox(s.score, 'lg')}
    <div><p class="rv-verdict ${s.band ?? ''}">${s.band ? BANDS[s.band] : 'Not rated yet'}</p><p class="dim rv-line">${line}${versionLine}</p></div>
    <div class="rv-dist">${BAND_KEYS.map((b) => html`<div class="rv-dist-row"><span>${BANDS[b]}</span><progress class="${b}" max="${String(Math.max(1, s.count))}" value="${String(s.bands[b])}"></progress><b>${String(s.bands[b])}</b></div>`)}</div>
  </div>`;
}

/** The "Your review" box: what the person looking may do about reviewing this mod, and why not. */
function writeBox(ctx: PageContext, m: ModView, you: YouStanding, mine?: Review): Html {
  const write = `/reviews/${encodeURIComponent(m.id)}/write`;
  const off = (label: string): Html => html`<button class="btn" type="button" disabled>${label}</button>`;
  let body: Html;
  switch (you.status) {
    case 'sign-in':
      body = html`<a class="btn go" href="${signInHref(ctx)}">Sign in to review</a><p class="gate">Reviews come from players who downloaded the mod and played it for a while.</p>`;
      break;
    case 'username':
      body = html`<a class="btn go" href="/welcome?return=${encodeURIComponent(ctx.path)}">Choose a username</a><p class="gate">Reviews show your username, never your name or email.</p>`;
      break;
    case 'own':
      body = html`${off('Write a review')}<p class="gate">You made this mod, so you cannot review it. Players' reviews show here.</p>`;
      break;
    case 'download':
      body = html`${off('Write a review')}<p class="gate">Download the mod first. You can review it 5 hours after your first download, so you have time to play it. <a href="/mods/${encodeURIComponent(m.id)}?tab=files">Get the mod</a></p>`;
      break;
    case 'wait':
      body = html`${off('Write a review')}<p class="gate">You downloaded it recently. You can review it from <time datetime="${you.readyAt}" data-local>${dateTime(you.readyAt)}</time>, 5 hours after your first download.</p>`;
      break;
    case 'can':
      body = html`<a class="btn go" href="${write}">Write a review</a><p class="gate">A score from 1 to 100 and a few words. Your review shows your username and the version you played.</p>`;
      break;
    case 'edit':
      body = mine?.status === 'withdrawn'
        ? html`<a class="btn go" href="${write}">Write it again</a><p class="gate">You withdrew your review${mine.withdrawnAt ? html` on ${date(mine.withdrawnAt)}` : ''}. Writing it again adds an edit to its history.</p>`
        : html`<a class="btn go" href="${write}">Edit your review</a><p class="gate">Edits are public: everyone can see your original review and each change.</p>`;
      break;
    case 'hidden':
      body = html`${off('Edit your review')}<p class="gate">The admins hid your review of this mod, so it cannot be changed.</p>`;
      break;
  }
  return html`<div class="panel rv-write"><p class="label">Your review</p><div class="actions">${body}</div></div>`;
}

/** The mod, small: its card picture, name, type, author and version, linking to its page. */
function modMini(m: ModView): Html {
  return html`<a class="rv-mini" href="/mods/${encodeURIComponent(m.id)}"><span class="img"><img src="${imageUrl(m.id, m.card)}" alt="" width="256" height="128"></span>
    <span><b>${m.name}</b><small>${typeLabel(m.type)} · by ${m.author} · v${m.shown.version}</small></span></a>`;
}

function pager(listed: Pick<Listed, 'page' | 'pages'>, href: (page: number) => string): Html {
  if (listed.pages <= 1) return html``;
  return html`<nav class="pager" aria-label="Pages">
    ${listed.page > 1 ? html`<a class="btn sm" href="${href(listed.page - 1)}" rel="prev">Previous</a>` : ''}
    <span class="count">Page ${String(listed.page)} of ${String(listed.pages)}</span>
    ${listed.page < listed.pages ? html`<a class="btn sm" href="${href(listed.page + 1)}" rel="next">Next</a>` : ''}</nav>`;
}

const noteBox = (note?: ReviewNote): Html => (note ? html`<p class="panel note notice" role="status">${REVIEW_NOTES[note]}</p>` : html``);

// ---- the pages ----

const SEARCH_INFO = 'Cyberpunk 2077 mods scored from 1 to 100 by players who downloaded them. Every edit stays public.';

/**
 * /reviews: every shown review, newest revision first (or by score), in the content area of the browse layout. The
 * filters pick by the reviewed mod, Review score by the review's own score; the search box looks in mod names and
 * review text. The search box and the sort belong to the filters column's form, so the whole view is one address.
 */
export function latestPage(ctx: PageContext, c: ReviewChoices, result: Listed & { facets: Facets; bands: Record<Band, number> }, stats: Stats): Html {
  const chips = chipsOf(c, result.facets);
  return frame(ctx, reviewsMeta('EDGEmod Reviews', { description: SEARCH_INFO, noindex: chips.length > 1 || c.sort !== 'newest' }), {
    view: 'latest', choices: c, side: { stats, facets: result.facets, bands: result.bands },
  }, html`<div class="toolbar">
      <label class="sr" for="q">Search reviews</label><input class="search" id="q" name="q" type="search" form="facets" placeholder="Search reviews and mod names" value="${c.q}">
      <span class="count">${plural(result.total, 'review')}</span>
      <label class="sr" for="sort">Sort</label>
      <select class="sort" id="sort" name="sort" form="facets">${(Object.keys(REVIEW_SORTS) as ReviewSort[]).map((k) => html`<option value="${k}"${k === c.sort ? html` selected` : ''}>${REVIEW_SORTS[k]}</option>`)}</select>
    </div>
    ${chipRow(c, chips)}
    <div class="rv-list">${result.reviews.map((r) => reviewItem(r, { withMod: true, report: canReport(ctx, r) }))}${result.reviews.length ? ''
      : html`<p class="empty">${chips.length ? 'No reviews match. Try fewer filters.' : 'No reviews yet. Download a mod, play it, and be the first.'}</p>`}</div>
    ${pager(result, (p) => reviewsUrl(c, { page: p }))}`);
}

/**
 * Top rated (/reviews?view=top): the mods with a score, highest first (Browse's Highest rated), as a ranked table.
 * The filters pick the mods, Score by the mod's own score; the search box is Browse's.
 */
export function topPage(ctx: PageContext, c: ReviewChoices, result: SearchResult, stats: Stats): Html {
  const chips = chipsOf(c, result.facets);
  const first = (result.page - 1) * PAGE_SIZE;
  return frame(ctx, reviewsMeta('Top rated', { description: SEARCH_INFO, noindex: chips.length > 0 }), {
    view: 'top', choices: c, side: { stats, facets: result.facets },
  }, html`<div class="toolbar">
      <label class="sr" for="q">Search rated mods</label><input class="search" id="q" name="q" type="search" form="facets" placeholder="Search rated mods" value="${c.q}">
      <span class="count">${plural(result.total, 'rated mod')}</span>
    </div>
    ${chipRow(c, chips)}
    ${result.cards.length
      ? html`<div class="tw"><table class="rv-table"><thead><tr><th>#</th><th>Score</th><th>Mod</th><th>Type</th><th>Reviews</th></tr></thead><tbody>
        ${result.cards.map((x, i) => html`<tr><td class="n">${String(first + i + 1)}</td><td>${scoreBox(x.score, 'sm')}</td><td><a href="/reviews/${encodeURIComponent(x.id)}"><b>${x.name}</b></a><small>by ${x.author}</small></td>
          <td>${typeLabel(x.type)}</td><td class="n">${String(x.reviews)}</td></tr>`)}</tbody></table></div>`
      : html`<p class="empty">${chips.length ? 'No rated mods match. Try fewer filters.' : `No mod has a score yet: a score shows once a mod has ${MIN_REVIEWS} reviews.`}</p>`}
    ${pager(result, (p) => reviewsUrl(c, { page: p }))}`);
}

/** How scores work (/reviews?view=how). */
export function howPage(ctx: PageContext, side: Side): Html {
  return frame(ctx, reviewsMeta('How scores work', { description: SEARCH_INFO }), { view: 'how', side }, html`<div class="pagehead rv-pagehead"><div class="eyebrow">EDGEmod Reviews</div><h1>How scores <span>work</span></h1>
      <p class="lede">Every score comes from someone who downloaded the mod and had 5 hours to play it. Scores run from 1 to 100, and every edit stays visible.</p></div>
    <div class="rv-how">
      <div class="panel"><p class="label">The scale</p><p>${scoreBox(75, 'sm')} 75 to 100: favourable<br>${scoreBox(50, 'sm')} 50 to 74: mixed<br>${scoreBox(1, 'sm')} 1 to 49: unfavourable</p></div>
      <div class="panel"><p class="label">Who can review</p><p>Anyone with a free account who downloaded the mod, from 5 hours after their first download. Not the mod's own author. One review per person per mod.</p></div>
      <div class="panel"><p class="label">A mod's score</p><p>The average of its reviews, shown once it has ${String(MIN_REVIEWS)}. Each review notes the version it is about, and the newest version gets its own score too.</p></div>
      <div class="panel"><p class="label">Edits</p><p>You can edit your review at any time. The original and every edit stay public, with their dates and scores.</p></div>
    </div>`);
}

export interface ModReviewsData {
  score: Score;
  listed: Listed;
  you: YouStanding;
  /** The person's own review, whatever its status. */
  mine?: Review;
  sort: ReviewSort;
  version?: string;
  note?: ReviewNote;
}

/** A mod's reviews: the score, Write a Review, the reviews with their history, sort and version filter. */
export function modReviewsPage(ctx: PageContext, side: Side, m: ModView, d: ModReviewsData): Html {
  const base = `/reviews/${encodeURIComponent(m.id)}`;
  const href = (p: number): string => {
    const q = new URLSearchParams();
    if (d.sort !== 'newest') q.set('sort', d.sort);
    if (d.version) q.set('version', d.version);
    if (p > 1) q.set('page', String(p));
    return q.size ? `${base}?${q}` : base;
  };
  // The person's own shown review leads the first page, whatever the sort.
  const ownFirst = d.mine?.status === 'shown' && d.listed.page === 1 && (!d.version || d.mine.version === d.version);
  const others = d.listed.reviews.filter((r) => r.id !== d.mine?.id);
  const versions = m.releases.map((r) => r.version);
  return frame(ctx, reviewsMeta(`${m.name}: reviews`, { description: `Player reviews of ${m.name}, a Cyberpunk 2077 mod, scored from 1 to 100.`, noindex: m.adult }), { side }, html`
    <div class="crumbs"><a href="/reviews">Reviews</a> / ${typeLabel(m.type)} / ${m.name}</div>
    <div class="rv-modhead">${modMini(m)}<a class="btn sm" href="/mods/${encodeURIComponent(m.id)}">The mod's page</a></div>
    ${noteBox(d.note)}
    <div class="rv-top">
      <div class="panel">${scoreHead(d.score)}</div>
      ${writeBox(ctx, m, d.you, d.mine)}
    </div>
    <form class="toolbar rv-toolbar" method="get" action="${base}" data-autosubmit>
      <span class="count">${plural(d.listed.total, 'review')}</span>
      <label class="sr" for="rvVersion">Version</label>
      <select class="sort" id="rvVersion" name="version"><option value="">All versions</option>${versions.map((v) => html`<option value="${v}"${v === d.version ? html` selected` : ''}>Version ${v}</option>`)}</select>
      <label class="sr" for="rvSort">Sort</label>
      <select class="sort" id="rvSort" name="sort">${(Object.keys(REVIEW_SORTS) as ReviewSort[]).map((k) => html`<option value="${k}"${k === d.sort ? html` selected` : ''}>${REVIEW_SORTS[k]}</option>`)}</select>
      <button class="btn sm apply" type="submit">Show</button>
    </form>
    <div class="rv-list">${ownFirst ? reviewItem(d.mine!, { mine: true }) : ''}${others.map((r) => reviewItem(r, { report: canReport(ctx, r) }))}${
      !ownFirst && !others.length ? html`<p class="empty">${d.version ? 'No reviews of this version yet.' : 'No reviews yet.'}</p>` : ''}</div>
    ${pager(d.listed, href)}`);
}

/** One review at its own address: shown, withdrawn (with its history) or hidden. */
export function reviewPage(ctx: PageContext, side: Side, m: ModView, r: Review, mine: boolean, note?: ReviewNote): Html {
  return frame(ctx, reviewsMeta(`${r.by} on ${m.name}`, { noindex: r.status !== 'shown' || m.adult }), { side }, html`
    <div class="crumbs"><a href="/reviews">Reviews</a> / <a href="/reviews/${encodeURIComponent(m.id)}">${m.name}</a> / ${r.by}</div>
    <div class="rv-modhead">${modMini(m)}<a class="btn sm" href="/reviews/${encodeURIComponent(m.id)}">All reviews of this mod</a></div>
    ${noteBox(note)}
    <div class="rv-list">${reviewItem(r, { mine, report: !mine && !note && canReport(ctx, r) })}</div>`);
}

export interface WriteData {
  you: Standing;
  mine?: Review;
  /** What the person typed, when the form came back with a problem. */
  values?: { score: string; version: string; text: string };
  problem?: string;
  username: string;
}

/** Write a review, or edit your own; withdraw it from here too. */
export function writePage(ctx: PageContext, side: Side, m: ModView, d: WriteData): Html {
  const base = `/reviews/${encodeURIComponent(m.id)}`;
  const editing = d.you.status === 'edit';
  const crumbs = html`<div class="crumbs"><a href="/reviews">Reviews</a> / <a href="${base}">${m.name}</a> / ${editing ? 'Edit your review' : 'Write a review'}</div>`;
  if (d.you.status !== 'can' && d.you.status !== 'edit') {
    return frame(ctx, reviewsMeta(`Review ${m.name}`, { noindex: true }), { side }, html`${crumbs}
      <div class="rv-modhead">${modMini(m)}</div><div class="rv-gate">${writeBox(ctx, m, d.you, d.mine)}</div>`);
  }
  const shown = d.mine && d.mine.status !== 'hidden' ? d.mine : undefined;
  const score = Number(d.values?.score) || shown?.score || 70;
  const band = bandOf(Math.max(1, Math.min(100, Math.round(score))));
  const version = d.values?.version || shown?.version || (d.you.status === 'can' ? d.you.version : m.shown.version);
  const text = d.values?.text ?? shown?.text ?? '';
  const withdrawn = d.mine?.status === 'withdrawn';
  return frame(ctx, reviewsMeta(editing ? `Edit your review of ${m.name}` : `Review ${m.name}`, { noindex: true }), { side }, html`${crumbs}
    <div class="rv-modhead">${modMini(m)}</div>
    <form class="panel rv-form" id="rvForm" method="post" action="${base}/write">
      <p class="label">${editing ? (withdrawn ? 'Write your review again' : 'Edit your review') : 'Your review'}</p>
      ${d.problem ? html`<p class="problem" role="alert">${d.problem}</p>` : ''}
      <div class="rv-scorepick">
        <span class="ms lg ${band}" id="rvBox" aria-hidden="true">${String(score)}</span>
        <div><label for="rvNum">Score, from 1 to 100</label>
          <input type="range" id="rvScore" min="1" max="100" value="${String(score)}" aria-label="Score" hidden>
          <div class="row"><input class="search rv-num" id="rvNum" name="score" type="number" min="1" max="100" step="1" required value="${String(score)}"><span class="rv-verdict ${band}" id="rvVerdict">${BANDS[band]}</span></div></div>
      </div>
      <label for="rvVersionPick">The version you played</label>
      <select class="sort" id="rvVersionPick" name="version">${m.releases.map((r) => html`<option value="${r.version}"${r.version === version ? html` selected` : ''}>${r.version}</option>`)}</select>
      <label for="rvText">Your review</label>
      <textarea id="rvText" name="text" rows="8" required data-min="${String(TEXT_MIN)}" data-max="${String(TEXT_MAX)}" placeholder="What did you like, what did not work, and what else you run with it.">${text}</textarea>
      <p class="dim rv-count" id="rvCount">${String(TEXT_MIN)} to ${TEXT_MAX.toLocaleString('en-GB')} characters.</p>
      <div class="panel note rv-before"><p class="label">Before you post</p><p>Your review shows your username, <b>${d.username}</b>, and the version. ${editing
        ? 'Saving adds an edit: your original review and every earlier edit stay public, with their dates and scores.'
        : 'You can edit it later; edits are public, so people see your original review and each change.'} Plain text only: links show as text.</p></div>
      <div class="row"><button class="btn go" type="submit">${editing ? 'Save' : 'Post the review'}</button><a class="btn" href="${base}">Cancel</a></div>
    </form>
    ${editing && !withdrawn ? html`<form class="panel rv-withdraw" method="post" action="${base}/withdraw">
      <p class="label">Withdraw</p>
      <label class="toggle"><input type="checkbox" name="confirm" value="1" required> Withdraw my review. It leaves the score and the lists. Its history stays at its own address, and I can write it again later.</label>
      <button class="btn sm danger" type="submit">Withdraw my review</button></form>` : ''}`);
}

/** A reviewer's public page: their username, reviews, how many and the average they give. Never their name or email. */
export function reviewerPage(ctx: PageContext, side: Side, username: string, listed: Listed & { average: number | null }, isMe: boolean): Html {
  const base = `/reviews/by/${encodeURIComponent(username)}`;
  return frame(ctx, reviewsMeta(`${username}'s reviews`, { description: `Cyberpunk 2077 mod reviews by ${username} on EDGEmod Reviews.` }), { side }, html`
    <div class="pagehead rv-pagehead"><div class="eyebrow">Reviewer</div><h1>${username}</h1>
      <div class="stats"><span><b>${String(listed.total)}</b>${listed.total === 1 ? 'review' : 'reviews'}</span><span><b>${listed.average === null ? '–' : String(listed.average)}</b>average score given</span></div>
      ${isMe ? html`<p class="dim">This is your public page. Only your username shows: never your name, email or how you sign in. <a href="/me?tab=reviews">My reviews</a> also lists withdrawn ones.</p>` : ''}</div>
    <div class="rv-list">${listed.reviews.map((r) => reviewItem(r, { withMod: true, mine: isMe, report: !isMe && canReport(ctx, r) }))}${listed.reviews.length ? '' : html`<p class="empty">No reviews yet.</p>`}</div>
    ${pager(listed, (p) => (p > 1 ? `${base}?page=${p}` : base))}`);
}

export interface MyReviews {
  reviews: Review[];
  ready: { mod: string; name: string }[];
  waiting: { mod: string; name: string; readyAt: string }[];
}

/** The Account page's My reviews tab. */
export function myReviewsPanel(username: string | undefined, d: MyReviews): Html {
  return html`${username ? html`<div class="row rv-mine-head"><p class="dim">Your reviews are public, under your username <b>${username}</b>, with their edit history.</p>
      <a class="btn sm" href="/reviews/by/${encodeURIComponent(username)}">Your public reviews page</a></div>` : ''}
    ${d.ready.length || d.waiting.length ? html`<div class="panel note rv-ready"><p class="label">Ready to review</p>
      ${d.ready.map((m) => html`<div class="row"><span>${m.name}</span><a class="btn sm go" href="/reviews/${encodeURIComponent(m.mod)}/write">Write a review</a></div>`)}
      ${d.waiting.map((m) => html`<div class="row"><span>${m.name}</span><span class="dim">you can review it from <time datetime="${m.readyAt}" data-local>${dateTime(m.readyAt)}</time></span></div>`)}</div>` : ''}
    ${d.reviews.length ? html`<div class="rv-list">${d.reviews.map((r) => reviewItem(r, { withMod: true, mine: true }))}</div>`
      : html`<p class="empty">Reviews you write show up here. You can review a mod 5 hours after you first download it.</p>`}`;
}
