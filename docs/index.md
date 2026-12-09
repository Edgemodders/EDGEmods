# EDGE<span class="y">mods</span> docs

EDGEmods is the EDGE mod registry for Cyberpunk 2077: a website that lists mods hosted in their authors' own git repositories and renders each mod's page from its repository, and a VS Code extension with an MCP server that browses, installs and publishes them. This site is EDGEmods' developer documentation. The mod website is being built: a read-only version runs on a PC ([Dev setup](dev-setup.html#run-the-website-on-this-pc)); it is not live at edgemods.ai yet.

| Document | What it covers |
|---|---|
| [Design](design.html) | The owner's goals, the mod lifecycle, the registry and its merge checks, a mod's repository, the website, accounts, the extension, how it fits with the other tools, phases, open questions. Draft 0.2: decided and proposed sections marked |
| [Format](manifest.html) | `edgemods.json`, the metadata every mod's repository carries: fields, release files, requirements, the checks. Proposed, format version 1 |
| [Website prototype](prototype.html) | A clickable prototype of edgemods.ai, and what it asks of the server; since 2026-11-29 also mod reviews |
| [Registry](registry.html) | The registry (in the website's database since 2026-12-07), the release check step by step, the workflow's safety rules, the owner's GitHub setup |
| [R0 research](research.html) | Prior art, GitHub mechanics and limits, legal sources, TheLostRealms' Auth0 sign-in, the house style tokens |
| [Dev setup](dev-setup.html) | What a PC needs to work on EDGEmods |
| [Hand tests](testing.html) | The tests a person runs on this PC, in VS Code and in the game, step by step: downloads, admin, install, an assistant, REDnode mods |
| [Mod manager links](links.html) | The `edgemods:` link a mod page's Mod manager button opens, and what a mod manager does with it |
| [EDGEmods for REDnode](rednode.html) | The in-game browser: REDnode mods from EDGEmods, installed and running while you play |
| [Browser Deck](browser-deck.html) | First version built at `/deck` (draft 0.3, 2026-12-08): a mod manager in the browser, for players who want no local tools. What Chrome allows, tested, and the design |
| [Editor](editor.html) | A prototype at `/editor` (draft 0.1, 2026-12-09): EDGEkit in the browser, Code - OSS's web build with EDGEkit's name and theme, for editing a mod's files with nothing to install |
| [GitHub App](github-app-setup.html) | The owner's checklist for the EDGEmods GitHub App behind Add a mod, and its settings |
| [Auth0 setup](auth0-setup.html) | The owner's checklist for the Auth0 tenant, the GitHub OAuth App and the settings file |
| [Deploy](deploy.html) | Putting the website on the server at edgemods.ai and updating it: the scripts, the owner's part, the checks after each step |
| [Changelog](changelog.html) | What changed in each release of the server and website |
| [EDGEdeck docs](https://edgemodders.github.io/EDGEdeck/) | The mod manager that installs what EDGEmods finds |
| [REDcode docs](https://edgemodders.github.io/REDcode/) | The editor whose projects EDGEmods publishes |

## Roadmap status

As of 2026-12-06.

| Phase | Status |
|---|---|
| R0 Design | In progress: draft 0.2 |
| R1 Format | Built for review: schema, validator, folder and release checks, example |
| R2 Registry and checks | Built for review: the registry folder, the merge checks, the workflow. The GitHub App is set up; the first real publish (a test mod, pull request #1) passed and merged by itself. On 2026-12-07 the owner moved the registry into the website's database (PW1); the merge checks live on as the release check |
| R3 Website | Prototype reviewed by the owner (2026-10-23). Started in slices R3a to R3h. Built: R3a, the indexer (`packages/indexer`); R3b, the read-only website (`packages/server`: home, browse and search, mod pages, images, the install plan); R3c, accounts (Auth0 sign-in, sessions, likes, the Account page), tested against a stand-in for Auth0; the owner signed in with GitHub, Google and email on the development tenant (2026-11-21); R3d, downloads (the download link, counts, Downloaded mods), tested on a PC only: free speed through nginx waits for the deploy; R3e, the Admin page (mods, users, reports, the blocklist, spot review, the log). R3h, deploy, started 2026-11-22: the deploy scripts and files, the index handover and its workflow, the merge checks connected to the site, and (2026-12-04) the release check for new releases of listed mods; not yet run on the server |
| R4 Browse and install | Started 2026-11-22 in slices R4a to R4d. Built: R4a, the extension's foundations and sign-in (`extensions/edgemods`: sign in from VS Code through Auth0, the username, the account in the status bar; the server takes its access tokens), tested against stand-ins for Auth0 and the site; the owner's hand test passed on 2026-11-22 (GitHub, Google and email, on the development tenant). R4b, browse, built 2026-11-22; the owner's hand test passed the same day: the EDGEmods side panel (search; Updated, New, Most downloaded, Liked), a mod's page in an editor tab (the website's own page: likes, reports, manual download checked against its SHA-256), EDGEmods: Find a mod, and the sign-in's landing page in the browser (`/auth/vscode`). R4d's first part, built 2026-11-22: the MCP server with `mods_search`, `mods_info` and `mods_plan` (no sign-in); a scripted run by EDGEweb's session passed on 2026-11-25 (not the owner's hand test). R4c, install, built 2026-11-26 against EDGEdeck 0.34: a mod with its requirements, from the website's Mod manager button, a mod's tab or EDGEmods: Install a mod, every file checked, then EDGEdeck installs all or nothing, with an offer to deploy; `mods_install` hands the install to VS Code. Tested against stand-ins; the owner's hand test is not run yet |
| RN REDnode mods | Asked by the owner on 2026-11-27. Built that day:<br>- RN1: `rednode` is a mod type.<br>- RN2: the merge checks find REDnode packages, and the API's `ingame=1` lists the mods that install from the game.<br>- RN3, the server's part: tokens from the in-game sign-in. The owner's Auth0 step 10 was done on 2026-11-28; Auth0 hands the in-game application a sign-in code.<br>- RN4: the in-game browser, `rednode/`, tested against stand-ins.<br><br>The REDnode test mod is on the registry (pull request #4, 2026-11-29). The owner's hand test is not run. The website on a PC also needs a release check record for the test mod: since 2026-12-04, the release check makes one ([the registry](registry.html#the-release-check)). RN5, the pack's release and its Nexus page, waits for the owner's yes |
| RV Mod reviews | Asked by the owner on 2026-11-29: scores from 1 to 100 by people who downloaded the mod 5 hours before, public edit history, scores on cards, Recently reviewed. Designed that day in [the design](design.html#mod-reviews-decided) (slices RV1 to RV5) and in [the prototype](prototype.html#mod-reviews). The owner answered its six open questions on 2026-12-01, all as proposed, named it EDGEmod Reviews and agreed the design on 2026-12-02. Built: RV1, the rules, the data, the score and the API (`packages/server/src/reviews.ts`), tested; RV2 (2026-12-04), the review site's pages: the review home, a mod's reviews, writing, editing and withdrawing, the history, a reviewer's page and My reviews, tested; RV3 (2026-12-05), scores everywhere a mod shows: on cards, under a mod's name, Highest rated, the Score filter, Recently reviewed with the browse filters and a search, the home rail, tested; RV4 (2026-12-06), moderation: report a review, hide and show it in Admin, the log, the burst flag, tested. RV5 (2026-12-07): scores in the extension's side panel and the in-game app, the score in `mods_search` and `mods_info`, and `mods_reviews`, tested against stand-ins (hand test 4, steps 5 and 6, not run) |
| PW Publishing on the website | Asked and decided by the owner on 2026-12-07 ([the design](design.html#publishing-on-the-website-decided-the-owner-2026-12-07)): Add a mod on the website, a GitHub App, the registry in the website's database, a new mod showing at once while its files are checked, a page editor. Slices PW1 to PW5. Built 2026-12-07: PW1, the registry in `site.db` (the `registry/` folder and the publish pull request retired); PW2 to PW4, the GitHub App, Connect GitHub, Add a mod with its drafts, editor and Publish, and New: checking files ([GitHub App](github-app-setup.html), [hand test 7](testing.html#7-add-a-mod-on-the-website), not run). PW5, Edit the page, the page from the default branch, and the App's webhook |
| R5 Publish | Not started |
| R6 Ship | Not started |

The phases are proposed and may change when R0 is agreed.

Source code and issues: [github.com/Edgemodders/EDGEmods](https://github.com/Edgemodders/EDGEmods)
