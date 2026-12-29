# Browser Deck

A mod manager that runs in the browser, for players who do not want a mod manager program at all: pick mods on EDGEmods, press one button, and the browser puts them in the game folder. Nothing else is installed on the PC. **The name is Browser Deck (Decided, the owner, 2026-12-08).**

**Status: a first version built (draft 0.5, 2026-12-11: BD3 built, the flag and the deck saved with the account).** Asked for by the owner on 2026-12-05 and shaped in chat over two days. The owner's decisions are marked Decided; the rest is Proposed. Draft 0.2 recorded the owner's answers of 2026-12-08 to open questions 2, 3 and 4. The same day the owner answered question 1 ("page first") and said "let's build it and see how it looks", so BD1 and BD2 were built at `/deck` by the website's session ([Built 2026-12-08](#built-2026-12-08-bd1-and-bd2)). The owner gives feedback from using it; [hand test 8](testing.html#8-browser-deck) is theirs.

## Who it is for

| Player | What they use |
|---|---|
| Wants no local tools, picks mods on the website | Browser Deck |
| Has the game under `C:\Program Files` or `C:\Program Files (x86)` | EDGEdeck in VS Code: Chrome will not open those folders (Decided, the owner, 2026-12-06) |
| Wants hardlinks, load order, conflicts inside archives, Nexus, FOMOD, REDmod | EDGEdeck in VS Code |
| Makes mods | EDGEdeck and REDcode in VS Code |

It is not EDGEdeck in a second shell. EDGEdeck's code is written on Node's file calls and cannot run in a browser; Browser Deck borrows its look, its words and its rules, and is written new and small.

## What the browser can and cannot do

Chrome lets a page read and write one folder the player picks (the File System Access API). The owner ran a test page on 2026-12-06, Chrome 158, on the real game folder:

