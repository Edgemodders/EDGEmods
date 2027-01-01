// Add a mod (docs/design.md, "Publishing on the website"): the start page (connect GitHub, pick a repository, carry on
// with a draft) and a draft's page, a form in sections that each save on their own, so nothing needs JavaScript.
// public/publish.js makes it nicer: the card is cropped to 2:1 in the browser, and the page gets the editor.

import { formatBytes, LIMITS, LINK_KEYS, MOD_TYPES, type Issue } from '@edgemodders/edgemods-format';
import { html, type Html } from '../html.js';
import type { Draft, RepoChoice } from '../publish.js';
import { message, page, signInHref, type PageContext } from './layout.js';
import { typeLabel } from '../words.js';

export const PUBLISH_NOTES = {
  connected: 'GitHub is connected.',
  disconnected: 'GitHub is disconnected from your EDGEmods account. To take back the App\'s access to your repositories too, uninstall the EDGEmods App in your GitHub settings.',
  saved: 'Saved.',
  card: 'The card picture is saved.',
  file: 'The file is on the draft release.',
  files: 'The files are saved.',
  page: 'The page is saved.',
  readme: 'Your README is copied into the editor. Change it as you like: it stays the page\'s own file.',
  requirements: 'The requirements are saved.',
  discarded: 'The draft is discarded.',
} as const;
export type PublishNote = keyof typeof PUBLISH_NOTES;

const STEPS: [string, string][] = [
  ['Connect GitHub', 'Install the EDGEmods App on the repositories you choose. EDGEmods can write to those only.'],
  ['Pick the repository', 'Any public repository you administer, yours or an organisation\'s.'],
  ['Describe it', 'Name, a short summary, type, tags, a card picture, the files and what it needs.'],
  ['Write its page', 'In the editor here, or use your README.'],
  ['Publish', 'EDGEmods commits edgemods.json and the page, makes the release, and lists the mod at once while its files are checked.'],
];

const head = (eyebrow: string, title: Html, lede: string): Html => html`<div class="pagehead"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p class="lede">${lede}</p></div>`;
const noteBox = (note?: PublishNote, problem?: string): Html =>
  problem ? html`<div class="panel warn" role="alert"><p class="label">Not done</p><p>${problem}</p></div>`
    : note ? html`<div class="panel ok" role="status"><p class="label">Done</p><p>${PUBLISH_NOTES[note]}</p></div>` : html``;

