# Editor

EDGEkit in the browser: a page on EDGEmods that opens the Edgemodders editor in a tab, so a modder can open a mod's folder on their PC and edit its files with nothing to install.

**Status: a prototype, built (draft 0.1, 2026-12-09).** Asked for by the owner on 2026-12-09 ("prototype a new Editor page that runs the EDGEkit IDE in a browser. I will leave the details to you"). Everything here is Proposed: the details are this session's, for the owner to try and change. [Hand test 9](testing.html#9-editor) is theirs.

## What it is

| Part | What |
|---|---|
| `/editor` | A page in the site's frame, Editor in the main menu: what works in the browser, what needs EDGEkit on a PC, and **Open the editor** (a new tab) |
| `/editor/app` | The editor: Code - OSS's web workbench, the release EDGEkit is built on (1.143.1), started with EDGEkit's name, Open VSX for extensions and the REDnode HUD theme as the default theme, Copilot chat off (`chat.disableAIFeatures`, as EDGEkit). The page has no inline script: `public/edgekit-web.js` calls the build's `create()` and keeps the open folder in the address (`?folder=`), so a reload opens it again |
| `/editor/static/` | Code - OSS's web build, served as it is (`EDGEMODS_EDITOR`), except its message file: `out/nls.messages.js` is served with "VS Code" and "Visual Studio Code" as EDGEkit and EDGEkit's Welcome subtitle, as EDGEkit's own build renames them (`renameMessages` in `src/editor.ts`; the file on disk is not changed) |
| `/editor/edgekit/rednode-hud-theme/` | The theme at EDGEkit's pinned version (0.3.1), unpacked by `packages/server/editor/setup.mjs` from Open VSX after a SHA-256 check, loaded as a built-in extension |

It is not EDGEkit's own build: EDGEkit's patches (its name in every message, no Copilot, its Welcome walkthrough) are applied by EDGEkit's scripts, which write into EDGEkit's checkout, so the prototype uses plain Code - OSS and sets the name where the site starts the editor. Left from upstream: the Welcome page's walkthroughs (upstream's, with EDGEkit's name) and a chat icon in the status bar. See [Later](#later).

## What works in the browser, and what does not

| Works | Needs EDGEkit on a PC |
|---|---|
| Open a folder on the PC (Chrome and Edge, through the File System Access API, as Browser Deck does) and edit, save, create and delete its files | REDcode: WolvenKit projects, the game's files through REDbridge, packing `.archive` files |
| Lua, redscript as text, YAML, JSON, Markdown: the editor's own grammars | EDGEdeck: deploying (in the browser, [Browser Deck](browser-deck.html) deploys) |
| Search across files, find and replace, split editors, the command palette | The studios: EDGEmat, EDGEwave, EDGEfab, EDGEquest, EDGEhack |
| Extensions from Open VSX made for the web (themes, languages, linters with a browser entry) | A terminal, Git, debugging, Claude Code |
| Settings kept in the browser | Any extension that runs Node or a program |

The EDGE extensions all run Node (REDbridge and WolvenKit are Windows programs), so none of them can run in the browser. A web extension would need its own browser build, tool by tool.

## Safety

| Risk | What the prototype does |
|---|---|
| An extension from Open VSX reaching the site's account | Extensions run in Code - OSS's extension host frame on an address of their own (`webEndpointUrlTemplate`), `v--<hash>.localhost:8800` on a PC; webviews too (`webviewContentExternalBaseUrlTemplate`). The site's session cookie belongs to the site's own host, so their requests carry none. Those addresses get Code - OSS's files and a 404 for everything else of the site (tested) |
| The workbench page itself | Code - OSS's own code from this site, with Code - OSS's own content security policy (from its web server), a nonce for the one inline script, and no framing |
| The player's files | Read and written by the browser in the player's own tab. EDGEmods never receives them |
| The network | Nothing until the player opens the Extensions view, which asks Open VSX. Telemetry is off |

On the live site the extensions' addresses need a wildcard name and certificate, such as `*.editor.edgemods.ai` (`EDGEMODS_EDITOR_ORIGINS={{uuid}}.editor.edgemods.ai`). Without it, the Editor stays off on any address that is not `localhost`.

## Run it on this PC

