# Dev setup

What a Windows PC needs to work on EDGEmods. The shared tools are the same as in [REDcode's setup guide](https://edgemodders.github.io/REDcode/dev-setup.html).

## 1. Base tools

| Tool | Version used | Why | Install |
|---|---|---|---|
| Git for Windows | as REDcode | Source control | `winget install --id Git.Git -e` |
| GitHub CLI | as REDcode | Repositories, releases and the API from scripts | `winget install --id GitHub.cli -e` |
| nvm for Windows and Node.js | Node 24.11.1, npm 11.14.1 (22.13 or later is the floor: the server uses `node:sqlite`) | The packages, and later the extension, the indexer and the website, are TypeScript, as the rest of the ecosystem | `winget install --id CoreyButler.NVMforWindows -e`, then `nvm install 24` and `nvm use 24` |
| Python | 3.10 or later | Brand tooling | |
| Chrome or Edge | any | Renders the brand images | Already present on Windows |
| REDcode and EDGEdeck | latest | Publishing reads a REDcode project; installing goes through EDGEdeck | From the Marketplace or Open VSX |

## 2. Repository and GitHub

```powershell
git clone https://github.com/Edgemodders/EDGEmods.git
cd EDGEmods
git config user.name  "CyberbuildsAI"
git config user.email "340969962+CyberbuildsAI@users.noreply.github.com"
git config credential.https://github.com.username CyberbuildsAI
```

Test mods go in their own repositories, never in this one. This repository holds the schema, the code and the docs; the registry lives in the website's database.

## 3. Build and test

An npm workspace: the root `package.json` runs each package's scripts.

```powershell
npm install               # first time, and after a dependency changes (CI uses npm ci)
npm run build             # compile the packages
npm run typecheck
npm test                  # build, then node --test
npm run check:example     # check examples/example-mod as EDGEmods would
npm run schema --workspace packages/format   # regenerate the JSON schema after changing the format's rules
```

| Package | Dev dependencies (installed 2026-10-17) |
|---|---|
| `packages/format` | `typescript` 5.9.3, `@types/node` 24.19.2, `ajv` 8.20.0 (tests only: checks the generated schema). No runtime dependencies |
| `packages/checks` | `typescript`, `@types/node` as above. Runtime: only `packages/format`. Uses the `clamscan` (ClamAV) and `7z` (p7zip) tools when present; the release check workflow installs them on the runner. The two `.7z` tests are skipped where `7z` is missing |
| `packages/indexer` (2026-10-23) | Runtime: `marked` 18.1.0 and `sanitize-html` 2.18.1 (MIT; 2.18.1 for a security fix). Dev: `@types/sanitize-html` 2.16.2 |
| `packages/server` (2026-10-23) | Runtime: `express` 5.2.1 (MIT); the fonts `@fontsource/chakra-petch`, `@fontsource/rajdhani`, `@fontsource/jetbrains-mono` 5.3.0 (SIL Open Font License), served by the site itself. Dev: `@types/express` 5.0.6. **Added 2026-12-07 for Add a mod:** runtime `busboy` 1.6.0 (MIT, file uploads); dev `@types/busboy` 1.5.4, `@toast-ui/editor` 3.2.2 (MIT, the page editor, 2023; 3.2.3 came out on 2026-11-15 after three quiet years and was passed over) and `esbuild` 0.28.2, which `build-editor.mjs` uses to bundle the editor into `public/editor.js` (built, not committed). The root `package.json` pins the editor's own dependencies to releases at least two weeks old (`overrides`: `dompurify` 3.5.0, which also clears the 2.x advisories, and the `prosemirror-*` packages). `npm install -w packages/server busboy@1.6.0 --save-exact`, then `npm install -w packages/server -D @types/busboy@1.5.4 @toast-ui/editor@3.2.2 esbuild@0.28.2 --save-exact`; `npm audit` reported 0 vulnerabilities afterwards |
| `extensions/edgemods` (2026-11-22) | Runtime: `packages/format`, and for the MCP server (R4d, 2026-11-22) `@modelcontextprotocol/sdk` 1.32.2 and `zod` 4.6.7 (the newest releases at least two weeks old; EDGEdeck uses the same two), all bundled in, the server minified into `dist/mcp.js`. Dev: `esbuild` 0.28.2 (the bundle, as EDGEdeck does), `@types/vscode` 1.101.0 (so the extension needs VS Code 1.101 or newer), `@vscode/vsce` 4.1.0 (packaging). `npm audit` reports a moderate advisory in `minimatch` inside `vsce` (GHSA-g3hv-75wg-m249, a slow match on hostile glob patterns); vsce only reads this folder's own files, and the fix is a downgrade to vsce 3, so it stays until vsce updates |

Dependencies are pinned to releases at least two weeks old, except for security fixes. `npm audit` should report nothing beyond the vsce advisory above.

`.github/workflows/test.yml` runs the same steps on every push and pull request, on Node 24.

### Run the website on this PC

The registry lives in the website's own `data/site.db` ([the registry](registry.html)). On a new PC, put the two test mods in it, build an index from it, then start the server. A GitHub token raises GitHub's limit from 60 reads an hour to 5,000; the GitHub CLI's own works.

```bash
npm run build
mkdir -p data
GITHUB_TOKEN=$(gh auth token) node packages/server/bin/edgemods-registry.mjs add CyberbuildsAI/edgemods-test-mod
GITHUB_TOKEN=$(gh auth token) node packages/server/bin/edgemods-registry.mjs add CyberbuildsAI/edgemods-test-rednode
GITHUB_TOKEN=$(gh auth token) node packages/indexer/bin/edgemods-index.mjs --site-db data/site.db --out data/index.db
EDGEMODS_DATA=data EDGEMODS_SHOW_UNCHECKED=1 node packages/server/bin/edgemods-server.mjs
```

Mods published on the website join the registry and the index at once; rebuild the index by hand to pick up new releases (the live site does it hourly).

Then open http://localhost:8800 (use `localhost`, not `127.0.0.1`: sign-in returns to the address registered in Auth0). `EDGEMODS_SHOW_UNCHECKED=1` shows releases that have no release check result yet, since a PC has none until you record one; never set it on the live site. To record one, put `EDGEMODS_CHECKS_SECRET=<any random text>` in `.env`, start the site, and run the release check against it ([the registry](registry.html#the-release-check)). The in-game browser (RN4) needs that, as it lists only checked downloads. `data/` is ignored by git. The settings are in `packages/server/src/config.ts`: `EDGEMODS_PORT` (8800; TheLostRealms uses 8787 and 8790 to 8794 on the same server), `EDGEMODS_HOST` (127.0.0.1), `EDGEMODS_DATA`, `EDGEMODS_INDEX`, `EDGEMODS_PUBLIC_URL`, `EDGEMODS_CHECKS_SECRET`. Node prints an "SQLite is an experimental feature" warning on Node 24; add `--no-warnings` to hide it. The hand tests on this PC start from these steps, with the release check records added ([Hand tests](testing.html), "The website on this PC").

**Sign-in on this PC.** The server reads a `.env` file from the folder it is started in (the checkout's top; `EDGEMODS_ENV_FILE` names another), which git ignores. [Auth0 setup](auth0-setup.html), step 7, lists what goes in it. Settings already in the environment win over the file. At start the server prints `Sign-in: on, with <tenant>` or which setting is missing. Without the file the site runs without accounts and says so on the sign-in page. Sign in at http://localhost:8800/signin; your account page is http://localhost:8800/me.

**Downloads.** On a PC, a download sends the browser straight to the file on GitHub (`EDGEMODS_DOWNLOADS=redirect`, the default). The live server uses `EDGEMODS_DOWNLOADS=nginx`: nginx streams the file from GitHub at `EDGEMODS_FREE_SPEED` MB a second (3 to start), through the `location` block in `deploy/nginx/edgemods-downloads.conf`, which is untested until the deploy (R3h). `EDGEMODS_GITHUB_TOKEN` raises GitHub's limit when the server asks for a file's address. Admins (the verified emails in `EDGEMODS_ADMINS`) have an Admin page at http://localhost:8800/admin.

### Try the extension on this PC

The extension signs in to the website running on this PC. First the website, as above, with the VS Code application's line in `.env` ([Auth0 setup](auth0-setup.html), step 9). Then build the extension into a `.vsix` and install it:

```powershell
npm ci
cd extensions/edgemods
npm run package                                   # builds packages/format and the extension first, then dist/edgemods-<version>.vsix
code --install-extension dist/edgemods-0.1.1.vsix   # --force to reinstall the same version
```

In VS Code's user settings, set `"edgemods.site": "http://localhost:8800"` (a user setting only: a folder's settings cannot change it). Then **EDGEmods: Sign in** from the Command Palette, or the EDGEmods item in the status bar. The browser opens Auth0's page; after signing in it shows the site's "Back to VS Code" page (`/auth/vscode`, which must be in the application's Allowed Callback URLs) and asks to open VS Code, which finishes the sign-in. Windows does not bring VS Code to the front by itself; its taskbar button flashes. The EDGEmods icon in the activity bar opens the side panel; a mod opens in an editor tab. Both load the website's stylesheet and pictures from `edgemods.site`. The extension's log is the **EDGEmods** output channel. Installing (R4c) needs EDGEdeck 0.34.0 or newer in the same VS Code (from the Marketplace, or EDGEdeck's own checkout: `npm run build` there, then F5); the steps of the owner's hand test are in [Hand tests](testing.html), test 3. The MCP server: agents inside VS Code see it by themselves (the EDGEmods entry in VS Code's MCP servers list); for Claude Code or Codex, **EDGEmods: Connect an Assistant (MCP)...** connects it (**Connect Claude Code**, **Connect Codex**: each runs its own `mcp add` command), or copies the line or a JSON entry for any other client. By hand: `node extensions/edgemods/dist/mcp.js --site http://localhost:8800`. `npm test --workspace extensions/edgemods` runs its tests, against stand-ins for Auth0 and the site.