/** The start page, for everyone: what it does, and the next step for this person. */
export function publishHome(ctx: PageContext, s: {
  on: boolean; signedIn: boolean; login?: string; choices?: RepoChoice[]; drafts?: Draft[]; installUrl?: string; note?: PublishNote; problem?: string;
}): Html {
  const steps = html`<ol class="steps">${STEPS.map(([title, text], i) => html`<li class="panel"><span class="id">${String(i + 1).padStart(2, '0')}</span><h3>${title}</h3><p>${text}</p></li>`)}</ol>`;
  let body: Html;
  if (!s.on) {
    body = html`<div class="panel note"><p class="label">Not set up here</p><p>Publishing on the website needs the EDGEmods GitHub App, which this server does not have yet. Browsing and downloading work as usual.</p></div>${steps}`;
  } else if (!s.signedIn) {
    body = html`${steps}<div class="cta"><a class="btn go" href="${signInHref(ctx)}">Sign in to add a mod</a></div>`;
  } else if (!s.login) {
    body = html`${noteBox(s.note, s.problem)}${steps}
      <div class="panel pub-connect"><p class="label">Step 1</p><p>Connect your GitHub account. GitHub asks you to approve the EDGEmods App; then you pick which repositories it may use.</p>
        <a class="btn go" href="/github/connect">Connect GitHub</a></div>`;
  } else {

    body = html`${noteBox(s.note, s.problem)}
      <div class="panel pub-connect"><p>Connected to GitHub as <b>${s.login}</b>.</p>
        <form method="post" action="/github/disconnect"><button class="btn sm" type="submit">Disconnect</button></form></div>
      ${s.drafts?.length ? html`<section class="sec"><div class="sechead"><h2>Your <span>drafts</span></h2></div>
        <div class="tw"><table class="adm"><thead><tr><th>Repository</th><th>Mod</th><th>Last saved</th><th></th></tr></thead><tbody>
        ${s.drafts.map((d) => html`<tr><td>${d.repo}</td><td>${d.data.editOf ? `${d.data.editOf}: page edit` : d.data.name || d.data.id}</td><td>${d.updatedAt.slice(0, 10)}</td><td><a class="btn sm go" href="/publish/${d.id}${d.data.editOf ? '/edit' : ''}">Carry on</a></td></tr>`)}
        </tbody></table></div></section>` : ''}
      <section class="sec"><div class="sechead"><h2>Pick a <span>repository</span></h2><a href="${s.installUrl}" target="_blank" rel="noopener">Give EDGEmods access to a repository ↗</a></div>
        <p class="dim">These are the repositories the EDGEmods App can see for you. Not there? Give EDGEmods access to it on GitHub, then <a href="/publish">refresh this page</a>.</p>
        ${s.choices?.length ? html`<div class="tw"><table class="adm"><thead><tr><th>Repository</th><th>Status</th><th></th></tr></thead><tbody>
          ${s.choices.map((c) => html`<tr><td><b>${c.repo.fullName}</b>${c.repo.description ? html`<small>${c.repo.description}</small>` : ''}</td>
            <td>${c.modId ? html`<span class="st on">On EDGEmods</span>` : c.why ? html`<span class="st off">Cannot add</span><small>${c.why}</small>` : c.draftId ? html`<span class="st wip">Draft</span>` : html`<span class="st plan">Ready</span>`}</td>
            <td>${c.modId ? html`<a class="btn sm" href="/mods/${c.modId}">Its page</a>`
              : c.draftId ? html`<a class="btn sm go" href="/publish/${c.draftId}">Carry on</a>`
              : c.why ? '' : html`<form method="post" action="/publish/start"><input type="hidden" name="repo" value="${String(c.repo.id)}"><button class="btn sm go" type="submit">Add this mod</button></form>`}</td></tr>`)}
          </tbody></table></div>`
          : html`<div class="panel note"><p>EDGEmods cannot see any of your repositories yet. <a href="${s.installUrl}" target="_blank" rel="noopener">Install the EDGEmods App</a> on the repository that holds your mod, then refresh this page.</p></div>`}
      </section>`;
  }
  return page(ctx, { title: 'Add a mod', nav: 'publish', description: 'Add your Cyberpunk 2077 mod to EDGEmods from its GitHub repository.' }, html`<main class="wrap pub">
    ${head('For modders', html`Add a <span>mod</span>`, 'Put a mod from your GitHub repository on EDGEmods. EDGEmods does the git work: you fill in a form and write a page.')}
    ${body}
    <p class="dim small">Publishing from VS Code, straight from a REDcode project, comes with the EDGEmods extension.</p>
  </main>`);
}

export interface DraftView {
  draft: Draft;
  issues: Issue[];
  releaseFiles: { release: string; id: number; name: string; size: number }[];
  uploadMax: number;
  note?: PublishNote;
  problem?: string;
}

