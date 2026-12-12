// Browser Deck at /deck (docs/browser-deck.md): a mod manager in the browser. The page is a frame; public/deck.js
// (bundled from deck/) draws the deck, kept in this browser and, for a signed-in player, with their account (BD3), and
// writes to the game folder the player picks.

import { html, type Html } from '../html.js';
import { page, type PageContext } from './layout.js';

export function deckPage(ctx: PageContext): Html {
  return page(ctx, {
    title: 'Browser Deck',
    description: 'Install Cyberpunk 2077 mods from EDGEmods straight into your game folder, from Chrome or Edge, with nothing to install.',
    nav: 'deck',
    scripts: ['/assets/deck.js'],
  }, html`<main class="wrap deck">
  <div class="pagehead">
    <p class="eyebrow">EDGEmods · Browser Deck</p>
    <h1>Browser <span>Deck</span></h1>
    <p class="lede">Pick your game folder once, add mods, turn them on and press Deploy. The browser puts them in the game. Nothing else to install.</p>
  </div>
  <div id="deck">
    <noscript><p class="panel warn">Browser Deck runs in the page, so it needs JavaScript.</p></noscript>
    <section class="panel deck-folder" id="deck-folder" aria-label="Game folder"></section>
    <div class="deck-tools">
      <div class="deck-find">
        <label class="sr" for="deck-q">Add a mod</label>
        <input class="search" id="deck-q" type="search" placeholder="Add a mod: search EDGEmods" autocomplete="off">
        <ul class="deck-results" id="deck-results" hidden></ul>
      </div>
      <button type="button" class="btn go" id="deck-deploy" disabled>Deploy</button>
      <button type="button" class="btn" id="deck-undo" disabled>Undo deploy</button>
    </div>
    <p class="deck-progress" id="deck-progress" aria-live="polite" hidden></p>
    <div class="deck-note" id="deck-note" aria-live="polite" hidden></div>
    <ol class="deck-list" id="deck-list" aria-label="Your deck: higher wins when two mods ship the same file"></ol>
    <p class="empty deck-empty" id="deck-empty">Your deck is empty. Search above, or press Add to Browser Deck on a mod's page.</p>
    <div class="deck-side">
      <section class="panel" id="deck-saved" aria-label="Where your deck is kept"></section>
      <section class="panel" id="deck-frameworks" aria-label="Frameworks"></section>
      <section class="panel" id="deck-cache" aria-label="Downloads kept"></section>
    </div>
    <dialog class="deck-dialog" id="deck-dialog"></dialog>
  </div>
</main>`);
}
