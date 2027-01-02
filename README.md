<p align="center">
  <img src="docs/assets/brand/banner.png" alt="EDGEmods: the EDGE mod registry for Cyberpunk 2077. Find, share and install mods, straight from git. Mods hosted on git, registry open, MIT." width="100%">
</p>

<p align="center">
  <a href="https://edgemodders.github.io/EDGEmods/"><img src="docs/assets/brand/badges/docs.svg" alt="docs: read the docs"></a>
  <img src="docs/assets/brand/badges/status.svg" alt="status: early build">
  <img src="docs/assets/brand/badges/game.svg" alt="game: Cyberpunk 2077">
  <img src="docs/assets/brand/badges/hosts.svg" alt="hosts: mods from git">
  <a href="LICENSE"><img src="docs/assets/brand/badges/license.svg" alt="license: MIT"></a>
</p>

The EDGE mod registry for Cyberpunk 2077. Every mod lives in its author's own git repository; EDGEmods lists them and renders each mod's page from what is in the repository: its README, its images, its releases. Nothing is uploaded twice, and the author keeps everything.

The EDGEmods extension for VS Code (being built: phases R4 and R5; it signs in, browses and installs so far) browses the registry and installs mods through [EDGEdeck](https://github.com/Edgemodders/EDGEdeck). It will also publish a [REDcode](https://github.com/Edgemodders/REDcode) project as a mod in one guided step: the manifest, the page, the images, the repository and the release. Its MCP server will let REDagent or Claude do the same when you say "find me a mod that adds more cars" or "publish my mod".

**[Read the docs](https://edgemodders.github.io/EDGEmods/)** &middot; [Design](docs/design.md) &middot; [Dev setup](docs/dev-setup.md) &middot; [Hand tests](docs/testing.md)

> [!NOTE]
> **Status: early build, in private testing at [edgemods.ai](https://edgemods.ai) (2027-01-01).** The website is live there for the owner and testers while it is built: browsing, accounts, downloads, EDGEmod Reviews, Admin, **Add a mod** through the EDGEmods GitHub App (made 2027-01-01), page upkeep without a release, website themes (Yellow HUD, Red HUD), and EDGEdb's pages under Database. The VS Code extension (not released) browses, installs through EDGEdeck, publishes a folder or the open REDcode project (a Project view, 2027-01-01), and gives assistants MCP tools to find, install and publish mods. Not built yet: subscriptions (R3f), referrals and hosted mods (designed 2027-01-01). There is no release yet; the design is draft 0.2. What came before, phase by phase: R1, the mod metadata format ([edgemods.json](https://edgemodders.github.io/EDGEmods/manifest.html)); R2, the registry and its checks ([registry](https://edgemodders.github.io/EDGEmods/registry.html); since 2026-12-07 the registry is in the website's own database and the release check runs the checks; both test mods have passed them); R3a and R3b, the indexer and a website that runs on a PC ([dev setup](https://edgemodders.github.io/EDGEmods/dev-setup.html#run-the-website-on-this-pc)); R3c, accounts (Auth0 sign-in, likes, the Account page), tested against a stand-in for Auth0, and signed in with GitHub, Google and email on the real development tenant (2026-11-21); R3d, downloads (counted, a Downloaded mods list); R3e, the Admin page (hide and block mods, block accounts, reports, the blocklist); R4a and R4b, the first parts of the EDGEmods extension (signing in from VS Code; finding mods and their pages in VS Code), and R4d's first part (finding mods from an assistant, through MCP); R4c, installing a mod and its requirements through EDGEdeck 0.34 (from the website's Mod manager button, a mod's tab, a command, or an assistant's `mods_install`), tested against stand-ins, the owner's hand test not run yet; REDnode mods (RN1 to RN4, 2026-11-27): a REDnode mod type, the merge checks finding REDnode packages, and EDGEmods for REDnode in [`rednode/`](rednode/), an app that browses REDnode mods in the game and installs them while you play ([guide](https://edgemodders.github.io/EDGEmods/rednode.html)), tested against stand-ins, not yet tried in the game (its test mod is on the registry since 2026-11-29); the release check (2026-12-04), which checks each new release of a listed mod as the merge checks checked its first, so the website shows only checked releases ([registry](https://edgemodders.github.io/EDGEmods/registry.html#the-release-check)). Being built: EDGEmod Reviews, scores from 1 to 100 by people who downloaded the mod ([prototype](https://edgemodders.github.io/EDGEmods/prototype.html#mod-reviews)); RV1, the rules, the score and the API, RV2, the review site's pages, RV3, scores on cards and mod pages, Highest rated, the Score filter and Recently reviewed with filters and a search, and RV4, reporting a review and hiding it in Admin, and RV5, scores in VS Code, in the game and for assistants (`mods_reviews`), are built and tested. Also built (2026-12-07): **Add a mod** on the website, through the EDGEmods GitHub App ([its setup](https://edgemodders.github.io/EDGEmods/github-app-setup.html)), with the registry now in the website's own database; not yet tried with a real App. Also built (2026-12-08): **Browser Deck** at `/deck`, a mod manager in Chrome or Edge that deploys mods into the game folder with nothing to install ([design](https://edgemodders.github.io/EDGEmods/browser-deck.html)), tested by script on a stand-in game folder, not yet tried on a real one; since 2026-12-09 a mod's page says before a download whether Browser Deck can install it, and since 2026-12-11 the deck is saved with the account and follows the player to another browser. A prototype (2026-12-09): the **Editor** at `/editor`, EDGEkit in a browser tab for editing a mod's files ([design](https://edgemodders.github.io/EDGEmods/editor.html)). Also being built: R3h, the deploy to edgemods.ai ([deploy](https://edgemodders.github.io/EDGEmods/deploy.html)); the scripts are written and not yet run on the server. Not built yet: subscriptions, the live site at edgemods.ai, and publishing from the extension. There is no release yet. The design is draft 0.2.

## Repository layout

| Path | Contents |
|---|---|
| `packages/format` | The `edgemods.json` format: types, a validator that explains problems in plain words, folder and release checks, the generated JSON schema |
| `packages/checks` | The release check, run by `.github/workflows/release-check.yml` on each release of a mod on EDGEmods |
| `packages/indexer` | Builds the website's database (`index.db`) from the registry (kept in the website's own database) and the mods' repositories |
| `packages/server` | The mod website: pages, search, mod pages, accounts, likes, downloads, admin, install plans (R3b to R3e) |
| `extensions/edgemods` | The EDGEmods extension for VS Code and its MCP server: sign-in, browse, install through EDGEdeck (R4) |
| `rednode/` | EDGEmods for REDnode, a REDnode app pack: browse REDnode mods in the game and install them while you play (RN4, not released) |
| `examples/example-mod` | An example mod repository that passes the checks |
| `docs/` | Developer documentation: the design, the format, the registry, the website prototype (`docs/prototype/`), research, dev setup |
| `tools/brand/` | Renders the banner, icon and badges; `activity.svg` is the activity bar icon |

## Legal

EDGEmods is MIT. It hosts no mod files: each mod is distributed from its author's repository under the author's own license. This repository contains no game files and no data extracted from them. Single-player modding only. EDGEmods is not affiliated with CD Projekt RED.

## License

[MIT](LICENSE)
