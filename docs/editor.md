# Editor

EDGEkit in the browser: a page on EDGEmods that opens the Edgemodders editor in a tab, so a modder can open a mod's folder on their PC and edit its files with nothing to install.

**Status: a prototype, built (draft 0.2, 2026-12-10).** Asked for by the owner on 2026-12-09 ("prototype a new Editor page that runs the EDGEkit IDE in a browser. I will leave the details to you"). Everything here is Proposed: the details are this session's, for the owner to try and change. [Hand test 9](testing.html#9-editor) is theirs. Draft 0.2 adds [EDGEkit served from EDGEmods](#edgekit-served-from-edgemods-proposed): the website as EDGEkit's front door, and reaching a PC from anywhere with a password.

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

**With Chrome's real folder picker, 2026-12-29** (EDGEweb's run at 4cf58e4, a made-up Chrome profile, a copy of `examples/example-mod`). **Open Folder does not work** in Code - OSS's web build with nothing remote behind it: its file dialog throws "Can't open folders, try adding a folder to the workspace instead." (`pickFolderAndOpen`), so the Explorer's Open Folder button and the Welcome page's link do nothing, and Ctrl+K Ctrl+O is not a command. **Add Folder to Workspace works:** Chrome's picker, Allow, the files show, and the address gets `?workspace=vscode-userdata:...`. After a reload the folder came back at once with no question from Chrome, and saving asked "Save changes to example-mod?" once. So the Editor page tells people to use Add Folder to Workspace (or the Explorer's "add a folder"), and hand test 9, step 3, says so. Making Open Folder itself work (pick with the browser, then open the folder as `?folder=`) is left for later.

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
| Away from home | The address changes at each start, and a device never paired needs someone at the PC to press Allow. Proposed answer: [My PCs and a password](#from-anywhere-my-pcs-and-a-password) |
| Two EDGEdecks | The browser tab and the desktop window could deploy to the same game folder at once; unverified whether EDGEdeck refuses a second deploy |
| The server's settings | Paths to the PC (EDGEdeck's library, REDbridge, the game) must match the desktop app's. In S0 they did not at first, and EDGEdeck offered a deploy that would have taken the player's mods out |

**The tray agent (the owner, 2026-12-19):** "if we can push towards the agent tray build and install, but by itself and automatic through EDGEkit". So the agent is a program that installs and runs on its own, and EDGEkit's installer installs it automatically. EDGEkit's design (its `docs/design.md`, "Remote control", 2026-12-13) had proposed a second process of `EDGEkit.exe` instead; passed to EDGEkit's session the same day.

### Slices

