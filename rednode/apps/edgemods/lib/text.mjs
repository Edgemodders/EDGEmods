// A mod page's HTML (sanitized by the site already) as plain text for the in-game page, which shows it with
// textContent only: paragraphs, list items and line breaks kept, every tag dropped, entities decoded.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function htmlToText(html, max = 6000) {
  const text = String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|li|ul|ol|pre|blockquote|tr|table)>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
      if (e[0] === '#') {
        const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
      }
      return ENTITIES[e.toLowerCase()] ?? all;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** EDGEmod Reviews' bands, as the website says them: 75 and up favourable, 50 to 74 mixed, below 50 unfavourable. */
export const BAND_WORDS = { good: 'favourable', mixed: 'mixed', bad: 'unfavourable' };

/** A mod's score in words: "82/100, favourable, from 5 reviews", or "not rated yet (1 of 3 reviews)". */
export function scoreWords(c) {
  const n = c.reviews ?? 0;
  if (typeof c.score !== 'number' || !Object.hasOwn(BAND_WORDS, c.band)) return `not rated yet (${n} of 3 reviews)`;
  return `${c.score}/100, ${BAND_WORDS[c.band]}, from ${n} ${n === 1 ? 'review' : 'reviews'}`;
}
