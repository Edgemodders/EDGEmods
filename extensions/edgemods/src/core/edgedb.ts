// EDGEdb's pass (EDGEdb's docs/design.md, "Signing in"). The EDGEdb extension asks VS Code for an EDGEmods session
// with the scope `edgedb`; VS Code asks the player once whether EDGEdb may use their EDGEmods sign-in; then this
// extension hands EDGEdb a pass from edgemods.ai: good for 15 minutes and only for EDGEdb, never the EDGEmods token.
// VS Code asks the provider again each time EDGEdb wants a session, so the pass is kept here and replaced shortly
// before it ends.

export const EDGEDB_SCOPE = 'edgedb';

export interface EdgedbPass {
  pass: string;
  expiresAt: string;
  /** EDGEdb's address, such as https://edgemods.ai/edgedb. */
  url: string;
}

/** A pass is replaced when less than this is left, so whoever gets one has at least this long to use it. */
export const PASS_MARGIN_MS = 5 * 60_000;

export class PassKeeper {
  private held?: { account: string; pass: EdgedbPass };
  private asking?: { account: string; answer: Promise<EdgedbPass> };

  constructor(private readonly fetchPass: () => Promise<EdgedbPass>, private readonly now: () => number = Date.now) {}

  /** A pass for this account with at least PASS_MARGIN_MS left; one request at a time. */
  async get(account: string): Promise<EdgedbPass> {
    const held = this.held;
    if (held && held.account === account && Date.parse(held.pass.expiresAt) - this.now() > PASS_MARGIN_MS) return held.pass;
    if (this.asking?.account === account) return this.asking.answer;
    const answer = this.fetchPass();
    const asking = { account, answer };
    this.asking = asking;
    try {
      const pass = await answer;
      // Signed out or another account while it was asked: keep nothing.
      if (this.asking === asking) this.held = { account, pass };
      return pass;
    } finally {
      if (this.asking === asking) this.asking = undefined;
    }
  }

  /** Forgets the pass (sign-out, another site). */
  clear(): void {
    this.held = undefined;
    this.asking = undefined;
  }
}
