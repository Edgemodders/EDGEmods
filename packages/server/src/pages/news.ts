// News (the owner, 2027-01-02): the News page (/news, a card for each published story), a story's own page
// (/news/<slug>), the home page's "03 News" column, and Admin's story editor (/admin/news/<id>). A story's text is
// the indexer's sanitized HTML (news.ts storyHtml); everything else goes through the escaping html template.

import { html, raw, type Html } from '../html.js';
import { NEWS_LIMITS, storyHtml, type NewsItem } from '../news.js';
import { date } from '../words.js';
import { page, type PageContext } from './layout.js';

const pictureUrl = (n: NewsItem): string => `/news/${encodeURIComponent(n.slug)}/picture?v=${encodeURIComponent(n.updatedAt)}`;
const storyUrl = (n: NewsItem): string => `/news/${encodeURIComponent(n.slug)}`;

/** The home page's News column: the newest stories, each a link to its page. */
export function newsColumn(items: NewsItem[]): Html {
  return items.length
    ? html`<ul class="newslist">${items.map((n) => html`<li><time datetime="${n.publishedAt ?? ''}">${date(n.publishedAt)}</time><a href="${storyUrl(n)}">${n.title}</a></li>`)}</ul>`
    : html`<p class="empty">No news yet.</p>`;
}

function newsCard(n: NewsItem): Html {
  return html`<article class="newscard">
    ${n.picture ? html`<a class="img" href="${storyUrl(n)}" tabindex="-1" aria-hidden="true"><img src="${pictureUrl(n)}" alt="" loading="lazy"></a>` : ''}
    <div class="body"><time datetime="${n.publishedAt ?? ''}">${date(n.publishedAt)}</time>
      <h2><a href="${storyUrl(n)}">${n.title}</a></h2>
      <p>${n.summary}</p>
      <a class="more" href="${storyUrl(n)}">Read the story →</a></div></article>`;
}

/** The News page: a card for each published story, newest first. */
export function newsPage(ctx: PageContext, items: NewsItem[], paging: { page: number; pages: number }): Html {
  const nav = paging.pages > 1
    ? html`<nav class="pager" aria-label="Pages">${paging.page > 1 ? html`<a class="btn sm" href="/news?page=${String(paging.page - 1)}">← Newer</a>` : ''}
        <span class="dim">Page ${String(paging.page)} of ${String(paging.pages)}</span>${paging.page < paging.pages ? html`<a class="btn sm" href="/news?page=${String(paging.page + 1)}">Older →</a>` : ''}</nav>`
    : '';
  return page(ctx, { title: 'News', nav: 'news', description: 'News from EDGEmods: the mod registry and website for Cyberpunk 2077.' }, html`<main class="wrap">
    <div class="pagehead"><div class="eyebrow">EDGEmods</div><h1><span>News</span></h1></div>
    ${items.length ? html`<div class="newscards">${items.map(newsCard)}</div>${nav}` : html`<p class="empty">No news yet. Stories show here when EDGEmods publishes them.</p>`}
  </main>`);
}

/** A story's own page. A draft shows only to admins, with a banner saying so. */
export function storyPage(ctx: PageContext, n: NewsItem, o: { admin: boolean }): Html {
  return page(ctx, { title: n.title, nav: 'news', description: n.summary, image: n.picture ? pictureUrl(n) : undefined, noindex: n.status !== 'published' }, html`<main class="wrap story">
    <div class="crumbs"><a href="/news">News</a> / ${n.title}</div>
    ${n.status !== 'published' ? html`<p class="panel note notice" role="status">A draft: only admins see it. Publish it in <a href="/admin/news/${String(n.id)}">Admin › News</a>.</p>` : ''}
    <div class="pagehead"><div class="eyebrow">${n.publishedAt ? html`<time datetime="${n.publishedAt}">${date(n.publishedAt)}</time>` : 'Not published'} · ${n.authorName}</div><h1>${n.title}</h1>
      <p class="lede">${n.summary}</p></div>
    ${n.picture ? html`<figure class="storypic"><img src="${pictureUrl(n)}" alt=""></figure>` : ''}
    <article class="readme">${raw(storyHtml(n.body))}</article>
    <p class="dim"><a href="/news">← All news</a>${o.admin ? html` · <a href="/admin/news/${String(n.id)}">Edit in Admin</a>` : ''}</p>
  </main>`);
}

export const NEWS_NOTES = {
  created: 'The story is saved as a draft. Publish it when it is ready.',
  saved: 'The story is saved.',
  published: 'The story is published: it shows on the News page and the home page.',
  unpublished: 'The story is a draft again: it no longer shows.',
  picture: 'The picture is saved.',
  'picture-removed': 'The picture is taken away.',
} as const;
export type NewsNote = keyof typeof NEWS_NOTES;

