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

## Remote control: every EDGE tool from another device (Proposed)

Asked by the owner on 2026-12-09, after trying the Editor from a laptop: the browser Editor has none of the EDGE tools, because they run Node and REDbridge, which a browser tab cannot. A companion browser extension cannot fix that (Chrome will not let an extension download or start a program). The owner's answer, shaped over the same afternoon: a **Remote control** mode in the EDGEkit desktop app, started from a menu item, with a tray icon, reachable through a Cloudflare tunnel and paired the way EDGEmobile pairs a phone. Everything here is Proposed and is **EDGEkit's to build**; EDGEmods asked for it in a `request` issue ([EDGEkit#10](https://github.com/Edgemodders/EDGEkit/issues/10), filed with the owner's yes on 2026-12-09), and asked EDGEmobile whether its tunnel and pairing can be shared ([EDGEmobile#3](https://github.com/Edgemodders/EDGEmobile/issues/3)). An earlier shape, a separate "EDGEkit server" install on `localhost:8810` with its own tray app, was replaced the same day.

### What the player sees

| Step | On the PC (EDGEkit) | On the other device |
|---|---|---|
| 1 | **Start remote control**. The first time, a short text says what it does and how it keeps others out | |
| 2 | A tray icon; a QR code and a link with **Copy**, valid for a minute | |
| 3 | | Scan the code or open the link. A pairing code shows, such as `482 913` |
| 4 | "A device wants to control this PC: **482 913**", **Allow** and **Deny** | |
| 5 | | EDGEkit in the browser, with the player's extensions and settings: REDcode with REDbridge, EDGEdeck, the studios, a terminal, Git |
| Later | The tray: Open link, Show the QR code, Connected devices with **Disconnect**, **Stop remote control**. It keeps running when the window closes | A paired device scans again after the tunnel restarts and is in by its key, with no code and no Allow |

### How it works

Built on EDGEmobile's design (EDGEmobile's `docs/design.md`, "Pairing and security", "The tunnel", "M2"), which has reached a player's PC from their phone this way since 2026-10-29:

| Part | What |
|---|---|
| The editor server | Code - OSS's server with its browser window (`reh-web`), built with EDGEkit's patches and shipped inside EDGEkit's install; a new connection key each start; `127.0.0.1` only; the desktop app's extensions |
| The gatekeeper | A small server in front of it, also on `127.0.0.1`: pairing for anyone, everything else only for a paired device, then passed on to the editor server with its key. The editor server's own login is unchanged |
| The tunnel | A Cloudflare quick tunnel (`cloudflared` at a pinned version and SHA-256; no Cloudflare account): a new `trycloudflare.com` address each start |
| The loader | A fixed page on an Edgemodders domain of its own (for example `remote.edgemodders.ai`, as EDGEmobile has `mobile.edgemodders.ai`), which keeps the device's key |
| Pairing | The QR link carries the tunnel's address and a one-time key after `#` (128 bits, once, about a minute); the same pairing code on both screens; Allow at the PC. A paired device signs a fresh challenge with a key its browser will not hand out; the PC keeps public keys only |

### What is harder than in EDGEmobile

| Point | Why |
|---|---|
| A paired device controls the whole PC | A terminal, every file, deploys; a phone in EDGEmobile can only do what its apps offer. Hence sessions that run out (proposed: 12 hours), a notice on the PC when a device connects, and Disconnect and Stop in the tray |
| The editor in the loader's frame | The editor makes frames of its own; whether it works inside the loader's frame is unverified |
| Cloudflare decrypts the traffic at its edge | Terminal keystrokes and files would pass through it readable; the first-time text says so |
| Away from home | The address changes at each start; EDGEmobile's planned lookup service ("later") would serve both |
| Two EDGEdecks | The browser tab and the desktop window could deploy to the same game folder at once; unverified whether EDGEdeck refuses a second deploy |
| The server's settings | Paths to the PC (EDGEdeck's library, REDbridge, the game) must match the desktop app's. In S0 they did not at first, and EDGEdeck offered a deploy that would have taken the player's mods out |

### Slices

| Slice | What | Whose |
|---|---|---|
| S0 | A test on the dev PC, with no tunnel and no pairing (below) | EDGEmods session (a stand-in, not EDGEkit's build). **Run 2026-12-09** |
| S1 | EDGEkit's build makes the server too, with its patches | EDGEkit |
| S2 | Start remote control, the tray icon, the gatekeeper, the tunnel and pairing | EDGEkit, sharing or copying EDGEmobile's parts |
| S3 | The Editor page says what Remote control is and links to EDGEkit | EDGEmods |
| S4 | Reaching the PC away from home without a scan (the lookup service) | EDGEmobile and EDGEkit |

### S0: the test on the dev PC (2026-12-09)

Code - OSS 1.143.1's `reh-web`, built in `E:\Modding\EDGEmods-build` (`npm run gulp -- vscode-reh-web-win32-x64-min`, in the same checkout as the web build; the step after packaging, `prepareBuiltInCopilotRipgrepShim`, failed on a missing Copilot folder and does not matter here), the EDGE extensions from Open VSX installed into its own data folder (`server-data`: REDcode 0.10.13, EDGEdeck 0.34.2, EDGEmat, EDGEwave, EDGEfab, EDGEquest, EDGEhack, REDsave, the HUD theme), the PC's paths copied into `server-data\data\Machine\settings.json` (`edgedeck.libraryPath`, `redcode.bridgePath`, `redcode.gamePath`), started with `bin\code-server-oss.cmd --port 8800 --connection-token <key> --server-data-dir <server-data>`.

| Checked | Result |
|---|---|
| Without the key | 403 |
| On the PC, in headless Chrome | REDcode with REDbridge 0.23.0 (592,108 game files), EDGEdeck on the real library ("28 of 188 mods on"), the other extensions in the PC's extension host |
| From the owner's Linux laptop, through `socat` to the PC's port | The extensions load (the owner, 2026-12-09) |
| Missing | EDGEkit's name and patches (it says Code - OSS, with upstream's Chat panel); Redscript IDE (not on Open VSX at that version) |

## Later

| Idea | What it needs |
|---|---|
| EDGEkit's own web build: its patches, its name in every message, its Welcome walkthrough | A `request` issue on EDGEkit, once the owner agrees the shape: EDGEkit's build makes `vscode-web` too, and EDGEmods serves its release. Not part of the Remote control request (above) |
| Open a mod's repository from its page (**Edit in the browser**) | The EDGEmods GitHub App reads and commits through a file system provider, as Edit the page does now |
| The EDGE tools in the browser | Each tool's own browser build (a web extension), where the tool can work without Node: `edgemods.json` checks, EDGEmods' browse panel |
| Connect to EDGEkit on the PC | Became [Remote control](#remote-control-every-edge-tool-from-another-device-proposed) (2026-12-09) |
