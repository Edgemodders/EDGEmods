// The EDGEmods side panel (the activity bar icon): the lists Updated, New, Most downloaded, Most liked and Your
// likes, with Search and Filter as every EDGE tool's side bar views have them (the owner's rule, 2026-12-20):
//   - Search (the magnifier) asks EDGEmods with loose words, from names, descriptions, tags and authors, and decides
//     what is in the view; a type or a tag picked on a mod's page is part of it. Its hits stay until cleared.
//   - Filter (the funnel) narrows whatever the view shows, in place: every typed word, in any order, in a mod's name
//     or id, case ignored. It never adds rows, and stays on until cleared.
// Both show in the panel's two boxes, each lit with its own Clear, and in the view's description, which VS Code draws
// only when Mods shares its side bar with another view (for a view alone, the boxes are enough: the owner, 2026-12-25,
// MD17). The funnel is filled while a Filter is on (every tool's rule). An empty list says which of the two emptied it. Clearing one keeps the other. Both are kept across restarts.
// Its script (media/browse.js) draws the mods from data with textContent only; every call to the site is made here.

import * as vscode from 'vscode';
import { emptySearch, headerMarks, imagePath, likedKeeps, searchOn, SORTS, TYPE_WORDS, type Api, type Card, type Sort } from './core/index.js';
import { esc, shell, webviewOptions } from './webview.js';

/** What the panel shows: a sort of the whole catalogue, or the mods the person likes. */
export type List = Sort | 'liked';

export interface Filters {
  /** The Search's words. */
  q: string;
  list: List;
  /** Types and tags picked on a mod's page: part of the Search. */
  type: string[];
  tag: string[];
}

export interface BrowseHost {
  api(): Api;
  signedIn(): Promise<boolean>;
  signIn(): Promise<unknown>;
  openMod(id: string): Promise<void>;
  log(line: string): void;
}

const LISTS: readonly List[] = [...SORTS, 'liked'];
const STATE_KEY = 'edgemods.browse';
const words = (list: string[], max: number): string[] => list.filter((v) => typeof v === 'string' && v.length > 0 && v.length <= 40).slice(0, max);
const MAX_FILTER = 200;

export class BrowseView implements vscode.WebviewViewProvider {
  static readonly id = 'edgemods.browse';
  private view?: vscode.WebviewView;
  private filters: Filters;
  /** The Filter's words, as typed. */
  private filter: string;
  private page = 1;
  /** Only the newest search's answer is drawn. */
  private asked = 0;
  /** The number of the last state sent to the panel (sendState). */
  private gen = 0;
  private readonly filterChanged = new vscode.EventEmitter<{ text: string; fromPanel: boolean }>();
  /** The Filter changed: typed in the panel (fromPanel), or set by a command. The Filter... box follows it. */
  readonly onDidChangeFilter = this.filterChanged.event;

  constructor(private readonly extensionUri: vscode.Uri, private readonly host: BrowseHost, private readonly state?: vscode.Memento) {
    const kept = state?.get<Partial<Filters> & { filter?: string }>(STATE_KEY);
    this.filters = {
      q: typeof kept?.q === 'string' ? kept.q.slice(0, 200) : '',
      list: LISTS.includes(kept?.list as List) ? (kept!.list as List) : 'updated',
      type: Array.isArray(kept?.type) ? words(kept.type, 13) : [],
      tag: Array.isArray(kept?.tag) ? words(kept.tag, 10) : [],
    };
    this.filter = typeof kept?.filter === 'string' ? kept.filter.slice(0, MAX_FILTER) : '';
    this.marks();
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = webviewOptions(this.extensionUri);
    this.draw();
    this.marks();
    view.webview.onDidReceiveMessage((m) => void this.received(m));
    view.onDidDispose(() => {
      this.view = undefined;
    });
  }