**F5, with no install:** open this repository's folder in VS Code and press F5. **EDGEmods + EDGEdb extensions** (`.vscode/launch.json`) builds both and opens an Extension Development Host window with the EDGEmods extension from `extensions/edgemods` and the EDGEdb extension from the sibling checkout `../EDGEdb/extension` (clone it beside this one); **EDGEmods extension only** leaves EDGEdb out. The window uses your user settings: `edgemods.site` at its default and `edgedb.url` empty for edgemods.ai, or `http://localhost:8800` (and a PC's EDGEdb API such as `http://127.0.0.1:8814`) for this PC's sites. An installed copy of either extension is replaced by the development one in that window only.

### EDGEmods for REDnode on this PC

The in-game browser is in `rednode/` (RN4; [EDGEmods for REDnode](rednode.html)). It has no dependencies and no build step. `npm test --workspace rednode` runs its libraries (the site client, the device sign-in, the zip reader, the install steps) against a stand-in site and Auth0. To try it in the game, copy `rednode/apps/edgemods` into the game's `red4ext/plugins/REDnode/apps/` (REDnode 0.66.0 or newer). Then, in REDnode's Mod Manager, switch it on and allow **admin**, and set its **Account** › **EDGEmods site** to `http://localhost:8800`. Signing in from the game needs [Auth0 setup](auth0-setup.html), step 10, and `EDGEMODS_AUTH0_REDNODE_CLIENT_ID` in `.env`.

