// BD3: Browser Deck saved with the account (docs/browser-deck.md). Which copy wins when the page opens for a signed-in
// player, the browser's or the account's, worked out apart from the page so the tests can run it.

/** What the account keeps of each entry: the mod, the version picked, on or off. The order is the list's. */
export const saved = (mods) => mods.map(({ id, version, on }) => ({ id, version, on }));

/** A deck's saved part as one string, to see whether it changed. */
export const snapshot = (mods) => JSON.stringify(saved(mods));

/**
 * local: the browser's deck, `{ mods, account?, revision?, synced? }`, where account is the account it was last saved
 * with, revision that save's, and synced the snapshot saved then. server: `{ mods, revision }` from /api/v1/me/deck.
 * Returns one of:
 * - `{ action: 'same' }`: both hold the same deck.
 * - `{ action: 'push', mods, base }`: the account takes the browser's deck (changed here since its last save, or the
 *   account had none yet).
 * - `{ action: 'adopt', mods, lost }`: the browser takes the account's deck; lost when changes made here are dropped
 *   because another browser saved first.
 * - `{ action: 'merge', mods, base, added }`: a deck built here before signing in joins the account's: the account's
 *   mods first, then this browser's others, off as they were.
 * A deck last saved with another account is never sent to this one.
 */
export function reconcile(local, server, me) {
  const mods = local.mods ?? [];
  const mine = local.account === me;
  const changed = mine ? local.synced !== snapshot(mods) : mods.length > 0;
  if (local.account && !mine) return { action: 'adopt', mods: server.mods, lost: false };
  if (!server.revision) return changed ? { action: 'push', mods: saved(mods), base: 0 } : mods.length ? { action: 'adopt', mods: [], lost: false } : { action: 'same' };
  if (mine) {
    if (local.revision === server.revision) return changed ? { action: 'push', mods: saved(mods), base: server.revision } : { action: 'same' };
    return { action: 'adopt', mods: server.mods, lost: changed };
  }
  // Built in this browser while signed out.
  const extra = saved(mods).filter((m) => !server.mods.some((s) => s.id === m.id));
  if (!extra.length) return { action: 'adopt', mods: server.mods, lost: false };
  return { action: 'merge', mods: [...server.mods, ...extra], base: server.revision, added: extra.length };
}