| Slice | What | Whose |
|---|---|---|
| S0 | A test on the dev PC, with no tunnel and no pairing (below) | EDGEmods session (a stand-in, not EDGEkit's build). **Run 2026-12-09** |
| S1 | EDGEkit's build makes the server too, with its patches | EDGEkit |
| S2 | Start remote control, the tray icon, the gatekeeper, the tunnel and pairing | EDGEkit, sharing or copying EDGEmobile's parts |
| S3 | The Editor page as the front door: the three ways in, **Open my EDGEkit** ([below](#edgekit-served-from-edgemods-proposed)) | EDGEmods, with EDGEkit's link from S2. **EDGEmods' side built 2027-01-01** (the owner: "keep the Editor link and try and make that possible"): `/editor` shows the three ways in; **Open my EDGEkit** follows `EDGEMODS_EDGEKIT_LINK`, which stays empty (the page says "Coming with EDGEkit Remote") until an EDGEkit release carries the link. EDGEkit's answer the same day ([#10](https://github.com/Edgemodders/EDGEkit/issues/10#issuecomment-8273140107)): the link is `edgekit-remote://open`, EDGEkit Remote's own scheme, so it works with EDGEkit Remote installed alone too; followed from a page it asks at the PC (Deny focused), then opens EDGEkit in local mode, no tunnel, in the default browser, and sends nothing back; the release is the owner's call, likely after 1.143.5. **Tried 2027-01-01:** EDGEkit's EK10 passed (the owner, all seven steps on EDGEkit 0ced685), its step 10.7 on this PC's `/editor` with `EDGEMODS_EDGEKIT_LINK=edgekit-remote://open`: Open my EDGEkit, Allow, EDGEkit in the tab. On edgemods.ai the setting stays empty until the release after 1.143.5 is out (EDGEkit sends the version). **Turned on for private testing on 2027-01-02** (the owner): the server session set `EDGEMODS_EDGEKIT_LINK=edgekit-remote://open` on edgemods.ai; it is cleared again before the site opens to everyone unless that release is out by then (on the owner's pre-launch list) |
| S4 | My PCs: finding the PC away from home (the lookup, kept by EDGEmods) | EDGEmods and EDGEkit; EDGEmobile would share it (its answer, 2026-12-10) |
| S5 | The PC's own password and authenticator code at the gatekeeper | EDGEkit |

### S0: the test on the dev PC (2026-12-09)

Code - OSS 1.143.1's `reh-web`, built in `E:\Modding\EDGEmods-build` (`npm run gulp -- vscode-reh-web-win32-x64-min`, in the same checkout as the web build; the step after packaging, `prepareBuiltInCopilotRipgrepShim`, failed on a missing Copilot folder and does not matter here), the EDGE extensions from Open VSX installed into its own data folder (`server-data`: REDcode 0.10.13, EDGEdeck 0.34.2, EDGEmat, EDGEwave, EDGEfab, EDGEquest, EDGEhack, REDsave, the HUD theme), the PC's paths copied into `server-data\data\Machine\settings.json` (`edgedeck.libraryPath`, `redcode.bridgePath`, `redcode.gamePath`), started with `bin\code-server-oss.cmd --port 8800 --connection-token <key> --server-data-dir <server-data>`.

| Checked | Result |
|---|---|
| Without the key | 403 |
| On the PC, in headless Chrome | REDcode with REDbridge 0.23.0 (592,108 game files), EDGEdeck on the real library ("28 of 188 mods on"), the other extensions in the PC's extension host |
| From the owner's Linux laptop, through `socat` to the PC's port | The extensions load (the owner, 2026-12-09) |
| Missing | EDGEkit's name and patches (it says Code - OSS, with upstream's Chat panel); Redscript IDE (not on Open VSX at that version) |

## EDGEkit served from EDGEmods (Proposed)

Asked by the owner on 2026-12-10: the website is EDGEkit's front door. Anyone opens the editor from edgemods.ai. With EDGEkit installed, the same page opens the player's full EDGEkit, which runs on their PC and shows in the browser tab. From another device or network, they reach it by signing in. The parts on the PC are EDGEkit's ([Remote control](#remote-control-every-edge-tool-from-another-device-proposed), [EDGEkit#10](https://github.com/Edgemodders/EDGEkit/issues/10)); the website's parts are EDGEmods'.

**No editor in the cloud.** Considered on 2026-12-10 and set aside: an editor on EDGEmods' servers needs the game's files there (about 70 GB, every model, texture and voice line), which is handing out the game, not a mod. An ownership check does not fix it: Steam answers only for players whose game details are public, GOG and Epic let only a game's publisher check (unverified), and a copy kept for an owner is still a copy EDGEmods makes. If the idea comes back, CD Projekt RED is asked first. In this design no game file leaves the player's PC.

**2026-12-19, the owner:** they will ask CD Projekt RED about an editor in the browser, with an ownership check as evidence: Steam's, now built as [Connect Steam](design.html#connect-steam-built-2026-12-19), or a weaker one, checksums of the player's own game files (which show the files are there, not that they were bought; still stronger than none). Nothing changes in this design until CD Projekt RED answers.

**An editor on EDGEmods' servers: feasible, but on hold (the owner, 2026-12-19).** How it would work for many people at once:

| Part | Shared or per person |
|---|---|
| The game's files | One read-only copy, shared by every sandbox |
| The person's mod projects | Their own folder, which no one else can see |
| The editor's server and extensions | One per person: a Code - OSS server, its extension host, REDbridge, terminals. It starts on demand and stops when idle |
| Isolation | A sandbox (a container) per person is required: extensions and terminals run any code, so without one, a person could read others' projects or the server's secrets |

Why it waits:

- **Cost.** It needs machines of its own, not today's server, which is shared with TheLostRealms and caps EDGEmods at 768 MB of memory. WolvenKit can use gigabytes per session, and the machine time is charged per use.
- **The game files can still be copied out.** A verified owner with a terminal or an extension can still copy every file in their sandbox. An ownership check limits who gets in; it does not stop that. This belongs in the question to CD Projekt RED.
- **REDbridge on Linux.** It runs on REDbridge's `linux-native` branch, which is not merged yet. Server machines are usually Linux.

The player's own PC already holds everything such a sandbox would (the game, their projects), which is why Remote control and My PCs come first.

### Three ways in

| The player has | Opens | Gets |
|---|---|---|
| Nothing installed | edgemods.ai/editor | The browser editor (above): folders on this computer, no EDGE tools. The welcome says what EDGEkit adds, with **Get EDGEkit** |
| EDGEkit on this PC | edgemods.ai/editor › **Open my EDGEkit** | EDGEkit on this PC in the browser tab: REDcode with REDbridge, EDGEdeck, the studios, a terminal, Git |
| EDGEkit on the PC at home, and another device anywhere | edgemods.ai/editor › **My PCs** › the PC, then the PC's username and password | The same, through the tunnel |

### How the website hands over to the PC

| Point | Proposed |
|---|---|
| The page does not look for EDGEkit | A public page asking `localhost` now gets a permission prompt in Chrome (Local Network Access) and may be refused in Safari (unverified). So the page never asks; **Open my EDGEkit** is a link EDGEkit registers, with **Get EDGEkit** beside it for anyone it does nothing for. Since the owner's 2026-12-19 direction (the agent installs on its own too), the link is the agent's own scheme, not `edgekit://`; its name and the agent's download name are EDGEkit's to choose once the owner confirms |
| The PC serves the editor | EDGEkit starts its server and opens `http://localhost:<port>` with a one-time key; the gatekeeper swaps the key for a cookie and drops it from the address. The page and the server are always the same build, and the website keeps no copies of EDGEkit's versions |
| Set aside | edgemods.ai serving the editor and connecting it to the PC, as vscode.dev does: the site would keep every EDGEkit version to match each PC's server, and every browser's rules for public pages reaching `localhost` would apply |
| The local half | EDGEkit's own install, with the server build inside it (S1). A server-only install would save only Electron; later, if wanted |

### From anywhere: My PCs and a password

Pairing (above) covers a device that was once next to the PC: after Allow it is in by its key, on any network. It leaves two gaps. A device never paired (a borrowed laptop, a new machine) needs someone at the PC to press Allow. And the quick tunnel's address changes each time it starts, so the player cannot keep a link.

The proposed answer is two locks, held in different places:

| Lock | What | Held by |
|---|---|---|
| Finding the PC: **My PCs** | Signed in on edgemods.ai, `/editor` lists the player's PCs that have Remote control on, each with its current address. The player links a PC once from EDGEkit (through the EDGEmods extension's sign-in); after that the PC sends each new tunnel address, signed with a key of its own | EDGEmods: the account, the PC's name, its public key, its current address. Nothing that opens the PC |
| Getting in: **the PC's password** | The tunnel's first page is the gatekeeper's sign-in: a username (so password managers fill it) and a password, set in EDGEkit when the player turns remote sign-in on | The PC only: a scrypt hash (Node's own `crypto`) in EDGEkit's data folder |

