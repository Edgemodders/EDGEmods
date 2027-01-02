// The frame every page shares: head, status bar, footer. No inline scripts or styles: the Content-Security-Policy
// allows only the site's own files.

import { html, pathOf, type Html } from '../html.js';
import { DEFAULT_THEME, THEMES, type Theme } from '../themes.js';
import { dateTime } from '../words.js';

/** A mod's picture as this site serves it. */
export const imageUrl = (id: string, path: string): string => `/mods/${encodeURIComponent(id)}/images/${pathOf(path)}`;

export interface Viewer {
  /** Auth0's user id. */
  id?: string;
  name: string;
  /** Their EDGEmods username, once chosen: what reviews show as the author. */
  username?: string;
  /** The GitHub login, for a GitHub sign-in. */
  github?: string;
  githubId?: number;
  /** How they signed in, in words: GitHub, Google, Email and password. */
  via?: string;
  admin: boolean;
  /** EDGEdb's address, for someone who may open it (an admin, or on its allow list); the menu links to it. */
  edgedb?: string;
  /** Opted in to adult mods in their settings. */
  adult: boolean;
  /** The mods they like. */
  liked?: ReadonlySet<string>;
  /** When this session began (ISO). */
  since?: string;
}

export interface PageContext {
  publicUrl: string;
  /** Changes when site.css or site.js change, so browsers fetch the new ones. */
  assetVersion: string;
  viewer?: Viewer;
  /** The request's path and query, for the canonical link and the search box. */
  path: string;
  q?: string;
  /** For the VS Code extension: the page's own content only, with no site frame, shown in an editor tab. */
  embed?: boolean;
  /** The colour theme the person picked (the edgemods_theme cookie); the default when left out. */
  theme?: Theme;
}

export interface PageMeta {
  title: string;
  description?: string;
  /** An image for link previews (Discord, Reddit): a path on this site. */
  image?: string;
  /** Which navigation link is the current page. */
  nav?: 'browse' | 'new' | 'publish' | 'reviews' | 'news' | 'deck' | 'editor' | 'database';
  /** EDGEmod Reviews, the review site within the site: its name in the title. */
  site?: 'reviews';
  /** Leave out of search engines. */
  noindex?: boolean;
  /** More of the site's own scripts and stylesheets, for this page only (Add a mod's editor). */
  scripts?: string[];
  styles?: string[];
}

