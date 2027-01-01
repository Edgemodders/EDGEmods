// Admin › GitHub App (github-app-setup.ts; MD13): whether publishing has its App, and the buttons that make it on
// GitHub in one step (the manifest flow). The manifest goes in a form that posts to GitHub; the page allows that one
// form address in its policy.

import { html, type Html } from '../html.js';
import { message, page, type PageContext } from './layout.js';

export interface GitHubAppState {
  /** The App publishing uses now (this start's settings). */
  live?: { slug: string };
  /** An App made here and kept in the data folder, read at the next start. */
  saved?: { name: string; slug: string; htmlUrl: string; owner: string | null; madeAt: string };
  problems: string[];
}

export function githubAppPage(ctx: PageContext, s: GitHubAppState, o: { manifest: string; orgUrl: string; userUrl: string; org: string; onPc: boolean }): Html {
  const status = s.live
    ? html`<p class="panel ok"><span class="label">On</span>Publishing uses the GitHub App <a href="https://github.com/apps/${s.live.slug}">${s.live.slug}</a>. To change its settings, open it on GitHub.</p>`
    : s.saved
    ? html`<p class="panel ok"><span class="label">Made</span>The App <a href="${s.saved.htmlUrl}">${s.saved.name}</a> is made${s.saved.owner ? html` under ${s.saved.owner}` : ''} and its keys are kept on this server. <b>Restart the site</b> to turn publishing on.</p>`
    : html`<p class="panel warn"><span class="label">Off</span>No GitHub App yet: publishing on the website, from VS Code and through an assistant is off.</p>`;
  const make = !s.live && !s.saved
    ? html`<section class="panel">
      <h2>Make the App on GitHub</h2>
      <p>GitHub shows its own <b>Create GitHub App</b> page with everything filled in; you press <b>Create GitHub App</b> there, and GitHub sends you back here with the App's keys, which this server keeps. No key passes through you.</p>
      <ul>
        <li>Name: <b>${JSON.parse(o.manifest).name}</b>. It may only write to the repositories a modder gives it: <b>Contents: read and write</b> (and Metadata: read-only, which comes with it). Nothing else.</li>
        <li>Connect GitHub comes back to <code>${JSON.parse(o.manifest).callback_urls[0]}</code>; after installing, GitHub sends modders to Add a mod.</li>
        <li>${o.onPc ? html`This site is on a PC, so the App has no webhook (GitHub cannot reach a PC).` : html`Its webhook tells this site about new releases and pushes at once.`}</li>
        <li>Any account can install it, each on the repositories they pick.</li>
      </ul>
      <div class="editor-way-actions">
        <form method="post" action="${o.orgUrl}"><input type="hidden" name="manifest" value="${o.manifest}"><button type="submit" class="btn go">Make it under ${o.org}</button></form>
        <form method="post" action="${o.userUrl}"><input type="hidden" name="manifest" value="${o.manifest}"><button type="submit" class="btn">Make it under my own account</button></form>
      </div>
      <p class="dim">${o.org} is the usual owner, so the App belongs to Edgemodders; you must be an owner of the organisation on GitHub. The button works for an hour after this page opens.</p>
    </section>`
    : '';
  const problems = s.problems.length ? html`<section class="panel"><h2>Settings</h2><ul>${s.problems.map((p) => html`<li>${p}</li>`)}</ul></section>` : '';
  return page(ctx, { title: 'GitHub App', noindex: true }, html`<main class="wrap editor-page">
  <div class="pagehead"><p class="eyebrow"><a href="/admin">Admin</a> · GitHub App</p><h1>The GitHub <span>App</span></h1>
    <p class="lede">Publishing works through the EDGEmods GitHub App: modders install it on the repositories they choose, and EDGEmods writes only there (edgemods.json, the page and the release).</p></div>
  ${status}
  ${make}
  ${problems}
</main>`);
}

export function githubAppDone(ctx: PageContext, r: { ok: true; name: string; htmlUrl: string } | { ok: false; why: string }): Html {
  return r.ok
    ? message(ctx, { title: 'GitHub App made', eyebrow: 'Admin · GitHub App', heading: html`App <span>made</span>`, lede: `GitHub made ${r.name}, and this server keeps its keys. Restart the site to turn publishing on.`, actions: html`<a class="btn go" href="/admin/github-app">Back to the GitHub App</a><a class="btn" href="${r.htmlUrl}">Open it on GitHub</a>` })
    : message(ctx, { title: 'GitHub App not made', eyebrow: 'Admin · GitHub App', heading: html`Not <span>made</span>`, lede: r.why, actions: html`<a class="btn go" href="/admin/github-app">Back to the GitHub App</a>` });
}