| Checked | Result |
|---|---|
| Pick the game folder and find `bin/x64/Cyberpunk2077.exe` | Works |
| See `edgedeck.deployment.json` (EDGEdeck manages this folder) | Works |
| Write and read back `.archive`, `.xl`, `.yaml`, `.reds`, `.lua`, `.json`, `.asi`, `.exe`, `.bat` | Works |
| Write a `.dll` | **Refused** ("Name is not allowed") |
| Write another name, then rename it to `.dll` | **Refused** |
| List the `.dll` files in `bin/x64` | **Hidden**: Chrome lists none |
| Write 64 MB | 0.5 s, about 120 MB/s |
| Remove the test folder | Works |
| A folder under `C:\Program Files (x86)` | Refused (the owner's report) |

What follows from it:

| Kind of mod | Browser Deck |
|---|---|
| Archive mods (`.archive`, `.xl`, `.yaml`) | Installs |
| Redscript mods (`.reds`) | Installs |
| Cyber Engine Tweaks mods (`.lua`, `.json`) | Installs |
| REDnode packages without a `.dll` | Installs |
| A mod with a `.dll` (RED4ext plugins) | Installs every other file and hands the player a zip of the rest |
| The frameworks (RED4ext, Cyber Engine Tweaks, redscript, ArchiveXL, TweakXL, Codeware) | Never written by the deck: every one ships a `.dll`. See the frameworks bundle |
| REDmod mods | Copied, but the deck cannot run `redMod.exe`; they need the game launcher's mods switch. Unverified |

Not tested yet: Edge; keeping the folder permission between visits; whether a folder that holds only `.dll` files still shows as a folder; reading a file while the game runs.

## The parts

### 1. The deck page

One page with the look of EDGEdeck's Mods page: a list of the mods in the deck, each with an on/off box, its version and a plain-words status, a search box, and **Deploy** across the top.

| Piece | Proposed |
|---|---|
| Rows | Name, version, kinds, size, status (not deployed yet, in the game, update available, needs EDGEdeck, needs the frameworks) |
| Order | The order of the list decides who wins when two mods ship the same file path, as in EDGEdeck: higher wins |
| Words | EDGEdeck's: On/Off, Deploy, Undo deploy, Kind, Conflicts |
| Left out at first | Sections, loadouts, versions side by side, conflicts inside archives |

### 2. Finding and adding mods

A search box that lists EDGEmods mods as the player types, like the picker in VS Code. Picking one adds it to the deck, **off** (the owner's suggestion). The deck then offers its requirements: "Street Cred needs 2 more mods. Add them?"

The server has most of this already: `GET /api/v1/mods` for the search and `GET /api/v1/mods/<id>/install-plan` for the chain, requirements first, with each file's size, SHA-256 and download link.

| New on the server | Why |
|---|---|
| A flag on each mod and in the plan: installs from the browser, or needs EDGEdeck | The merge checks already record which downloads carry code (`runsCode`) and their contents; a download with a `.dll` or an unknown layout gets the flag, as `inGame` does for REDnode |
| The deck saved with the account (which mods, on or off, the order) | So the deck is the website's own list for a signed-in player, and follows them to another PC. What is deployed stays in the game folder's manifest |

### 3. Deploy

One button. The deck works out the difference between the mods that are on and what its manifest says is in the game, shows it in a sentence ("3 mods in, 1 out, 412 MB to download"), and after a yes:

1. Downloads each file it does not have, with the player's sign-in, and checks its SHA-256.
2. Unpacks it in the browser and works out where each file goes, by EDGEdeck's placement rules.
3. Writes the files into the game folder as copies.
4. Removes the files of mods turned off or taken out of the deck.
5. Writes its manifest.

| Rule | Proposed |
|---|---|
| The manifest | `edgemods.deployment.json` at the game folder's top: every file the deck wrote, with its mod, version, size and hash |
| Never delete what it did not write | Only files in the manifest are ever removed, and only while they still match what was written |
| A file that is already there and not the deck's | Kept as a backup beside the manifest's own folder before it is replaced, and put back when the mod comes out |
| Undo deploy | Removes everything in the manifest and puts the backups back |
| A file the browser cannot write (game running, read-only) | The deploy stops, says which file, and leaves the manifest true to what is in the folder |
| Another manager in the folder | `edgedeck.deployment.json` or `vortex.deployment.json` found: the deck warns before the first deploy that two managers in one folder can undo each other's work, and says which |

### 4. The cache

No staging folder for the player to look after (Decided: the owner left it to this design, 2026-12-05). Downloads are kept in the browser's own private storage for the site, so turning a mod off and on again does not download it twice. The deck shows the cache's size with a Clear button. The game folder holds only the deployed files, the manifest and the backups.

### 5. The frameworks bundle

Most mods need the frameworks, and the deck cannot write them. So it offers a bundle (the owner's idea, 2026-12-06):

1. The deck fetches each framework's newest release from its author's GitHub. EDGEdeck has the list of the six, with the repository and the file to take. The deck takes the sources from EDGEdeck's list, not a list of its own: the owner runs game 2.51 on framework builds from their own forks (github.com/CyberbuildsAI, branch `patch-2.51`, with release workflows; relayed by EDGEweb, 2026-12-11) and means to ask EDGEdeck to offer them as an optional source, so the bundle follows whatever choice EDGEdeck offers. Nothing built before BD4 names a framework's source.
2. It joins them into one zip in the browser and gives it to the player as an ordinary download.
3. The player unzips it into the game folder, once, and again when a game patch needs newer frameworks.

**Decided (the owner, 2026-12-06): the bundle is built on request and never stored.** Proposed: the browser builds it, not the server, so it costs the server nothing.

| Open point | State |
|---|---|
| Each framework's license allows passing it on | Believed MIT for all six; unverified, to check before building |
| Knowing which frameworks are in the game | By a file only the framework brings and Chrome lets a page see. **Chrome hides `.dll` files from a page entirely** (not listed; `getFileHandle` answers "Name is not allowed"; EDGEweb's run, 2026-12-29), so EDGEdeck's `.dll` signatures cannot be used. From each framework's own release packaging: RED4ext `red4ext/LICENSE.txt` or `THIRD_PARTY_LICENSES.txt` (its CMake install rules and `release.yml`), or `red4ext/config.ini` / `red4ext/logs` after a first start; Cyber Engine Tweaks `bin/x64/plugins/cyber_engine_tweaks.asi`; redscript `engine/tools/scc.exe`; ArchiveXL `red4ext/plugins/ArchiveXL/Bundle/ArchiveXL.archive` (`tools/dist/steps/compose-bundle.ps1`); TweakXL `red4ext/plugins/TweakXL/Data/ExtraFlats.dat` and Codeware `red4ext/plugins/Codeware/Data/KnownHashes.txt` (their `compose-data.ps1`). Never by a folder alone: a mod's own files make `bin/x64/plugins/cyber_engine_tweaks`, and an Undo leaves it empty, which once showed Cyber Engine Tweaks as there when it was not. Where a framework's folder is there but none of its visible files (an older build, a hand install), the list says "can't tell" instead of a cross; Cyber Engine Tweaks and redscript never do, as their files are visible. Read from the frameworks' repositories, not their release zips. Passed by EDGEweb's run on a made-up folder in three states (2026-12-29, 1397fbb) |
| Knowing their versions | Perhaps from their log files. Unverified; without it the deck says "get the bundle again after a game patch" |
| A mod's own `.dll` files | The same way: one small zip of what the deck could not write, with where to unzip it. The deck cannot remove them later and says so |

### 6. Website page or Chrome extension

The folder access is the same from a page on edgemods.ai and from an extension's page. The difference is elsewhere:

| | A page on edgemods.ai | A Chrome extension |
|---|---|---|
| To get it | Nothing: open the page | Install from the Chrome Web Store |
| Sign-in and downloads | The site's own, already there | Needs its own sign-in to the site (an Auth0 application, as the VS Code extension has) |
| Fetching the frameworks from GitHub | Through the site's download proxy, which passes files through and keeps nothing | Directly |
| Always at hand | A bookmark | A toolbar button or side panel |
| Updates | With the website | Through the store's review |

**Decided (the owner, 2026-12-08): the page first.** The extension is then the same page in a wrapper, added when there is a reason (BD5). The owner asked on 2026-12-08 whether a page can write to the PC at all, thinking an extension was needed. It can: the folder picker (`showDirectoryPicker`) is a web page feature, and BD0 ran as a page. A Chrome extension gets no wider access to the PC's files (the old `chrome.fileSystem` was for Chrome Apps, which are gone). Either way it needs Chrome, Edge or another Chromium browser on a desktop; Firefox and Safari do not have the folder picker. The page also needs a secure address: https, or `http://localhost` on the PC itself (so not `http://192.168.1.232:8800` from another computer).

## What it reuses

| From | What |
|---|---|
| EDGEdeck | The page's look and words, the placement rules (which path a file in a zip deploys to), the frameworks list, the manifest's idea. As rules, written again for the browser; no code is imported, and EDGEdeck's repo is not changed |
| The EDGEmods server | Search, the install plan, download links, accounts, the checks' record of each download's contents |
| The VS Code extension | `src/core/install.ts`'s steps (prepare, carry out, sort out) as the model for the deploy's steps |

The placement rules exist twice then, in EDGEdeck and here. Proposed: a table of test cases both sides run, so they cannot drift apart; to agree with EDGEdeck's session through a `request` issue once this design is agreed.

## Slices

| Slice | What | Its test |
|---|---|---|
| BD0 | The spike: the test page above | Run by the owner, 2026-12-06 |
| BD1 | Pick the game folder, remember it, find other managers; unpack one EDGEmods zip and deploy it as copies with the manifest; Undo deploy | The test mod `edgemods-test-mod` in a copy of a game folder. **Built 2026-12-08**; hand test 8 not run |
| BD2 | The deck page: search and add, off by default, requirements offered, on/off, Deploy with the difference, the cache | Two mods with a requirement between them. **Built 2026-12-08**; hand test 8 not run |
| BD3 | The server's "installs from the browser" flag, and the deck saved with the account | Automated, plus the deck on a second browser profile. **Built: the flag 2026-12-09, the deck with the account 2026-12-11**; hand test 8's steps 11 and 12 not run |
| BD4 | The frameworks bundle, and the zip of a mod's `.dll` files | A game folder with no frameworks, then a mod that needs ArchiveXL, in the game |
| BD5 | The extension wrapper, if the owner wants it | The same tests from the extension |

## Built 2026-12-08: BD1 and BD2

A first version of both slices, at `/deck` on the website, to see how it looks and works. **Browser Deck** is in the main menu, and a mod's page has **Add to Browser Deck** next to Manual download.

| Part | Where | What it does |
|---|---|---|
| The page | `packages/server/src/pages/deck.ts`, `public/site.css` ("Browser Deck") | The frame; the script draws the rest |
| The script | `packages/server/deck/entry.js`, bundled with fflate 0.8.3 into `public/deck.js` by `build-editor.mjs` | Pick or reconnect the game folder (its handle kept in the browser's IndexedDB), Cyberpunk2077.exe looked for, EDGEdeck's and Vortex's manifests noticed, search and Add, requirements offered, on/off (turning a mod on turns on what it needs), order, Update to a newer version, Deploy with the sentence, the frameworks seen by their folders, the downloads kept in the browser's cache with Clear |
| Where files go | `packages/server/deck/place.mjs` (moved to `packages/checks/src/place.ts` in BD3) | EDGEdeck's placement rules (its `src/classifier.ts`, read that day) over a zip's list of paths. Options folders, REDmod mods, and mods with nothing but `.dll` files need EDGEdeck |
| Deploy and undo | `packages/server/deck/deploy.mjs` | As part 3: the difference with the manifest `edgemods.deployment.json`, backups in `edgemods-deck/backups`, only files the deck wrote and that still match are removed, the manifest written even when a step fails, Undo deploy |
| A mod's `.dll` files | `entry.js` | Left out of the deploy and offered as one zip, "Download the game plugins", to unzip by hand |
| Downloads | `/download/...` with the header `X-Browser-Deck: 1` | The page may fetch only from the site. On the live server nginx serves the file from the site already; on a PC (`EDGEMODS_DOWNLOADS=redirect`) the site now fetches the file from GitHub and passes it on, keeping nothing (`fetchFromGitHub` in `src/downloads.ts`, GitHub's hosts only). Counted like any download |
| Tests | `packages/server/test/deck.test.mjs` | Where files go, deploy and undo on a folder in memory, the page, the button, the download passed on |

Checked the same day in headless Chrome against the PC's site: a stand-in game folder in the browser's private file system, the real test mod added, turned on and deployed from its GitHub download (2 files and the manifest written, the other files untouched), then Undo deploy (back as it was). The folder picker itself needs a person: hand test 8.

The owner looked at it on 2026-12-09: "I looked at browser deck and it looks good. Please continue." So BD3 started that day ([BD3](#bd3-the-installs-from-the-browser-flag)).

## BD3: the "installs from the browser" flag

Built 2026-12-09. Before anything downloads, the site says whether Browser Deck can install a mod. The release check works it out once per download, with the same placement rules the deck runs, and records it with the download's contents.

| Part | Where | What it does |
|---|---|---|
| The rules, in one place | `packages/checks/src/place.ts` | `place.mjs` moved into the checks package and typed. The deck's script imports it from there (`@edgemodders/edgemods-checks/dist/place.js`, bundled by esbuild); nothing in it uses Node |
| The verdict | `browserContents(name, paths)` in `place.ts` | `{ deploys, needs?, plugins }`: whether the deck can deploy the download; why it needs EDGEdeck when it cannot (options to choose from, a REDmod mod, no files the browser can write, not a zip); how many `.dll` files it leaves for the player to unzip |
| The release check | `packages/checks/src/checks.ts` | Records it as `contents.browser` per download, with a line in the report ("Browser Deck can install it", or "needs EDGEdeck, as ...") |
| The plan | `src/plan.ts` | `browser` on each file and each mod: a mod deploys when each of its files does; otherwise the first file's reason, named when there are several |
| A release as it comes | `releaseBrowser()` in `src/plan.ts` | The files it installs by default (the required ones, the first of each choose-one group) |
| Cards and details | `src/catalog.ts`, `app.ts` | `browser` on every card (`true` when a file of the shown release deploys, `false` when none does, `null` when not known) and on `GET /api/v1/mods/<id>` |
| The mod page | `src/pages/mod.ts` | A line under **Add to Browser Deck**: "Browser Deck can install this.", the same with the game plugins it leaves as a zip, or "Browser Deck cannot install this one: <why>. Use EDGEdeck." |
| The deck | `deck/entry.js` | A mod added to the deck shows **Needs EDGEdeck** at once, with the reason under its name, and its game plugins to unzip by hand; the search list marks "needs EDGEdeck"; Update to a newer version asks again |
| The MCP tool | `mods_info` in `extensions/edgemods/src/core/tools.ts` | One sentence on whether Browser Deck can install it, and `browser` in its data |

| Detail | Settled |
|---|---|
| A check older than the question | Says nothing: no line on the page, `null` on the card, nothing in the plan. The deck finds out when it downloads the files, as before BD3 |
| Release checks already recorded | Not redone: the next release of each mod gets the flag. On a PC, `release-check.mjs --no-scan` against the PC's site records a mod again ([testing](testing.html), "The website on this PC", step 5) |
| One download at a time | The check judges each download alone; the deck places a mod's downloads together. For a mod of several downloads they can differ, and the deck's own look at deploy time has the last word |
| Empty folders | The check sees files only; the deck also sees a zip's folder entries. Only a REDmod package made of an empty folder could differ, and both then say it needs EDGEdeck |

Tests: `packages/checks/test/checks.test.mjs` (the verdict recorded for each case, `.7z` downloads), `packages/server/test/deck.test.mjs` (the page's line, cards, details and the plan; a check older than the question), `extensions/edgemods/test/mcp.test.mjs` (`mods_info`'s sentence).

## BD3: the deck saved with the account

Built 2026-12-11, after the owner's "Yes, go on with the second half" (on EDGEweb's Overnight Results page, relayed by EDGEweb). For a signed-in player the deck is the account's: it follows them to any browser where they sign in. Signed out, it stays in the browser as before.

| Part | Where | What it does |
|---|---|---|
| The table | `packages/server/src/decks.ts` (site.db migration 12, `decks`) | One deck per account: the list in order, each mod's id, the version picked and on or off; a revision; when it was saved. It goes with a deleted account |
| The calls | `GET` and `PUT /api/v1/me/deck` in `src/app.ts` | Read, and save the whole list with the revision it was read at. A save from an older revision is refused (409) with the deck as saved now. Writes through the cookie only from EDGEmods' own pages, as every other write |
| Which copy wins | `packages/server/deck/sync.mjs` (`reconcile`) | When the page opens signed in: see the table below |
| The page | `deck/entry.js`, `src/pages/deck.ts` | Saves 0.6 s after each change to the saved part (adding, taking out, on or off, order, Update); takes the account's deck when the tab comes back into view and another browser saved meanwhile; a **Your deck** panel says where the deck is kept, with Sign in when signed out |

| When the page opens signed in | What happens |
|---|---|
| The account has no deck yet | The browser's deck becomes the account's ("Your deck is now saved with your account") |
| The browser's deck was built signed out | Its mods that the account's deck lacks join it at the bottom, as they were; then it is the account's deck |
| The browser's deck was last saved with this account | Unchanged: nothing. Changed here since: saved. Saved from elsewhere since: the account's wins, and the page says changes made here were not kept |
| The browser's deck was last saved with another account | The account's deck replaces it; the other person's deck is never sent to this account |

| Detail | Settled |
|---|---|
| What is kept | Only id, version and on or off. Names, sizes, requirements and the browser verdict come from EDGEmods when the page draws them, so nothing a browser sends shows as the site's words |
| A release EDGEmods no longer gives | Stays in the deck as **Not on EDGEmods now**, never deployed, until taken out or updated |
| Two browsers changing it at once | The later save is refused and that page takes the saved deck, saying the change just made was not kept. Simple and never silent; merging edits is left for later if it bites |
| What is deployed | Not with the account: each game folder has its own manifest, so the same deck on two PCs shows each one's state |
| Limits | 500 mods, 64 KB a save |

Tests: `packages/server/test/deck.test.mjs` ("the deck saved with the account (BD3)": who wins in each case, the calls with the sign-in, refused saves, a bad deck, a deleted account, the panel).

Checked the same evening in headless Chrome against the PC's site, with a throwaway account removed afterwards: three separate browser profiles stood in for three computers. A added the test mod and turned it on (the account at revision 2); B, never used, opened Browser Deck and showed the test mod on; C built a deck signed out with the HUD, signed in, and the HUD joined at the bottom (revision 3); A, not reloaded, turned the test mod off and got "Your deck was changed in another browser" with the account's deck. Hand test 8's steps 11 and 12 are the owner's, on two real browsers.

Left for later, as the slices say: the frameworks bundle (BD4), the extension wrapper (BD5). Not done yet either: the test cases shared with EDGEdeck (a `request` issue once this design is agreed).

## Open questions for the owner

1. Page first, or extension first (part 6)? **Decided (the owner, 2026-12-08): page first.**
2. The name. **Decided (the owner, 2026-12-08): Browser Deck.**
3. Should a mod that needs EDGEdeck be addable to the deck at all (shown, but never deployed), or kept out with a note on its page? **Decided (the owner, 2026-12-08): addable.** It shows in the deck with the status "needs EDGEdeck" and is never deployed.
4. Is the deck saved with the account from the start (BD3), or only in the browser at first? **Decided (the owner, 2026-12-08): in the browser at first**, if saving it with the account is a big lift. It is a small one on the server: a table in `site.db` and two calls (read and save) on the sign-in the site already has. But nothing in BD1 and BD2 needs it, so the deck lives in the browser through BD2 and moves to the account in BD3, as the slices already say.