The web build is made once from Code - OSS's source, outside the repository: the checkout with its dependencies is 7.8 GB, the web build 191 MB. The tools are those in EDGEkit's [dev setup](https://edgemodders.github.io/EDGEkit/dev-setup.html): Node 24.18.0, Python 3, Visual Studio 2022 Build Tools with the Spectre-mitigated libraries, and a folder with no spaces in its path. Built on the dev PC on 2026-12-09, in its own folder beside EDGEkit's (`E:\Modding\EDGEmods-build`), so EDGEkit's checkout is untouched.

| Step | Command | Time on the dev PC |
|---|---|---|
| 1. Get Code - OSS | `git clone --depth 1 --branch 1.143.1 https://github.com/microsoft/vscode.git E:\Modding\EDGEmods-build\vscode` | 2 min |
| 2. Its dependencies | In that folder, with Node 24.18.0 first on the PATH (in Git Bash: `export PATH="$NVM_HOME/v24.18.0:$PATH"`): `npm ci` | 4 min |
| 3. The web build | `npm run gulp -- vscode-web-min`: writes `E:\Modding\EDGEmods-build\vscode-web` | 1.5 min |
| 4. The theme | `node packages/server/editor/setup.mjs E:\Modding\EDGEmods-build\vscode-web` (from the repository's top, after `npm ci` there) | seconds |
| 5. The site | Start it as in [dev setup](dev-setup.html#run-the-website-on-this-pc) with `EDGEMODS_EDITOR=E:\Modding\EDGEmods-build\vscode-web` and `EDGEMODS_PUBLIC_URL=http://localhost:8800` | |

Open `http://localhost:8800/editor` in Chrome or Edge. Chrome sends every `*.localhost` name to this PC, so the extensions' addresses work with no setup.

### From another computer

The editor works only on the site's own address, `http://localhost:8800` on the PC. Another computer on the network reaching the PC by IP (`http://192.168.1.232:8800`) gets an editor with no theme and no extensions (they load from `localhost`, which is that computer itself) and no Open Folder (Chrome allows folders only on `https` or `localhost`). Found by the owner on a Linux laptop on 2026-12-09; since then `/editor/app` on any other address sends to `/editor`, which says so.

The fix is to make `localhost:8800` on that computer reach the PC. Then everything is as on the PC, sign-in included (the site sends sign-ins back to `localhost:8800`). The folders it opens are that computer's.

| That computer | Command, left running while you use the editor | Undo |
|---|---|---|
| Linux | `socat TCP-LISTEN:8800,bind=127.0.0.1,fork,reuseaddr TCP:192.168.1.232:8800` (`sudo apt install socat` first, if needed) | Ctrl+C |
| Windows (administrator PowerShell, kept until removed) | `netsh interface portproxy add v4tov4 listenaddress=127.0.0.1 listenport=8800 connectaddress=192.168.1.232 connectport=8800` | `netsh interface portproxy delete v4tov4 listenaddress=127.0.0.1 listenport=8800` |

Then open `http://localhost:8800/editor` there. Chrome sends every `*.localhost` name to `127.0.0.1` or `::1`; if the extensions still do not load, forward `::1` too (Linux: a second `socat TCP6-LISTEN:8800,bind=[::1],fork,reuseaddr TCP:192.168.1.232:8800`). Unverified on another computer until the owner tries it. The same forward makes [Browser Deck](browser-deck.html) work there.

**Checked by script, 2026-12-09** (headless Chrome; the folder picker needs a person, so a stand-in mod folder in the browser's private file system was handed to the editor the way its Open Folder remembers one, in IndexedDB `vscode-web-db` / `vscode-filehandles-store`): the editor started with the HUD theme, EDGEkit's name and the banner; `?folder=` opened the stand-in CET mod (`init.lua`, `edgemods.json`, `data/`); Quick Open found `init.lua`; a line typed and saved with Ctrl+S was in the file when read back. Open VSX answered a search from the page (`rednode`: the HUD theme, EDGEkit's pack, REDcode). Left in the console: upstream's own messages (chat looking for `.claude` and `.copilot` folders, which a browser has none of; warnings when the page unloads). Tests: `packages/server/test/editor.test.mjs`.

## Later

| Idea | What it needs |
|---|---|
| EDGEkit's own web build: its patches, its name in every message, its Welcome walkthrough | A `request` issue on EDGEkit, once the owner agrees the shape: EDGEkit's build makes `vscode-web` too, and EDGEmods serves its release |
| Open a mod's repository from its page (**Edit in the browser**) | The EDGEmods GitHub App reads and commits through a file system provider, as Edit the page does now |
| The EDGE tools in the browser | Each tool's own browser build (a web extension), where the tool can work without Node: `edgemods.json` checks, EDGEmods' browse panel |
| Connect to EDGEkit on the PC | Code - OSS's server (`serve-web`) on the PC, so the browser tab gets REDcode and the rest: a tab instead of a window, so little gain on the same PC |
