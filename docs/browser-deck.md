# Browser Deck

A mod manager that runs in the browser, for players who do not want a mod manager program at all: pick mods on EDGEmods, press one button, and the browser puts them in the game folder. Nothing else is installed on the PC. **The name is Browser Deck (Decided, the owner, 2026-12-08).**

**Status: proposed (draft 0.2, 2026-12-08).** Asked for by the owner on 2026-12-05 and shaped in chat over two days. Nothing is built. The owner's decisions so far are marked Decided; the rest is Proposed and waits for their review. It is worked on by its own session, apart from the session that builds the website. Draft 0.2 records the owner's answers of 2026-12-08 to open questions 2, 3 and 4.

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

1. The deck fetches each framework's newest release from its author's GitHub. EDGEdeck has the list of the six, with the repository and the file to take.
2. It joins them into one zip in the browser and gives it to the player as an ordinary download.
3. The player unzips it into the game folder, once, and again when a game patch needs newer frameworks.

**Decided (the owner, 2026-12-06): the bundle is built on request and never stored.** Proposed: the browser builds it, not the server, so it costs the server nothing.

| Open point | State |
|---|---|
| Each framework's license allows passing it on | Believed MIT for all six; unverified, to check before building |
| Knowing which frameworks are in the game | The `.dll` files are hidden, so the deck looks for each framework's other files and folders (`bin/x64/plugins/cyber_engine_tweaks.asi`, `engine/tools/scc.exe`, `red4ext/plugins/ArchiveXL/`). Unverified |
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

**Proposed: one code base, the page first.** The extension is then the same page in a wrapper, added when there is a reason. **Open.** The owner asked on 2026-12-08 whether a page can write to the PC at all, thinking an extension was needed. It can: the folder picker (`showDirectoryPicker`) is a web page feature, and BD0 ran as a page. A Chrome extension gets no wider access to the PC's files (the old `chrome.fileSystem` was for Chrome Apps, which are gone). Either way it needs Chrome, Edge or another Chromium browser on a desktop; Firefox and Safari do not have the folder picker. Waits on the owner's word on page first.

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
| BD1 | Pick the game folder, remember it, find other managers; unpack one EDGEmods zip and deploy it as copies with the manifest; Undo deploy | The test mod `edgemods-test-mod` in a copy of a game folder |
| BD2 | The deck page: search and add, off by default, requirements offered, on/off, Deploy with the difference, the cache | Two mods with a requirement between them |
| BD3 | The server's "installs from the browser" flag, and the deck saved with the account | Automated, plus the deck on a second browser profile |
| BD4 | The frameworks bundle, and the zip of a mod's `.dll` files | A game folder with no frameworks, then a mod that needs ArchiveXL, in the game |
| BD5 | The extension wrapper, if the owner wants it | The same tests from the extension |

## Open questions for the owner

1. Page first, or extension first (part 6)? Open: a page can do it (part 6); waits on the owner's word.
2. The name. **Decided (the owner, 2026-12-08): Browser Deck.**
3. Should a mod that needs EDGEdeck be addable to the deck at all (shown, but never deployed), or kept out with a note on its page? **Decided (the owner, 2026-12-08): addable.** It shows in the deck with the status "needs EDGEdeck" and is never deployed.
4. Is the deck saved with the account from the start (BD3), or only in the browser at first? **Decided (the owner, 2026-12-08): in the browser at first**, if saving it with the account is a big lift. It is a small one on the server: a table in `site.db` and two calls (read and save) on the sign-in the site already has. But nothing in BD1 and BD2 needs it, so the deck lives in the browser through BD2 and moves to the account in BD3, as the slices already say.
