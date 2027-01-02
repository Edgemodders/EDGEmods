# Hand tests

The tests a person runs by hand, on this PC, in VS Code or in the game: what the automated tests cannot see. Each test is numbered, and so is each step, so a report like "test 2, step 5" points at one place. The dashboard's phase pages (EDGEweb, `docs/assets/dashboard/phases/EDGEmods.js`) show the same tests, step for step.

The automated tests (`npm test` in each package) run against stand-ins for Auth0, GitHub, the site and EDGEdeck. The tests here use the real ones.

| Test | Phase | Status |
|---|---|---|
| [1. Downloads on this PC](#1-downloads-on-this-pc) | R3d | Passed by EDGEweb's run (2026-12-29, 73e0c7c, a throwaway account) |
| [2. Admin on this PC](#2-admin-on-this-pc) | R3e | Passed by EDGEweb's run (2026-12-30, 7a0eaa9, a throwaway admin) |
| [3. Install through EDGEdeck](#3-install-through-edgedeck) | R4c | Not run |
| [4. An assistant installs the test mod](#4-an-assistant-installs-the-test-mod) | R4d, RV5 | Partly run: steps 2, 3, 5 and 6 passed by EDGEweb's run (2026-12-28, below); steps 1 and 4 open |
| [5. REDnode mods on the website](#5-rednode-mods-on-the-website) | RN1, RN2 | Passed by script (2026-12-04); not run by the owner |
| [6. In the game: EDGEmods for REDnode](#6-in-the-game-edgemods-for-rednode) | RN3, RN4 | Partly run: step 1 passed by EDGEweb's run in the game (2026-12-30, app 0.1.2); steps 2 to 4, the owner's sign-in, open |
| [7. Add a mod on the website](#7-add-a-mod-on-the-website) | PW1 to PW5 | Not run |
| [8. Browser Deck](#8-browser-deck) | BD1 to BD3 | Passed by EDGEweb's run (2026-12-29, 73e0c7c, a made-up game folder and a throwaway account) and the owner's look (step 10, 2026-12-09); step 6 is optional (Cyber Engine Tweaks in the game). Step 2's frameworks list passed again after its fix (1397fbb, below) |
| [9. Editor](#9-editor) | ED1 | Partly run: steps 1, 2, 5 and 7 by script in headless Chrome (2026-12-09 and 10); steps 3 (Add Folder to Workspace), 4 and 6 passed by EDGEweb's run with Chrome's real folder picker (2026-12-29, below); step 8, the owner's look, open |
| [10. Search and Filter in the Mods view](#10-search-and-filter-in-the-mods-view) | R4b, the EDGE tools' rule (2026-12-20) | Passed by EDGEweb's run (2026-12-24, VSIX of bc4c3ad) and the owner's look (2026-12-25); steps 5 and 10, with the filled magnifier, passed by EDGEweb's run again on 2026-12-28 (1e00923) |
| [11. Publish a mod from VS Code](#11-publish-a-mod-from-vs-code) | VP1 to VP3 | Not run: waits for the GitHub App (MD13), as test 7 does |
| [12. Connect an Assistant](#12-connect-an-assistant) | R4d | Partly run: steps 1, 3 and 4 (the server) passed by EDGEweb's runs (2026-12-28, below); step 2 and step 5's look open. Codex, Gemini CLI, Cursor, Windsurf and OpenCode skipped, not tried (the owner has none of them) |
| [13. An assistant publishes your repositories](#13-an-assistant-publishes-your-repositories) | Publishing through an assistant | Not run. The live site's App exists (2027-01-01); this PC's site needs its own EDGEmods Dev App first (Admin › GitHub App) |
| [14. Upkeep without a release](#14-upkeep-without-a-release) | Upkeep without a release | Not run |

Two tests run on the server when it is installed, not on this PC: free-speed downloads through nginx ([deploy](deploy.html), step 4, "Also check") and the release check asking the site's registry and blocklist ([deploy](deploy.html), step 7).

## The website on this PC

Every test starts here. It takes about 5 minutes the first time and costs nothing. Use Git Bash, in `E:\Modding\Cyberpunk 2077\EDGEmods`.

1. Bring the checkout up to date and build it: `git pull`, `npm ci`, `npm run build`.
2. Once only: add a line `EDGEMODS_CHECKS_SECRET=<any random text>` to `.env` at the checkout's top. Any text works on a PC; it lets the release check record its results on the site.
3. Build the index from the registry: `mkdir -p data`, then, once only, put the two test mods on this PC's registry: `GITHUB_TOKEN=$(gh auth token) node packages/server/bin/edgemods-registry.mjs add CyberbuildsAI/edgemods-test-mod` and the same with `CyberbuildsAI/edgemods-test-rednode` (`edgemods-registry list` shows them; on this PC they were imported on 2026-12-07). Then `GITHUB_TOKEN=$(gh auth token) node packages/indexer/bin/edgemods-index.mjs --site-db data/site.db --out data/index.db`.
4. Start the site and leave the terminal open: `EDGEMODS_DATA=data EDGEMODS_SHOW_UNCHECKED=1 node packages/server/bin/edgemods-server.mjs`. It prints `Sign-in: on, with <tenant>`.
5. In a second Git Bash window, record the release checks of the two test mods:
   ```bash
   GITHUB_TOKEN=$(gh auth token) EDGEMODS_SITE=http://localhost:8800 node packages/checks/bin/release-check.mjs --mod edgemods-test-mod --version 1.0.0 --no-scan
   GITHUB_TOKEN=$(gh auth token) EDGEMODS_SITE=http://localhost:8800 node packages/checks/bin/release-check.mjs --mod edgemods-test-rednode --version 1.0.0 --no-scan
   ```
   Each ends with `The passing result is recorded on localhost:8800.` `--no-scan` skips the malware scan, which this PC cannot run; the site takes that only on a PC. The records stay in `data/site.db`, so later sessions skip this step.
6. Open http://localhost:8800 (`localhost`, not `127.0.0.1`: sign-in comes back to the address Auth0 knows). The home page shows 2 mods.

To stop the site, press Ctrl+C in its window.

**A throwaway account for a script** (the owner's yes, 2026-12-29). A scripted run of a step that needs someone signed in, but not the owner or an admin, uses a made-up person on this PC's site instead of a real account. No sign-in service is involved:

```bash
node packages/server/bin/edgemods-test-account.mjs add            # prints the id, a username Tester<4 hex>, and the cookie
node packages/server/bin/edgemods-test-account.mjs remove "<id>"  # afterwards: the person, their sessions, likes, reviews and deck go
node packages/server/bin/edgemods-test-account.mjs list           # any left behind
```

Put the cookie (`edgemods_session=...`) in the browser for `http://localhost:8800`, or send it as a `Cookie` header. The person is not an admin (Admin answers 403). **For test 2, a throwaway admin:** `add --admin` makes one whose email counts as verified and prints `start the site with EDGEMODS_ADMINS=<its email>`; started that way (only that address, for the run; the owner's own admin is not listed then), the site counts 1 admin and the account opens Admin (tried 2026-12-30). It is an admin nowhere else. Their downloads stay counted with no person, as for any deleted account. The script refuses the server's data folder. `--name <username>` picks the username.

**Scripted run, 2026-12-04** (EDGEweb's session, the nightly run, at 9a95e33; not the owner's run). A scratch clone, no `.env` (so the site printed `Sign-in: off.`), `EDGEMODS_CHECKS_SECRET` set for the server and the checks, port 8801. The index had 2 mods and 2 releases; both release checks ended "The passing result is recorded on localhost:8801."; the home page read "2 mods 1 modder". Pages were read with headless Edge on a scratch profile. The same run did test 1's step 1 and test 5, and opened the review site's pages signed out: `/reviews`, `/reviews/edgemods-test-mod` ("Not rated yet, 0 of 3 reviews needed for a score", "No reviews yet.") and `/reviews/recent` ("No reviews here yet."), each with status 200 and no console message.

## 1. Downloads on this PC

**Phase:** R3d. **Shows:** a download needs a sign-in, counts once per person, file and day, and lands in Downloaded mods. **Time:** about 5 minutes.

**Needs:** the website on this PC, and any account (GitHub, Google or email).

On a PC, a download sends the browser straight to the file on GitHub; the speed limit for free accounts works only through nginx on the server.

1. Signed out, open http://localhost:8800/mods/edgemods-test-mod. **Expect:** the button reads **Sign in to download**, the Files tab has no Download link, and Downloads shows a number (note it).
2. **Sign in to download**, sign in, then **Manual download** on the same page. **Expect:** the browser saves `edgemods-test-mod-1.0.0.zip`. Reload the page: Downloads is one more than in step 1.
3. On the **Files** tab, **Download** the same file again. **Expect:** the file again; reload, and Downloads has not changed.
4. Your name at the top right › **Downloaded mods** (http://localhost:8800/me?tab=downloads); the tab reads **Downloaded mods (1)**. **Expect:** a row for EDGEmods Test Mod: Your version 1.0.0, Status **Up to date**.
5. **Browse**, sort menu **Most downloaded**. **Expect:** EDGEmods Test Mod first.

**Report:** the step that went otherwise, and what the page said.

**Result so far:** step 1 as expected by script on 2026-12-04 (above): "Sign in to download", Downloads 0, and on the Files tab "Sign in to download or install" with no Download link. Steps 2 to 5 need a real sign-in.

**Passed by EDGEweb's run, 2026-12-29** (EDGEmods main 73e0c7c, a throwaway account from `edgemods-test-account.mjs`, removed afterwards; the owner's yes that day to downloading the test mod for it; `handoffs/MD12-1-r1`): steps 1 to 5 as expected. Downloads went from 2 to 3; the second download the same day brought the file again and stayed at 3; Downloaded mods (1), 1.0.0, Up to date; Most downloaded put EDGEmods Test Mod first (opened as `?sort=downloads`). The sign-in itself was the throwaway account's, not a real one; signing in with GitHub, Google and email passed by hand on 2026-11-21 and on the live site on 2026-12-19.

## 2. Admin on this PC

**Phase:** R3e. **Shows:** an admin can look over releases, hide and show a mod, close a report, block and unblock a repository, and sees each action in the log. **Time:** about 10 minutes.

**Needs:** the website on this PC; test 1 done (so there is a download); signed in as an admin. An admin is a verified email in `EDGEMODS_ADMINS` in `.env`, which is filled. Sign in with Google or an email account: Auth0 marks a GitHub sign-in's email as not verified, so a GitHub sign-in is not an admin. A private browser window, signed out, shows what visitors see.

Everything this test changes is put back by its own steps. It changes only `data/site.db` on this PC, nothing on GitHub.

1. Your name at the top right › **Admin** (http://localhost:8800/admin). **Expect:** tabs Overview, Mods, Users, Reviews, Reports (0), Blocklist (0), Log (Reviews since RV4). Overview's tiles: Mods live 2, Downloads at least 1, Free speed "not applied: this server sends downloads to GitHub". Spot review lists the test mods' releases that no admin has marked reviewed yet (on a fresh `data/site.db`, both).
2. In Spot review, **Reviewed** on EDGEmods Test Mod (skip this step if it is not listed). **Expect:** "Marked as reviewed." and its row leaves the list.
3. **Mods** tab, EDGEmods Test Mod's row: action **Hide**, reason `hand test`, **Apply**. **Expect:** "The mod is hidden from the site. Its registry entry stays." and Status Hidden. In the private window, http://localhost:8800/mods/edgemods-test-mod says "Nothing here", and the home page shows 1 mod.
4. The same row: **Show again**, **Apply**. **Expect:** "The mod shows again (if nothing else hides it)." and Status Live; in the private window the page is back.
5. On http://localhost:8800/mods/edgemods-test-mod, open **Report this mod**, pick **Does not work**, write `hand test`, **Send report**. **Expect:** "Thanks: your report went to the EDGEmods admins." On the Admin page the tab reads **Reports (1)**.
6. **Reports (1)**: write `hand test, nothing wrong` and **Close**. **Expect:** "The report is closed." and the report moves under Closed.
7. **Blocklist**: pick **Repository**, write the test mod's repository as `owner/name` (the mod page's **GitHub** link shows it), reason `hand test`, **Block**. This asks GitHub for the repository's number, so it needs the internet. **Expect:** "The repository is blocked: its mods are hidden." and **Blocklist (1)**; in the private window the mod page says "Nothing here".
8. **Unblock** on that row. **Expect:** "Taken off the blocklist." and the mod page is back.
9. **Users**: find your own row. **Expect:** it says "You", with no Block button.
10. **Log**. **Expect:** steps 2 to 8 (not the report itself, which a player sends), newest first, each with who did it.

**Report:** the step that went otherwise, and what the page said.

**Passed by EDGEweb's run, 2026-12-30** (EDGEmods main 7a0eaa9, a throwaway admin from `edgemods-test-account.mjs add --admin`, the site started with `EDGEMODS_ADMINS` set to its email only, the account removed afterwards; `handoffs/MD12-2-r1`): all 10 steps as expected. Step 1: Reports (0) and Blocklist (0), Mods live 2, Downloads 4, Free speed "not applied: this server sends downloads to GitHub", Spot review listing both test mods. Steps 3 and 7: signed out, the mod page answered 404 "Nothing here", and the home page said 1 mod while hidden. Step 9: the own row said "You" with no button. Step 10: the six actions, newest first, each with who. The step list showed a Reviews tab too (RV4), which step 1 did not name; it does now. Left in this PC's `data/site.db`: EDGEmods Test Mod 1.0.0 marked reviewed, and the log and the closed report naming the throwaway admin.

## 3. Install through EDGEdeck

**Phase:** R4c. **Shows:** the website's Mod manager button goes all the way into EDGEdeck, and the mod runs in the game. **Time:** about 15 minutes, with the game.

**Needs:** the website on this PC; EDGEdeck 0.34 or newer and this extension's build installed in the same VS Code ([dev setup](dev-setup.html#try-the-extension-on-this-pc)), with `"edgemods.site": "http://localhost:8800"` in VS Code's user settings; signed in to EDGEmods in VS Code and on the website; Cyber Engine Tweaks in the game, for step 2. Claude Code with the EDGEmods MCP server for step 4 (test 4, step 1, adds it).

Step 2 deploys into the game folder through EDGEdeck; EDGEdeck's undo takes it out again.

1. On the website, the test mod's **Mod manager** button. **Expect:** VS Code opens the mod's tab and asks "Install EDGEmods Test Mod 1.0.0?", naming Cyber Engine Tweaks as something to get by hand. Say **Install**: EDGEdeck lists the mod, on, and the tab's toolbar says "In EDGEdeck: 1.0.0, not deployed yet". Windows may only flash VS Code's taskbar button instead of bringing it forward.
2. **Deploy now**, then start the game. **Expect:** the line `EDGEmods test mod loaded` in the Cyber Engine Tweaks console.
3. Install again from the mod's tab. **Expect:** "is in EDGEdeck already, turned on".
4. In Claude Code with the EDGEmods MCP server, ask for the test mod to be installed. **Expect:** `mods_install` says it was sent, and VS Code asks the same question as in step 1.

**After:** in EDGEdeck, turn the test mod off and deploy, or undo the deploy, if you do not want its console line.

**Report:** the step that went otherwise, the message, and the **EDGEmods** output channel's last lines.

**Run:** step 1 by the owner on 2027-01-01 (the test mod added to EDGEdeck through an EDGEmods download at 15:05; the game was running, so no deploy then). Step 2: EDGEweb's deploy put the mod in the game at 18:14 (`init.lua` in `bin\x64\plugins\cyber_engine_tweaks\mods\edgemods-test-mod`), but Cyber Engine Tweaks itself is not in the game (the library has five versions of it, all off), so the line cannot appear: step 2 waits on Cyber Engine Tweaks being turned on in EDGEdeck and deployed. Found: EDGEdeck was handed the mod with `"requires": []`, as `installMods` takes only EDGEmods mods as requirements; a link requirement (Cyber Engine Tweaks, from Nexus) reaches EDGEdeck nowhere, so its deploy does not warn. EDGEmods says it in the install question and after the install; filed with the owner's yes as [EDGEdeck#25](https://github.com/Edgemodders/EDGEdeck/issues/25) (an optional `needs` per install item, matched by Nexus id, warned about at deploy); EDGEmods passes `plan.links` once EDGEdeck names the version. Steps 3 and 4 are the owner's.

## 4. An assistant installs the test mod

**Phases:** R4d, and RV5 (steps 5 and 6). **Shows:** an assistant finds a mod, explains what it needs, reads its reviews and hands the install to VS Code, through the EDGEmods MCP server. **Time:** about 10 minutes. **Cost:** a few Claude Code messages.

**Needs:** as test 3 (VS Code, the extension's build, EDGEdeck 0.34 or newer, the website on this PC), and Claude Code.

1. In VS Code, **EDGEmods: Connect an Assistant (MCP)...** › **Connect Claude Code** (or **Copy the Claude Code command** and run it in a terminal). **Expect:** "EDGEmods is connected to Claude Code", and `claude mcp list` lists `edgemods` as connected.
2. In a new Claude Code session, ask "Find me a test mod on EDGEmods". **Expect:** it uses `mods_search` and names EDGEmods Test Mod and EDGEmods Test HUD. Claude Code asks before each tool's first use; allow it.
3. Ask "What does EDGEmods Test Mod need, and what will installing it do?". **Expect:** it uses `mods_info` or `mods_plan`: one mod to install, and Cyber Engine Tweaks to get by hand from Nexus. It does not name the mod's repository.
4. Ask it to install the mod. **Expect:** `mods_install` says the request was sent to VS Code and the answer shows there. VS Code asks "Install EDGEmods Test Mod 1.0.0?", or, after test 3, says it is in EDGEdeck already. Nothing installs before you answer in VS Code.
5. (RV5) Ask "What do players think of EDGEmods Test Mod?". **Expect:** it uses `mods_reviews`: the mod is not rated yet (0 of 3 reviews), and no reviews yet. It does not offer to write a review.
6. (RV5) In VS Code's EDGEmods side panel, pick the **Highest rated** list. **Look:** does the list show the two test mods, with no score box on their pictures (they have no reviews)?

**Report:** what the assistant said at each step, and whether VS Code asked.

**Passed by EDGEweb's run, 2026-12-28: steps 2, 3, 5 and 6** (EDGEweb's nightly session, EDGEmods main 1e00923, the 0.1.1 VSIX packaged from a clone, a scratch site of the same commit on localhost). Steps 2, 3 and 5 by a scripted MCP client, not a Claude Code session: the tools' answers as expected. Step 6: both test mods in Highest rated with no score box (EDGEweb looked at the picture). Not run: step 1 and step 4 (the link). For a script, step 1 waits on EDGEmods' MCP server being on npm, so the EDGE plugin can bring it (EDGEchat, 2026-12-28): a release, with the owner's go. The owner can run steps 1 and 4 by hand now.

## 5. REDnode mods on the website

**Phases:** RN1 (the type) and RN2 (packages found by the release check, mods that install from the game). **Time:** about 5 minutes.

**Needs:** the website on this PC, with step 5's release check records (the package list and `ingame=1` come from them). No sign-in.

1. Open http://localhost:8800. **Expect:** under Types, a **REDnode** tile with 1.
2. Press the **REDnode** tile. **Expect:** the tab's title "REDnode mods · EDGEmods"; only EDGEmods Test HUD; under Type in the filters, REDnode is ticked.
3. Open EDGEmods Test HUD. **Expect:** the "What's in the download" panel lists, under REDnode, "EDGEmods Test HUD · a HUD widget", and says "Installs from the game too, with the EDGEmods app in REDnode."
4. Open http://localhost:8800/api/v1/mods?ingame=1. **Expect:** JSON with `"total":1`, the test HUD, `"inGame":true`.
5. Open EDGEmods Test Mod's page. **Expect:** no REDnode list, and no "Installs from the game" line.

**Report:** the step that went otherwise.

**Result so far:** all five steps as expected by script on 2026-12-04 (above). Step 2 opened `/mods?type=rednode` by its address rather than by pressing the tile; the tile's link is that address.

## 6. In the game: EDGEmods for REDnode

**Phases:** RN3 (signing in from the game, step 2) and RN4 (the in-game browser). **Shows:** a REDnode mod from EDGEmods runs in the game seconds after Install, without a restart. **Time:** about 15 minutes, with the game.

**Needs:**
- REDnode 0.66 or newer in the game;
- the website on this PC, with step 5's release check records: the app lists only mods with `ingame=1` and refuses files with no checked SHA-256;
- Auth0 step 10, done on 2026-11-28 (`EDGEMODS_AUTH0_REDNODE_CLIENT_ID` is in `.env`);
- a phone or this PC's browser for the sign-in code.

This has never been tried in the game. **The app is in the game since 2026-12-30** (deployed through EDGEdeck by EDGEweb's session with the owner's yes, library id `edgemods-in-game-app-0-1-0-test`): the zip `E:\Modding\EDGEmods-build\edgemods-rednode-app-0.1.0.zip`, packed from `rednode/apps/edgemods` at 769e401 with the game's layout (`red4ext/plugins/REDnode/apps/edgemods/`).

1. In REDnode's Mod Manager, switch on **EDGEmods** and allow **admin** (the owner's press). **Expect:** the window lists the REDnode test mod (EDGEmods Test HUD), from https://edgemods.ai, the app's default site. EDGEweb's session can check the list once the owner has pressed.
2. **Account**: set the site to `http://localhost:8800`, **Sign in**, enter the code on the PC. **Expect:** the window says who is signed in.
3. Open the test mod and **Install**. **Expect:** the question names its packages. Seconds later the HUD line with the time shows at the upper right, and `Documents\REDnode\EDGEmods\edgemods-test-hud` exists.
4. **Installed** › **Remove**. **Expect:** the HUD line goes and its folder is gone.

**After:** turn the app off or remove it in EDGEdeck (`edgemods-in-game-app-0-1-0-test`) if you do not want to keep it.

**Step 1 failed in EDGEweb's run, 2026-12-30** (about 13:25, app 0.1.0 from 769e401, REDnode 0.106.3, in the owner's game; the owner switched the app on and allowed admin). The window opened but stayed unusable: it said "The EDGEmods mod did not start. Open the Mod log from the launcher to see why.", also after the package was restarted, while REDnode's `apps` said the mod ran and its log said "EDGEmods ready, site https://edgemods.ai", with no crash. The tabs read TAB 1, TAB 2, TAB 3. Steps 2 to 4 were not run; nothing was installed or signed in.

**Mended in app 0.1.1, 2026-12-30** (not yet in the game): the tabs carry their names in `label`, as REDnode's `rn-tab` takes them, and a tab is chosen with `select()`. For the window, the cause is not found from the code: the channel's routing in REDnode 0.106.3 matches what the app does, both ways. The page's start had two flaws that would end in that one message whatever went wrong: it counted each `hello` for one second only, so a slower answer was always thrown away, and an answer that was an error was shown for a moment and then overwritten by "did not start". 0.1.1 takes the first answer to any `hello` however late, says the mod's own error when it answers with one, and says plainly when it never answers in 30 seconds. The mod writes "the window said hello" in its log for each one, and a sign-in that cannot be read is logged and treated as signed out instead of stopping the window. So the next run either works or says which side is silent. To run again from step 1 with 0.1.1.

**Step 1 failed again on 0.1.1, with the cause shown, 2026-12-30** (in the game since 17:31, REDnode 0.106.3, EDGEweb's run). The tabs read Browse, Installed and Account (mended). The Mod log: "EDGEmods ready, site https://edgemods.ai", then "EDGEmods: the window said hello", then "EDGEmods: could not read the sign-in: A secret name is 1 to 64 letters, digits, _ . or -"; the window showed that same line in red, with no list. The sign-in was kept under the secret `session:<site address>`, and REDnode's secrets take only letters, digits, `_`, `.` and `-`, so every read of the sign-in threw; browsing reads it too. 0.1.0's "did not start" was this error, overwritten. **Mended in app 0.1.2:** the name is `session-<host>[-<port>]` (`session-edgemods.ai`, `session-localhost-8800`), at most 64 characters, and a sign-in that cannot be read leaves browsing working, signed out, with the reason in the Mod log. The tests' stand-in store now refuses names as REDnode does. To run again from step 1 with 0.1.2.

**Step 1 passed by EDGEweb's run, 2026-12-30 19:51** (app 0.1.2 from 8805a66, REDnode 0.107.0, in the owner's game; admin still allowed from before): the window listed EDGEmods Test HUD (CyberbuildsAI, v1.0.0, its card and picture) from https://edgemods.ai, under the tabs Browse, Installed, Account; the Mod log said "EDGEmods ready, site https://edgemods.ai" and "the window said hello", with no error. One wording seen: "1 REDnode mod that install from the game" now says "installs" for one mod (in the source, for the next build; not worth a deploy alone). **Left for the owner: steps 2 to 4**, a real sign-in from the game with a code entered on the PC, then installing and removing the REDnode test mod; the EDGEmods session starts this PC's site first.

**Report:** the step that went otherwise, and REDnode's log lines for `edgemods`.

## 7. Add a mod on the website

**Phases:** PW1 to PW5 ([the design](design.html#publishing-on-the-website-decided-the-owner-2026-12-07)). **Shows:** an existing GitHub repository becomes a mod on EDGEmods from the website, with its own page written in the editor, and shows at once while its files are checked. **Time:** about 15 minutes.

**Needs:**
- the EDGEmods GitHub App made and its lines in `.env` ([GitHub App](github-app-setup.html), steps 1 to 3); the site prints `Add a mod: on`;
- a public test repository of yours on GitHub, not on EDGEmods yet (Publish writes a commit and a release to it), and a small `.zip` laid out like the game folder;
- a picture for the card, any size: the page crops it to 2:1.

Use the site at the address in the App's callback URLs (`http://localhost:8800` on this PC, `http://192.168.1.232:8800` from another computer, with that address in `EDGEMODS_PUBLIC_URL`).

1. Sign in (any way), then **Add a mod** in the menu. **Expect:** five steps and **Connect GitHub**.
2. **Connect GitHub**, and approve the App on GitHub. **Expect:** back on Add a mod, "Connected to GitHub as <you>".
3. **Give EDGEmods access to a repository**, install the App on the test repository only, then refresh Add a mod. **Expect:** the repository is listed as Ready.
4. **Add this mod.** **Expect:** a draft with the name, id, summary and tags filled in from the repository, and a checklist that asks for a card, files and the page.
5. Section 1: check the fields, **Save**. Section 2: pick the picture, **Upload**. **Expect:** the card shows, cropped to 2:1.
6. Section 3: pick the zip, **Upload**. **Expect:** it is listed as Required, Main file. On GitHub, the repository has a draft release with it.
7. Section 5: write a few lines in the editor, with a heading, bold text and a picture (the picture button). **Save the page.** **Expect:** the checklist says Ready.
8. **Publish.** **Expect:** the mod's page, marked **New: checking files**, with your page text (not the README) and no download buttons. On GitHub: a commit "Publish … on EDGEmods" with `edgemods.json`, `edgemods/page.md` and the pictures under `images/`, and the release `v<version>`.
9. Wait a minute or two, then reload the mod's page. **Expect:** the mark is gone and **Mod manager** and **Manual download** are there (the release check ran on this PC).
10. **Add a mod** again. **Expect:** the repository says On EDGEmods.
11. On the mod's page, **Edit the page**. Change a line and add another picture, **Save the page**. **Expect:** back on the mod's page, "The page is saved", with the new text and picture. On GitHub: a commit "Update the mod page on EDGEmods".

**After:** to take the test mod off this PC's registry: `node packages/server/bin/edgemods-registry.mjs remove <id>`, then rebuild the index. The commit and the release stay in your repository; delete them on GitHub if you like.

**Report:** the step that went otherwise, the website's terminal lines, and a screenshot.

## 8. Browser Deck

**Phases:** BD1, BD2 ([Browser Deck](browser-deck.html#built-2026-12-08-bd1-and-bd2)), BD3's flag in step 3 and BD3's deck saved with the account in steps 11 and 12 ([BD3](browser-deck.html#bd3-the-deck-saved-with-the-account)). **Shows:** a mod goes from EDGEmods into the game folder from the browser, with nothing installed, and comes out again; the deck follows the account to another browser. **Time:** about 15 minutes, 20 with the game.

**Needs:** the website on this PC, opened as `http://localhost:8800` in Chrome or Edge (the folder picker works only on a secure address, and `localhost` counts); any account; for steps 11 and 12, a second browser or Chrome profile (a Guest window will do). The game folder may be your real one: Browser Deck only removes files it wrote itself. If EDGEdeck manages that folder, the page says so; that is expected.

1. Sign in, then **Browser Deck** in the menu. **Expect:** the page, an empty deck, and **Pick your game folder**.
2. **Pick your game folder**, choose the Cyberpunk 2077 folder (the one with `bin`, `archive` and `r6`), and let EDGEmods edit it. **Expect:** "Game folder <name>", **Cyberpunk 2077 found**, a note if EDGEdeck manages it too, and Frameworks in this game with a tick or a cross for each of the six.
3. Open http://localhost:8800/mods/edgemods-test-mod. **Expect:** under **Add to Browser Deck**, "Browser Deck can install this." (BD3's flag, from the release check; added 2026-12-10). Press **Add to Browser Deck**. **Expect:** back on Browser Deck, a row for EDGEmods Test Mod, **Off**, "Also needs Cyber Engine Tweaks (not on EDGEmods)".
4. Type `hud` in **Add a mod**. **Expect:** EDGEmods Test HUD in the list, with **Add**. You need not add it.
5. Tick EDGEmods Test Mod, then **Deploy**. **Expect:** "1 mod in, 0 out, 1 KB to download." Press **Deploy**. **Expect:** "Deployed: 2 files written, 0 removed.", the row says **In the game**, Downloads kept says 1 KB; in the game folder, `bin\x64\plugins\cyber_engine_tweaks\mods\edgemods-test-mod\init.lua` and `edgemods.deployment.json` at the top.
6. Optional, with Cyber Engine Tweaks: start the game and open the CET console. **Expect:** the test mod's line.
7. Reload the page. **Expect:** either the folder connected at once, or **Reconnect <name>**, which asks Chrome again; after it, the row still says **In the game**. Note which you got.
8. Untick the mod, then **Deploy**. **Expect:** "0 mods in, 1 out, nothing to download"; after it, the row says **Off** and the test mod's folder is gone from the game.
9. Tick it, **Deploy** again. **Expect:** "nothing to download" (kept in the browser). Then **Undo deploy**. **Expect:** "Undone: 2 files taken out."; the test mod's files and `edgemods.deployment.json` are gone; every other file is as it was.
10. Look at the page as a whole, then make the window narrow. **Look:** does Browser Deck read as part of EDGEmods, wide and narrow?
11. With EDGEmods Test Mod still ticked from step 9 (tick it if not; it need not be deployed), look at **Your deck** under the list. **Expect:** "Saved with your account, last on <today, now>".
12. In a second browser or Chrome profile, open http://localhost:8800/deck and sign in with the same account. **Expect:** EDGEmods Test Mod in the deck, ticked, and **Your deck** says saved with your account; its status is that game folder's own (no folder picked there: **Not deployed yet**). Untick it there, then go back to the first browser's tab. **Expect:** unticked there too once the tab is in view (reload if not, and say so).

**Report:** the step that went otherwise with a screenshot, step 7's answer, step 10's answer, step 12's answer (did the first tab change by itself?), and anything you would change.

**Scripted run, 2026-12-08** (the EDGEmods session, headless Chrome through the DevTools protocol, a throwaway account removed afterwards; not the owner's run). The folder picker cannot be pressed by a script, so a stand-in game folder in the browser's private file system was given to the page. Steps 3 and 5 and step 9's Undo deploy as expected with the real test mod from GitHub: the dialog read "1 mod in, 0 out, 1 KB to download.", then "Deployed: 2 files written, 0 removed.", the stand-in folder's other files untouched, and "Undone: 2 files taken out." leaving it as it was. A search for `test` listed both test mods (step 4's list). A second run the same evening added steps 8 and 9 in full: "0 mods in, 1 out, nothing to download.", then "Deployed: 0 files written, 2 removed." and **Off**, the test mod's folder gone; ticked again, "1 mod in, 0 out, nothing to download." and **In the game**; Undo deploy left the stand-in folder as it was. Steps 1, 2, 6, 7 and 10 need a person.

**Scripted run of BD3's deck with the account, 2026-12-11** (the EDGEmods session, headless Chrome, three separate profiles, a throwaway account removed afterwards; not the owner's run). Steps 11 and 12 as expected, with the first tab told of the change when it next saved rather than by coming into view (a headless tab is never hidden): profile A added and ticked the test mod; profile B, never used, opened Browser Deck and showed it ticked, **Not deployed yet**, with Your deck "Saved with your account"; a third profile's deck built signed out joined at the bottom on signing in; A, not reloaded, then unticked the mod and was told "Your deck was changed in another browser" and shown the saved deck.

**EDGEweb's run with Chrome's real folder picker and a throwaway account, 2026-12-29** (EDGEmods main 4cf58e4, a made-up Chrome profile, a made-up game folder, the account from `edgemods-test-account.mjs`, removed afterwards; `handoffs/MD14-8-r1`). **Passed:** step 1 (the username in the menu, an empty deck); step 2 ("Game folder Made Up Game", **Cyberpunk 2077 found**, six crosses; with a `red4ext` folder and an `edgedeck.deployment.json` added, a tick for RED4ext and the note that EDGEdeck manages mods there too); step 3 ("Browser Deck can install this.", then the row **Off** with the Cyber Engine Tweaks line); step 11 ("Saved with your account, last on Dec 29, 2026, 10:20 AM"). Step 7, half: the folder connected at once after a reload, with no Reconnect; whether the row still says In the game needs a deployed mod, so a download, which EDGEweb asks the owner about first. Step 12, unsure: the second window showed the mod ticked as expected, but the first tab unticked by itself only after it had been out of sight; with both windows in view it stayed ticked, also when its window came to the front, since the page refreshed only on `visibilitychange`. Mended the same day: it refreshes when its window gets focus too; step 12 to run again.

**Passed by EDGEweb's run, 2026-12-29, later** (EDGEmods main 73e0c7c, a made-up game folder, a throwaway account, removed afterwards; the owner's yes that day to downloading the test mod; `handoffs/MD14-8-r1`). Step 5: "1 mod in, 0 out, 1 KB to download.", "Deployed: 2 files written, 0 removed.", **In the game**; the files were `init.lua` and the mod's `README.txt`, with `edgemods.deployment.json` at the top. Step 7: the folder connected at once after a reload and the row still said In the game; after closing and starting Chrome, **Reconnect Made Up Game**, then Chrome's own question. Steps 8 and 9 as expected (Undo leaves the two empty folders `bin\x64\plugins\cyber_engine_tweaks` and its `mods`). Step 12, mended: with both windows in view, the first unticked by itself as soon as it came to the front. So every step but step 6 has passed (step 10 by the owner's look); step 6 is optional and needs Cyber Engine Tweaks in the game. **One flaw it found, mended at once:** after the deploy, and still after Undo, the frameworks list ticked Cyber Engine Tweaks, which was not there: the deck looked for the folder `bin/x64/plugins/cyber_engine_tweaks`, which the mod's own files (then the empty leftovers) make. It now looks for each framework's own file, EDGEdeck's signatures (docs/browser-deck.md); step 2's ticks to be run again by EDGEweb on a made-up folder, with empty signature files to see whether Chrome shows `.dll` files.

**EDGEweb's check of the frameworks list, 2026-12-29** (d113411, signed out, a made-up folder): with only the leftover `cyber_engine_tweaks/mods` folder, six crosses (the false tick is gone). With empty files at EDGEdeck's six signatures, ticks for Cyber Engine Tweaks (`.asi`) and redscript (`.exe`) only: **Chrome hides `.dll` files from a page entirely** (a page of EDGEweb's own saw no `.dll` in the listing, and `getFileHandle` answered "Name is not allowed"). Mended the same day: each framework is found by a visible file from its own release packaging, with "can't tell" where only its folder is there (docs/browser-deck.md); step 2 to be checked again by EDGEweb in both states.

**Step 2's frameworks list passed by EDGEweb's run, 2026-12-29** (1397fbb, signed out, a made-up folder, Chrome's real permission question; `handoffs/MD14-8-r1`): only the leftover `cyber_engine_tweaks/mods` folder, six crosses; empty files at the six paths (`red4ext/LICENSE.txt`, `ArchiveXL.archive`, `ExtraFlats.dat`, `KnownHashes.txt`, `scc.exe`, `cyber_engine_tweaks.asi`), six ticks; an empty `red4ext/plugins/ArchiveXL` folder, "? RED4ext: can't tell" and "? ArchiveXL: can't tell" with crosses for the other four. The note under the list read right in all three. EDGEweb also read (without giving the site) that the owner's game folder has `ArchiveXL.archive`, `ExtraFlats.dat` and `KnownHashes.txt`, and RED4ext's `config.ini` and logs, so all four would tick there.

**The owner's look, 2026-12-09** (their answer on EDGEweb's Overnight Results page, relayed by EDGEweb's session): "I looked at browser deck and it looks good. Please continue." Step 10 passed. The answer does not say whether steps 1, 2, 6 and 7 were run with a real game folder, or what step 7 showed, so those stay open.

## 9. Editor

**Phase:** ED1 ([Editor](editor.html)). **Shows:** EDGEkit in a browser tab edits a mod's files on your PC, with nothing installed. **Time:** about 10 minutes.

**Needs:** the website on this PC with the Editor set up ([Editor](editor.html), "Run it on this PC": the web build is already made on the dev PC, in `E:\Modding\EDGEmods-build\vscode-web`), opened as `http://localhost:8800` in Chrome or Edge. On another computer, forward its `localhost:8800` to the PC first ([Editor](editor.html#from-another-computer): one `socat` line on Linux); by the PC's IP address the editor will not work. No account. A mod folder to edit: a copy of one is safest, since the editor saves straight into it.

1. Open http://localhost:8800, then **Editor** in the menu. **Expect:** the Editor page: what works in the browser, what needs EDGEkit on your PC, and **Open the editor**.
2. **Open the editor**. **Expect:** a new tab with the editor in the REDnode HUD theme, the yellow banner ("EDGEkit in the browser, a prototype ..."), and the Welcome page titled EDGEkit in the browser.
3. **Add Folder to Workspace...** (the File menu, or **add a folder** in the Explorer), choose the mod folder, and let the site see and then edit its files when Chrome asks. **Expect:** its files in the Explorer, and the address ending in `?workspace=vscode-userdata%3A...`. (Open Folder does not work in the browser: Code - OSS's web build with nothing remote has no Open Folder dialog, EDGEweb's run of 2026-12-29; the Editor page says so.)
4. Open a file (an `init.lua`, a `.reds`, a `.yaml` or `edgemods.json`), change a line and press Ctrl+S. **Expect:** colours for the language, and the change in the file when you open it with another program.
5. Search the folder (Ctrl+Shift+F) for a word you know is there. **Expect:** every file with it.
6. Reload the tab. **Expect:** the same folder, once Chrome asks again or straight away. Note which.
7. Open the Extensions view and search `rednode`. **Expect:** results from Open VSX: the HUD theme, the EDGEkit pack, REDcode. Extensions that run Node, such as REDcode, cannot install in the browser; the view should say so.
8. **Look:** would you use this to make a quick change to a mod, and what would you add or take out?

**Report:** the step that went otherwise with a screenshot, step 6's answer, step 8's answer.

**Scripted run, 2026-12-09** (the EDGEmods session, headless Chrome through the DevTools protocol; not the owner's run). The folder picker cannot be pressed by a script, so a stand-in mod folder in the browser's private file system was handed to the editor. Steps 1 and 2 as expected (the screenshots in the session); step 3 by the stand-in (`?folder=` opened it: `init.lua`, `edgemods.json`, `data/`); step 4 with Quick Open and Ctrl+S: the line was in `init.lua` when read back; step 7's search answered from the page. Steps 5, 6 and 8 were not run.

**Scripted run of step 5, 2026-12-10** (EDGEweb's nightly session, headless Edge through playwright-core, a fresh profile, at 3767a69; not the owner's run). A stand-in folder of five files, the word `quillfish` in three of them (once in capitals): Ctrl+Shift+F found "4 results in 3 files", the two files without the word not listed; with Match Case on, "3 results in 2 files". No page errors. Steps 6 and 8 need a person.

**EDGEweb's run with Chrome's real folder picker, 2026-12-29** (EDGEmods main 4cf58e4, a made-up Chrome profile, a copy of `examples/example-mod`, no account; `handoffs/MD15-9-r1` on the Current Tests page). Step 3 as then written **failed**: Open Folder did nothing, from the Explorer and the Welcome page, the console saying "Can't open folders, try adding a folder to the workspace instead.", and Ctrl+K Ctrl+O was not a command. The Explorer's "add a folder" worked, so step 3 now uses Add Folder to Workspace (the Editor page says so too); to run again. Step 4 with the real picker: **passed** (Chrome asked "Save changes to example-mod?" once; the file on disk changed). Step 6: **passed** (the folder came back at once after a reload, Chrome did not ask, and a save after it asked nothing). Step 8 is the owner's look.

## 10. Search and Filter in the Mods view

**Phase:** R4b's side panel, brought to the EDGE tools' rule for side bar views (the owner, 2026-12-20; EDGEweb's `CLAUDE.md`, Conventions).

**Shows:**
- **Search** (the magnifier) asks EDGEmods and decides what the Mods view lists.
- **Filter** (the funnel) narrows what it lists, in place.
- Both show at once in the panel's two boxes, each lit with its own Clear. For a view alone in its side bar, as Mods is, the owner ruled that enough on 2026-12-25 (MD17): no line above the rows is needed.
- An empty list says which of the two emptied it.
- Clearing one keeps the other.

**Time:** about 10 minutes. **For a script:** no sign-in, no game.

**Needs:**
- VS Code 1.101 or newer.
- A scratch profile (`--user-data-dir` and `--extensions-dir`) with the extension's build from main installed:
  ```bash
  cd extensions/edgemods && npm ci && npm run package
  code --user-data-dir <scratch> --extensions-dir <scratch>/ext --install-extension dist/edgemods-0.1.1.vsix
  ```
- For pictures, also the REDnode HUD theme in the same folder, and `"workbench.colorTheme": "REDnode HUD"` in the scratch profile (CLAUDE.md, "Editor pictures").
- The site: the extension's default, https://edgemods.ai. It is open to the owner's address only for now, so run the test from this PC. It lists the two test mods: EDGEmods Test Mod and EDGEmods Test HUD.

1. Open the EDGEmods icon in the activity bar.
   **Expect:**
   - the Mods view lists both test mods, and the count reads "2 mods";
   - the title bar has **Search...** (magnifier), **Filter...** (funnel), **Refresh** and **Account**, and no Clear button. One Clear button at most shows, directly right of the funnel, with the `clear-all` icon (the owner's one Clear button and its place, 2026-12-23, the same in every tool): **Clear the Filter** while a Filter is on, otherwise **Clear the Search** while a Search is on;
   - neither of the panel's boxes is lit. (VS Code draws no line above the rows for a view alone in its side bar; the boxes carry both states, the owner's rule of 2026-12-25.)
2. **Filter...** (funnel), type `hud`, Enter.
   **Expect:**
   - the list narrows as you type to EDGEmods Test HUD;
   - the count reads "Filter: 1 of the 2 shown";
   - the funnel turns filled, **Clear the Filter** appears in the title bar, and the panel's Filter box is lit with its ×.
3. **Filter...** again, change it to `clock`, Enter: a word that is not in either name.
   **Expect:** no mods, and the list says "The Filter "clock" hides every mod shown. Clear the Filter to see them.", with **Clear the Filter**.
4. **Clear the Filter** in the title bar.
   **Expect:** both mods back; the Filter box no longer lit, and the Clear button gone.
5. **Search...** (magnifier), type `test`, Enter.
   **Expect:**
   - EDGEmods' hits in the view (both test mods), with **Best match** chosen;
   - the title bar's magnifier turns filled, in the theme's colour and the size of the plain one, still titled **Search...** (the owner's rule of 2026-12-28, as the funnel turns filled for a Filter); pressing it opens the Search box again;
   - **Clear the Search** appears in the title bar;
   - the panel's Search box is lit, with its magnifier and ×.
6. **Filter...**, type `hud`, Enter.
   **Expect:** the hits narrowed to EDGEmods Test HUD; both of the panel's boxes lit, `test` and `hud`, each with its ×; the title bar's one Clear is now **Clear the Filter** (Clear the Search waits behind it).
   **Look:** is it plain which two are on, and how to clear each? (Yes or no.) The owner: "Yes", 2026-12-25.
7. **EDGEmods: Clear the Search** from the Command Palette (or the × in the panel's Search box).
   **Expect:** the Filter stays: only the Filter box is lit, with `hud`; the list is the Updated list narrowed to EDGEmods Test HUD, and the title bar still shows Clear the Filter. Then **Clear the Filter** in the title bar, then **Search...** `test` again: the title bar's Clear is Clear the Search once more.
8. **Search...**, type `zzzzqq`, Enter.
   **Expect:** no mods, and the list says "No mods match the Search "zzzzqq". Clear the Search to see the whole list.", with **Clear the Search**.
9. **Developer: Reload Window**.
   **Expect:** the Search and the Filter are both still on, as before the reload.
10. Clear both, then open the Command Palette and type `EDGEmods`.
    **Expect:**
    - **EDGEmods: Search...** and **EDGEmods: Open a mod...** are there, and no **Find a mod**;
    - **EDGEmods: Clear the Search** and **Clear the Filter** show only while each is on;
    - one **EDGEmods: Search...** and one **EDGEmods: Filter...**: the filled buttons' own commands are not listed;
    - Open a mod... opens a picker of mods.

**Report:** the step that went otherwise, with a picture in the HUD theme.

**Added 2026-12-26, after the pass:** every tool's rule now puts the full state, both at once, on a line above the rows (EDGEweb's `CLAUDE.md`, 2ecd7b8; the lit boxes stay). The Mods panel has it: a yellow line above the count, such as `Search: "test" · Filter: "hud"`, gone when neither is on. Checked by script in headless Chrome on the panel alone (nothing on, a Search, both, the Search cleared with the Filter kept, both cleared). **In EDGEkit 1.143.4 on 2026-12-28** (EDGEweb's script, the 0.1.1 VSIX of 16f827d, a scratch site, signed out): every state as expected; `Search: "test" · Filter: "hud"` fits one line at 180 px, a longer pair wraps to two with nothing cut; a type shows in the site's words (`Search: REDnode`). The same run did the site-down-then-Refresh case twice (ca64862): the mods and the style came back with one Refresh. Its three side findings, fixed the same day: with the site's style not cached at all, the chosen list was dark on dark and both boxes white (the panel now has the colours itself until site.css comes); the foot link said "Open edgemods.ai" whatever `edgemods.site` named (it names the site now); a type chip left a larger gap above the state line (`.chips`' bottom margin, taken off in the panel).  EDGEweb's recheck of f12b8eb the same day: all three as expected; its findings (the boxes past the panel's edge and plain white buttons with nothing cached, and a nearly black icon on a mod's tab) fixed in the next commit.

**Passed 2026-12-25.** Every step ran as expected by script on 2026-12-24 (below). The one open point, the header line, was closed by the owner's rule on the panel's boxes (MD17). The owner answered the look in step 6 "Yes" on EDGEweb's results page. Steps 1, 2 and 4 to 7 were reworded the same day for the boxes. **Steps 5 and 10 again, passed by EDGEweb's run on 2026-12-28** (EDGEmods main 1e00923, the 0.1.1 VSIX packaged from a clone): the magnifier filled while a Search was on (seen twice), and the palette with one Search..., one Filter..., Open a mod..., no Find a mod, each Clear only while its state was on.

**Scripted run in EDGEkit, 2026-12-24** (EDGEweb's nightly session, on the 0.1.1 VSIX of bc4c3ad; not the owner's run):
- **The setup:** EDGEkit, signed out, a scratch copy of the built site at `http://localhost:8833` through `edgemods.site`, with the two test mods; not the live site.
- **As expected in all ten steps,** except the header line, as before (the owner's call, MD17): the Filter narrows from the first letter; one Clear directly right of the funnel (the Filter's first, then the Search's); the messages as written; both still on after a reload; the command palette lists each Clear only while it is on; no "Find a mod".
- **One finding, not a step, fixed the same night:** the panel takes its main stylesheet from the site. When the site could not be reached at the first load, the panel drew unstyled, and after the site came back Refresh brought the mods but not the style; only Reload Window did. Now, when a list comes and site.css's colours are missing, the panel loads the stylesheet again in its place (`siteStyleAgain` in `media/browse.js`; checked in headless Chrome against a site that was down, then up).

**Scripted run in EDGEkit, 2026-12-21** (EDGEweb's nightly session, on the VSIX of a29f752; not the owner's run):
- **The setup:** unzipped and run as a development build in the installed EDGEkit, with the built-in EDGEmods off; no sign-in.
- **As expected:** steps 1, 3, 4 and 8 to 10, plus extras:
  - Clear the Filter keeps the hits;
  - two words typed in the other order narrow as typed;
  - Escape in each box clears it.
- **Not as expected in one point, in steps 2 and 5 to 7:** the header line (`Filter: "hud"`, `Search: "test"`) is never drawn. The view has no header row of its own: Mods is the container's only view, so its name and buttons sit in the side bar's title, and VS Code draws no description there, at 300 or 520 px.
  - Everything else in those steps is as expected: the count, the filled funnel, the Clear buttons, the lit boxes.
  - Whether the buttons and the panel's lit boxes meet "both states show at once in the view's header" is the owner's call. EDGEweb asks it for every tool with a view alone in its container (REDsave too). Until then the boxes stay as they are.
- **Two small points it saw, fixed the same night** (EDGEmods, the commit after a29f752):
  - the title bar's buttons moved one place left when a Clear button appeared, so the pointer that pressed the funnel rested on Clear the Filter. The Clears then came at the far left, so the others kept their places (VS Code right-aligns the bar). On 2026-12-23 the owner put the one Clear directly right of the funnel in every tool, and Mods follows that;
  - an empty box holding the keyboard had the same yellow border as a box that is on. It is the focus cyan now; yellow means on.
- **Not checked:**
  - a type or tag from a mod's page as part of the Search;
  - a Filter word only in a mod's id;
  - a full stop and start with both on (Reload kept both).

**Scripted run of the panel alone, 2026-12-21** (the EDGEmods session; headless Chrome; not VS Code, and not the owner's run):
- **The setup:** the panel's own markup, `site.css`, `edgemods.css` and `media/browse.js`, with a stand-in for VS Code's webview API, fed the mods as the extension feeds them.
- **What passed** (25 checks, no page errors; 15 on the first build, 10 more after two review passes that same night):
  - Filter by every word, in any order, in the name or id;
  - the summary and tags left to the Search;
  - the Filter's empty list, and Clear the Filter from it;
  - the Search's empty list, and Clear the Search from it;
  - clearing the Search keeps the Filter;
  - the Filter narrowing each new page from More;
  - Escape clearing the Filter box;
  - both boxes showing what the title bar's commands set;
  - from the review: a type alone counts as a Search, with its box lit, and its chip in the site's words;
  - the Sign in note and an error note stay when the Filter changes;
  - a Filter change from the title bar leaves a Search being typed alone;
  - an empty list the Search emptied does not blame the Filter;
  - Escape in the Search box clears the Search and keeps the Filter;
  - while a new Search loads, the Filter still narrows the rows on screen;
  - a type named like a JavaScript built-in (`constructor`) shows as it is.
- **The review** (three reviewers, each finding checked by a second agent trying to refute it) found, and the build fixed:
  - Your likes ignored a type or tag in the Search and matched its words as one phrase;
  - the Filter... box drifted from the view's Filter;
  - a mod page's link carried a stray field into the saved state;
  - the Search box had a second, native ×;
  - the header line named a type by its raw key;
  - the MCP tool's title "Find mods" became "Search mods".
- **The second pass** confirmed all twelve fixed, and found, now fixed too:
  - another box opening over the Filter... box put the old Filter back; what was typed now stays however the box closes;
  - a Clear the Search from the title bar could be undone by words the panel had just sent (each state is numbered now);
  - "find" left in a notification and in the extension's description;
  - the wording said the Filter matches a mod's name, where it matches the name or id (the rule's "path or name").
- **Two faults the first run found and fixed:**
  - **More** showed on the last page, because `site.css`'s `.btn` display beat the `hidden` attribute;
  - a filled box did not say whether it was the Search or the Filter, so each box now has its magnifier or funnel.
- **Not in that run:** the title bar, the header line and Reload. They need VS Code: steps 1, 2 and 4 to 10.

## 11. Publish a mod from VS Code

**Phases:** VP1 to VP3 ([the design](design.html#publishing-from-vs-code-decided-the-owner-2026-12-26)). **Shows:** a mod's folder in VS Code becomes a mod on EDGEmods through the website's Add a mod steps: the folder put on GitHub by VS Code's own Publish to GitHub, then the Publish tab, then Publish. **Time:** about 20 minutes.

**Needs:**
- the EDGEmods GitHub App made and its lines in `.env`, as for test 7 (MD13);
- the site on this PC (`http://localhost:8800`) and the extension's build from main, with `"edgemods.site": "http://localhost:8800"`, signed in to EDGEmods in VS Code with the same account as on the website;
- a small test mod's folder on this PC that is **not** on GitHub yet, with a `.zip` in it laid out like the game folder, and a 2:1 picture (1280 × 640 is best). Publish to GitHub makes a new public repository under your account.

1. Open the test mod's folder in VS Code, then **EDGEmods: Publish this folder as a mod** (Command Palette, or the folder's right-click menu in the Explorer). **Expect:** if the folder has `source/raw`, a question offering to leave it out (say **Leave it out**: `.gitignore` gains `source/raw/`); then "… is not on GitHub yet" with **Publish to GitHub**.
2. **Publish to GitHub**: VS Code's own steps. Pick a **public** repository and the files. **Expect:** the repository on GitHub. If VS Code asks for a GitHub sign-in, that is VS Code's, not EDGEmods'.
3. Run the command again if it did not go on by itself. **Expect:** "Connect your GitHub account to EDGEmods first" if it is not connected (**Open Add a mod**, connect there, then **I have connected it**); then "Give the EDGEmods App access to …" (**Open GitHub**, add the repository to the App, then **I have given it access**).
4. **Expect:** a **Publish** tab with the name, id and summary filled in from the repository, the zip listed under **In this folder**, and **6 · Publish** asking for a card, files and the page.
5. Section 1: check the fields, **Save**. Section 2: **Pick a picture…**, the 2:1 picture. **Expect:** "Card picture: 1280 × 640" (another size: the site says why, in words).
6. Section 3: **Add** on the folder's zip. **Expect:** it is listed as Required, Main file; on GitHub, the repository has a draft release with it.
7. Section 5: **Write the page**. **Expect:** a markdown file opens beside the tab. Write a few lines, then **Add a picture…** in the tab, pick a picture. **Expect:** a picture line is added to the page; save the page (Ctrl+S). **Expect:** the tab says the page's word count, and **6 · Publish** says Ready.
8. **Publish**, then **Publish** in VS Code's question. **Expect:** "Published … on EDGEmods" with **Open its page** and **Get the new commit**. The page on the site is marked **New: checking files**, with your page text and picture. On GitHub: a commit "Publish … on EDGEmods" and the release `v<version>`.
9. **Get the new commit**. **Expect:** the folder now has `edgemods.json`, `edgemods/page.md` and the pictures under `images/`, with no conflict.
10. **EDGEmods: Publish this folder as a mod** again. **Expect:** "… is on EDGEmods already, as <id>", with **Open its page**.
11. In Claude Code with the EDGEmods MCP server (test 4, step 1), ask it to publish another folder that is open in VS Code. **Expect:** `mods_publish` says it was sent, and VS Code starts step 1 for that folder. Press Escape: nothing is published.

**After:** as test 7: `node packages/server/bin/edgemods-registry.mjs remove <id>` takes the test mod off this PC's registry; the repository stays yours to delete on GitHub.

**Report:** the step that went otherwise, the EDGEmods output channel's last lines, and a screenshot in the HUD theme.

## 12. Connect an Assistant

**Phase:** R4d, brought to every EDGE tool's pattern (EDGEfx's; the owner, 2026-12-26 and 2026-12-27). **Shows:** **EDGEmods: Connect an Assistant (MCP)...** lists each assistant this PC has with how it reaches EDGEmods now, connects Claude Code and Codex through their own commands, and the five apps (Claude Desktop, Gemini CLI, Cursor, Windsurf, OpenCode) by an entry in their own settings file, after keeping a copy of that file. **Time:** about 10 minutes. **Writes your real settings:** only for the rows you pick, so pick only the assistants you use.

**Needs:** the extension's build from main in VS Code; one or more of the assistants installed. On the owner's PC: Claude Code and Claude Desktop. **Codex, Gemini CLI, Cursor, Windsurf and OpenCode are skipped, not tried:** the owner has none of them ("I Don't have Codex, we can skip", "I don't have any of those, we can skip", on REDcode's Current Tests page, 2026-12-30). Their entries were written and read back only on a made-up home by script (below); no real copy of those apps has been tried.

1. **EDGEmods: Connect an Assistant (MCP)...** from the Command Palette. **Expect:** a **Connect …** row for each assistant you have, each saying how it is connected now (empty, "connected", or "its claude command is not on the PATH"); a **Copy the … command** or **Copy the … entry** row for each; then **Copy a JSON entry** and **Reveal the server file** last.
2. **Connect Claude Code** (if you have it). **Expect:** "EDGEmods is connected to Claude Code", once, not "EDGEmods: EDGEmods …", and that it needs connecting again after an EDGEmods update. `claude mcp list` lists `edgemods`.
3. **Connect Claude Desktop** (quit it from its icon by the clock first). **Expect:** "EDGEmods is connected to Claude Desktop: its entry is in …", naming the copy kept beside the file (`….edgemods-backup`). In the file, an `edgemods` entry with `--site` and `--editor` among its arguments, and every other entry as it was.
4. Start Claude Desktop again, and ask it to find a mod on EDGEmods. **Expect:** its EDGEmods tools answer (`mods_search`).
5. Open the list again. **Expect:** the rows you connected say "connected".

**After:** each backup can be deleted once the app works; to undo, put the backup back in place of the file.

**Report:** the step that went otherwise, and the EDGEmods output channel's lines starting `MCP:`.

**Scripted run in EDGEkit, 2026-12-28** (EDGEweb's nightly session, the 0.1.1 VSIX of 16f827d, `EDGEMODS_CONNECT_HOME` on a scratch home, the five apps only; not the owner's run): steps 1, 3 and 5 as expected. Each app's entry held `--site` and `--editor edgekit`, every other entry was kept, the five backups were byte-identical to the files before, and all five rows then said "connected". The server started from Cursor's written entry and answered. Steps 2 and 4 (Claude Code, and a real app) are the owner's: a script never picks Connect Claude Code or Connect Codex, whose own commands write the owner's real settings.

**Step 4 for the server, passed by EDGEweb's run, 2026-12-28** (EDGEmods main 1e00923, a made-up home): the server started from the entry written for Cursor and `mods_search` answered; the backup byte-identical. No real Cursor was used, so asking the app itself stays the owner's. Steps 1, 3 and 4 (the server) have now passed by EDGEweb's runs. Open: step 2, which waits for a script on EDGEmods' MCP server being on npm (EDGEchat, 2026-12-28; a release, with the owner's go), and which the owner can run by hand; and step 5's look, the owner's.

## 13. An assistant publishes your repositories

**Phase:** Publishing through an assistant ([the design](design.html#publishing-through-an-assistant-the-owner-2027-01-01-built-the-same-day)). **Shows:** an assistant prepares a repository as a mod and asks to publish it; VS Code asks you twice, and only your yes publishes. **The owner's**, as it publishes under your account. **Time:** about 20 minutes.

**Needs:**
- the EDGEmods GitHub App made and its lines in `.env`, as for tests 7 and 11 (MD13), and GitHub connected on the website with the App given a **test** repository of yours that is not on EDGEmods yet, holding a small mod and a `.zip` of it (a release's file, or the zip on this PC);
- the site on this PC (`http://localhost:8800`) and the extension's build from main, `"edgemods.site": "http://localhost:8800"`, signed in to EDGEmods in VS Code;
- an assistant connected to EDGEmods (test 12), such as Claude Code.

1. Ask the assistant: "Which of my GitHub repositories can I publish on EDGEmods?" **Expect:** it calls `mods_publish_status` and names your test repository as one it can add.
2. Ask: "Prepare <owner/name> for EDGEmods, with its README as the page and <the zip> as its file." **Expect:** VS Code shows **An assistant asks to prepare a mod for EDGEmods, with your sign-in**, naming the repository and the zip's whole path and size. Press **Cancel**. **Expect:** the assistant is told "The modder said no in VS Code. Nothing was prepared."; nothing changed on GitHub.
3. Ask again and press **Prepare**. **Expect:** the assistant answers the draft, whether it is ready, and the `edgemods.json` it would commit; the zip is in a draft release on GitHub (not public).
4. Ask it to publish. **Expect:** VS Code shows **Publish <name> <version> on EDGEmods?** with the repository, the mod id, the files, and "commits edgemods.json … makes the release v<version>". Press **Publish**.
5. **Expect:** the mod on `http://localhost:8800`, marked Checking files; `edgemods.json` (and `edgemods/page.md` if the page was written) committed to the repository; the release made; the assistant gets the mod's address.
6. **Look:** were the two questions plain enough to know what you were agreeing to? (Yes or no, and what to change.)

**Report:** the step that went otherwise, the assistant's answers, and the EDGEmods output channel's lines ("An assistant prepared …", "Published … as an assistant asked and the modder said yes").

## 14. Upkeep without a release

**Phase:** Upkeep without a release ([the design](design.html#upkeep-without-a-release-the-owner-2027-01-01-built-the-same-day)). **Shows:** a published mod's page, details and pictures change in one commit, at once, with no new release or version; on the website and through an assistant. **The owner's**, on a test mod of yours already on EDGEmods (test 7 or 13 makes one). **Time:** about 15 minutes.

**Needs:** a test mod of yours on EDGEmods (the live site, or this PC's with its EDGEmods Dev App) whose page shows at least one picture; for steps 5 to 7, the EDGEmods extension built from main with an assistant connected (test 12).

1. On the mod's page, **Edit the page**. **Expect:** the card picture with **Upload**, then **The mod's details** (name, type, tags, summary, adult, links) above the page's editor, and the words "no release, no new version".
2. Change the summary, add a tag, fix a word in the page, and delete one picture from the page. **Save**. **Expect:** back on the mod's page, the new summary and words at once; the version the same as before.
3. On GitHub: **Expect:** one new commit, "Update the mod page and details on EDGEmods", changing `edgemods.json` (only the summary and tags) and the page, and taking the deleted picture out of `images/edgemods/`; no new release or tag.
4. On GitHub, edit `edgemods.json` yourself and change the summary again, committing to the default branch. **Expect:** the new summary on EDGEmods at the next index (or at once once the webhook is open); still the same version.
5. Ask the assistant: "Read the EDGEmods page of <mod> and fix any spelling." **Expect:** it calls `mods_page_read`, then `mods_page_edit`; VS Code asks **An assistant asks to update <name> on EDGEmods**, listing what changes and "No new release and no new version".
6. Press **Show the Page**. **Expect:** the new page in an editor beside, and the question again. Press **Cancel**. **Expect:** the assistant is told nothing was changed; no commit.
7. Ask again and press **Save**. **Expect:** one commit, the page updated on EDGEmods at once.
8. **Look:** is it clear on the Edit page which changes wait for a release and which do not? (Yes or no, and what to change.)

**Report:** the step that went otherwise, with the commit's link, and the EDGEmods output channel's lines for steps 5 to 7.

## 15. The Project view, and publishing the open project

**Phase:** PV1 ([the design](design.html#three-more-ways-onto-edgemods-decided-2027-01-01), section 3). **Shows:** EDGEmods' side bar shows the REDcode project open now, packs it, and publishes it with the Publish form filled in from the project, the pack zipped as the release file and the files nobody needs left out of the repository. **The owner's.** **Time:** about 20 minutes.

**Needs:** the EDGEmods extension built from main; REDcode; a small test project of yours that is not on GitHub yet (a new one is fine), with a README and a LICENSE; signed in to EDGEmods, with GitHub connected (test 7 or 11). Publishing it makes a public repository under your GitHub account: stop at step 9 if you do not want that.

1. Without a project open in REDcode, open EDGEmods in the activity bar. **Expect:** a **Project** view under Mods saying no project is open, with **New Project...** and **Open REDcode**.
2. Open the test project in REDcode. **Expect:** the Project view fills: project, version, folder, last pack (or Not packed yet), what it looks like, On GitHub: Not yet, On EDGEmods: Not yet, and Left out when published (at least `source/raw/`).
3. Press **Pack** (the package icon) in the view's title. **Expect:** REDcode packs; Last pack shows now, with the files and size, and the archive's name.
4. Press **Open in REDcode**. **Expect:** REDcode's Project view, with the project picked.
5. Change a file in the project's `source/archive` (save it again is enough), then press **Publish the Project...** (the cloud icon). **Expect:** the usual sign-in and folder steps, then a question listing what stays out of the repository (`source/raw/`, `packed/`, and any log), each with why.
6. Press **Leave them out**. **Expect:** `.gitignore` gains those lines under a comment; then VS Code's own Publish to GitHub. Choose a public repository.
7. Go on through the App step as in test 11. **Expect:** a question that the project has changed since its last pack, with **Pack** and **Use the last pack**. Press **Pack**.
8. **Expect:** the Publish tab, with a message "Filled in from the project:" naming the fields and where each came from (the summary from the README, the license from LICENSE, the version from the project); in Files, the first line "Zipped from the pack" with `<ModName>-<version>.zip`.
9. Check the fields. Press **Add** on the zipped pack. **Expect:** it is sent to the draft release; open the zip from the GitHub draft release and see `archive/pc/mod/...` at its top, and nothing from `source`.
10. Ask an assistant connected to EDGEmods: "What project do I have open?" **Expect:** it calls `mods_project` and names the project, its version, its last pack and what is left out.
11. Either **Discard** the draft, or **Publish** it as a test mod. **Expect** after a publish: the Project view's On GitHub shows the repository and, after **Refresh**, On EDGEmods shows **As <id>**.
12. **Look:** is the Project view enough that you did not need to go back to REDcode to publish? (Yes or no, and what it lacks.)

**Report:** the step that went otherwise, with the EDGEmods output channel's lines (they name the zip and its size).

**Run:** steps 1 to 3 passed by EDGEweb's script on 2027-01-01 on 3c74d7c (a scratch profile with REDcode and a new project, T15Proj: "Looks like: clothing" after the pack, `packed/` joined the left-out list). Step 4 half: REDcode's Project view came up with nothing picked, because `revealInProject` answers false for the `.cpmodproj`; Open in REDcode reveals the project's `source/archive` folder since (then `resources`, then `raw`). The run also found that Pack on a project with nothing to pack said nothing in the window (only REDcode's log did); the view and Publish now say "Nothing was packed" with why. Step 4 passed on its rerun the same day on 870cef4 (REDcode's Project view with the Archive folder picked). Steps 1 to 4 passed by script; steps 5 to 12 are the owner's.

## 16. News and Trending

**Phase:** News and Trending ([the design](design.html#news-and-trending-the-owner-2027-01-02-built-the-same-day)). **Shows:** an admin writes a story, publishes it, and it shows on the News page, on its own page and on the home page beside Trending. **The owner's**, as an admin on edgemods.ai. **Time:** about 10 minutes.

**Needs:** signed in on edgemods.ai as an admin; a picture for the story (PNG, JPEG or WebP, about 1280 × 640). A published story is seen by everyone who reaches the site.

1. **Admin › News**, then **New story**. Give a title, a summary and a few lines of markdown (a `##` heading, **bold**, a link), **Save as a draft**. **Expect:** "The story is saved as a draft", and its address once published.
2. **look at it now**. **Expect:** the story, marked "A draft: only admins see it".
3. Open the same address in a private window (signed out). **Expect:** not found.
4. Back in the editor: **Upload** the picture. **Expect:** "The picture is saved" and the picture shown.
5. **Publish**. **Expect:** "The story is published".
6. **News** in the header row. **Expect:** the story's card with its picture, date, title and summary; **Read the story** opens its page.
7. The home page. **Expect:** after Recently updated, **03 News** with the story's date and title, and **04 Trending** with the mods most downloaded in the last 7 days (or "No downloads in the last 7 days yet"); Recently reviewed is **05**.
8. Change the summary and **Save**. **Expect:** the new words on the card; the story's address is the same.
9. **Look:** do the two home columns read well side by side, and on a phone one under the other? (Yes or no, and what to change.)

**After:** **Back to a draft** or **Delete** (tick the box) if it was a test story.

**Report:** the step that went otherwise, and a screenshot.