### The Editor on this PC

The Editor (`/editor`, a prototype; [Editor](editor.html)) needs Code - OSS's web build, made once outside the repository with the tools EDGEkit's build uses (Node 24.18.0 through nvm-windows, Python 3, Visual Studio 2022 Build Tools with the Spectre-mitigated libraries; nothing new was installed for it on 2026-12-09). The steps and times are in [Editor](editor.html), "Run it on this PC"; on the dev PC the build is in `E:\Modding\EDGEmods-build\vscode-web` (the checkout beside it is 7.8 GB and may be deleted once the build is made). Start the site with `EDGEMODS_EDITOR=E:/Modding/EDGEmods-build/vscode-web` and `EDGEMODS_PUBLIC_URL=http://localhost:8800`.

## 4. Docs site and brand images

The developer docs at https://edgemodders.github.io/EDGEmods/ are built by `.github/workflows/pages.yml` on every push to `main`. **Settings > Pages > Source** must be **GitHub Actions**. The mod website is `packages/server` (section 3), not this site.

```powershell
.\tools\brand\render.ps1   # banner, social preview, icon, badges
```

| Output | Used by |
|---|---|
| `docs/assets/brand/banner.png` | README header |
| `docs/assets/brand/social.png` | Upload by hand in Settings > General > Social preview |
| `docs/assets/brand/icon.png` | Site icon, and the extension's Marketplace icon later |
| `docs/assets/brand/badges/*.svg` | README badges. Edit the list in `tools/brand/badges.py` |
| `tools/brand/activity.svg` | The activity bar icon. Drawn by hand, not rendered: 24 × 24, stroke 2, `currentColor`, the family's HUD brackets around one jigsaw puzzle piece (since 2026-11-22; the grid of tiles inside looked too much like the other EDGE tools' icons). The extension's build copies it to `extensions/edgemods/images/activity.svg` |