export const ICON = {
  down: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M6 11l6 6 6-6M5 20h14"/></svg>`,
  box: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4z M4 8l8 4 8-4 M12 12v8"/></svg>`,
  clock: html`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>`,
  lock: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  heart: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`,
};

/** The sign-in page's address, coming back to where the person was. */
export function signInHref(ctx: Pick<PageContext, 'path'>): string {
  return ctx.path === '/' || ctx.path.startsWith('/signin') || ctx.path.startsWith('/auth/') ? '/signin' : `/signin?return=${encodeURIComponent(ctx.path)}`;
}

/**
 * A like button. Signed in: a small form that works without JavaScript (site.js sends it in place). Visitors: a
 * link to sign in, with the count.
 */
export function likeButton(ctx: PageContext, modId: string, count: number, extra = ''): Html {
  const n = html`<span class="n">${count.toLocaleString('en')}</span>`;
  // The wide button on a mod's page says what it does in words too; site.js keeps the word current.
  const word = (on: boolean): Html => (extra.includes('wide') ? html`<span class="w">${on ? 'Liked' : 'Like'}</span>` : html``);
  if (!ctx.viewer) return html`<a class="like${extra}" href="${signInHref(ctx)}" title="Sign in to like">${ICON.heart}${word(false)}${n}</a>`;
  const on = Boolean(ctx.viewer.liked?.has(modId));
  return html`<form class="likeform${extra}" method="post" action="/mods/${encodeURIComponent(modId)}/like">
    <input type="hidden" name="like" value="${on ? '0' : '1'}"><input type="hidden" name="return" value="${ctx.path}">
    <button class="like" type="submit" aria-pressed="${on ? 'true' : 'false'}" title="${on ? 'Unlike' : 'Like'}">${ICON.heart}${word(on)}${n}</button></form>`;
}

/** One group of filter boxes with their counts, as Browse and EDGEmod Reviews show them. Empty groups are left out. */
export function facetBox(name: string, title: string, list: { value: string; label: string; count: number }[], selected: readonly string[], label: (value: string, label: string) => string): Html {
  if (!list.length) return html``;
  return html`<fieldset class="facet"><legend>${title}</legend>${list.map((f) => html`<label><input type="checkbox" name="${name}" value="${f.value}"${
    selected.includes(f.value) ? html` checked` : ''}>${label(f.value, f.label)}<small>${f.count}</small></label>`)}</fieldset>`;
}

/** The filters column's last group: adult mods follow the person's settings, never a box here. */
export function adultFacet(ctx: PageContext): Html {
  return html`<fieldset class="facet"><legend>Adult mods</legend><p class="locked">${ctx.viewer ? (ctx.viewer.adult ? 'Shown, as your settings say.' : 'Hidden. Change it in your settings.') : 'Hidden. Sign in to choose.'}</p></fieldset>`;
}

/**
 * The theme picker, in the footer and the account menu: one button per theme in a small form, so it works without
 * JavaScript (POST /theme sets the cookie and comes back here); site.js switches the page in place instead.
 */
export function themePicker(ctx: PageContext): Html {
  const current = ctx.theme ?? DEFAULT_THEME;
  return html`<form class="themepick" method="post" action="/theme"><span class="label">Theme</span>
    <input type="hidden" name="return" value="${ctx.path}">${THEMES.map((t) => html`<button type="submit" name="theme" value="${t.id}" aria-pressed="${t.id === current ? 'true' : 'false'}">${t.name}</button>`)}</form>`;
}

function accountMenu(ctx: PageContext, themes: boolean): Html {
  const v = ctx.viewer;
  if (!v) return html`<a class="btn sm go" href="${signInHref(ctx)}">Sign in</a>`;
  return html`<details class="usermenu"><summary class="who"><span class="avatar">${v.name.slice(0, 1).toUpperCase()}</span>${v.name.split(' ')[0]}</summary>
    <div class="menu">
      <div class="head"><b>${v.name}</b>${v.github ? html`GitHub · ${v.github}` : ''}${v.since
        ? html`<small class="since">Logged in since <time datetime="${v.since}" data-local>${dateTime(v.since)}</time></small>` : ''}</div>
      <a href="/me">Profile</a>
      <a href="/me?tab=likes">Liked mods</a>
      <a href="/me?tab=downloads">Downloaded mods</a>
      <a href="/me?tab=reviews">My reviews</a>
      <a href="/me?tab=mods">My mods</a>
      <a href="/me?tab=settings">Settings</a>
      ${v.admin ? html`<a href="/admin">Admin</a>` : ''}
      ${themes ? html`<div class="menutheme">${themePicker(ctx)}</div>` : ''}
      <form method="post" action="/auth/signout"><button type="submit">Sign out</button></form>
    </div></details>`;
}

/**
 * The header on every page; EDGEmod Reviews adds its own sub-bar under it (pages/reviews.ts), and so do EDGEdb's
 * pages at /edgedb/, which get this row from GET /api/v1/header (the owner, 2027-01-01). Its look is
 * public/header.css, scoped to .edgemods-header so it reads the same on their pages as on ours. Their pages wear no
 * theme, so the account menu's theme picker is left out there (`themes: false`).
 */
export function siteHeader(ctx: PageContext, meta: PageMeta, opts: { themes?: boolean } = {}): Html {
  const nav: [string, string, PageMeta['nav']][] = [
    // Browse already sorts by recently updated.
    ['/mods', 'Browse', 'browse'],
    // Newest mods first; "Recent" since 2027-01-02 (the owner), once "New".
    ['/mods?sort=new', 'Recent', 'new'],
    ['/reviews', 'Reviews', 'reviews'],
    // News (the owner, 2027-01-02): the stories page.
    ['/news', 'News', 'news'],
    ['/deck', 'Browser Deck', 'deck'],
    ['/editor', 'Editor', 'editor'],
    ['/publish', 'Add a mod', 'publish'],
  ];
  // EDGEdb, the game files database, at /edgedb/ (EDGEdb's pages, behind the sign-in): in the main row for those it is
  // open to (EDGEMODS_EDGEDB_ACCESS), moved there from the account menu (the owner, 2027-01-01).
  if (ctx.viewer?.edgedb) nav.push([ctx.viewer.edgedb, 'Database', 'database']);
  return html`<header class="bar edgemods-header"><div class="wrap">
  <a class="logo" href="/"><span class="dot"></span>EDGE<span>mods</span></a>
  <nav aria-label="Main">${nav.map(([href, label, key]) => html`<a href="${href}"${key && key === meta.nav ? html` aria-current="page"` : ''}>${label}</a>`)}</nav>
  <form action="/mods" role="search"><label class="sr" for="topq">Search mods</label>
    <input class="search" id="topq" name="q" type="search" placeholder="Search mods" value="${ctx.q ?? ''}"></form>
  <div class="account">${accountMenu(ctx, opts.themes !== false)}</div>
</div></header>`;
}

export function page(ctx: PageContext, meta: PageMeta, body: Html): Html {
  if (ctx.embed) return body;
  const description = meta.description ?? 'Find, install and share Cyberpunk 2077 mods. Every mod lives in its author\'s own repository.';
  const siteName = meta.site === 'reviews' ? 'EDGEmod Reviews' : 'EDGEmods';
  const title = meta.title === siteName ? meta.title : `${meta.title} · ${siteName}`;
  return html`<!doctype html>
<html lang="en" data-theme="${ctx.theme ?? DEFAULT_THEME}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${meta.noindex ? html`<meta name="robots" content="noindex">` : html`<link rel="canonical" href="${ctx.publicUrl}${ctx.path}">`}
<meta property="og:site_name" content="EDGEmods">
<meta property="og:title" content="${meta.title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
${meta.image ? html`<meta property="og:image" content="${ctx.publicUrl}${meta.image}"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="icon" type="image/png" href="/assets/icon.png">
${(meta.styles ?? []).map((s) => html`<link rel="stylesheet" href="${s}?v=${ctx.assetVersion}">`)}
<link rel="stylesheet" href="/assets/site.css?v=${ctx.assetVersion}">
<link rel="stylesheet" href="/assets/header.css?v=${ctx.assetVersion}">
${(meta.scripts ?? []).map((s) => html`<script src="${s}?v=${ctx.assetVersion}" defer></script>`)}
<script src="/assets/site.js?v=${ctx.assetVersion}" defer></script>
</head>
<body>
${siteHeader(ctx, meta)}
${body}
<footer class="wrap"><span>EDGEMODS · THE EDGE MOD REGISTRY FOR CYBERPUNK 2077</span>
  <nav><a href="/publish">Add a mod</a><a href="https://edgemodders.github.io/EDGEmods/">Docs</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
  ${themePicker(ctx)}
  <span>Mods live in their authors' repositories. Not affiliated with CD Projekt RED.</span></footer>
</body>
</html>`;
}

/** A plain page with a heading, a few words and buttons: not found, sign in, gates. */
export function message(ctx: PageContext, meta: PageMeta & { eyebrow: string; heading: Html; lede: string; actions?: Html }): Html {
  return page(ctx, { ...meta, noindex: true }, html`<main class="wrap"><div class="pagehead">
    <div class="eyebrow">${meta.eyebrow}</div><h1>${meta.heading}</h1><p class="lede">${meta.lede}</p>
    <div class="cta">${meta.actions ?? html`<a class="btn go" href="/mods">Browse mods</a>`}</div></div></main>`);
}