/** Admin's story editor: the words (a form), the picture (its own upload), publish or draft, delete. */
export function storyEditPage(ctx: PageContext, n: NewsItem | undefined, o: { note?: NewsNote; problem?: string; values?: { title: string; summary: string; body: string } }): Html {
  const v = o.values ?? { title: n?.title ?? '', summary: n?.summary ?? '', body: n?.body ?? '' };
  const action = n ? `/admin/news/${String(n.id)}` : '/admin/news';
  return page(ctx, { title: n ? `Edit: ${n.title}` : 'New story', noindex: true }, html`<main class="wrap newsedit">
    <div class="crumbs"><a href="/admin?tab=news">Admin › News</a> / ${n ? n.title : 'New story'}</div>
    <div class="pagehead"><h1>${n ? html`Edit <span>story</span>` : html`New <span>story</span>`}</h1>
      ${n ? html`<p class="dim">${n.status === 'published' ? html`Published ${date(n.publishedAt)}, at <a href="${storyUrl(n)}">${storyUrl(n)}</a>.` : html`A draft. Its page once published: ${storyUrl(n)} (<a href="${storyUrl(n)}">look at it now</a>).`}</p>` : ''}</div>
    ${o.note ? html`<p class="panel note notice" role="status">${NEWS_NOTES[o.note]}</p>` : ''}
    ${o.problem ? html`<p class="panel warn" role="alert"><span class="label">Not saved</span>${o.problem}</p>` : ''}
    <form class="panel stack" method="post" action="${action}">
      <input type="hidden" name="action" value="save">
      <label for="title">Title</label><input class="search" id="title" name="title" maxlength="${String(NEWS_LIMITS.title)}" required value="${v.title}">
      <label for="summary">Summary <small class="dim">(the card and the home page show it; up to ${String(NEWS_LIMITS.summary)} characters)</small></label>
      <textarea class="search" id="summary" name="summary" rows="3" maxlength="${String(NEWS_LIMITS.summary)}" required>${v.summary}</textarea>
      <label for="body">The story <small class="dim">(markdown: ## headings, **bold**, [links](https://...), lists; pictures from other sites are left out)</small></label>
      <textarea class="search mono" id="body" name="body" rows="18" maxlength="${String(NEWS_LIMITS.body)}">${v.body}</textarea>
      <div class="acts"><button class="btn go" type="submit">${n ? 'Save' : 'Save as a draft'}</button></div>
    </form>
    ${n ? html`<div class="panel stack">
        <p class="label">Picture</p>
        ${n.picture ? html`<img class="storythumb" src="${pictureUrl(n)}" alt="">` : html`<p class="dim">No picture. The card and the story show one when it has one.</p>`}
        <form method="post" action="/admin/news/${String(n.id)}/picture" enctype="multipart/form-data" class="acts">
          <label class="sr" for="picture">Picture</label><input id="picture" type="file" name="picture" accept="image/png,image/jpeg,image/webp" required>
          <button class="btn sm" type="submit">Upload</button><small class="dim">PNG, JPEG or WebP, up to 5 MB; about 1280 × 640 suits the card</small></form>
        ${n.picture ? html`<form method="post" action="/admin/news/${String(n.id)}"><input type="hidden" name="action" value="picture-remove"><button class="btn sm" type="submit">Take the picture away</button></form>` : ''}
      </div>
      <div class="panel acts">
        <form method="post" action="/admin/news/${String(n.id)}"><input type="hidden" name="action" value="${n.status === 'published' ? 'unpublish' : 'publish'}">
          <button class="btn ${n.status === 'published' ? '' : 'go'}" type="submit">${n.status === 'published' ? 'Back to a draft' : 'Publish'}</button></form>
        <form method="post" action="/admin/news/${String(n.id)}" class="acts"><input type="hidden" name="action" value="delete">
          <label><input type="checkbox" name="sure" value="yes" required> Yes, delete it for good</label>
          <button class="btn danger" type="submit">Delete</button></form>
      </div>` : ''}
  </main>`);
}

/** Admin › News: every story, drafts first, with New story. */
export function adminNewsTab(items: NewsItem[]): Html {
  return html`<p class="acts"><a class="btn go" href="/admin/news/new">New story</a> <span class="dim">Stories show on the News page and the home page once published.</span></p>
    ${items.length
      ? html`<div class="tw"><table><thead><tr><th>Story</th><th>State</th><th>Date</th><th></th></tr></thead><tbody>
        ${items.map((n) => html`<tr><td><b>${n.title}</b><small>${storyUrl(n)}</small></td>
          <td>${n.status === 'published' ? html`<span class="st on">Published</span>` : html`<span class="st wip">Draft</span>`}</td>
          <td class="n left">${date(n.publishedAt ?? n.updatedAt)}</td>
          <td class="acts"><a class="btn sm" href="/admin/news/${String(n.id)}">Edit</a><a class="btn sm" href="${storyUrl(n)}">Look</a></td></tr>`)}
        </tbody></table></div>`
      : html`<p class="empty">No stories yet.</p>`}`;
}