/** A draft's page: the sections of the form, the checklist, Publish. */
export function draftPage(ctx: PageContext, v: DraftView): Html {
  const { draft } = v;
  const d = draft.data;
  const errors = v.issues.filter((i) => i.level === 'error');
  const warnings = v.issues.filter((i) => i.level === 'warning');
  const field = (name: string, label: string, value: string, hint: string, extra: Html = html``): Html =>
    html`<label class="pub-field"><span>${label}</span><input name="${name}" value="${value}"${extra}><small>${hint}</small></label>`;
  const section = (n: string, title: string, body: Html): Html => html`<section class="panel pub-sec" id="${n}"><p class="label">${title}</p>${body}</section>`;
  const roles: [string, string][] = [['required', 'Required'], ['optional', 'Optional'], ['choose-one', 'Choose one of a group']];
  // The saved requirements and one empty row; saving gives another.
  const reqRows = [...d.requirements, undefined].slice(0, LIMITS.requirements.max);

  return page(ctx, { title: `Add ${d.name || draft.repo}`, nav: 'publish', noindex: true, scripts: ['/assets/editor.js', '/assets/publish.js'], styles: ['/assets/editor.css', '/assets/editor-dark.css'] }, html`<main class="wrap pub">
    <div class="crumbs"><a href="/publish">Add a mod</a> / ${draft.repo}</div>
    ${head('Draft', html`${d.name || draft.repo} <span>${d.version ? `v${d.version}` : ''}</span>`, `From ${draft.repo}. Each section saves on its own; nothing reaches GitHub but the files until you press Publish.`)}
    ${noteBox(v.note, v.problem)}

    ${section('details', '1 · The mod', html`<form method="post" action="/publish/${draft.id}/details" class="pub-form">
      <div class="pub-grid">
        ${field('name', 'Name', d.name, 'Up to 80 characters, as players will see it.', html` maxlength="${LIMITS.name.max}" required`)}
        ${field('id', 'Mod id', d.id, 'Lowercase words joined by dashes, like better-car-radio. Unique on EDGEmods, and it never changes.', html` maxlength="${LIMITS.id.max}" pattern="[a-z0-9]+(-[a-z0-9]+)*" required`)}
        ${field('version', 'Version', d.version, 'Like 1.0.0. The release is tagged v plus this.', html` maxlength="40" required`)}
        <label class="pub-field"><span>Type</span><select name="type" class="sort">${MOD_TYPES.map((t) => html`<option value="${t}"${t === d.type ? html` selected` : ''}>${typeLabel(t)}</option>`)}</select><small>What the mod mainly is.</small></label>
        ${field('license', 'License', d.license, 'Like MIT or CC-BY-4.0, or your terms in a few words.', html` maxlength="${LIMITS.license.max}" required`)}
        ${field('authorName', 'Author name', d.authorName, 'The name shown on the page.', html` maxlength="${LIMITS.authorName.max}" required`)}
        ${field('tags', 'Tags', d.tags.join(', '), 'Up to 10 words players search for, separated by commas.', html` maxlength="300"`)}
        ${field('gameVersion', 'Game version', d.gameVersion, 'The game version you tested with, like 2.31. Optional.', html` maxlength="12"`)}
      </div>
      <label class="pub-field wide"><span>Summary</span><input name="summary" value="${d.summary}" maxlength="${LIMITS.summary.max}" required><small>One or two sentences for the card, 10 to 200 characters.</small></label>
      <label class="pub-check"><input type="checkbox" name="adult" value="1"${d.adult ? html` checked` : ''}> It has adult content (18+)</label>
      <details class="pub-more"><summary>Links</summary><div class="pub-grid">
        ${LINK_KEYS.map((k) => field(`link-${k}`, { homepage: 'Homepage', nexus: 'Nexus Mods page', discord: 'Discord', donate: 'Support or donate' }[k], d.links[k] ?? '', 'https only. Optional.', html` maxlength="${LIMITS.url.max}"`))}
      </div></details>
      <button class="btn go" type="submit">Save</button></form>`)}

    ${section('card', '2 · Card picture', html`<div class="pub-card">
      ${d.card ? html`<img src="/publish/${draft.id}/images/card" alt="The card picture" width="640" height="320">` : html`<p class="dim">No card picture yet.</p>`}
      <form method="post" action="/publish/${draft.id}/card" enctype="multipart/form-data" class="pub-form" data-card>
        <label class="pub-field"><span>Picture</span><input type="file" name="card" accept="image/png,image/jpeg,image/webp" required>
          <small>PNG, JPEG or WebP, up to 5 MB. Cards are 2:1, at least 640 × 320 (1280 × 640 is best). With JavaScript on, the page crops it to 2:1 for you.</small></label>
        <button class="btn" type="submit">Upload</button></form></div>`)}

    ${section('files', '3 · Files', html`<p class="dim">The zips players download, laid out like the game folder. They go into a draft release on GitHub, which only the repository's admins see until you publish.</p>
      ${d.files.length ? html`<form method="post" action="/publish/${draft.id}/files" class="pub-form"><div class="pub-files">
        ${d.files.map((f, i) => html`<div class="pub-file"><div class="pub-fname"><b>${f.name}</b><small>${formatBytes(f.size)}</small></div>
          <label class="pub-field"><span>Role</span><select name="file-${i}-role" class="sort">${roles.map(([r, w]) => html`<option value="${r}"${r === f.role ? html` selected` : ''}>${w}</option>`)}</select></label>
          ${field(`file-${i}-title`, 'Title', f.title ?? '', 'A short label.', html` maxlength="${LIMITS.fileTitle.max}"`)}
          ${field(`file-${i}-group`, 'Group', f.group ?? '', 'For Choose one: files in a group replace each other.', html` maxlength="${LIMITS.fileGroup.max}"`)}
          <label class="pub-field wide"><span>Note</span><input name="file-${i}-note" value="${f.note ?? ''}" maxlength="${LIMITS.fileNote.max}"><small>Optional: what it is, what it changes.</small></label>
          <label class="pub-check"><input type="checkbox" name="file-${i}-remove" value="1"> Remove this file</label></div>`)}
        </div><button class="btn go" type="submit">Save the files</button></form>` : html`<p class="dim">No files yet.</p>`}
      <div class="pub-grid two">
        <form method="post" action="/publish/${draft.id}/upload" enctype="multipart/form-data" class="pub-form" data-upload>
          <label class="pub-field"><span>Upload a zip</span><input type="file" name="file" accept=".zip,.7z" required><small>.zip or .7z, up to ${formatBytes(v.uploadMax)}. Big files take a while: keep the page open.</small></label>
          <button class="btn" type="submit">Upload</button><progress class="pub-progress" max="100" value="0" hidden></progress></form>
        ${v.releaseFiles.length ? html`<form method="post" action="/publish/${draft.id}/copy" class="pub-form">
          <label class="pub-field"><span>Or take one from a release</span><select name="asset" class="sort">${v.releaseFiles.map((a) => html`<option value="${String(a.id)}">${a.release} · ${a.name} (${formatBytes(a.size)})</option>`)}</select><small>Copied into the new release.</small></label>
          <button class="btn" type="submit">Add it</button></form>` : ''}
      </div>`)}

    ${section('needs', '4 · Requirements', html`<p class="dim">Other mods on EDGEmods it needs (their id and the version you tested with), or links to things elsewhere. Leave the row empty if it needs nothing; save to get another row.</p>
      <form method="post" action="/publish/${draft.id}/requirements" class="pub-form"><div class="pub-reqs">
        ${reqRows.map((r, i) => {
          const mod = r && 'mod' in r ? r : undefined;
          const link = r && 'name' in r ? r : undefined;
          return html`<div class="pub-grid req">
            ${field(`req-${i}-mod`, 'Mod id on EDGEmods', mod?.mod ?? '', 'Like core-lib.', html` maxlength="${LIMITS.id.max}"`)}
            ${field(`req-${i}-version`, 'Version', mod?.version ?? '', 'This one or newer.', html` maxlength="40"`)}
            <label class="pub-check"><input type="checkbox" name="req-${i}-exact" value="1"${mod?.exact ? html` checked` : ''}> Only this version</label>
            ${field(`req-${i}-name`, 'Or a link: name', link?.name ?? '', 'Like ArchiveXL.', html` maxlength="${LIMITS.requirementName.max}"`)}
            ${field(`req-${i}-url`, 'Link', link?.url ?? '', 'https only.', html` maxlength="${LIMITS.url.max}"`)}
          </div>`;
        })}
      </div><button class="btn go" type="submit">Save the requirements</button></form>`)}

    ${section('page', '5 · The mod page', html`<form method="post" action="/publish/${draft.id}/page" class="pub-form" data-pageform>
      <fieldset class="pub-source"><legend class="sr">Where the page comes from</legend>
        <label class="pub-check"><input type="radio" name="source" value="editor"${d.pageSource === 'editor' ? html` checked` : ''}> Write it here. It is saved in the repository as <code>edgemods/page.md</code>, separate from your README.</label>
        <label class="pub-check"><input type="radio" name="source" value="readme"${d.pageSource === 'readme' ? html` checked` : ''}${d.hasReadme ? '' : html` disabled`}> Use my README.md${d.hasReadme ? '' : ' (the repository has none)'}</label>
      </fieldset>
      <div class="pub-editor" data-editor data-images="/publish/${draft.id}/images">
        <textarea name="page" rows="18" maxlength="${LIMITS.readmeBytes}" aria-label="The mod page, in markdown">${draft.page}</textarea>
      </div>
      <p class="dim small">Without JavaScript, write markdown here. Pictures added in the editor are saved with the page.</p>
      <div class="pub-row"><button class="btn go" type="submit">Save the page</button>
        ${d.hasReadme ? html`<button class="btn" type="submit" formaction="/publish/${draft.id}/readme">Copy my README in</button>` : ''}</div></form>`)}

    <section class="panel pub-sec ${errors.length ? 'warn' : 'ok'}" id="publish"><p class="label">6 · Publish</p>
      ${errors.length ? html`<p>Still to do:</p><ul class="pub-issues">${errors.map((i) => html`<li>${i.message}${i.path ? html` <small>${i.path}</small>` : ''}</li>`)}</ul>`
        : html`<p>Ready. Publish commits <code>edgemods.json</code>, the card and the page to <b>${draft.repo}</b> on ${d.defaultBranch}, releases v${d.version} with the files, and lists the mod on EDGEmods at once while its files are checked.</p>`}
      ${warnings.length ? html`<p class="dim">Advice:</p><ul class="pub-issues adv">${warnings.map((i) => html`<li>${i.message}</li>`)}</ul>` : ''}
      <div class="pub-row">
        <form method="post" action="/publish/${draft.id}/publish"><button class="btn go" type="submit"${errors.length ? html` disabled` : ''}>Publish</button></form>
        <form method="post" action="/publish/${draft.id}/discard" data-confirm="Discard this draft and the files on its draft release?"><button class="btn" type="submit">Discard the draft</button></form>
      </div></section>
  </main>`);
}