  /** Draws the panel again, for a new site. */
  draw(): void {
    if (!this.view) return;
    const site = this.host.api().site;
    this.view.webview.html = shell(this.view.webview, this.extensionUri, site, {
      title: 'EDGEmods',
      script: 'browse.js',
      bodyClass: 'side',
      data: { site, types: JSON.stringify(TYPE_WORDS) },
      body: `<div class="sidebox">
  <div class="field"><label class="sr" for="q">Search</label>
    <input class="search" id="q" type="text" placeholder="Search..." title="Search EDGEmods: words from a mod's name, description, tags or author" value="${esc(this.filters.q)}" autocomplete="off">
    <svg class="sign" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>
    <button class="clear" id="qx" type="button" title="Clear the Search" aria-label="Clear the Search" hidden>×</button></div>
  <div class="field"><label class="sr" for="f">Filter</label>
    <input class="search filter" id="f" type="text" placeholder="Filter..." title="Filter what is shown: every word, in a mod's name or id" value="${esc(this.filter)}" autocomplete="off">
    <svg class="sign" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12l-4.5 5.5V13l-3 1.5V8.5Z"/></svg>
    <button class="clear" id="fx" type="button" title="Clear the Filter" aria-label="Clear the Filter" hidden>×</button></div>
  <div class="pills" role="tablist" aria-label="Which mods"></div>
  <div class="chips"></div>
  <p class="state" aria-live="polite"></p>
  <p class="count dim" role="status"></p>
  <div class="rows"></div>
  <button class="btn sm more" type="button" hidden>More</button>
  <p class="foot"><a href="#" data-act="site">Open ${esc(new URL(site).host)}</a></p>
</div>`,
    });
  }

  /** Shows the panel with these filters, as a link on a mod's page asks (a type or a tag). Only known fields count. */
  async show(change: Partial<Filters>): Promise<void> {
    const next: Filters = {
      q: typeof change.q === 'string' ? change.q.slice(0, 200) : this.filters.q,
      list: LISTS.includes(change.list as List) ? (change.list as List) : this.filters.list,
      type: Array.isArray(change.type) ? words(change.type, 13) : this.filters.type,
      tag: Array.isArray(change.tag) ? words(change.tag, 10) : this.filters.tag,
    };
    // Best match needs words: without them, back to the newest updates.
    if (!next.q.trim() && next.list === 'relevance') next.list = 'updated';
    this.filters = next;
    this.keep();
    await vscode.commands.executeCommand(`${BrowseView.id}.focus`);
    this.sendState();
    await this.search(false);
  }

  /** Search...: new words; the hits land in the view. Empty words clear the words (a type or tag stays). */
  async setSearch(q: string): Promise<void> {
    const had = this.filters.q.trim();
    this.filters.q = q.slice(0, 200);
    // Words typed: best match first, unless another list was picked; words gone: back from best match.
    if (!had && this.filters.q.trim() && this.filters.list === 'updated') this.filters.list = 'relevance';
    if (!this.filters.q.trim() && this.filters.list === 'relevance') this.filters.list = 'updated';
    await this.show({});
  }

  /** Clear the Search: the words, and any type or tag; the Filter stays. */
  async clearSearch(): Promise<void> {
    await this.show({ q: '', type: [], tag: [], list: this.filters.list === 'relevance' ? 'updated' : this.filters.list });
  }

  /** Filter...: narrows what the view shows, as typed; no new search, and the Search is left alone. */
  setFilter(text: string): void {
    this.filter = text.slice(0, MAX_FILTER);
    this.keep();
    this.view?.webview.postMessage({ type: 'filter', filter: this.filter });
    this.filterChanged.fire({ text: this.filter, fromPanel: false });
  }

  clearFilter(): void {
    this.setFilter('');
  }

  get filterText(): string {
    return this.filter;
  }

  get searchText(): string {
    return this.filters.q;
  }

  /** After signing in or out: the counts, likes and the Liked list change. */
  refresh(): void {
    if (this.view) void this.search(false);
  }

  /** Remembers both, and shows them in the view's header and the title bar's buttons. */
  private keep(): void {
    void this.state?.update(STATE_KEY, { ...this.filters, filter: this.filter });
    this.marks();
  }

