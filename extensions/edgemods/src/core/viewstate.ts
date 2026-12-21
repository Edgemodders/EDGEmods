// The Mods view's Search and Filter, as words (the EDGE tools' rule for side bar views, the owner's word of
// 2026-12-20): Search decides what is in the view; Filter narrows what the view shows. No VS Code here, so the tests
// read it. The panel's script (media/browse.js) has its own copy of filterWords and filterKeeps, line for line.

/** What the view's Search is: words, the list, and a type or tag picked on a mod's page. */
export interface SearchState {
  q: string;
  list: string;
  type: string[];
  tag: string[];
}

/** Whether a Search is on: words, or a type or tag from a mod's page. */
export function searchOn(f: SearchState): boolean {
  return Boolean(f.q.trim() || f.type.length || f.tag.length);
}

/** The site's words for the types (packages/server/src/words.ts); the panel gets them from here too. */
export const TYPE_WORDS: Readonly<Record<string, string>> = {
  gameplay: 'Gameplay', visual: 'Visual', characters: 'Characters', clothing: 'Clothing', weapons: 'Weapons', vehicles: 'Vehicles',
  audio: 'Audio', ui: 'UI', world: 'World', quests: 'Quests', rednode: 'REDnode', utility: 'Utility', 'modding-resource': 'Modding resource', other: 'Other',
};

/** A type in the site's words; one it does not know (a link's own word, even 'constructor') as it is. */
export function typeWord(t: string): string {
  return Object.prototype.hasOwnProperty.call(TYPE_WORDS, t) ? TYPE_WORDS[t] : t;
}

/** The view header's line: what the Search and the Filter are, when on; nothing when both are off. */
export function headerMarks(f: SearchState, filter: string): string | undefined {
  const parts: string[] = [];
  if (searchOn(f)) parts.push(`Search: ${[f.q.trim() ? `"${f.q.trim()}"` : '', ...f.type.map(typeWord), ...f.tag].filter(Boolean).join(', ')}`);
  if (filter.trim()) parts.push(`Filter: "${filter.trim()}"`);
  return parts.length ? parts.join(' · ') : undefined;
}

/** An empty list that the Search emptied says so. */
export function emptySearch(f: SearchState): string {
  return `No mods match the Search${f.q.trim() ? ` "${f.q.trim()}"` : ''}. Clear the Search to see the whole list.`;
}

/** The Filter's words: lower case, split on spaces; none for an empty Filter. */
export function filterWords(text: string): string[] {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Your likes, searched here (the site lists them whole): every word anywhere in the name, id, author, summary or
 * tags, in any order; one of the types picked, if any; every tag picked. Loose, as the Search is.
 */
export function likedKeeps(mod: { name: string; id: string; author: string; summary: string; type: string; tags: string[] }, f: SearchState): boolean {
  const text = `${mod.name} ${mod.id} ${mod.author} ${mod.summary} ${mod.tags.join(' ')}`.toLowerCase();
  return filterWords(f.q).every((w) => text.includes(w))
    && (!f.type.length || f.type.includes(mod.type))
    && f.tag.every((t) => mod.tags.includes(t));
}

/** Whether the Filter keeps a mod: every word, in any order, in its name or id, case ignored. No words: kept. */
export function filterKeeps(mod: { name: string; id: string }, words: string[]): boolean {
  const text = `${mod.name} ${mod.id}`.toLowerCase();
  return words.every((w) => text.includes(w));
}
