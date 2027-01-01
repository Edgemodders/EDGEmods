// The Editor at /editor (docs/editor.md): EDGEkit's front door (S3). Three ways in: the browser editor with nothing to
// install (/editor/app, built in ../editor.ts), Open my EDGEkit (a link EDGEkit Remote registers on the player's PC,
// EDGEMODS_EDGEKIT_LINK; the page never asks localhost), and My PCs from another device (S4, later).

import { html, type Html } from '../html.js';
import type { EditorState } from '../editor.js';
import { page, type PageContext } from './layout.js';

export const GET_EDGEKIT = 'https://github.com/Edgemodders/EDGEkit/releases/latest';

/** Open my EDGEkit: the link when an EDGEkit release carries it, else what is coming. */
function myEdgekit(link: string | undefined): Html {
  return html`<section class="panel editor-way">
    <p class="label">EDGEkit on this PC</p>
    <h2>Open my EDGEkit</h2>
    <p>Your own EDGEkit, running on this PC, in this browser tab: REDcode with the game's files, EDGEdeck, EDGEmat, EDGEwave and the other studios, a terminal and Git.</p>
    ${link
      ? html`<div class="editor-way-actions"><a class="btn go" href="${link}">Open my EDGEkit</a><a class="btn sm" href="${GET_EDGEKIT}">Get EDGEkit</a></div>
        <p class="dim">EDGEkit asks on your PC before it opens anything. Nothing happens? EDGEkit is not installed on this computer: get it, then try again.</p>`
      : html`<p class="editor-soon">Coming with EDGEkit Remote, in a coming EDGEkit release.</p>
        <div class="editor-way-actions"><a class="btn sm" href="${GET_EDGEKIT}">Get EDGEkit</a></div>`}
  </section>`;
}

/**
 * `elsewhere`: the page was opened on another address than the site's own (another computer on the network, by IP).
 * `edgekitLink`: EDGEMODS_EDGEKIT_LINK, the link Open my EDGEkit follows; unset until EDGEkit ships it.
 */
export function editorPage(ctx: PageContext, state: EditorState, where: { elsewhere: boolean; publicUrl: string; edgekitLink?: string }): Html {
  const start = state.ready && where.elsewhere
    ? html`<div class="panel warn editor-elsewhere">
      <p class="label">Open it at ${where.publicUrl}</p>
      <p>The editor works only at <b>${where.publicUrl}/editor</b>: its theme and extensions load from that address, and Chrome lets a page open a folder only on <code>https</code> or <code>localhost</code>. From another computer, forward its <code>localhost:8800</code> to this one first (<a href="https://edgemodders.github.io/EDGEmods/editor.html#from-another-computer">how</a>), then open ${where.publicUrl}/editor there.</p>
    </div>`
    : state.ready
    ? html`<div class="editor-start">
      <a class="btn go" href="/editor/app" target="_blank" rel="noopener">Open the editor</a>
      <p>Opens in a new tab. Use Chrome or Edge on a computer: other browsers show the editor but cannot open a folder.</p>
      <p>To open a mod's folder, use <b>Add Folder to Workspace...</b> in the File menu, or <b>add a folder</b> in the Explorer. Open Folder works only in EDGEkit on your PC. The folder opens again by itself when you come back.</p>
    </div>`
    : html`<p class="editor-soon">The editor is not set up on this server yet.${ctx.viewer?.admin ? html` ${state.problem}` : ''}</p>`;
  return page(ctx, {
    title: 'Editor',
    description: 'EDGEkit, the Edgemodders editor for Cyberpunk 2077 mods, in the browser: open a mod\'s folder and edit its files with nothing to install.',
    nav: 'editor',
  }, html`<main class="wrap editor-page">
  <div class="pagehead">
    <p class="eyebrow">EDGEmods · Editor</p>
    <h1>EDGEkit in the <span>browser</span></h1>
    <p class="lede">The Edgemodders editor, in a tab. Start with nothing to install, or open your own EDGEkit with every EDGE tool.</p>
  </div>
  <div class="editor-ways">
    <section class="panel editor-way">
      <p class="label">Nothing to install</p>
      <h2>The browser editor</h2>
      <p>Open a mod's folder on this computer and edit its files in this tab.</p>
      ${start}
    </section>
    ${myEdgekit(where.edgekitLink)}
    <section class="panel editor-way">
      <p class="label">From another device</p>
      <h2>My PCs</h2>
      <p>Reach the EDGEkit on your PC at home from a laptop or a phone, with a password only your PC keeps.</p>
      <p class="editor-soon">Coming later.</p>
    </section>
  </div>
  <div class="editor-cols">
    <section class="panel">
      <h2>Works in the browser</h2>
      <ul>
        <li>Add a folder on your PC and edit its files: Lua for Cyber Engine Tweaks, redscript, YAML tweaks, JSON, a mod's <code>edgemods.json</code>.</li>
        <li>Search every file, find and replace, side-by-side editors, the command palette.</li>
        <li>The REDnode HUD theme, as in EDGEkit.</li>
        <li>Extensions from Open VSX that are made for the web: themes, languages, linters.</li>
        <li>Your settings stay in this browser.</li>
      </ul>
    </section>
    <section class="panel">
      <h2>Needs EDGEkit on your PC</h2>
      <ul>
        <li>REDcode: WolvenKit projects, the game's files, packing <code>.archive</code> files.</li>
        <li>EDGEdeck: installing and deploying mods. In the browser, <a href="/deck">Browser Deck</a> deploys.</li>
        <li>EDGEmat, EDGEwave, EDGEfab, EDGEquest and the other studios.</li>
        <li>A terminal, Git and Claude Code.</li>
      </ul>
      <p><a class="btn sm" href="${GET_EDGEKIT}">Get EDGEkit for Windows</a></p>
    </section>
  </div>
  <section class="panel editor-about">
    <h2>A prototype</h2>
    <p>It is Code - OSS${state.ready ? html` ${state.setup.version}` : ''}, the release EDGEkit is built on, with EDGEkit's name and theme. Your files stay on your PC: the editor reads and writes them from this tab, and EDGEmods never sees them. Extensions run on an address of their own, away from your EDGEmods account.</p>
  </section>
</main>`);
}