The password never reaches EDGEmods. Someone who broke into EDGEmods, or into the player's EDGEmods account, would find the address but not the way in. The address is not treated as a secret.

The password guards a terminal on the PC, so it comes with rules:

| Rule | Proposed |
|---|---|
| Off by default | Turned on in Remote control's settings; pairing works without it |
| Strong | At least 12 characters; EDGEkit offers a passphrase |
| A second step | A 6-digit code from an authenticator app (TOTP), set up with a QR code when the password is set. Required: a reused or leaked password alone would hand a stranger the PC. **Decided by the owner, 2026-12-19** (in EDGEkit's chat; EDGEkit's design, "Remote control: decisions") |
| Guessing | After 5 wrong tries the sign-in waits, longer each time; after 20 in a day it stays shut until the player opens it again at the PC |
| Seeing it | A tray notice for every sign-in and every run of wrong tries; browsers signed in are listed with the paired devices, with **Sign out** |
| Sessions | Run out after 12 hours, as paired ones do |
| Remember this browser | Signing in with password and code can pair the browser, in place of Allow at the PC; next time it is in by its key |
| Cloudflare | The password passes Cloudflare's edge readable, as everything in the tunnel does; the first-time text says so |

What EDGEmods builds for it (S3, S4):

| Part | What |
|---|---|
| `/editor` | The welcome with the three ways in; My PCs when signed in, and a PC whose address has not been renewed for a while marked "may be off" |
| The PCs table | A site.db table: the PC's id, its public key, its address and when it last checked in; its account and name once linked; the public keys of the devices allowed to read it |
| The API | Make an entry with the PC's key alone (no account needed); link it to an account (from EDGEkit, with the player's EDGEmods token, as the extension signs in today); renew the address and add or remove a device's key (each signed with the PC's key); read the address (a linked player signed in, or a listed device signing the request); remove the entry (from the Account page or the PC). The address is accepted and given out only if it is a `*.trycloudflare.com` address |
| EDGEmobile | Wants to use it in place of a lookup of its own (below) |