  private marks(): void {
    void vscode.commands.executeCommand('setContext', 'edgemods.searchOn', searchOn(this.filters));
    void vscode.commands.executeCommand('setContext', 'edgemods.filterOn', Boolean(this.filter.trim()));
    if (this.view) this.view.description = headerMarks(this.filters, this.filter);
  }

  /**
   * Sends the Search and the Filter to the panel, numbered: a 'search' the panel posted before it saw this one (a
   * Clear the Search from the title bar crossing words typed in the panel) is then ignored, not taken back.
   */
  private sendState(): void {
    this.view?.webview.postMessage({ type: 'filters', filters: this.filters, filter: this.filter, gen: ++this.gen });
  }

  private async received(m: unknown): Promise<void> {
    if (!m || typeof m !== 'object') return;
    const msg = m as Record<string, unknown>;
    switch (msg.type) {
      case 'ready':
        this.sendState();
        await this.search(false);
        return;
      case 'search': {
        // Posted before the panel saw the newest state from here: stale, so left out.
        if (msg.gen !== this.gen) return;
        const f = msg.filters as Partial<Filters> | undefined;
        this.filters = {
          q: typeof f?.q === 'string' ? f.q.slice(0, 200) : '',
          list: LISTS.includes(f?.list as List) ? (f!.list as List) : 'updated',
          type: Array.isArray(f?.type) ? words(f.type, 13) : [],
          tag: Array.isArray(f?.tag) ? words(f.tag, 10) : [],
        };
        this.keep();
        await this.search(msg.more === true);
        return;
      }
      case 'filter':
        // Typed in the panel, which has drawn it already.
        this.filter = typeof msg.text === 'string' ? msg.text.slice(0, MAX_FILTER) : '';
        this.keep();
        this.filterChanged.fire({ text: this.filter, fromPanel: true });
        return;
      case 'open':
        if (typeof msg.id === 'string' && msg.id.length <= 64) await this.host.openMod(msg.id);
        return;
      case 'signIn':
        await this.host.signIn();
        return;
      case 'site':
        await vscode.env.openExternal(vscode.Uri.parse(this.host.api().page('/mods')));
        return;
    }
  }

  private async search(more: boolean): Promise<void> {
    const view = this.view;
    if (!view) return;
    const ask = ++this.asked;
    const f = this.filters;
    this.page = more ? this.page + 1 : 1;
    const api = this.host.api();
    view.webview.postMessage({ type: 'busy', more });
    try {
      if (f.list === 'liked') {
        if (!(await this.host.signedIn())) {
          if (ask === this.asked) view.webview.postMessage({ type: 'signedOut' });
          return;
        }
        // The site lists the likes whole, so the Search (words, type, tag) is applied here.
        const cards = (await api.likes()).cards.filter((c) => likedKeeps(c, f));
        if (ask === this.asked) this.post(view, cards, cards.length, 1, 1, false, searchOn(f) ? emptySearch(f) : 'You have not liked any mods yet. Press the heart on a mod\'s page.');
        return;
      }
      // Best match needs words to match; without them, the newest updates.
      const sort: Sort = f.list === 'relevance' && !f.q.trim() ? 'updated' : f.list;
      const r = await api.search({ q: f.q, sort, page: this.page, type: f.type, tag: f.tag });
      if (ask === this.asked) this.post(view, r.cards, r.total, r.page, r.pages, more, searchOn(f) ? emptySearch(f) : 'No mods on EDGEmods yet.');
    } catch (err) {
      this.host.log(`browse: ${err instanceof Error ? err.message : err}`);
      if (ask === this.asked) view.webview.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }

  private post(view: vscode.WebviewView, cards: Card[], total: number, page: number, pages: number, append: boolean, empty: string): void {
    const site = this.host.api().site;
    view.webview.postMessage({
      type: 'results', total, page, pages, append, empty, searchOn: searchOn(this.filters),
      cards: cards.map((c) => ({ ...c, image: `${site}${imagePath(c.id, c.card)}` })),
    });
  }
}