/** A labelled text field, as the draft page draws them. */
const field = (name: string, label: string, value: string, hint: string, extra: Html = html``): Html =>
  html`<label class="pub-field"><span>${label}</span><input name="${name}" value="${value}"${extra}><small>${hint}</small></label>`;

/** Edit page (PW5): a published mod's page in the editor; saving commits it and the site shows it at once. */
export function editPage(ctx: PageContext, draft: Draft, problem?: string): Html {
  const modId = draft.data.editOf!;
  const d = draft.data;
  // The face (name, summary, type, tags, links, adult, card) is upkeep too, when the default branch's edgemods.json is
  // a good one: saved with the page, no release (the owner, 2027-01-01).
  const face = d.base
    ? html`<fieldset class="pub-face"><legend>The mod's details</legend>
        <p class="dim small">Saved to edgemods.json with the page. They show at once, with no new release or version. The version, files, requirements and license change only with a release.</p>
        <div class="pub-grid">
          ${field('name', 'Name', d.name, 'As players will see it.', html` maxlength="${LIMITS.name.max}" required`)}
          <label class="pub-field"><span>Type</span><select name="type" class="sort">${MOD_TYPES.map((t) => html`<option value="${t}"${t === d.type ? html` selected` : ''}>${typeLabel(t)}</option>`)}</select><small>What the mod mainly is.</small></label>
          ${field('tags', 'Tags', d.tags.join(', '), 'Up to 10 words players search for, separated by commas.', html` maxlength="300"`)}
        </div>
        <label class="pub-field wide"><span>Summary</span><input name="summary" value="${d.summary}" maxlength="${LIMITS.summary.max}" required><small>One or two sentences for the card, 10 to 200 characters.</small></label>
        <label class="pub-check"><input type="checkbox" name="adult" value="1"${d.adult ? html` checked` : ''}> It has adult content (18+)</label>
        <details class="pub-more"><summary>Links</summary><div class="pub-grid">
          ${LINK_KEYS.map((k) => field(`link-${k}`, { homepage: 'Homepage', nexus: 'Nexus Mods page', discord: 'Discord', donate: 'Support or donate' }[k], d.links[k] ?? '', 'https only. Optional.', html` maxlength="${LIMITS.url.max}"`))}
        </div></details>
      </fieldset>`
    : html`<p class="dim small">Only the page can be edited here: the edgemods.json on ${d.defaultBranch} has problems. Fix it on GitHub to edit the mod's details here too.</p>`;
  const card = d.base
    ? html`<section class="panel pub-sec"><h2>Card picture</h2><div class="pub-card">
        ${d.card ? html`<img src="/publish/${draft.id}/images/card" alt="The new card picture" width="640" height="320"><p class="dim small">The new card, saved with the page.</p>` : html`<img src="/mods/${modId}/images/${d.base.images && typeof (d.base.images as { card?: unknown }).card === 'string' ? (d.base.images as { card: string }).card : ''}" alt="The card picture now" width="640" height="320">`}
        <form method="post" action="/publish/${draft.id}/card" enctype="multipart/form-data" class="pub-form" data-card>
          <label class="pub-field"><span>A new picture</span><input type="file" name="card" accept="image/png,image/jpeg,image/webp" required>
            <small>PNG, JPEG or WebP, up to 5 MB, 2:1. Saved with the page, no new release.</small></label>
          <button class="btn" type="submit">Upload</button></form></div></section>`
    : '';
  return page(ctx, { title: `Edit the page of ${modId}`, noindex: true, scripts: ['/assets/editor.js', '/assets/publish.js'], styles: ['/assets/editor.css', '/assets/editor-dark.css'] }, html`<main class="wrap pub">
    <div class="crumbs"><a href="/mods/${modId}">${modId}</a> / Edit the page</div>
    ${head('Edit the page', html`The mod <span>page</span>`, `Saved to ${draft.repo} on ${d.defaultBranch}, in one commit: ${d.pagePath}${d.base ? ' and the details in edgemods.json' : ''}. The page on EDGEmods changes at once; no release, no new version.`)}
    ${noteBox(undefined, problem)}
    ${card}
    <section class="panel pub-sec"><form method="post" action="/publish/${draft.id}/edit" class="pub-form">
      ${face}
      <div class="pub-editor" data-editor data-images="/publish/${draft.id}/images">
        <textarea name="page" rows="22" maxlength="${LIMITS.readmeBytes}" aria-label="The mod page, in markdown">${draft.page}</textarea>
      </div>
      <p class="dim small">Without JavaScript, write markdown here. Pictures added in the editor are saved under images/edgemods/ with the page; pictures there that the page no longer shows are taken away.</p>
      <div class="pub-row"><button class="btn go" type="submit">Save</button></div></form>
      <form method="post" action="/publish/${draft.id}/discard"><button class="btn" type="submit">Cancel</button></form></section>
  </main>`);
}

/** The page shown when publishing could not go on: the reason, and the way back. */
export function publishProblem(ctx: PageContext, why: string, back = '/publish'): Html {
  return message(ctx, { title: 'Add a mod', eyebrow: 'Add a mod', heading: html`Not <span>yet</span>`, lede: why, actions: html`<a class="btn go" href="${back}">Back</a>` });
}