**EDGEmobile's answer (2026-12-10, [EDGEmobile#3](https://github.com/Edgemodders/EDGEmobile/issues/3#issuecomment-7589434278); recorded in EDGEmobile's design, not decided: the owner decides).** It fits, and EDGEmobile would rather use this lookup than build its own: one table and one API for both tools. Its conditions, written into the table above:

| Condition | In this design |
|---|---|
| An entry works with no EDGEmods account, by the PC's key alone; linking to an account is an extra | Entries are made by the PC's key; the account link is what puts a PC on My PCs |
| A phone reads only its own PC's entry | Reads by a device's key are answered for the entries that list that key |
| The answer is only a `*.trycloudflare.com` address | Checked when the PC sends it and when it is read |
| Getting in is unchanged | The lookup opens nothing |
| How the phone reads | First choice: the phone's own pairing key. The PC adds the phone's public key to its entry when they pair and removes it when the phone is removed; the phone signs each read. Second: a read-only lookup key handed over at pairing. Last: an EDGEmods sign-in on the phone |
| Who calls it | The phone's loader, `https://mobile.edgemodders.ai`, so the API allows that origin |

Not in EDGEmobile's first release; its security check comes when the phone's side is built.

**Decided by the owner on 2026-12-19, in EDGEkit's chat** (EDGEkit's design, "Remote control: decisions"): the agent is a program of its own with a tray icon, installed by EDGEkit's installer or alone, off until the player turns it on; the server inside the installer if its size allows (measured in EDGEkit's R0); the tunnel and pairing code copied from EDGEmobile; the EDGE tools' pages from the PC on a second address, never Microsoft's servers; the authenticator code **required**; the connecting page at `remote.edgemodders.ai` (EDGEweb's). EDGEkit started R0 that day.

Open questions for the owner:

| Question | Options |
|---|---|
| Finding the PC | My PCs on EDGEmods (proposed: no new service, uses the account players already have), or a fixed address per player through named Cloudflare tunnels on an Edgemodders Cloudflare account (no lookup needed; Edgemodders would run every player's tunnel; limits and costs unverified) |
| A server-only install | Not now (proposed), or later for players who want no desktop window. Partly overtaken by the agent decision above (the agent installs alone); what the agent alone brings is EDGEkit's R1 |

## Later

| Idea | What it needs |
|---|---|
| EDGEkit's own web build: its patches, its name in every message, its Welcome walkthrough | A `request` issue on EDGEkit, once the owner agrees the shape: EDGEkit's build makes `vscode-web` too, and EDGEmods serves its release. Not part of the Remote control request (above) |
| Open a mod's repository from its page (**Edit in the browser**) | The EDGEmods GitHub App reads and commits through a file system provider, as Edit the page does now |
| The EDGE tools in the browser | Each tool's own browser build (a web extension), where the tool can work without Node: `edgemods.json` checks, EDGEmods' browse panel |
| Connect to EDGEkit on the PC | Became [Remote control](#remote-control-every-edge-tool-from-another-device-proposed) (2026-12-09) |
| Editor as a service, for admins only, as a demo (the owner, 2026-12-19: "things to keep in mind for later") | A pitch to CD Projekt RED: Cyberpunk modding as a service, for them to allow or to join. Players keep the local routes. The shape talked about: a Windows AMI first (Linux later), with Windows, the editor, the EDGE tools and the owner's game, one machine per admin started from it for a demo and stopped after. The AWS free tier does not fit: its `t3.micro` has 1 GB of memory and 30 GB of disk, against roughly 16 GB and 150 GB needed. Rough cost (unverified, from public prices on 2026-12-19): about $0.30 an hour for a 16 GB Windows instance while it runs, about $12 a month for the disk even when stopped, plus the AMI's snapshot. On Linux, REDbridge's chosen route is its Windows build under Wine (it passes there, textures included); packing a mod the game loads is untested under Wine. Not decided |
