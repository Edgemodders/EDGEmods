# EDGE<span class="y">mods</span> design

EDGEmods is a mod website for Cyberpunk 2077 that hosts no mod files. Every mod lives in its author's own GitHub repository. EDGEmods is a **registry**: a list of those repositories, checked on the way in, and a website that builds a searchable catalogue and a page for each mod from what is in its repository. A VS Code extension, also called EDGEmods, browses and installs mods, and publishes and manages a modder's own mods. The other EDGE tools read the same registry.

**Status: draft 0.2, 2026-10-17.** Sections marked **Decided** were agreed with the owner in chat on 2026-10-17. Sections marked **Proposed** are not decided yet. The research behind this page is in [R0 research](research.html). On 2026-10-17 the owner started the build: R1, the metadata format, is drafted as code and reviewed as it is built. Built since, for review: R1, R2 (the registry and its merge checks), R3a and R3b (the indexer and the read-only website, 2026-10-23) and R3c (accounts, 2026-11-21); the [docs home](index.html) has the roadmap status.

## The idea, as the owner put it (Decided)

| # | Goal | In practice |
|---|---|---|
| 1 | The mod lifecycle is key. A mod made in REDcode is published to EDGEmods from REDcode, by a project button or a command, which opens a form for the mod's details | Name, short description, version, a markdown page for the mod, files, requirements and more. The form's fields are designed later |
| 2 | Publishing creates a GitHub repository for the mod and pushes the mod's files, including structured files the website uses | A metadata JSON file and a `README.md` at least; the full layout is part of the design |
| 3 | EDGEmods has a main repository with the registry. Publishing opens a pull request on it that adds the mod repository's URL | The modder signs in to GitHub; the pull request is opened from their computer |
| 4 | A CI workflow on that pull request checks that the mod repository has the required files and that they conform | What exactly is checked is part of the design |
| 5 | If the checks pass, the pull request merges automatically. The registry on `main` is the source of truth; the website builds its searchable database from the listed mods' metadata | A mod that fails never enters the database |
| 6 | The website looks like part of the EDGE family | The house style of REDnode, EDGEdeck, EDGEwave and the rest |
| 7 | Browse new and recently updated mods. Each mod has a card: image, name, short description, downloads, likes, size, version, tags and type (visual, gameplay, modding resource and so on). Search, sort, filter and facets, such as all new gameplay mods | More card fields will come |
| 8 | A merge to `main` starts a second workflow, on the owner's own machine, that rebuilds the website's index: a `node:sqlite` database backed up to S3 with Litestream | |
| 9 | The website runs behind a Node service that reads the database | Designed in a later step |
| 10 | Users register and sign in with Auth0. The sign-in from the owner's TheLostRealms application is the template | See "Accounts" below |

On 2026-12-07 the owner replaced goals 3 and 5: the registry lives in the website's database, a mod joins it when it is published (from the website or the extension), and its page shows at once while its files are checked. See "Publishing on the website".

## Mission

EDGE brings modding to everyone, especially non-coders: easy, fun and fast. Sharing a mod today means a hosting site's upload forms, a page written in its markup, and screenshots uploaded one by one, repeated for each version. With EDGEmods, the mod's repository already is its page, and publishing a new version is one action in the editor.

| Rule | In practice |
|---|---|
| The author owns everything | Files, text, images and history stay in the author's repository. Leaving EDGEmods loses nothing |
| One action to publish | From a REDcode project: describe, add files and images, push, release, register |
| The page comes from the repository | No second copy of the description to keep in step |
| Everything the UI does, an assistant can do | Each feature ships in the UI and the MCP server together |
| Open and inspectable | Every mod's source, files and page are in its public repository. The registry itself moved into the website's database on 2026-12-07 ("Publishing on the website") |

## The mod lifecycle (Decided)

| Step | Who | What happens |
|---|---|---|
| Make | The modder, in REDcode | A WolvenKit project, packed by REDcode |
| Publish | The modder, in the EDGEmods extension | REDcode's project button opens the EDGEmods publishing form in the editor. The form turns the project folder into a git repository, creates the GitHub repository and pushes the project to it, makes the first release with a version tag, and opens the registry pull request |
| Check | EDGEmods CI | The merge checks run on the pull request (see "The registry and its checks") |
| Merge | EDGEmods CI | Automatic when every check passes. The owner spot-reviews afterwards |
| Index | The owner's machine | The merge to `main` starts the rebuild of the website's database |
| Update | The modder, in VS Code and the EDGEmods extension | The modder keeps editing the project and pushes with VS Code's Source Control; others can send pull requests. When the modder is ready, Release in the extension makes the new version (see "The mod's source, builds and releases"). Other admin tasks are in the extension's explorer of the modder's published mods |

Publishing lives in the EDGEmods extension, not in REDcode; REDcode only adds the button that opens it. The form's full set of actions is designed later.

### Publishing, step by step (Decided, the owner, 2026-10-17)

| # | Where | What happens |
|---|---|---|
| 1 | REDcode | The modder builds the mod and clicks REDcode's Publish button |
| 2 | REDcode → EDGEmods | REDcode calls the EDGEmods extension (which has its own activity bar icon) to start publishing |
| 3 | The EDGEmods form | The form opens with defaults from the REDcode project: name, version, files and so on. The modder fills in the rest |
| 4 | GitHub sign-in, once | EDGEmods asks the modder to sign in with GitHub and approve its access, **before** anything is created |
| 5 | The extension | Turns the project folder into a git repository (the owner, 2026-10-18), adds `edgemods.json`, the README, images and the build workflow, creates the GitHub repository and pushes; turns on Issues and Discussions, adds EDGEmods' webhook, makes the first release with its files, then the registry pull request |

One approval is enough (proposed, from GitHub's documentation): GitHub's sign-in permissions (OAuth scopes) apply to the whole account, not to one repository, so `public_repo`, approved before the repository exists, also covers its Issues, Discussions and releases afterwards, `write:repo_hook` covers the webhook, and `workflow` covers the build workflow file. A second approval would only be needed with per-repository access (a GitHub App), which EDGEmods does not use on mod repositories. Details in "Talking about a mod".

## The registry and its checks

**Decided:**

- ~~The registry lives in this repository. Publishing adds a mod by a pull request that adds the mod repository's URL.~~ Replaced on 2026-12-07: the registry lives in the website's database, and publishing adds a mod at once ("Publishing on the website"). The checks below run as the release check.
- The merge checks are a chain of steps; each can pass, fail, or add tags. The pull request merges automatically when all pass.
- **At launch:** the structure checks and a binary and malware step.
- **Soon after:** an agent review of the repository's content. It adds tags such as NSFW to the EDGEmods database, and fails the pull request for clearly illegal content (to be defined by the owner).
- EDGEmods does not otherwise police mods. Each repository is its modder's responsibility, and CD Projekt RED or anyone else takes concerns to that repository.
- Requirements that are external links (another mod site, a file host) are not scanned for now.

**Proposed** (built in R2 as described in [the registry](registry.html), still for the owner's review):

| Topic | Proposal | Why |
|---|---|---|
| Layout | One small file per mod, `registry/<github-user>/<mod>.json`, with the repository URL, the owner and GitHub's numeric repository id | Pull requests that all edit one list conflict, and only the first can merge automatically. The numeric id survives renames |
| Trigger | `pull_request_target`, which never checks out or runs the pull request's code and reads everything from the mod repository as data | Plain `pull_request` workflows wait for a maintainer's approval for first-time contributors, which every new modder is |
| Structure checks | Exactly one added file, in the right folder; the pull request's author owns the mod repository; the metadata matches the schema; the README exists; a release with a version tag exists; sizes are within limits; the name is not too close to an existing mod's | |
| Binary and malware step | List each release file's contents without extracting anything to run; mark `.dll`, `.exe`, `.asi` and scripts so the mod page says so in plain words; record hashes; scan with ClamAV on the CI runner (built); VirusTotal could be added once its terms for this use are read | RED4ext plugins run inside the game with the player's permissions |
| Merging | A small EDGEmods GitHub App merges, and reads repositories for the indexer | A merge made with the workflow's own token would not start the rebuild on `main`; an App also has higher API limits |
| Agent review | Returns a fixed, structured answer only: pass or fail, plus tags from an agreed list. It can block a mod or add tags, never approve one by itself. No write access, no secrets | Mod READMEs are untrusted and could try to instruct it |
| Updates | No pull request for a new version. The indexer hears of each new release from the mod repository's webhook (see "Talking about a mod"), with a check on a schedule as well, and runs the same checks on anything new. A failing release hides the mod until it is fixed; the registry entry stays | The website must see new releases, which do not touch `main` |
| Where an update is checked | The server does not scan. EDGEmods' own workflow, `release-check`, checks the release: the same steps as the merge checks, downloads and ClamAV included, on a GitHub-hosted runner, with the mod found through its registry file. It sends the result, passing or failing, to the server, signed with a shared secret. Until it passes, the website keeps showing the previous release; players never see an unchecked one. **Built 2026-12-04** (the owner's go-ahead that day, [the registry](registry.html#the-release-check)): the index rebuild starts it for each release the server names as unchecked when it takes the index. The `repository_dispatch` event `release-check` also starts it, for the webhook (R3g) later. It also runs on a PC, for the PC's own site | One scanner setup for new mods and updates, and strangers' files never touch the server |
| Scanning in the mod's own build | The shared build workflow also runs ClamAV before it makes a release, as an early warning for the modder. It is not a merge check: the modder controls that workflow | The modder hears first; EDGEmods still checks for itself |
| Removal | A repository that is deleted or taken down drops off the website on the next pass; the registry file stays as history | |

## Publishing on the website (Decided, the owner, 2026-12-07)

The owner asked for an **Add a mod** button on the website: a short page that puts an existing GitHub repository on EDGEmods, does the git work itself, and asks only for what it needs. The owner decided on 2026-12-07:

| # | Decision |
|---|---|
| 1 | **The registry lives in the website's database (`site.db`), not in the EDGEmods repository.** No publish pull request, no `registry/` folder. This replaces goals 3 and 5 and the Decided bullets under "The registry and its checks" about a pull request |
| 2 | **A new mod shows at once**, marked **New: checking files**. Download and Install stay off until its release passes the release check (malware scan included). If the check fails, the page comes down and the modder is told why |
| 3 | **The mod page is its own file in the repository**, `edgemods/page.md`, written in a simple editor on the website. The modder can pick **Use my README** instead. Saving the page commits it, and the website shows it at once |
| 4 | **A GitHub App, not `public_repo`.** The modder installs the EDGEmods GitHub App on the repositories they choose; EDGEmods can write to those only. It replaces the OAuth scopes in "Publishing, step by step" for the extension too |
| 5 | Build it, then the owner gives feedback from using it. The details below are Claude's, marked **Proposed (built)** until the owner says otherwise |

The extension's Publish button (from REDcode) stays, and calls the same server API when it is built.

### How it works (Proposed (built), 2026-12-07)

| Step | The modder | EDGEmods |
|---|---|---|
| 1. Connect GitHub | On **Add a mod**, clicks **Connect GitHub** and approves the EDGEmods App | Links the GitHub account to the EDGEmods account. A person who signs in with GitHub must connect the same GitHub account. Google and email accounts can publish too, once they connect GitHub |
| 2. Pick the repository | Picks one from the list, or **Give EDGEmods access to a repository**, which opens GitHub's install page for the App | Lists the repositories where the App is installed and the person is an admin. An organisation's repository works when an organisation admin installed the App and the person is an admin of the repository |
| 3. Describe it | Mod id, name, summary, type, tags, license, version, author name, adult, game version, links | Fills in what it can from the repository (its name, description, license, topics, the GitHub name). Checks each field with the format's rules |
| 4. Card image | Uploads a picture; the page crops it to 2:1 in the browser | Checks it is a real PNG, JPEG or WebP, 2:1, at least 640 × 320, up to 5 MB |
| 5. Files | Uploads zips, or picks files from the repository's existing releases, and gives each a role, a title and a note | Puts them in a **draft release** on GitHub at once, so big files never wait on EDGEmods' disk for long. A draft release is invisible to everyone but the repository's admins |
| 6. Requirements | Picks EDGEmods mods (with a version) or adds outside links | Checks each EDGEmods mod and version exists |
| 7. The page | Writes it in the editor, or ticks **Use my README** | Shows it as the website will |
| 8. Publish | Clicks Publish | In one commit on the default branch: `edgemods.json`, the card image (`images/`), and `edgemods/page.md` with its pictures (`edgemods/images/`). Then the draft release becomes the release `v<version>` at that commit. The mod joins the registry, the website reads it at once, and the release check starts |

Until Publish, everything is a **draft** in `site.db`, one per person and repository; it can be left and finished later.

**Ownership.** Only an admin of the repository can publish it or change its page, checked with GitHub each time with the person's own GitHub sign-in. The registry records the repository's numeric id and its owner's (a person or an organisation), and the EDGEmods account that published it.

**Updates.** A new version is still a GitHub release tagged `v<version>` whose commit has the matching `edgemods.json`, made any way the modder likes (a CI workflow too). EDGEmods hears of it from the App's webhook at once, or from the hourly index rebuild, and runs the release check. **Edit page** on the mod's page opens the editor again; saving commits `edgemods/page.md`.

**The page from the default branch.** A mod's page now comes from the repository's default branch, not from the newest release's tag, so a saved page shows at once. The card, gallery and everything else still come from the newest release.

**The registry's uses**, now served by the website to EDGEmods' own workflows, signed with `EDGEMODS_CHECKS_SECRET`:

| Who | What it asks |
|---|---|
| The index rebuild (`index.yml`) | Every mod in the registry |
| The release check | The mod being checked, and the mods its requirements name |
| An admin on the server | `edgemods-registry` adds, lists and removes entries by hand |

**The release check, started by the website.** On Publish and on the App's release webhook. Where it runs is a setting, `EDGEMODS_RELEASE_CHECK`: `github` starts `release-check.yml` on GitHub's runner (the live site), `local` runs it on the same machine (a PC, without a malware scan unless ClamAV is there), `off` leaves it to the hourly rebuild.

**Not in this first build:** creating a brand-new repository from the website (in VS Code, the editor's own Publish to GitHub does it: "Publishing from VS Code"), a gallery editor, editing the files of a published release, and the MCP tools for publishing (they come with the extension's Publish).

### Slices (Proposed (built))

| Slice | Builds |
|---|---|
| PW1 | The registry in `site.db`: the table, the signed lookup for workflows, the indexer and the release check reading it, `edgemods-registry`; the `registry/` folder and the publish pull request's checks retired |
| PW2 | The GitHub App: the App's own sign-in and tokens, Connect GitHub, the Account page |
| PW3 | Add a mod: drafts, the form, the card, files in a draft release, requirements, the page editor, Publish |
| PW4 | New: checking files: the mod shows at once, downloads wait for the check, a failed check takes it down and says why on My mods |
| PW5 | Edit page, the page from the default branch, the App's webhook |

**PW1 to PW5 built 2026-12-07** (PW5: **Edit the page** on a mod's page for the person who published it or owns its repository, one commit of the page and its new pictures, read again at once; the page from the default branch; the App's webhook, `POST /api/v1/github/webhook`, signed with `EDGEMODS_GITHUB_APP_WEBHOOK_SECRET`: a published release is read at once and its check started, a push to the default branch refreshes the page), tested against stand-ins for GitHub and Auth0 (`packages/server/test/publish.test.mjs`, `test/fake-github.mjs`); the owner's hand test is [test 7](testing.html#7-add-a-mod-on-the-website), after the App is made ([GitHub App](github-app-setup.html)). Settled while building:

| Detail | Settled |
|---|---|
| Where EDGEmods' files go | `edgemods.json` at the top; the page at `edgemods/page.md`; the card at `images/edgemods-card.<ext>` and the page's pictures under `images/edgemods/` (the format asks for images under `images/`), so a modder's own `images/card.png` or README is never overwritten |
| A repository with its own `edgemods.json` | The draft starts from it, and Publish keeps the fields the form does not show (credits, gallery, changelog) |
| The draft release | Made with the first file, under a placeholder tag (`edgemods-draft-…`) so no tag exists before Publish; Publish sets the tag `v<version>` and the target commit, and publishes it. A version whose tag exists already is refused before anything is written |
| The commit | Through git's own objects, one commit, authored as the person's GitHub account (its no-reply address); the branch moves only if nobody pushed in between |
| Who may | An admin of the repository, asked of GitHub with the person's own token at Start, at each file change and at Publish. A person who signs in with GitHub must connect that same GitHub account; one GitHub account connects to one EDGEmods account |
| Tokens | The person's App token (8 hours, with a refresh token) encrypted in `site.db`; installation tokens per repository, kept in memory until a few minutes before they end |
| Organisations | Allowed: the App is installed by an organisation admin, and the person must be an admin of the repository. The release check now takes an organisation as the owner too |
| The editor | Toast UI Editor 3.2.2 (MIT), bundled by the server's build; its usage statistics are off (it would call Google otherwise). On the draft page only, inline styles and `data:`/`blob:` pictures are allowed, which it needs; scripts stay the site's own files. Without JavaScript the page is a markdown box |
| New: checking files | A release with no check result shows when the mod has no passing release; download, install and the install plan wait for a pass. A failed check takes the mod down; My mods says which step failed and why |
| The release check on Publish | `EDGEMODS_RELEASE_CHECK`: `github` starts `release-check.yml` (token `EDGEMODS_DISPATCH_TOKEN`), `local` runs it on the same machine without a scan unless `EDGEMODS_CLAMSCAN` names ClamAV, `off` waits for the hourly rebuild |
| Uploads | Up to `EDGEMODS_UPLOAD_MAX_MB` (2048), written to a temporary file under the data folder, streamed to GitHub, then deleted. Nothing in them is opened or run |

## Publishing from VS Code (Decided, the owner, 2026-12-26)

The owner: "Build publishing from VS Code: the EDGEmods extension puts a mod on EDGEmods, through the same steps as the website's Add a mod." And for a mod folder that is not on GitHub yet, the owner chose VS Code's own **Publish to GitHub** (2026-12-26, "Go with your recommendation"): VS Code creates the repository with its own GitHub sign-in, and the EDGEmods App is then given that one repository, so the App asks for no wider permission. The details below are Claude's, **Proposed** until the owner says otherwise.

| Slice | Builds | State |
|---|---|---|
| VP1 | The server: Add a mod as JSON for the extension's token (`src/publish-api.ts`), the same `Publishing` steps as the website | Built 2026-12-26 |
| VP2 | The extension: **EDGEmods: Publish this folder as a mod**, a Publish tab with the website's fields, the page written in VS Code | Built 2026-12-26 |
| VP3 | `mods_publish` for assistants: starts the command for a folder open in VS Code; only the modder's press publishes | Built 2026-12-26 |
| Later | REDcode's Publish button calls the extension's command (a `request` to REDcode once the owner agrees its shape) | |

### The API (VP1, built 2026-12-26)

All under `/api/v1/publish`, through the extension's access token only (a cookie gets 401: a browser uses the website's forms). Fields have the website's names, so one set of rules reads both; files and pictures come as multipart, as on the website. Every step answers the draft: its fields, page, `issues` (what is still wrong, with the format's paths), `ready`, and the `edgemods.json` Publish would write.

| Call | Does |
|---|---|
| `GET /api/v1/publish` | GitHub connected (`github.login`) or not (`connectUrl`, the website's Add a mod, where Connect GitHub is), the App's install page, the repositories the App reaches with why one cannot be added, the drafts |
| `POST /start` `{ fullName }` or `{ repo }` | The draft for a repository, by `owner/name` as the folder's git remote says (capitals ignored) or by id; the same draft again if one is started |
| `GET /:draft`, `GET /:draft/release-files` | The draft; the repository's own releases' files to copy from |
| `POST /:draft/details`, `/requirements`, `/files`, `/page` | JSON with the website's field names |
| `POST /:draft/card`, `/upload`, `/images` | Multipart (`card`, `file`, `image`); `/images` answers the address to put in the page |
| `POST /:draft/copy` `{ asset }` | A file from one of the repository's releases |
| `POST /:draft/publish` | `{ id, url }`: the same one commit, release, registry entry, index and release check as the website |
| `POST /:draft/discard` | The draft and its draft release go |

Connecting GitHub stays on the website (its sign-in needs the browser); the extension opens `connectUrl` when `github` is null. Tested in `packages/server/test/publish-api.test.mjs` against the stand-ins. The owner's hand test waits on the GitHub App (MD13), as test 7 does.

### The extension (VP2 and VP3, built 2026-12-26)

| Step | What the extension does |
|---|---|
| The command | **EDGEmods: Publish this folder as a mod**, in the Command Palette and on a workspace folder's right-click menu in the Explorer; signs in first if needed |
| On GitHub | The folder's git remote through VS Code's Git extension (`origin` first, any GitHub remote else). None: if the folder has `source/raw` and `.gitignore` does not leave it out, it asks (recommended: leave it out, which adds `source/raw/` to `.gitignore`), then runs VS Code's own **Publish to GitHub** (`github.publish`), saying to pick a public repository |
| Not pushed | Commits not pushed: **Push, then go on**. Changes not committed: **Open Source Control**. Either may be skipped: EDGEmods reads the mod from GitHub, and says so |
| Connect and access | `GET /api/v1/publish`: not connected, it opens the website's Add a mod to connect GitHub; the repository not reachable, it opens the App's install page; then **I have …** asks again. A repository on EDGEmods already says so, with its page |
| The Publish tab | The website's six sections, drawn from data (`media/publish.js`, textContent only) with the website's classes and words: details, card (a file dialog; the site checks 2:1), files (the folder's `.zip`/`.7z`, two folders deep, an **Add** each; any file by dialog; a file from an earlier release), requirements, the page, the checklist with **Publish** and **Discard the draft**. Only archives the extension found may be uploaded by name from the tab; anything else goes through VS Code's file dialog |
| The page | A markdown file the extension keeps in its own storage, one per draft, opened beside the tab; saving it sends it to the draft. **Add a picture…** uploads a picture and adds its line. The page is never written into the mod's folder, so the pull after Publish brings `edgemods/page.md` without a conflict. VS Code's preview cannot show the uploaded pictures; the site does |
| Publish | VS Code's own question, saying what will happen (one commit, the release `v<version>`, listed at once as New: checking files); then **Open its page** and **Get the new commit** (a pull) |
| `mods_publish` | The MCP tool sends `<editor>://edgemodders.edgemods/publish?folder=<path>`. The extension takes the folder only if it is open in VS Code (else the modder picks one) and runs the same command; every step asks the modder |

Tested: `extensions/edgemods/test/publish.test.mjs` (remotes, `source/raw`, the folder's archives, the client's calls, `mods_publish`'s link) and `test/mcp.test.mjs`; by script on 2026-12-26, the extension's client against the server's real code with the stand-ins (the card, a 300 KB zip and a page picture as multipart from files on disk, Publish's commit and release, a second start refused), and the Publish tab drawn in headless Chrome with that draft (12 checks: the sections, Publish off until ready, the folder's zip offered, the website's field names, a draft's text never HTML). VS Code itself, Publish to GitHub and a real GitHub are [hand test 11](testing.html#11-publish-a-mod-from-vs-code), after the GitHub App (MD13).

## Three more ways onto EDGEmods (Decided, 2027-01-01)

Asked by the owner on 2027-01-01: referrals that only point to a mod hosted elsewhere; mods uploaded straight to EDGEmods and kept in S3; and, in the extension, a Project view with **Publish** filling the form from the open REDcode project. The owner agreed the proposal the same day ("I agree with your other suggestions"), with referrals changed as below: from GitHub and from Google's results, never from Nexus Mods.

### 1. Referrals: a mod that lives elsewhere

"A mod record that links back to where the mod is hosted elsewhere … much like Google's index": a short summary, then a click through to the author's own page, to bring those authors traffic. An assistant makes them. EDGEmods hosts no files for them, and copies nothing it has no right to.

**The word is "referral", not "listing" (the owner, 2027-01-01):** EDGEmods acts as a search engine would, pointing visitors to the mod where it is hosted, the way authors are glad to be found on Google. "Listing" means different things to different people (it can sound like hosting or reselling); "referring" is plainly a pointer. The website, the docs, the code and the tools all say **referral** and **referred**.

**Where referrals come from (the owner, 2027-01-01):** mods in the open on GitHub, and mods found through Google, with the links, names and descriptions Google gives. **Nexus Mods is never scanned**: that is against its terms.

| Point | Decided |
|---|---|
| Where they come from | **GitHub**: public repositories, read through GitHub's API (name, description, owner, topics, the last push). **Google**: a search result's link, title and description, as Google shows them. An assistant does the searching (its own web search, or GitHub's API); EDGEmods crawls no site itself. **Never Nexus Mods**, including Nexus pages that turn up in Google's results: `nexusmods.com` is refused by the server, so a referral cannot point there by mistake (proposed; the owner may allow Nexus pages found through Google later) |
| What a referral holds | Name; the description as the source gave it (GitHub's repository description, or Google's description of the page), up to 300 characters, marked with where it came from; type and tags when known; the mod's address; the site's name; the author's name where the source gives one, **always as a link to their profile on that site**; when it was referred and last checked |
| What it never holds | Files, pictures, the author's full page text, or anything behind a sign-in. A referral has no card picture; a plain card says **Referred · on GitHub**. A picture comes only when the author claims the referral and gives one |
| On the website | Cards and search like other mods, marked **Referred**; the page: the description with its source ("From GitHub" or "From Google's results"), **Get it on <site> ↗** (a plain link, so the author's site gets the visit and the credit), the author's link, "EDGEmods refers you to this mod on <site> (since <date>). Is this your mod?". No Download, no Install, no reviews (reviews need a download through EDGEmods) |
| The author's say | **Is this your mod?** lets the author claim it (by a sign-in that proves the site's account: GitHub now; others where the site allows it) and then edit it, publish it properly on EDGEmods, or remove it. A removal request is honoured at once, and the author or the site can be put on a **do-not-refer** list the assistant checks first |
| Who makes them | Admins, and people an admin allows. An assistant through new tools (`mods_refer_check`: is it referred already, is its author or site on the do-not-refer list; `mods_refer`: make referrals), with a VS Code question naming every referral before any is made, as publishing has |
| Keeping them true | A referral whose page is gone or moved is marked and hidden after a few failed checks; the hourly index checks a few each run (GitHub through its API; other pages by a plain request for the address, nothing more) |

#### From the web: live search cards (Proposed, the owner's idea, 2027-01-01)

"We search Google and dynamically build the mod card results and there is no mod page." An option beside stored referrals, for the owner to decide.

| Point | Proposed |
|---|---|
| What it is | Below the website's own results, a **From the web** row of cards built for that search: the result's title, its description as the search engine gave it, the site's name. A click goes straight to the author's page; nothing is stored, there is no page on EDGEmods, no score and no Install |
| How results are got | Only through a paid search API: scraping Google's result pages is against Google's terms, and Google's and Bing's own web search APIs are closed (below). The key lives on the server, as other secrets do |
| Filters | The query is narrowed to Cyberpunk 2077 mods; `nexusmods.com` and the do-not-refer list are taken out as the cards are built; adult results follow the visitor's setting where the provider offers safe search |
| Cost and speed | Each search costs money ($1 to $8 per thousand, below) and adds a little delay, so the row loads after the page, and the same query is cached for an hour (the providers' terms, below). Signed-in visitors only, or a daily cap, to keep the bill known |
| How it meets stored referrals | A card can be turned into a stored referral by an admin or an assistant with one click, which then gets a page like any referral |
| For the owner | Whether to build it; which search API; the daily cap |

**Stored cards first, live search later (the owner, 2027-01-01):** "store the perplexity results and our own search box searches only what we've stored and not pass through the perplexity until we figure how to add that as a paid tier in the subscription plans"; "We can move forward with storing them and I will get clarification before we go live."

| Point | Decided |
|---|---|
| What is stored | One card per web page: its address, title and description as the search gave them, the site's name, the taxonomy entry or entries it was found under, when it was first and last seen. No page text, no pictures. In `site.db` (`web_cards`, with FTS5 over title and description) |
| How it fills | A scheduled job runs one Perplexity Search query per taxonomy entry (below): "Cyberpunk 2077" plus the entry's words plus "mod". Results from `nexusmods.com`, from the do-not-refer list and (with the adult setting) adult pages are dropped before they are stored, and again when shown. A card not seen for a few runs is hidden, then removed |
| Cost | 66 subcategories plus one search per type: 80 searches a run, about $0.40; weekly, about 350 a month, under $2; daily, about $12. Weekly to start |
| What visitors search | Only the stored cards, through the site's own search box and the browse filters (a type and subcategory pick the entries' cards). No visitor search reaches Perplexity |
| Live search | Later, as part of a paid subscription tier (with R3f), passing a visitor's own words to Perplexity. Mods stay free to download: this is a search feature, not a paywall on mods |
| Before it shows on edgemods.ai | The owner asks Perplexity whether keeping results and searching them on our own site is allowed (its terms grant display "solely within the Customer Applications" and say nothing on keeping results). Until then it runs on a PC's site only |
| Exa | Out: its Terms of Service, 4.2(a), forbid copying, storing, displaying or publishing anything obtained through it without written permission, beyond a browser's temporary cache |

**WC1 built 2027-01-01** (the owner: "We can move forward with storing them"; EDGEweb's night run): the store and the job, no page yet.
- **The taxonomy** as one file, `packages/format/src/taxonomy.ts` (`TAXONOMY`, `subcategoriesOf(type, tags)`, `searchQueries()`), with `test/taxonomy.test.mjs`: every type, tags the format accepts, a mod's subcategories from its tags.
- **The store:** `packages/server/src/webcards.ts`, site.db migration 15 (`web_cards`, `web_card_entries`, `web_cards_fts`), `WebCards.record()` (kept, left out with why, missed runs: hidden after 3, removed after 6) and `search()` (words, entries, a type taking its subcategories).
- **The client:** `searchWeb()`, Perplexity's `POST https://api.perplexity.ai/search` (read from its API reference that day: `query`, `max_results` up to 20, `search_domain_filter` with `-nexusmods.com`; no safe-search setting, so the site's own adult words leave such pages out).
- **The job:** `packages/server/bin/edgemods-webcards.mjs fill [--dry-run] [--entry] [--max]` and `list`; `EDGEMODS_PERPLEXITY_KEY`, `EDGEMODS_WEB_BLOCKED` (the do-not-refer list). `fill --dry-run` lists the 80 queries and the cost, sending nothing.
- **Tested** against a stand-in for Perplexity (`test/webcards.test.mjs`); no live call made. Next, WC2: the cards on the website's search and browse pages behind `EDGEMODS_WEB_CARDS` (off on edgemods.ai until Perplexity's answer), and the do-not-refer list in Admin. The key and the first live run are the owner's.

#### The taxonomy (Proposed, the owner, 2027-01-01)

"This probably means we need to come up with a lexicon of common mod categories" that "might need to grow into a simple taxonomy", "for example Clothing->Shoes, Clothing->Jackets". Two levels: the format's 14 mod types, then subcategories, each with the words players search with. Each subcategory is one scheduled search, and the same list can become the site's subcategory filter and suggested tags later. It lives in one file when built (`packages/format/src/taxonomy.ts`), as the format's other lists do.

| Type | Subcategories (search words) |
|---|---|
| Clothing | Jackets (jacket, coat) · Tops (shirt, top, hoodie) · Pants (pants, jeans, shorts, skirt) · Shoes (shoes, boots, sneakers, heels) · Outfits (outfit, full outfit, set) · Headwear (hat, cap, helmet, mask) · Glasses (glasses, visor, goggles) · Jewellery and accessories (jewellery, earrings, necklace, gloves, bag) · Armor and netrunner suits (armor, netrunner suit) |
| Characters | V's body (body, body mod) · Faces and hair (face, hairstyle, hair, beard) · Eyes (eyes, eye colour) · Tattoos and makeup (tattoos, makeup, nails) · Character presets (character preset, V preset) · NPC appearances (NPC appearance, Judy, Panam, Johnny) |
| Weapons | Guns (pistol, revolver, rifle, shotgun, sniper) · Melee (katana, blade, knife, blunt weapon) · Smart and tech weapons (smart weapon, tech weapon) · Iconic weapons (iconic weapon) · Weapon looks (weapon skin, weapon appearance) · New weapons (new weapon) |
| Vehicles | Cars (car, new car) · Motorcycles (motorcycle, bike) · Flying (AV, flying car) · Vehicle looks (car paint, vehicle skin) · Handling and driving (vehicle handling, driving) · Garage and summoning (vehicle summon, garage) |
| Gameplay | Combat (combat, enemies, AI) · Cyberware (cyberware, implants) · Quickhacks (quickhack, netrunning) · Perks and skills (perks, skills, attributes) · Loot and economy (loot, money, vendors) · Crafting (crafting, upgrades) · Police and wanted (police, NCPD, wanted level) · Stealth (stealth) · Difficulty and balance (difficulty, balance, rebalance) |
| Visual | Lighting and weather (lighting, weather, night) · Graphics presets (ReShade, graphics preset, ray tracing) · Textures (textures, HD textures) · Effects (effects, particles, blood) · Photo mode (photo mode, poses) |
| World | Apartments and housing (apartment, house, player home) · Locations and interiors (location, interior, new area) · Crowds and traffic (crowds, traffic, NPCs) · Props and furniture (props, furniture, decor) |
| Quests | New quests (new quest, questline) · Dialogue (dialogue, conversations) · Romance (romance, relationship) · Story changes (story, ending) |
| Audio | Radio and music (radio station, music) · Sound effects (sound, sound effects) · Voices (voice, voice over) · Ambient (ambience) |
| UI | HUD (HUD, minimap, crosshair) · Menus and inventory (menu, inventory, UI) · Fonts and text (font, subtitles) · Map (map, fast travel) |
| Utility | Frameworks (Cyber Engine Tweaks, RED4ext, ArchiveXL, TweakXL, Codeware, redscript) · Fixes and patches (fix, bug fix, patch) · Performance (performance, FPS) · Saves and tools (save editor, tool, mod manager) |
| Modding resource | Templates and bases (template, base mesh, resource) · Modding tools (modding tool, WolvenKit) |
| REDnode | Overlay apps (overlay, in-game app) · HUD widgets (HUD widget) · Node mods (Node mod) |
| Other | (one query: "Cyberpunk 2077 mod") |

**A subcategory is optional (the owner, 2027-01-01):** "A mod doesn't need to use a sub-category, they can just tag Clothing if that's what they want and probably when there is no appropriate sub-category." A mod's type alone is enough; a mod with no subcategory shows under its type and in every filter for the type, not under any subcategory. The scheduled searches keep one query for each type on its own too ("Cyberpunk 2077 clothing mod"), so the cards that fit no subcategory are found.

**Subcategories come from tags (the owner, 2027-01-01, "Go with your recommendation"):** no new field in `edgemods.json`. Each subcategory has one or more tags of its own (Clothing › Shoes: `shoes`, `boots`, `sneakers`); a mod of that type carrying one of them shows under the subcategory, and a mod can be under several. The format's tag rules stay as they are. The Publish form and Edit the page suggest the type's subcategory tags, so a modder picks one with a click.

Open for the owner: the entries themselves (add, merge, rename).

**For a later look: a short Claude call (the owner, 2027-01-01, "something to keep in the notes for a later look"):** not built; exact tag matching and each subcategory's list of like words come first. Two places a cheap model could help, each with the owner's go first:
- Web cards found by a type's own search have no tags: one call per new card, in the scheduled job (never per visitor), could place it under a subcategory from its title and description. Look once stored cards exist, at how many sit under a type with no subcategory.
- At publish time, a suggestion of subcategory tags from the mod's name and summary, pre-selected for the modder to confirm or change, never set by itself (AI stays optional).

**Stored referrals wait on this (the owner, 2027-01-01):** "If the AI category search ends up working well then we might not need the mod referral registration." RF1 and RF2 wait until From the web can be tried; they may be dropped.

**Category searches by meaning (the owner, 2027-01-01):** the AI search services are worth paying for if a browse filter can become a plain-words query ("Clothing" becomes "Cyberpunk 2077 clothing mods") that the service narrows on its side. The site's type filter maps to such a query, one per type, with the visitor's words added.

**The search APIs (checked 2027-01-01 from the providers' own pages; quality untested, prices as listed that day):**

| Service | Open to new customers | Per 1,000 searches | Showing results on our site | Keeping results | Leaving out nexusmods.com | Narrowing by meaning |
|---|---|---|---|---|---|---|
| Google Custom Search JSON API | No: closed, ends 2027-01-01 | | | | | |
| Bing Web Search | No: retired 2025-08-11 | | | | | |
| Vertex AI Search (Google) | Yes | $4 (website search needs Enterprise); 10,000 free a month | Unverified | Unverified | Searches only a list of up to 50 sites, not the web | Yes, within its list |
| Exa | Yes | $4 to $7; $10 free a month | Unverified: the terms are a PDF not yet read | Unverified | Yes, exclude list | **Best**: neural search, a query that describes the page wanted |
| Perplexity Search | Yes | $1 to $5 | Allowed in our own app (its terms) | Not addressed | Yes, up to 200 allow or deny entries | Good: plain-words queries |
| You.com Search | Yes | $5 | Unverified | Unverified | Yes, up to 5,000 excluded | Good: plain-words queries |
| Tavily | Yes | $5 to $8; 1,000 free a month | Terms silent; use in our apps allowed | Not addressed | Yes, up to 150 excluded | Good: built for questions |
| Brave Search API | Yes | $5; $5 free a month | Allowed; attribution optional | Only for the moment it is used | `site:` and `-word` in the query | No: keywords only |
| Mojeek | Yes | £2 to £3 | Allowed, no attribution | 1 hour (Startup), any time (Business) | Operators | No: keywords only |

Left out: **Kagi** (its search is said to use scraped Google results through third parties, the terms problem we avoid, unless Kagi says in writing its API serves its own index) and services that resell Google's or Bing's results.

What follows from it:
- **The pick, proposed:** Exa for the category rows (true meaning-based search, exclude list, an adult filter), once its terms are read for showing and keeping results; Perplexity Search as the plain search or the fallback (its terms allow showing results in our own app; it has no adult filter, so the site filters). Brave is the fallback if both fail on terms.
- **Cache for an hour, not a day,** until a provider's terms allow longer: Brave allows only use of the moment, Mojeek's Startup plan one hour.
- **Leave out Nexus twice:** in the call, and again on the server, since some services loosen a filter when nothing matches.

### 2. Hosted mods: uploaded to EDGEmods, kept in S3

A mod with no GitHub repository: the modder uploads its zips to edgemods.ai, which keeps them in S3. Downloads are a short-lived S3 address made on the fly; free accounts go through the rate-limited endpoint, subscribers straight to S3.

| Point | Decided |
|---|---|
| Where the files are | A private S3 bucket of their own (proposed `edgemods-files`, the owner's AWS account, encrypted, no public access, versioning on), keys `mods/<mod>/<version>/<file>`. The server writes with its own AWS role; nothing else reads it |
| The mod's record | What a repository's `edgemods.json` says, kept in `site.db` instead (the same fields and checks, `packages/format`), with the page written in the website's editor and its pictures in S3 too. **Upkeep without a release** holds here as well: details and page change at once; a release is a new version with its files |
| Publishing | The same Add a mod steps with a **Host it on EDGEmods** choice instead of a repository: details, card, page, then the zips, uploaded straight to S3 from the browser or the extension through a presigned upload (so large files never pass through the server), then Publish |
| The release check | The same checks and ClamAV scan on GitHub's runner, which gets a presigned download address for each file (valid for the run only). A hosted mod shows "Checking files" until it passes, as others do |
| Downloads | `/download/<mod>/<version>/<file>` as today, counted the same. **Subscribers**: a redirect to a presigned S3 address valid for a few minutes, the file name set, so the browser just downloads. **Free**: nginx streams it from S3 at the free speed (`X-Accel-Redirect` to an internal location with `limit_rate`, as GitHub downloads go now). Until the subscription exists (R3f), everyone gets the free speed |
| What stays free | As decided: every hosted mod downloads and installs for free; the subscription buys speed only (CD Projekt RED's guidelines) |
| Limits and costs | A per-file size limit (proposed 2 GB, as GitHub's) and a per-modder space limit, the owner's to set; S3 charges for storage and, more, for downloads out: **the owner's cost to weigh** (CloudFront in front is possible later) |
| Rights | The uploader confirms the files are theirs to share; the terms page says how a takedown is asked; an admin can pull a hosted file at once |

### 3. The extension: a Project view, and publishing the open project

| Point | Decided |
|---|---|
| The Project view | A view in EDGEmods' side bar, **Project**, showing the REDcode project open now (REDcode's API: `project()`, `onDidChangeProject`): its name and mod name, folder, the last pack (when, size, the archives), whether it is on GitHub, and whether it is on EDGEmods (and as which mod, with its version and Checking files or Live). Buttons: **Pack** (REDcode's `pack()`), **Publish...**, **Open in REDcode**. Without REDcode or a project: says so, with the way to open one |
| Publish... | Opens the Publish form **filled in from the project**: the mod id and name from the project's mod name, the version one up from the last (its changelog or tags), the summary from the README's first paragraph, the type guessed from the project's files (meshes, materials, scripts), the license from LICENSE, the card from a picture in the project, the packed zip as the required file. Everything stays editable; nothing is sent until the modder presses Publish and says yes |
| Where it goes | The modder picks **Publish through GitHub** (as today: the folder to GitHub, then the Add a mod steps) or **Host it on EDGEmods** (section 2, once built) |
| Packaging for EDGEmods | The release zip is REDcode's packed output laid out as the game folder, and only that. For the repository (the GitHub way): `source/raw` left out (as decided), and also `*.log` files, WolvenKit's and REDcode's own state (`*.cpmodproj.user`, `.redcode/`, `packed/`), OS files (`Thumbs.db`, `.DS_Store`), the extension's own notes; all written into `.gitignore` after showing the modder the list. For a hosted mod, only the zips go; the project never leaves the PC |
| For assistants | `mods_project`: the open project as the view shows it; and `mods_publish` opening the filled form for it |

### Slices

| Slice | What | Its test |
|---|---|---|
| PV1 | The Project view and Publish... filled from the project, through GitHub, with the packaging rules | Automated with stand-ins for REDcode; the owner's hand test on a real project |
| RF1 | Referrals: the record, the website's cards and page, the admin's and the assistant's tools, the do-not-refer list, **Is this your mod?** with removal | Automated; the owner refers a few mods by hand, then through an assistant |
| RF2 | Claiming by the author, and the periodic checks | Automated; a real claim |
| HS1 | Hosted mods: the bucket, presigned uploads, the record in `site.db`, Add a mod's **Host it on EDGEmods**, the release check from S3 | Automated against a stand-in S3; then on the server with the owner's bucket |
| HS2 | Hosted downloads: presigned redirects and nginx's free speed from S3; the extension's **Host it on EDGEmods** | Automated; a download at each speed once R3f exists |

**PV1 built 2027-01-01** (the owner: "Yes"):
- **The view:** `extensions/edgemods/src/project.ts`, **Project** under Mods in EDGEmods' side bar, a tree of lines: project, mod name, version, folder (reveals it), last pack, archives, what it looks like, on GitHub, on EDGEmods (asked only when signed in; Refresh asks again), and what is left out when published. Buttons: Pack, Publish the Project..., Open in REDcode, Refresh. Without REDcode or a project, a welcome text with Get REDcode, or New Project... and Open REDcode. REDcode only through its API (`project()`, `onDidChangeProject`, `pack()`, `revealInProject`), no dependency on it.
- **The reading:** `src/core/project.ts` (no VS Code): the `.cpmodproj` (version, author, description), README's first paragraph, LICENSE as an SPDX id, CHANGELOG.md's newest release, `edgemods.json` if there, the packed folder, a picture named card, cover, banner, thumbnail or preview, and the type guessed from the files.
- **Publishing it:** EDGEmods: Publish the Project... runs the same steps as Publish this folder as a mod; any publish of the folder REDcode has open gets the project's part, so the command, the link from `mods_publish` and the view agree. Before the folder goes to GitHub, the list of what stays out (`PACKAGING`: `source/raw/`, `packed/`, `*.log`, `*.cpmodproj.user`, `.redcode/`, `.wolvenkit/`, `Thumbs.db`, `Desktop.ini`, `.DS_Store`; only what the folder has) is shown and written into `.gitignore` on the modder's yes. A pack older than the project's files is offered a Pack; the pack is zipped (fflate 0.8.3; archives stored, text deflated) into the extension's storage as `<ModName>-<version>.zip`, laid out as the game folder, and heads the Publish tab's file list as "Zipped from the pack", added with one click. The form is filled from the project only over the draft's weak values (empty, the name guessed from the repository, type `other`, a lower version); the card picture is sent when the draft has none; a message says what was filled from where.
- **For assistants:** `mods_project` (the broker's `project/read`), read-only.
- **Tested:** `test/project.test.mjs` (15), `mods_project` through the stand-in broker; a real project (EDGEhack_Test1) read and its pack zipped by script. The owner's hand test is `docs/testing.md` test 15.

### Answered by the owner (2027-01-01)

| Question | Answer |
|---|---|
| Which sites referrals may point to, and how they are read | GitHub (its API) and Google's results (link, name, description as given). Never Nexus Mods |
| Pictures on referrals | None until the author claims it |
| The bucket, its region, the per-file and per-modder limits | `edgemods-files` beside the server's region; 2 GB a file; the per-modder space limit still to set when HS1 is built |
| The order | PV1 first, then RF1 (now waiting on From the web), then HS1 and HS2 with R3f |

## News and Trending (the owner, 2027-01-02; built the same day)

The owner: a new section below Recently updated on the home page, with two columns, "03 News" and "04 Trending". News: up to 5 links to stories; a News link in the header row opens the News page, a card for each story, each linking to the story's own page. Trending: up to 10 mods with the most downloads over the past 7 days.

| Point | Built |
|---|---|
| Who writes news | EDGEmods' admins, in **Admin › News** (the session's pick, as the owner named no source): title, summary (the card's and the home column's words, up to 300 characters), the story in markdown (up to 40,000 characters), one picture (PNG, JPEG or WebP up to 5 MB, checked by its bytes). A story is a draft until published; back to a draft or deleted (with a box to tick) at any time; every action in the log |
| Where it shows | The home page's **03 News** (the 5 newest, date and title); `/news`, a card each (picture, date, title, summary, Read the story), 12 a page; `/news/<slug>`, the story (its address made from the first title and kept through edits). A draft's page is for admins only, marked as a draft; others get not found |
| Safety | The story's text goes through the indexer's `renderMarkdown`, as strangers' pages do: no scripts, no pictures from other sites, headings a level down under the page's title. Everything else through the escaping template |
| Trending | **04 Trending**: the 10 mods with the most downloads in the last 7 days (a download counts once per person, file and day, as every count on the site), only mods that show, under the same rule (`shownSql`) and the adult setting |
| Recently reviewed | Becomes **05** |
| For assistants and the extension | `GET /api/v1/news`, `/api/v1/news/<slug>`, `/api/v1/trending`; MCP tools `mods_news` (the list, or one story's text fenced as data) and `mods_trending` |
| Code | `packages/server/src/news.ts` (site.db migration 16, `news`; pictures in `<data>/news/`), `src/pages/news.ts`, `Catalog.trending()`, the routes in `app.ts`, `public/site.css`; tests `test/news.test.mjs`; the extension's `src/core/tools.ts` and `src/mcp.ts` |

Later, if wanted: the extension's side panel showing Trending and the news; an RSS feed of the news.

## Upkeep without a release (the owner, 2027-01-01; built the same day)

The owner: "A new commit to edit the edgemods.json file should not count as a new release because a modder needs to manage the release of the mod itself and version separate from minor commits to readmes and metadata files … people don't really think that way in their heads." So a release is the modder's own act (a `v<version>` tag with its files), and commits between releases are upkeep that shows at once.

| From the default branch's newest commit (upkeep, no new version) | From each release (changes only when the modder releases) |
|---|---|
| The page and its pictures, **name, summary, type, tags, links, credits, card, gallery** (from its `edgemods.json`) | **Version, files, requirements, license, game version** |

| Point | Built |
|---|---|
| The indexer | Reads `edgemods.json` at the default branch's newest commit (`packages/indexer/src/build.ts`, the mod's *face*). A good one (valid, the same id, the owner as author) gives the face; one with problems is recorded as a problem and the newest release's face stays. **Adult** counts if the face or the newest release says so, so marking a mod adult takes effect at once |
| Edit the page | The website's **Edit the page** also edits the name, summary, type, tags, links, adult and the card, when the default branch's `edgemods.json` is good. **Save** makes one commit: the page, its new pictures, `edgemods.json` with only the face changed, a new card, and the pictures in `images/edgemods/` the page no longer shows taken away. The message says "Update the mod page and details on EDGEmods"; no release |
| For assistants | `mods_page_read` and `mods_page_edit` (through the broker, as publishing): VS Code shows what changes, with **Show the Page**, and commits only after **Save**. Pictures from this PC are put in the page by file name |
| The extension's API | `POST /api/v1/publish/edit/start`, `GET`/`POST /api/v1/publish/<draft>/edit`; the card and pictures through the draft's existing steps |

Tested: `packages/indexer/test/build.test.mjs` (the face from the head, a broken head said), `packages/server/test/publish.test.mjs` (the details and a removed picture in one commit with no release, wrong details refused), `publish-api.test.mjs`, the extension's `assistpublish.test.mjs`. Hand test 14.

## Publishing through an assistant (the owner, 2027-01-01; built the same day)

The owner: "the EDGEmods extension MCP server needs to be able to publish mods so that I can point an assistant at my repos and it will publish them to EDGEmods under my sign in and add the metadata json to each repo". So an assistant fills in the website's Add a mod steps for each repository and asks for the Publish. Their yes stays in VS Code, as the project's rule has it: publishing under someone's account needs their clear yes at the time.

| Point | Built |
|---|---|
| The sign-in | The MCP server runs outside VS Code and never holds a token. It asks the extension through the **broker** (`core/broker.ts`, copied from EDGEdb's DB5): a local HTTP server on 127.0.0.1, a token new at each start, in `%APPDATA%\Edgemodders\edgemods\broker.json`. The extension does each step with its own sign-in (`src/assistants.ts`) |
| The tools | `mods_publish_status` (GitHub login, the repositories the App reaches, drafts); `mods_publish_prepare` (per repository: details, requirements, card, files from this PC or from its GitHub releases, the page as markdown or the README; answers each draft's readiness, what to fix, and the `edgemods.json` Publish would commit); `mods_publish_confirm` (publishes ready drafts). `mods_publish`, the hand-over to the Publish tab, stays |
| Two yeses | **Prepare**: a modal naming every repository and every file from this PC, before anything is sent (files go to a draft release only the repository's people see). **Publish**: a modal naming each mod, its version, files, and what is committed (`edgemods.json`, `edgemods/page.md`) and released. A no is told to the assistant; nothing else happens |
| Files from this PC | Only `.zip`/`.7z` for the release and PNG/JPEG/WebP for the card, by whole path, existing; checked before the question, so it lists only what would be sent and nothing else can leave the PC |
| Drafts | Publish names only drafts an assistant prepared in this VS Code window; a draft with errors is answered with them, not asked about |
| Needs | The GitHub App (MD13) and GitHub connected on the website, as the Publish tab does: the status tool says so with the links |

Tested: `extensions/edgemods/test/assistpublish.test.mjs` (the fields over a draft's own, the files' checks, both questions' words, the three tools through a stand-in broker, and "open VS Code" without one). The questions in VS Code and a real publish are hand test 13, after MD13.

## A mod's repository

**Decided:**

- The publishing form writes a metadata JSON file and a `README.md`, which the website renders as the mod's page.
- Releases carry version tags set by the publishing process. A release can hold several files.
- Each file has a role (required, optional, choose one and so on) and a free-text note. "Choose one" covers variants that override the same thing, such as different body meshes, so one mod offers options instead of becoming many mods.
- A mod lists its requirements, for the whole mod or for one file: other EDGEmods mods, or external links.
- An EDGEmods requirement is picked in the publishing form from a search box that filters as the modder types, then one of that mod's releases (its version tag). Some requirements pin a version. The choice is in `edgemods.json`, so installing can resolve the chain (the owner, 2026-10-17).
- External links are the modder's to own: no version, not scanned.

**Proposed:** the layout and every field of `edgemods.json` are on their own page, [the format](manifest.html), built in R1 for review.

## The mod's source, builds and releases

**Decided (the owner, 2026-10-18):**

- The repository holds the mod's source: the whole REDcode project, not only the files the website reads. Release files hold the built mod.
- Publishing turns the modder's own project folder into a git repository: `git init`, the EDGEmods files added, the first commit pushed to the new GitHub repository. From then on the folder is a managed checkout.
- The author keeps editing in that folder and commits and pushes with VS Code's Source Control, as any developer would.
- Other modders can propose changes to a mod by pull request, which the author reviews and merges.
- Nothing is released automatically. A push or a merge never makes a release; the author says when a version is ready.
- **Game files in the repository (the owner, 2026-12-10).** The whole project stays in git, `source/archive` included: it holds the same edited game files the packed mod hands out, as on Nexus. `source/raw` is left out by default: its exported models and textures (`.glb`, `.png`) are not in the packed mod and are usable outside the game. A modder can add their own files there on purpose. The Publish form says it plainly: "Your repository will hold the game files your mod changes, as the packed mod does. Exported models and textures stay on your PC." Edgemodders' own repositories keep their stricter rule, no game files at all (REDnode's session described HongKong's way on 2026-12-10: `tools/check-repo.mjs`, a build on the PC, `build.json` with SHA-256s). Raised because a takedown removes a whole repository and git history keeps every file; the extra risk is mostly in `source/raw`.

**Proposed:**

| Topic | Proposal | Why |
|---|---|---|
| Git | The extension works through VS Code's built-in Git extension (its API), so the folder appears in Source Control at once. Pushes are authenticated by the same VS Code GitHub sign-in. If Git is not installed, the form says so and links the installer before anything else happens | One sign-in; nothing to learn beyond VS Code's own buttons |
| What the first commit holds | The project (the `.cpmodproj` and `source/`), `edgemods.json`, `README.md`, `CHANGELOG.md`, `images/`, `LICENSE`, a `.gitignore` and the build workflow. The `.gitignore` leaves out `packed/`, REDcode's local state (`.redcode/`) and `source/raw/` (decided above). Before the first push and at each Release, a check like HongKong's `check-repo.mjs` stops on a tracked file in `packed/` or `source/raw/` and says why | The source, without build output, one machine's state or exported game assets |
| A folder already in git | Kept: the extension adds the EDGEmods files as a new commit, and adds the GitHub repository as `origin` if there is none. If `origin` already points to a GitHub repository the modder owns, the form offers to publish that one | Modders who use git already keep their history |
| Large files | Before the first push, the form lists any file over 50 MB (GitHub warns) and stops on any over 100 MB (GitHub refuses it), in plain words with what to do. Git LFS is not used at first: its free allowance is small (amount unverified). Later (the owner, 2026-12-10, not designed): files GitHub cannot hold go elsewhere, in EDGEmods' own AWS S3 or a third-party file host | A failed push halfway through publishing is the worst first experience |
| Builds on push | A push to `main`, and every pull request, runs a build check: pack, zip, check the zip. It never makes a release. The extension shows the result beside the mod in My mods; the zip is kept as a workflow artifact for a few days, for testers | The author and contributors find out at once if a change breaks the build |
| Releasing | The author clicks Release in the extension (or on their mod page). They pick the next version (suggested from the last), check the notes, which come drafted from the commits (see "The changelog"), and confirm the requirements. The extension writes the version into `edgemods.json` and the notes into `CHANGELOG.md`, commits, and pushes the tag `v<version>`. The tag starts the release build, which packs, zips, checks and makes the GitHub release with the files attached | One deliberate action; the tag's commit holds the matching `edgemods.json`, as [the format](manifest.html) requires |
| The changelog | `CHANGELOG.md` is in the first commit, and `edgemods.json` names it. It follows the changelog convention of every Edgemodders repo (the owner, 2026-10-19): a section per release, newest first, `## 1.2.0 (2026-10-19)`, with `## Unreleased` on top, and the lines grouped **New**, **Changed**, **Fixed**, **Other**. At Release, the extension drafts the version's notes (the owner's idea, 2026-10-19): the lines already under Unreleased (an author or contributor may write them as they go), then one line for each commit since the last tag that they do not cover, its first line; a merged pull request becomes one line, its title, with credit ("thanks to @name, #12"), instead of its commits; merge commits and earlier release commits are left out. Commit lines are put in a group by their words ("fix" to Fixed, "add" or "new" to New, the rest to Changed), and the author moves or edits them in the form, because commit messages like "update" are common. The extension renames Unreleased to the version and starts a new empty one. The same text is the GitHub release's description, and "Copy for Nexus" gives it as plain lines for a mod also on Nexus. AI can tidy the draft when the author asks, never by itself | The author writes nothing from scratch but still decides what players read. Contributors get credit without doing anything. The file is in the repository, so it can be corrected like any file |
| Release notes on the website | The indexer reads `CHANGELOG.md` from the default branch and takes, for each release, the section whose heading has its version, so a corrected note shows at the next index. A release with no section (made by hand) uses the GitHub release's description. Sections for versions not yet released are not shown. Markdown, sanitized like the README | One source for the notes, with a fallback |
| Requirements at each release | The Release form shows the requirements before the tag is pushed, so they are confirmed at every release, not only at first publishing. For each EDGEmods requirement it says when a newer release is out ("Core Library 1.3.0 is out; this mod needs 1.2.0 or newer") and offers to raise it; requirements can be added, changed or removed there too. It also suggests frameworks the files show the mod uses (an `.xl` file: ArchiveXL; `r6/tweaks`: TweakXL; `r6/scripts`: redscript; Cyber Engine Tweaks' or RED4ext's folders), as suggestions the author accepts or not. They go into `edgemods.json` in the release commit, so each tag keeps its own list. Changing them between releases is an ordinary edit that counts from the next release | Requirements change as a mod grows; a release is the moment they must be right |
| The shared build | The workflow file in each mod's repository is a few lines that call one shared, reusable workflow in the EDGEmods repository, pinned to a tag like `build-v1`. A fix for a WolvenKit or game change is made once, in the shared workflow, not in every mod | Most modders cannot fix a broken workflow; a shared one is maintained by EDGE |
| Packing on GitHub | A Windows runner downloads REDbridge's release and packs the project the way REDcode does. REDcode owns packing, so this needs a command-line pack from REDcode (a request issue), not a copy of its code. **Tested 2026-10-18** with the hand-run Pack test workflow (`tools/pack-test`), a project made from scratch, and REDbridge 0.10.0 on `windows-latest`: it packs with no game folder; the whole job took about a minute (installing .NET 10 about 30 s, the pack step 8 s). Without the game, WolvenKit compresses with `kraken.dll` instead of the game's Oodle library (which is the game's and cannot go on a runner) and warns that this "could cause errors". But the game's Oodle unpacked the runner's archive to the source's exact bytes (a 4.4 MB CR2W file, compressed to 348 KB). Not yet done: loading a runner-built mod in the game | Packing is REDcode's job; works on a runner |
| If the runner cannot pack | Release builds on the author's PC with REDcode instead, then pushes the tag and uploads the files itself. Everything after the build is the same | The release flow does not depend on the runner |
| Several files | A release can have several files (choose-one variants, optional parts). Which parts of the project go into which file is set in the publishing form and kept in the repository for the build (to be designed in R5) | |
| The zip's layout | Every release file is laid out as the game folder: `archive/pc/mod/…`, `r6/scripts/…`, `r6/tweaks/…`, `bin/x64/plugins/…`. REDcode's `packed` folder already is, so the build only zips it | What EDGEdeck, Vortex and Mod Organizer 2 install as it is |
| Checking the zip | The merge checks and the indexer's release checks look at the listing they already make: a zip with nothing under a folder a mod manager knows fails, with a plain message | Catches hand-made zips |
| Built from source | The shared build adds GitHub's build attestation to each file, which proves it was built by that workflow from that commit. The mod page shows "Built from source" when it is there | Trust: the download is the repository's code |
| Permissions | Adding the workflow file needs GitHub's `workflow` scope, asked with the others at the one sign-in | GitHub refuses pushes that touch `.github/workflows/` without it |
| Contributing | "Contribute to this mod" in the extension forks the repository into the contributor's account, clones it and opens it in REDcode. "Propose change" pushes their branch and opens the pull request. The contributor needs a GitHub account | Contributors stay in VS Code too |
| Reviewing a pull request | My mods lists the pull requests on the author's mods. "Try it" checks out the branch, packs it and installs it through EDGEdeck; "Merge" merges. GitHub holds the build check of a first-time contributor's pull request until the author approves it, which the extension also offers | The author never has to visit GitHub |
| Levels of publishing (later; the owner's note, 2026-12-10) | The modder chooses how much of the project goes in git. For example, scripts only (redscript, CET Lua, TweakXL, REDnode code), with the archives kept packed, never unpacked. EDGEmods' open source idea is about the scripting side of "source", not the edited game assets, which can be a grey area. **The owner, 2026-12-10:** a modder who keeps their archive's source out of the repository takes on building that archive themselves. Git and the build do not care either way: a packed `.archive` in the repository is a file like any other, taken into the zip as it is, the same as a third-party archive a mod needs to include already packed. So the repo check never stops on a packed archive, only on `packed/` and `source/raw/`, and the large-file limits (above) still apply. Until this is built, keep the shared build's steps separate (scripts, archive, zip), so a packed archive can stand in for the archive step | Modders pick their comfort with game assets |
| The "Updated" chip | The new release reaches EDGEmods through the repository's webhook (`release`). The indexer runs the release checks, records the version and date, and the card gets its "Updated" chip; players who have the mod see the update in the extension. A release made by a workflow does not start other workflows, but GitHub still sends the webhook | The same path for every release, however it was built |

## The website

**Decided:**

- The website lives at https://edgemods.ai.
- A Node service, an Express server as in TheLostRealms, in front of a `node:sqlite` database, backed up to S3 with Litestream.
- Anyone can browse anonymously: cards, search, sort, facets, and mod pages with their releases and files.
- Downloading, and seeing where a mod comes from (its GitHub repository), need a registered account. This is a **soft gate**, a reason to register, not access control: the registry and the mod repositories are public on GitHub.
- Likes are the website's own, one per signed-in account.
- Download counts are the website's own, not GitHub's release counts, which include bots.
- The look follows the EDGE house style (see [R0 research](research.html#house-style)).

**Proposed:**

| Topic | Proposal |
|---|---|
| Downloads | Every download, from the website or the extension, goes through one endpoint, like `/download/<mod>/<version>/<file>`, which counts it and serves it at the account's speed (see "Subscriptions and download speed"). Repeats from the same account are counted once per file per day. **Built 2026-11-21 (R3d):** `/download/<mod>/<version>/<file>` needs a sign-in (a visitor is sent to sign in and back to the mod's Files tab), serves only files of releases that show, counts in `site.db` (`downloads`, unique per person, file and day; a deleted account's rows lose their person but stay, so counts do not drop) and serves the file as `src/downloads.ts` says: `EDGEMODS_DOWNLOADS=redirect` (a PC) sends the browser to the file on GitHub; `nginx` (the live server) hands GitHub's signed address to nginx. Cards and mod pages show the count; Browse sorts by Most downloaded. The Account page's **Downloaded mods** tab (next to Liked mods; the owner, 2026-11-21) lists each mod with the version the person got, when, and "Newer version: x" when one is out, so it doubles as an update check |
| No limit on how many | **Decided (the owner, 2026-11-21).** There is no limit on how many mods an account downloads. A monthly limit for free accounts was built and dropped the same day: one that a subscription lifts could read as a paywall on mods, which CD Projekt RED's fan content guidelines forbid. Free downloads are limited in speed only |
| Images | The website serves cached copies of each mod's images and rewrites links to the repository on anonymous pages. Otherwise `raw.githubusercontent.com` addresses would show the origin. It also keeps the pages fast and sanitized |
| Sanitizing | READMEs are untrusted. Sanitize the HTML; show only the mod's own images |
| The index | `packages/indexer` builds `index.db` (built 2026-10-23, R3a). Each repository is found by GitHub's numeric id, so renames do not matter; one that is gone, private or owned by someone else drops off. Every release whose tag (`v<version>`), `edgemods.json` and attached files agree is kept, each with its own files, requirements and notes; other tags are ignored. The mod's name, summary, page and images come from the newest release that is not a pre-release, at its tag, so the page matches the download. A mod or release with a problem is left out, and the reason is kept for the admin page and My mods. Pages and notes are rendered to sanitized HTML when indexing: a fixed list of tags, no scripts, styles or frames, images only from the mod's own repository, and links into the repository sent through `/mods/<id>/source/…` so visitors do not see it |
| Which releases show | The index holds what GitHub has; whether a release passed the release checks is in `site.db`. The website shows a release only once it has passed, so the newest checked release is what players see |
| Search | In SQLite, with full-text search (FTS5) and facet counts. `node:sqlite` includes FTS5: checked 2026-10-22 on Node 24.11.1 (SQLite 3.50.4), with the `porter unicode61` tokenizer, prefix queries and `bm25` ranking. `node:sqlite` still prints an "experimental" warning on Node 24 |
| Caching | One cache module with a small interface (get, set with an expiry, delete, delete by prefix), kept in the service's memory at launch. It holds search and facet results (cleared when the index is swapped in), GitHub reads (cleared by the webhook), rendered READMEs and rate-limit counters. Redis (the owner's suggestion, 2026-10-18; agreed it waits until it is needed) replaces the memory store behind the same interface when it pays: when the service runs as more than one process, or the cache must survive restarts. The server runs no Redis today (checked in TheLostRealms' deploy files). Measure first: with one process and the database on local disk, SQLite answers most queries in milliseconds |
| Versions | The mod page's Versions tab lists every release, newest first, as rows that open to show what changed, the files with their download links, the requirements and the game version it was tested with, and "Install this version". Each release has its own files and requirements, from its tag. A release that failed the release checks is not listed. An older version stays downloadable while its GitHub release exists; if the author deletes the release, it leaves the list |
| Look | EDGEweb's `site.css` as the base: cut-corner card panels, yellow for active and primary, cyan for links, uppercase mono labels, dark only. The filter chips follow EDGEdeck's library view. The website's stylesheet is the prototype's; its fonts are served by EDGEmods itself, so pages load nothing from other sites |
| Pages (built 2026-10-23, R3b) | Built on the server as HTML (the owner's choice, 2026-10-23), so search engines and link previews read them; `packages/server`, Express 5. Every value is escaped by the page template unless it is the indexer's sanitized HTML. Pages work without JavaScript: filters are a form, tabs and pictures are links; `site.js` only improves them. A Content-Security-Policy allows only the site's own scripts, styles, fonts and images, no inline code, and no framing |

## Talking about a mod

**Decided (the owner, 2026-10-17):**

- Mods have comments on EDGEmods, and comments have likes.
- A mod page also has **Discussions** and **Issues**: simple renderings of the GitHub Discussions and Issues of the mod's repository, which EDGEmods reads and writes through the GitHub API.
- Reading GitHub fresh on each view is preferred, so EDGEmods does not keep a second copy, unless that makes pages slow; then webhooks and a local copy.
- **Modders never have to go to GitHub.** The EDGEmods extension and website do everything. The modder's GitHub sign-in authorizes what the extension needs to set up and manage the mod's repository; nothing else is installed or clicked on GitHub.
- **People stay on the website** (the owner, 2026-10-17). It renders Discussions and Issues, and anyone signed in with a GitHub account can post in them right there, in a box like GitHub's; the post appears on GitHub under their own account. The box says plainly that posting needs a GitHub account, and offers to link one. People choose how far into open source and git they go: EDGEmods comments need any account; opening issues and taking part in discussions needs GitHub.
- **The plain GitHub sign-in, for now** (the owner, 2026-10-17): it grants access to all of the modder's public repositories, not only the mod's, as many VS Code extensions already ask. If modders push back, EDGEmods moves to narrower access (see "Open questions").

**Proposed:**

A GitHub App cannot be installed silently: GitHub has no API that creates an installation, only its own install page (checked 2026-10-17). So EDGEmods uses no App on mod repositories. The modder's sign-in is the only thing they approve, once.

| Topic | Proposal | Why |
|---|---|---|
| The sign-in | The extension signs in to GitHub through VS Code's built-in GitHub sign-in, asking once for `public_repo` (create and manage public repositories, releases, discussions, pull requests), `write:repo_hook` (add a webhook) and `workflow` (add the build workflow file). GitHub shows one approval page as part of signing in; after that everything is silent. The token stays in VS Code; the EDGEmods server never holds it | One approval, which every GitHub sign-in shows anyway. A server that held modders' write tokens would be a target |
| Setting up the repository | When publishing, the extension creates the repository, pushes the project through git, turns on Issues and Discussions (Discussions are off on new repositories), makes the release and adds EDGEmods' webhook, through git and the API | The modder sees EDGEmods' form, not GitHub |
| The webhook | A repository webhook to `https://edgemods.ai/api/v1/github/webhook`, with a secret the server issues for that repository (each delivery is signed with it). Events: `issues`, `issue_comment`, `discussion`, `discussion_comment`, `release`, `repository`. GitHub sends a `ping` when it is added, so the server knows the webhook works | It replaces the App's webhooks, and the indexer hears of new releases at once instead of polling |
| No webhook | Things still work, a little staler: the cache expires after a few minutes, and the indexer also checks releases on a schedule. The mod's page in "My mods" says the webhook is missing, with a button to add it again. Not a merge check: the checks cannot see a repository's webhooks | Never block publishing over a convenience |
| Reading | Live from GitHub with EDGEmods' own token: Issues through REST, Discussions through GraphQL (GitHub has no REST API for them). A short cache in memory, dropped by the webhook. Conditional requests with ETags, which GitHub does not count against the rate limit when nothing changed. Which token (the registry App's, or another) is settled in R3 | Nothing kept on EDGEmods but a disposable cache. One token's limit (5,000 requests an hour) is shared by every mod, so caching matters; if it runs short, the local copy below |
| Speed | The mod page renders at once; the Discussions and Issues tabs load their content when opened. A cache hit is instant; a miss costs one GitHub call, typically well under a second (to measure in R3) | The slow part never blocks the page |
| If that is too slow | Keep a local copy, filled by the same webhook and a backfill when the mod is published. The webhook is needed either way, so this is a later step, not a different design | |
| Posting from the website | The first time someone posts, the website asks them to connect GitHub for posting: a separate GitHub approval for `public_repo`, so signing in with GitHub alone never grants write access. The server keeps that token encrypted in the database with a key from the server's settings (so the Litestream backups hold no usable tokens), uses it only to post what the person writes, and deletes it when they disconnect or delete their account. A token GitHub has revoked asks them to connect again | Posts appear under the person's own GitHub account. People who never post never grant anything |
| Linking GitHub | Someone signed in with email or Google links a GitHub account to their EDGEmods account (Auth0 account linking) from the post box or their settings | Their likes, comments and downloads stay one account |
| Posting from the extension | With the person's VS Code GitHub sign-in, as themselves | The token is already there |
| What the box can do | Discussions: reply, start a discussion (with the repository's categories). Issues: comment, open an issue. Markdown with a preview, as on GitHub. The modder also gets close, lock and hide on their own mod | Simple first; more of GitHub's features as people ask |
| Soft gate | Discussions and Issues are for signed-in people: they link to the repository and name its owner | The origin is behind sign-in |
| Sanitizing | GitHub's text is untrusted like a README: rendered and sanitized on the server; avatars and images through EDGEmods' cache | |
| Moderation | The modder moderates Discussions and Issues; the extension and website can show them the tools GitHub's API offers (close, lock, hide). EDGEmods' own comments are moderated by its admins and through reports | |
| The registry pull request | Publishing needs a pull request from the modder's account, so the extension silently keeps a fork of the EDGEmods repository in their account and opens the pull request from it. The fork is the one GitHub thing a curious modder might notice | GitHub only lets people without write access propose changes from a fork |

## Subscriptions and download speed

**Decided (the owner, 2026-10-18):** the website has a paid subscription, through Stripe. Accounts without one download through a rate-limited endpoint; subscribers get full speed.

**Proposed:**

| Topic | Proposal | Why |
|---|---|---|
| Free downloads | The download endpoint checks the sign-in, counts the download, then answers with nginx's `X-Accel-Redirect` to an internal location and `X-Accel-Limit-Rate` with the free speed. nginx passes the file through from GitHub to the player at that speed, with no copy kept (a disk cache can be added later if GitHub ever slows the server's fetches; it would not lower the bandwidth bill, which counts bytes leaving the server). GitHub's download link for a release file is a redirect to a short-lived signed address on its file host, and nginx does not follow redirects by itself, so the service asks GitHub for that address first and passes it to nginx; nginx connects with the host's name for TLS (`proxy_ssl_server_name on`). The internal location turns off nginx's response buffering (`proxy_buffering off`): with it on, nginx reads from GitHub faster than a throttled player takes the file and parks the difference in temporary files on disk, up to 1 GB per download by default, which would fill the disk after all. With it off, nginx reads from GitHub only as fast as the player receives. The service never handles the file's bytes on the server. On a PC, which sends downloads to GitHub instead, it passes a file on for Browser Deck's page, which may fetch from its own site only ([Browser Deck](browser-deck.html#built-2026-12-08-bd1-and-bd2), 2026-12-08) | A redirect cannot be slowed down, so free downloads must pass through the server; nginx does the streaming and the throttling, which it is built for |
| Subscribers' downloads | The same endpoint answers with a redirect to the GitHub release file. GitHub serves it at full speed from its own network | Full speed at no bandwidth cost to EDGEmods. Subscribers are signed in, so seeing GitHub's address breaks no soft gate |
| The free speed | Set in the server's settings, so it can change without a release. The number is the owner's choice | |
| In the extension | Installs use the same endpoint (the install plan's download links), so the same speed applies, and the progress bar says which. A free account's install suggests the subscription once, never during a download | One rule everywhere |
| Bandwidth cost | Free downloads leave the AWS server, which AWS charges for beyond a monthly free allowance (about 100 GB, then roughly $0.09 per GB: unverified, check against the bill). 10,000 free downloads of 50 MB is 500 GB a month. Subscribers cost nothing in bandwidth. The admin page shows the month's free bytes served | The cost grows with free use, not paid use, so it must be watched |
| Stripe | Stripe Checkout to subscribe and Stripe's customer portal to change or cancel; no card details reach EDGEmods. A webhook (`/api/v1/stripe/webhook`, its signature checked) records each account's subscription state in `site.db`. Each Stripe event is claimed once by its id before it is applied, as TheLostRealms' Portal does with its keys. Payment failures keep full speed until Stripe gives up, then fall back to free | Stripe holds the money and the cards; EDGEmods only knows "subscribed until" |
| What stays free | Every mod stays downloadable and installable for free, from the website and the extension. The subscription buys speed, not access. The files also stay public on GitHub, where anyone can download them at full speed; that is a soft gate, like sign-in for downloads | CD Projekt RED's Fan Content Guidelines allow no paywalls on mods (see [R0 research](research.html#legal)); Nexus Mods sells speed the same way for this game |
| Accounts | A fourth kind of account: Subscriber, a player or modder with an active subscription | |
| The account page | Decided (the owner, 2026-10-18): an Account page with the person's Auth0 profile and links to their billing and subscription on Stripe. Proposed tabs: **Profile** (name, verified email, sign-in methods and linking, posting to GitHub, download my data, delete account), **Liked mods**, **My mods**, **Subscription** (the plan and its state; Subscribe opens Stripe Checkout; "Manage billing and invoices" opens Stripe's customer portal, where card, invoices, plan changes and cancelling live), **Settings**. Profile changes go through Auth0's Management API from the server. Deleting an account cancels its Stripe subscription first. In the [prototype](prototype/me.html?as=modder). **Built 2026-11-21 (R3c), at `/me`:** Profile (name, email and whether it is verified, how they signed in, member since; a password email for email-and-password accounts through Auth0; Download my data as JSON; Delete account, which deletes the Auth0 user through the Management API first and only then the EDGEmods data), Liked mods, My mods (a GitHub sign-in's mods: live, waiting for checks, or hidden), Settings (adult mods). Two changes from the proposal: the name other people see is the username, kept on EDGEmods, not a name written to Auth0 (Auth0 overwrites a GitHub or Google profile's name at each sign-in, and that is often a real name); and linking sign-ins is left for later, so each sign-in method is its own account for now. Changing the email, posting to GitHub and Subscription are not built (Subscription is R3f) | Stripe and Auth0 already have the hard pages (cards, invoices, passwords); EDGEmods links to them instead of rebuilding them |

## Accounts (Decided)

| Who | Signs in with | Can |
|---|---|---|
| Anyone | Nothing | Browse |
| Player | Any Auth0 account: email, Google, GitHub | Download, like, see a mod's origin, browse and install in VS Code |
| Modder | A GitHub account through Auth0, required for publishing | All of the above, plus publish and manage their mods; the extension shows their published mods |

A modder who signs in with email or Google can browse but does not see their published mods, which belong to their GitHub account. The tenants and their settings are on [their own page](auth0-setup.html) (2026-10-25): a development tenant now, a production tenant at R3h; the website as a Regular Web Application with a client secret and PKCE; the GitHub connection asking only `read:user` and the email; the server's Management API access limited to `read:users`, `update:users` and `delete:users`.

**Proposed**, following TheLostRealms (details in [R0 research](research.html#thelostrealms-auth0-code)):

| Part | Proposal |
|---|---|
| Website sign-in | Auth0 Universal Login, authorization code with PKCE and the client secret, done by the server, as TheLostRealms does. **Built 2026-11-21 (R3c):** the sign-in page offers GitHub, Google and email (each opens Universal Login on that connection); the state, nonce and PKCE verifier ride in a 10-minute cookie signed with `EDGEMODS_SESSION_SECRET`, so nothing is held in memory; the ID token is checked by `src/jwt.ts` (RS256 only, issuer, audience, expiry, nonce; the tenant's keys cached for 10 minutes and fetched again for a new key id). Sign out ends the session and Auth0's, so the next sign-in can pick another account |
| Sessions | An opaque session id in an HttpOnly cookie, stored in the database so sessions can be revoked. **Built:** 32 random bytes in `edgemods_session` (HttpOnly, SameSite=Lax, Secure on https, 30 days); `site.db` keeps only its SHA-256. Blocking a person ends all their sessions and refuses their next sign-in |
| People | **Built:** `users` in `site.db`, keyed by the Auth0 user id (`github|<id>`, `google-oauth2|…`, `auth0|…`), with the GitHub user id and login for a GitHub sign-in, the email and whether Auth0 verified it, the adult setting and a status. Admins are verified emails listed in `EDGEMODS_ADMINS` |
| Usernames | **Decided (the owner, 2026-11-21), built the same day.** Other people see a username, never a person's name or email. After the first sign-in, a page asks for one, with a free suggestion (a GitHub sign-in is offered its GitHub login). 3 to 20 characters: a to z, digits, `-` and `_`, starting with a letter or digit; plain letters only, so nobody can pose as someone with a lookalike letter. Unique whatever the capitals (Bob and bob are one username), enforced by a unique index in `site.db`, so two people can never hold the same one. Words that look official (admin, edgemods, the EDGE tools' names) are kept back, and so are the GitHub logins of modders with mods on EDGEmods, for those modders. A username can change once in 60 days (the first pick does not count, and changing only the capitals is not a change); one given up is held for 30 days, for its old owner only. `src/usernames.ts` |
| API | One check that accepts the website's cookie or the extension's Bearer token (an Auth0 access token, RS256, audience checked), with a same-origin check for writes through the cookie. **Built:** the cookie half, with the same-origin check on every write (likes, account changes, sign out) and `GET /api/v1/me`; the Bearer half (R4a, 2026-11-22), on `/api/` and `/download/` only: the token must be RS256 from the tenant, for the EDGEmods API, with the extension's application as its `azp`; a person seen first through a token is asked of Auth0's userinfo and kept in `site.db` like a website sign-in; a blocked account's token is refused. `GET /api/v1/auth` tells the extension the tenant, its client id and the API; `POST /api/v1/me/username` picks a username; a download through a token without a username answers `403 {"error":"username"}` |
| Extension sign-in | An Auth0 sign-in provider in VS Code: the system browser with PKCE, the answer coming back through VS Code's own link handler (`vscode://edgemodders.edgemods/auth`, or the editor's own scheme), so no local port is opened (the owner agreed, 2026-11-22; it replaces the loopback redirect first proposed); Auth0's Native application "EDGEmods for VS Code", with no client secret ([Auth0 setup, step 9](auth0-setup.html)); the refresh token, rotated at each use, kept in VS Code's secret storage. The server tells the extension its tenant and client id, so the extension needs only the site's address. The person chooses how to sign in, as on the website, so the extension and the website are one account (discussed with the owner, 2026-11-21). VS Code's own GitHub sign-in is never passed to EDGEmods: it is a key to the person's repositories, and someone who uses Google or email on the website would become a second account. When VS Code has a GitHub sign-in, the extension offers "Sign in with GitHub" first, as a shortcut. VS Code's GitHub sign-in is used for publishing only: pushing the mod's repository, and checking it is the same GitHub user as the EDGEmods account |
| Modder check | Publishing endpoints require an Auth0 user id from the GitHub connection, which carries the numeric GitHub user id. Before publishing, the extension checks that its VS Code GitHub sign-in is the same GitHub user |
| Code | Based on the Apache-2.0 sign-in in TheLostRealms' `Registry/`, with its notice kept. TheLostRealms' `Server/` files are under the Business Source License and are not copied. **Built:** `packages/server/src/jwt.ts` and `src/auth0.ts` are adapted from `Registry/admin-login.js` and stay Apache-2.0, with `packages/server/NOTICE` and `licenses/Apache-2.0.txt` |

### Connect Steam (built 2026-12-19)

Asked by the owner on 2026-12-19: show that a player owns Cyberpunk 2077, as evidence for asking CD Projekt RED about an editor in the browser that would need the game's files ([Editor](editor.html)). The owner will ask CD Projekt RED with either this check or a weaker one (checksums of the player's own game files), which is still stronger than none.

| Part | Built |
|---|---|
| Not a sign-in method | Steam signs people in with OpenID 2.0, which Auth0 does not support. A signed-in person connects Steam from the Account page's Profile tab (**Connect Steam**) |
| The proof | `/steam/connect` sends the browser to Steam's own page (`steamcommunity.com/openid/login`) with a return address carrying a state, kept in a sealed 10-minute cookie `edgemods_steam`. On the way back the server checks the answer (from Steam, for this return address, signed fields, under 10 minutes old) and asks Steam itself whether it is genuine (`check_authentication`); only then is the SteamID kept. A made-up SteamID is refused |
| The library | Steam's Web API with `EDGEMODS_STEAM_API_KEY`: `ISteamUser/GetPlayerSummaries` (the Steam name) and `IPlayerService/GetOwnedGames` (is app 1091500 there). Steam lists games only when the account's game details are public; otherwise the answer is "Steam did not show your games", never "no", and the page says how to make them public and **Check again**. Steam Family sharing, GOG and Epic copies do not count |
| Kept | site.db migration 13, `steam_links`: one Steam account per EDGEmods account, its Steam name, owns the game (yes, no, unknown), when checked. In **Download my data**; **Disconnect Steam** deletes it; deleting the account deletes it. The privacy draft says so |
| Code | `src/steam.ts`, the routes in `app.ts` (`/steam/connect`, `/steam/callback`, `POST /me/steam/check`, `POST /me/steam/disconnect`), the panel in `src/pages/account.ts`; `test/steam.test.mjs` against a stand-in Steam |
| Tried | On the live site 2026-12-19: the owner connected their Steam account, with `EDGEMODS_STEAM_API_KEY` set on the server, and it worked |
| Not yet | No API field or MCP tool reads it; nothing on the site needs it yet. Store checks for GOG and Epic are not possible for us as far as known (only a game's publisher can ask; unverified) |

### EDGEdb's sign-in (built 2026-12-24)

EDGEdb ([its repository](https://github.com/Edgemodders/EDGEdb), the game-file database) sits behind EDGEmods' sign-in and holds no accounts (the owner, 2026-12-24; the go for EDGEdb's DB2 the same day). Its design is in EDGEdb's `docs/design.md`, "Signing in". This changes R4a's choice that other extensions get no token: EDGEdb alone gets a pass of its own, never the EDGEmods token.

| Part | Built |
|---|---|
| The check | `GET /api/v1/edgedb/check`, which nginx asks before anything reaches EDGEdb (`auth_request`, EDGEdb's `deploy/nginx/edgedb.locations.conf`): 204 with `X-EDGEdb-User` (the user id) and `X-EDGEdb-Admin` (`1` or `0`), 401 for nobody, 403 for someone not allowed. A browser's session cookie counts, and so does an EDGEdb pass in `Authorization: Bearer edb_…`; the extension's own access token does not, and a bad token is not rescued by a cookie next to it. The token middleware leaves this one path alone |
| The pass | `POST /api/v1/edgedb/pass`, through the extension's access token only (a browser has its cookie): an opaque `edb_` key, 15 minutes, with EDGEdb's address (`EDGEMODS_EDGEDB_URL`, default `<public url>/edgedb`). Nothing else on the site takes it, so it cannot touch the person's account, and it cannot make another pass |
| Who | `EDGEMODS_EDGEDB_ACCESS`: `admins` (the default, while the site is private), `signed-in` or `off`. Besides the admins, EDGEdb's own allow list `EDGEMODS_EDGEDB_USERS` (email addresses, counted once Auth0 verified them; the owner's yes of 2026-12-28) lets someone in without EDGEmods admin rights: the database admin now, CD Projekt RED later. They get `X-EDGEdb-Admin: 0`, so the SQL console stays the admins'. Someone who may open EDGEdb sees **EDGEdb** in their account menu on the website. A blocked person's pass stops at once (the same rule as a session) |
| Kept | site.db migration 14, `edgedb_passes`: the pass's SHA-256, the person, made and ends; expired passes go when a new one is made, and one person keeps at most 20. In **Download my data**; deleting the account deletes them; the privacy draft says so |
| The extension | The `edgemods` authentication provider gives a session with the scope `edgedb` an EDGEdb pass as its `accessToken` (`src/core/edgedb.ts`, `PassKeeper`: kept until 5 minutes before it ends, one request at a time, forgotten at sign-out). VS Code asks the player once whether the EDGEdb extension may use their EDGEmods sign-in. Every other scope still gets an empty token |
| Code | `src/edgedb.ts`, the routes in `app.ts`; `test/edgedb.test.mjs`; the extension's `test/edgedb.test.mjs` |
| Tried | By script on 2026-12-24: this server's code (with the stand-in Auth0) issued a pass, nginx 1.30 with EDGEdb's snippet checked it here, and the real EDGEdb API answered; a player, an expired pass, the access token itself and nobody were refused. VS Code's prompt and the EDGEdb extension wait for EDGEdb's DB4 |

## Hosting

**Decided:**

- The EDGEmods service runs on the same server as TheLostRealms, and its databases are backed up by Litestream as TheLostRealms' are, with an EDGEmods entry added to the configuration.
- It is installed and updated the same way as TheLostRealms' services: one shell script that installs or updates the service, so every service on the server is handled alike.
- EDGEmods stays separate from TheLostRealms for now, but done identically: its own install script (not part of TheLostRealms' `Deploy/install.sh`), its own Litestream unit and config, and its own S3 bucket for backups.

**Proposed:**

| Topic | Proposal | Why |
|---|---|---|
| Litestream | A `litestream-edgemods` unit with its own `/etc/litestream-edgemods.yml`, pinned to the same Litestream version (0.5.17), written by EDGEmods' own setup step, which proves a sync reached the bucket before enabling it. It replicates `site.db` only. TheLostRealms' `/etc/litestream.yml` is not touched: its script overwrites hand edits | Separate, and identical in practice |
| Bucket | A new versioned, private, encrypted bucket for EDGEmods. Access through the server's instance role, no keys on disk: a policy statement allowing Put, Get, Delete and List on that bucket, and denying `DeleteObjectVersion` and turning versioning off, as TheLostRealms' `LitestreamReplication` policy does. The owner creates the bucket and the policy | A taken server can disrupt the backup but not destroy it |
| Install script | `sudo ./deploy/setup-edgemods.sh [--dry-run]`, written fresh to TheLostRealms' conventions (its scripts are Business Source License). Re-runnable: a rerun deploys the current commit and restarts. Preflight (root, systemd, Node 22.13+ for `node:sqlite`, a full checkout); service account `edgemods`; the app copied to `/opt/edgemods`; `/etc/edgemods.env` added from the example if missing and never overwritten; data in `/var/lib/edgemods` through the unit's `StateDirectory`; a hardened `edgemods.service` with `daemon-reload` when it changes; restart and prove `/healthz` answers; stop at the first failure and name it; ports read from the code | Every service on the server is installed and updated alike |
| Memory | Estimates, to measure in R3 (unverified): the Node service about 100 MB; the cache with a size cap from the settings (start at 128 MB, evicting the least used); SQLite's page cache a few MB per database; Litestream some tens of MB; nginx a few tens of KB per open download. So about 300 to 400 MB for EDGEmods at launch. What grows it: the cache cap (a setting), the number of free downloads open at once (nginx), and later Redis if it comes. The admin page shows the service's memory and the cache's size and hit rate, so a bigger machine is chosen from numbers | The owner can move the service to a machine with more memory when the numbers say so (the owner, 2026-10-18) |
| Deploy files | `deploy/` holds the script, the units, the env example, the Litestream config and an nginx snippet that a person includes (the live nginx config is never edited) | EDGEmods deploys without any change to TheLostRealms |
| nginx | The server's nginx is the proxy (the owner, 2026-10-18). The service listens on `127.0.0.1` only; nginx serves `edgemods.ai` over HTTPS and passes requests to it, with `X-Forwarded-For` and `X-Forwarded-Proto` (the service trusts them from the loopback proxy only, for rate limits and download counts). `www.edgemods.ai` redirects to `edgemods.ai`. Request size: nginx's default 1 MB, except the GitHub webhook (25 MB, GitHub's largest delivery) and the index handover (its own larger limit). Free downloads stream through nginx at a limited speed; subscribers' downloads are redirects to GitHub (see "Subscriptions and download speed") | One public door, as for TheLostRealms' services |
| Built (2026-11-22, R3h, not yet run on the server) | `deploy/setup-edgemods.sh`, `deploy/add-domain.sh`, `deploy/setup-litestream.sh`, the units in `deploy/systemd/`, `deploy/edgemods.env.example` and `deploy/nginx/edgemods.ai.conf`, as proposed in the rows here, with these choices: each commit is built in a temporary folder as the person running sudo, from `git archive` (local edits never ship), with `npm ci --ignore-scripts` for the server's four packages only, then copied root-owned to `/opt/edgemods/releases/<commit>`; `/opt/edgemods/current` is switched and the previous build put back if `/healthz` does not answer in 20 s; the first `index.db` is built by the script, as the service will not start without one; Litestream must already be at 0.5.17 (the script checks, it does not install). The steps, with the owner's part, are on the [Deploy](deploy.html) page |
| The domain script | `deploy/add-domain.sh [--dry-run]`, written fresh to TheLostRealms' `add-subdomain.sh` rules: DNS first (the name must already point at this server, or Let's Encrypt's check fails and rate-limits retries); one server block per name, reused if one exists; a new file in `conf.d` only, nothing else in nginx edited; `nginx -t` before every reload, and a block it wrote removed again if the test fails; the certificate from certbot `--nginx` with the HTTP-to-HTTPS redirect; then a check that `https://edgemods.ai/healthz` answers. Re-running after success does nothing | Repeatable, and nothing left broken; TheLostRealms' scripts are Business Source License, so not copied |

### Runners (Proposed)

The owner already runs a self-hosted GitHub runner on an AWS Linux server, to stay within GitHub's quotas. Standard GitHub-hosted runners are free and unlimited for public repositories, and EDGEmods and every mod repository are public, so quotas are not the reason to use it here; trust is.

| Job | Runs on | Why |
|---|---|---|
| Merge checks (`registry.yml`) and update checks (`release-check`) | GitHub-hosted, `ubuntu-latest` | They download strangers' files. A GitHub-hosted runner is a fresh machine for every job and is thrown away after; a self-hosted one keeps whatever a job leaves behind, which is why GitHub advises against self-hosted runners on public repositories |
| Mod builds (the shared build workflow) | GitHub-hosted, `windows-latest` | They run in the modders' repositories, which cannot use the owner's runner, and REDbridge is a Windows build |
| The index rebuild (goal 8) | The owner's runner, label `edgemods` | Started only by trusted events: a push to `main`, a schedule, or by hand; never by a pull request. It needs to reach the server's database |
| Pack test, App check, docs, tests | GitHub-hosted | Free, and nothing to protect |

| Topic | Proposal |
|---|---|
| Separate from the existing runner | A second runner on the same machine, in its own folder (`/opt/actions-runner-edgemods`), under its own service account, registered to the EDGEmods repository only, with the label `edgemods`. The owner's existing runner is not touched |
| Setup | `deploy/runner/`: a README and `setup-runner.sh [--dry-run]`, in the style of the server's install script: preflight, download GitHub's runner, register it with a token the owner pastes (never stored), install it as a service, prove it is online. Re-runnable |
| Where it runs | The same server as TheLostRealms and EDGEmods for now, likely separated later (the owner, 2026-10-18) |
| Handing over the index | The rebuild writes a fresh `index.db` in the runner's own folder, then sends it to the EDGEmods service over HTTPS (`POST /api/v1/admin/index`, signed with a shared secret). The service checks it opens and holds the registry's mods, then swaps it in; on any failure it keeps the old one. The same path on one machine or two, so separating the runner later changes nothing |
| What it needs | Node 24 and network access to the EDGEmods service, nothing else; no access to the service's data folder, no ClamAV, no 7-Zip, no WolvenKit |
| Workflow rule | A workflow that uses `runs-on: [self-hosted, edgemods]` has no `pull_request` or `pull_request_target` trigger. A test in this repository fails if one does |
| Built (2026-11-22, R3h) | `POST /api/v1/admin/index`: the body streams to a file beside the index; `X-EDGEmods-Timestamp` (within 10 minutes) and the body are signed together with `EDGEMODS_INDEX_SECRET`, its own secret, so an old index cannot be sent again; since 2026-12-19 `X-EDGEmods-Upload-Signature` signs the timestamp and the length alone and is checked before a byte is written, so a caller without the secret cannot make the server write anything, and one upload runs at a time (found by the server session); refused if it does not open, is another format, or shows fewer than half the mods that show now (from 4 mods on); every swap is in the audit log; SIGHUP (`systemctl reload edgemods`) reloads an index moved in by hand. `.github/workflows/index.yml` (push to `main` under `registry/`, hourly, by hand; off until the variable `EDGEMODS_SITE` is set) builds and sends it with `packages/indexer/bin/edgemods-index-send.mjs`. **It runs on GitHub's runner** (the owner, 2026-11-22): with the handover over HTTPS the rebuild no longer needs to reach the server's database, it reads only public repositories, and push and schedule runs are trusted events. **Installs and updates are done by the Claude session on the server, following [Deploy](deploy.html)** (the owner, 2026-11-22: "let's try using them first and resort to the GitHub runner later"). A runner on the server, which could also deploy each commit, is the fallback: a second runner registered to this repository only, under a user without root (it may write EDGEmods' code folder and run `systemctl restart edgemods`, nothing else), so a runner taken over reaches EDGEmods and never root or TheLostRealms. Not built; `EDGEMODS_INDEX_RUNS_ON` (`["self-hosted","edgemods"]`) would move the rebuild there. `packages/server/test/deploy.test.mjs` holds the workflow rule |


## Administration

**Decided:**

- The server's settings hold a list of admin email accounts, as in TheLostRealms.
- The server has an admin page for managing user accounts and mods: editing, removing, blocking and so on, simple at first. **Started 2026-11-21 (R3d):** `/admin`, linked from the account menu for admins only (verified emails in `EDGEMODS_ADMINS`), with an overview (mods live, accounts, this month's downloads, likes, the free speed) and the log of admin actions (`audit` in `site.db`: who, what, when, the change). Every change is checked same-origin. Mods, users, the blocklist and reports come in R3e.
- The blocklist is private. It lives in the SQLite database, where changes are transactional and take effect at once, backed up to S3 by Litestream.

**Proposed:**

| Topic | Proposal | Why |
|---|---|---|
| Two kinds of data | Two database files. `site.db`: users, sessions, likes, downloads, moderation, the blocklist, the audit log; backed up by Litestream. `index.db`: rebuilt from the registry and the repositories; no backup needed | A rebuild must not bring back a removed mod, wipe likes or touch the blocklist |
| Remove or hide a mod | A moderation status per mod (visible, hidden, blocked) that the indexer respects. Removing also opens a pull request that deletes the registry file | The registry on `main` is the source of truth; a removal only on the website would return on the next rebuild |
| Edit a mod | Admin overrides on top of the modder's metadata: tags, type, NSFW, featured. The modder's repository is never changed | The repository belongs to the modder |
| Block a user | Revokes their sessions and refuses sign-in. Blocking a modder also stops publishing: the merge checks ask the EDGEmods API whether the GitHub user or repository is blocked | The merge checks run on GitHub, not on the server |
| Admin sign-in | Verified emails on the list only; an empty list admits no one; a same-origin check on every admin action | As in TheLostRealms |
| Audit log | Every admin action, with who, what and when | Needed once there are several admins |
| Spot reviews | The admin page lists recently auto-merged mods, and later the agent review's results | The review after auto-merge |

**Built 2026-11-21 (R3e), agreed with the owner that day.** `/admin` has six tabs, each action a form that works without JavaScript, checked same-origin and written to the log:

| Tab | What it does |
|---|---|
| Overview | Counts, and the spot review: releases that show and no admin has marked reviewed, newest first, with Look and Reviewed (`spot_reviews` in `site.db`) |
| Mods | Every mod in the index, showing or not, searchable. One action per row with a private reason: Hide, Block, Show again; Mark 18+, Mark not 18+, 18+ as the modder says (`mod_overrides`; the site uses the override everywhere); Block the GitHub account; Block the repository |
| Users | Accounts, searchable. Block ends every session and refuses the next sign-in, with a private reason; Unblock. An admin cannot block their own account |
| Reports | Signed-in players report a mod from its page: a reason (does not work, malware, someone else's work, adult content not marked, something else) and an optional note; one open report per person and mod. Admins close each with a private note on what was done |
| Blocklist | GitHub accounts and repositories, added by name; GitHub gives the numeric id, which is what is kept, so a rename changes nothing. A blocked GitHub account's mods are hidden, its sessions end and it cannot sign in; a blocked repository's mods are hidden. Blocked EDGEmods accounts are listed here too |
| Log | Every admin action: who, what, when, the detail |

The merge checks' side: `POST /api/v1/blocklist/check` with `{ github, repo }` (GitHub ids), signed like check results (`EDGEMODS_CHECKS_SECRET`), answers `{ blocked, github, repo }`. The registry workflow starts asking it once the server is live (R3h); before that, every publish would fail. **Connected 2026-11-22 (R3h):** `packages/checks` asks it as the server answers (it was written in R2 for a proposed `GET /api/v1/registry/blocked`), and records a passing merge check with `POST /api/v1/checks` before the merge, so the release shows. Only a passing result is sent: a failing pull request may point at someone else's repository, and must not hide their release. Both run once the repository has the variable `EDGEMODS_SITE` and the secret `EDGEMODS_CHECKS_SECRET`; the variable without the secret stops the checks. **Not built, on purpose:** removing a mod from the registry (a pull request from EDGEmods' GitHub App, which needs the App's key on the server: R3h), and changing a mod's tags or type (search would need rebuilding around the change; the adult override covers the urgent case).

## The EDGEmods extension (Decided)

| Feature | What it does |
|---|---|
| Browse | The same cards, search, filters and mod pages as the website, in VS Code, from the website's API |
| Install | Installs a mod with its whole chain of requirements: the server assembles the chain, the extension downloads the files and hands each mod to EDGEdeck, which installs it into the player's loadout (see below) |
| Install from the website | **Decided (the owner, 2026-11-21), built on the website the same day:** a mod's page has two buttons. **Manual download** gives the file (or the Files tab, when there are several). **Mod manager** opens an `edgemods://install/<mod>/<version>` link, its own kind of link like Nexus' `nxm:` (which names Nexus files, so other managers could not use it for EDGEmods), and whichever mod manager registered for it installs the mod with its requirements. EDGEdeck registers for it next to `nxm:` links and passes each to this extension. The format and what a handler does: [Mod manager links](links.html). It replaces the earlier `vscode://edgemodders.edgemods/install` proposal, which only VS Code could answer |
| My mods | An explorer of the modder's published mods, from the website's API |
| Publish and manage | The publishing form: a new mod, an update, replacing files, changing the version, and other admin tasks |

The extension lives in this repository, beside the server, and its `.vsix` is published in this repository's releases. The extension and the server have separate versions and tags, so either can ship without the other (the owner, 2026-10-17):

| Tag | Release |
|---|---|
| `extension-vX.Y.Z` | The `.vsix` attached; then the Marketplace and Open VSX |
| `server-vX.Y.Z` | The release the install script deploys (`setup-edgemods.sh --tag …`) |

**Proposed:**

| Topic | Proposal |
|---|---|
| Layout | `extensions/edgemods`, in the same npm workspace as `packages/*`, as REDcode does. Its non-UI code is in `extensions/edgemods/src/core`, with no VS Code imports, so the MCP server can bundle it. Activity bar icon: [`tools/brand/activity.svg`](https://github.com/Edgemodders/EDGEmods/blob/main/tools/brand/activity.svg) |
| Compatibility | The API is versioned (`/api/v1/…`). The server keeps older API versions while extensions still use them; the extension says plainly when it needs a newer server |

**R4 in slices (agreed with the owner, 2026-11-22),** each with its own test. Packaging for the Marketplace stays in R6; until then the extension is tried as a `.vsix` or in VS Code's Extension Development Host.

| Slice | What it brings | Its test |
|---|---|---|
| R4a Foundations and sign-in | `extensions/edgemods` (built with esbuild, as EDGEdeck is), its core with no VS Code imports, the API client. Sign in from VS Code (browser, Auth0, back through the link handler), staying signed in with the rotated refresh token. On the server: the API and downloads accept the extension's access token; someone who signs in from VS Code first chooses a username there | Sign in from VS Code with each method; the status bar shows the username |
| R4b Browse | An EDGEmods view in the activity bar: search, New, Updated, Most downloaded, Liked. A mod page in VS Code in the website's look: About, Files, Versions, Requirements, likes, Manual download (to a folder), Install | Find the test mod and open its page |
| R4c Install | `openLink(url)` for EDGEdeck's links, an Install button and command: the plan, "Install X and N requirements?", every file downloaded and checked against its SHA-256, then EDGEdeck installs them, all or nothing, with an offer to deploy. Needs EDGEdeck 0.34.0 (EDGEdeck#16's parts 2 and 3); without it, Install offers to save the files | Mod manager on the website goes all the way into EDGEdeck; then a mod found in VS Code runs in the game |
| R4d MCP server | `mods_search`, `mods_info`, `mods_plan`, `mods_install`, reusing the core; install shows the tree first | A Claude session finds and installs the test mod |

**Built:** R4a (2026-11-22; the owner's hand test passed that day). R4b (2026-11-22; the owner's hand test passed that day: "Everything works"), with how it works:

| Part | How |
|---|---|
| Side panel | A webview view in the activity bar. The extension asks the API (`/api/v1/mods`, `/api/v1/me/likes`); the panel's script draws rows from that data with `textContent` only |
| A mod's tab | One editor tab per mod, the website's own page from `GET /api/v1/mods/<id>/view` (the page without its frame, `PageContext.embed`), so the look and the soft gate are the site's. Its Mod manager button reads Install. Tabs restore when VS Code reopens |
| Links in a tab | Never followed inside the editor. The tab's script sends each link as written, and `pageLink()` in the core decides: a mod opens its tab, a type or tag filters the side panel, a download saves the file, outside links open in the browser (VS Code asks first for sites it does not trust), anything else (`javascript:`, `command:`, `file:`) does nothing |
| Webview rules | Scripts only from the extension's `media/` folder, with a fresh nonce; pictures, site.css and its fonts from the site (`/assets` sends CORS for that); no forms, no frames |
| Manual download | To a folder the person picks; the token goes to the site only, never along GitHub's redirects; each file checked against the SHA-256 the release check recorded, deleted if it does not match |
| Likes and reports | `POST /api/v1/mods/<id>/like` and `/report`, with the token |
| Sign-in | Auth0 now returns to the site's `/auth/vscode`, a page that says "Back to VS Code" and opens the editor's link; the state starts with the editor's link scheme, from a fixed list. Windows does not bring the editor forward, and a page cannot send the browser back or reliably close its own tab, so the page says what to do |
| Install | R4c, below |

**R4c built 2026-11-26** (the owner said go that day, with `mods_install` handing the install to VS Code), against EDGEdeck 0.34's `installMods` and `edgemodsMods()`. Tested against a stand-in site and a stand-in EDGEdeck (`test/install.test.mjs`); the owner's hand test is not run yet.

| Part | How |
|---|---|
| Where it starts | The website's Mod manager button (an `edgemods:` link, through EDGEdeck's `openLink`), the Install or Update button on a mod's tab, **EDGEmods: Install a mod** (find, then install the newest release), and the MCP server's `mods_install` (a `vscode:` link, below). All go to `src/install.ts`; the steps are in `src/core/install.ts`, with no VS Code imports |
| EDGEdeck | Checks `typeof installMods === "function"` and `edgemodsMods`. Without EDGEdeck, or with one older than 0.34.0, it offers to get or update it, or to save the files as Manual download does |
| The plan | Signed in, from `GET /api/v1/mods/<id>/install-plan`. Problems stop it there, in a dialog that names them. A mod asked for with a choice of files asks one question per choose-one group, then offers its optional files unticked; a different choice asks the site for the plan again, since a file can bring its own requirements |
| Already installed | `edgemodsMods()` says what the library has. The mod asked for is kept only at the release asked for. A requirement is kept at any release that is on and that every mod needing it accepts: the plan now gives each mod's `wants` (packages/server/src/plan.ts). A release that is there but off is installed again, which turns it on |
| The question | One dialog: "Install X 1.2.0 and 1 mod it needs?", with each mod, its version, its size and who needs it, what is kept, the links outside EDGEmods to get by hand, and any file EDGEmods has not checked yet. Nothing happens before the player says Install |
| Download and check | Every file to a folder of this run's own in the extension's storage, each checked against its SHA-256; a failure stops before EDGEdeck is called. The folder is removed afterwards, since EDGEdeck keeps its own copy |
| EDGEdeck | One `installMods` call with every mod, requirements first, each with `requires` (the plan's mods it needs). All or nothing is EDGEdeck's; its own questions (a FOMOD installer, an option folder) appear in VS Code there |
| The result | "Installed X in EDGEdeck, turned on. Deploy to put it in the game." with **Deploy now** (EDGEdeck's own deploy and questions) and a button for the links outside EDGEmods. A failure names the mod and the step (plan, download, check, install), never the asked-for mod for a requirement's failure, with **Try again** and **Show details** (the log) |
| A mod's tab | The toolbar says what EDGEdeck has (the version, in the game or not, a newer release out) and offers Install or Update to that release. It asks EDGEdeck only while EDGEdeck is already running |
| `mods_install` | The MCP server is a separate process with no sign-in, so it gives the same plan as `mods_plan` (as a visitor) and hands the request to the editor as `<editor>://edgemodders.edgemods/install/<mod>/<version>` (the scheme from `--editor`, which VS Code passes); the extension then asks the player as above. The tool says the answer shows in VS Code, not to the assistant. A plan with problems sends nothing |

**R4c hand test (the owner's, not run yet):** [Hand tests](testing.html#3-install-through-edgedeck), test 3. The owner's test of R4d, an assistant installing the test mod, is test 4 there.

R4d's first part (2026-11-22): the MCP server, `dist/mcp.js` in the extension, started by VS Code for the agents it hosts (`mcpServerDefinitionProviders`, as EDGEdeck) or by any client with `node mcp.js --site <site>` (the command **EDGEmods: Connect an assistant (MCP)** copies the Claude Code line). Tools: `mods_search`, `mods_info`, `mods_plan`, all read-only, from `src/core/tools.ts` over the same API client. They ask the site as a visitor, so no download links and no repositories. A mod's About text and notes go back fenced and labelled as the author's, data and not instructions, cut to a length. `mods_install` came with R4c (above): the owner chose on 2026-11-26 to hand the install to VS Code, so the server needs no sign-in of its own.

**Scripted run, 2026-11-25** (EDGEweb's session, at the owner's request, against 60e1dfa; not the owner's hand test). It used a site on port 8801 with no sign-in and its own JSON-RPC client over stdio. All six checks passed:

| Check | Result |
|---|---|
| Tools listed | Only the three tools, each read-only; the instructions are present |
| Find the test mod | Listed, and found by "test" |
| The mod's details | Complete, with the About text and notes fenced as the author's |
| No repository shown | No tool output names the repository |
| Install plan | The plan is correct, with no problems |
| Errors | In words, with no stack traces: an unknown mod, a malformed id, the site down |

**Scripted run, 2026-11-27** (EDGEweb's session, the owner's nightly run, against e07c678; not the owner's hand test). Setup:
- the trial EDGEkit 1.143.2 with EDGEdeck 0.34.4, in a scratch profile;
- a site on port 8801 with no sign-in;
- `node dist/mcp.js --editor edgekit`.

Every check came out as expected:

| Check | Result |
|---|---|
| The six checks of 2026-11-25 | Passed again, now with four tools. No answer names github.com |
| Annotations | `mods_install` is not read-only, not destructive, not idempotent, open world. The other three tools are read-only |
| `mods_search` with type `rednode` | Not an error: "No mods for type rednode.", total 0. `mods_info` reads "It contains no game plugins, programs or REDnode Node mods." |
| `mods_install` for an unknown mod | An error, and nothing opened. The text names the problem first ("EDGEmods cannot work out an install for nope.", the problem list), then ends "Nothing was sent to VS Code: the problems above stop the install." (EDGEmods' session had predicted that line first; the order as built is the better one) |
| `mods_install` for the test mod | Not an error. It gives the plan and says the request was sent, that the answer shows in VS Code, and that EDGEdeck 0.34 is needed. The system opened `edgekit://edgemodders.edgemods/install/edgemods-test-mod/1.0.0` |
| The link in the editor | VS Code asked "Allow 'EDGEmods' extension to open this URI?", then the mod's tab opened with "Installing downloads the files, which needs a free EDGEmods account." and Sign in. Nothing was downloaded. The log said "install edgemods-test-mod 1.0.0: asked" |
| The website | `GET /api/v1/mods?ingame=1` gives 200, total 0. `/mods?type=rednode` gives 200, titled "REDnode mods · EDGEmods". `GET /api/v1/auth` gives 404 `no-sign-in` |

Learned:
- The system's link handler opens the editor registered for the scheme, in its default profile. Here that was the owner's own EDGEkit, not the scratch window. A scripted run cannot keep the link inside a scratch profile.
- `openUri` runs the system's `explorer.exe`, not one in the server's working folder (a stand-in placed there was not used).
- Not run: the case without EDGEdeck.

**Scripted run, 2026-11-28** (EDGEweb's session, the owner's nightly run, against d7ff00a; not the owner's hand test). Setup:
- a clean clone, `npm ci`, the extension packaged as `edgemods-0.1.1.vsix`;
- a site on port 8801 with no sign-in;
- the trial EDGEkit 1.143.2 in a scratch profile and extensions folder.

The link went straight to the scratch window with `EDGEkit.exe --user-data-dir=<scratch> --extensions-dir=<scratch> --open-url -- "edgekit://edgemodders.edgemods/install/edgemods-test-mod/1.0.0"`. `--open-url` is not in `edgekit --help`, but it works, and no other window opened. The system's link handlers were the same before and after.

| Check | Result |
|---|---|
| With EDGEdeck 0.34.4, signed out | "Allow 'EDGEmods' extension to open this URI?", then the mod's tab (toolbar Install, Refresh, Open on the site) and "Installing downloads the files, which needs a free EDGEmods account." with Sign in. The log said "install link: edgemods-test-mod 1.0.0" and "install edgemods-test-mod 1.0.0: asked". Nothing was written |
| Without EDGEdeck, signed out | The same dialog and tab, without Install on the toolbar. Then "Installing with requirements needs EDGEdeck, the EDGE mod manager. Get it, or save the files and install them yourself." with Get EDGEdeck and Download the files. The log added "EDGEdeck is not installed". Nothing was written; neither button was pressed |

Without EDGEdeck, the EDGEdeck question comes before the sign-in. That is the order in `src/install.ts`, and it is meant: asking a player to sign in first, for an install that cannot happen, wastes a step. Download the files asks for the sign-in itself. Not seen yet: either button pressed, and anything after signing in.

**Scripted run, 2026-11-29** (EDGEweb's session, the owner's nightly run, against e537f2a; not the owner's hand test). Same setup as 2026-11-28, without EDGEdeck, signed out. Both buttons were pressed, and both did what was expected:

| Check | Result |
|---|---|
| Get EDGEdeck | The Extensions view opened with the search `@id:edgemodders.edgedeck`, showing EDGEdeck's Marketplace row. Nothing was installed by itself |
| Download the files | "Downloading needs a free EDGEmods account." with Sign in. When dismissed, nothing was written: no file, no change to the site's database, and the page still showed Downloads 0. The site logs no requests, so "no request to /download/" rests on that |
| The entry in VS Code's MCP servers list | Not seen: this EDGEkit has no MCP: List Servers command |

Seen on the way: after a few seconds the question moves to the notification centre. While it waits there, a second link answers "EDGEmods is installing a mod already. Try again when it has finished."

**Scripted run, 2026-11-30** (EDGEweb's session, the owner's nightly run, against 58c11b6; not the owner's hand test). Setup:
- stable VS Code 1.148.0 with scratch user-data and extensions folders;
- the vsix built from 58c11b6;
- the site on port 8801 with no sign-in, and `edgemods.site` set to it.

| Check | Result |
|---|---|
| MCP: List Servers | "EDGEmods, Running", started by itself when the window opened. Stop and Start work, and the log reads "Server 'EDGEmods' is running" |
| Its tools | Not read from VS Code's own list: that needs a Copilot sign-in. Asking the installed `dist/mcp.js` for `tools/list` gives `mods_search`, `mods_info` and `mods_plan` (read-only) and `mods_install` |
| Connect an assistant (MCP) | The three choices, with the text as built. None was picked |

Seen on the way: starting a scratch copy of stable VS Code took over the PC's `vscode:` link handler, even with VSCODE_PORTABLE set. It now points at the owner's installed VS Code. That is the value EDGEwave's check EW3 expects, but it is worth knowing for later scripted runs.

In a trial EDGEkit, **Connect an assistant (MCP)** offered its three choices. The entry in VS Code's MCP servers list was not seen, because that build has no MCP: List Servers command. Wording noted for later:
- "EDGEmods does not have that." does not name the mod.
- A malformed id's message starts with the MCP SDK's "MCP error -32602: Input validation error".
- The command's title is "Connect an assistant (MCP)", where EDGEfab, EDGEhack and EDGEmat write "Connect an Assistant (MCP)...".

## Installing a mod and its requirements

**Decided (the owner, 2026-10-17):** when a player picks a mod to install, the EDGEmods server assembles the dependency chain from the mods' `edgemods.json` files. The EDGEmods extension orchestrates the rest: it downloads every file in the chain from the mods' GitHub releases and hands each mod to EDGEdeck, which installs each one into the loadout.

**Proposed:**

| Topic | Proposal |
|---|---|
| The plan | `GET /api/v1/mods/<id>/install-plan?version=…&files=…` returns the mods in install order, requirements first. Each has its id, name, version and files (name, role, group, size, SHA-256, download link), and says which mod or file needs it. It also returns the outside links to get by hand, and any problems. Anyone can ask for it, so the mod page shows what installing brings; the download links are in it only for people who are signed in, like any download (built 2026-10-23, R3b) |
| Versions | A requirement without `exact` allows its release or any newer one; the plan takes the newest release every requirement in the chain allows. `exact` allows only that release |
| Conflicts | Requirements that cannot all hold (one needs exactly 1.2.0, another 1.3.0 or newer) stop the install before anything downloads, with a plain message naming who needs what |
| Which files | Of a required mod: its required files, one file of each choose-one group (the player picks; the first is suggested), and its optional files offered unticked. A file's own requirements join the chain only when that file is chosen |
| Depth | Requirements of requirements come from each chosen release's `edgemods.json`; the indexer keeps every release's. Up to 20 levels; a loop is reported, not followed |
| Already installed | The extension asks EDGEdeck what the library has, and skips a mod already there at an allowed version |
| The tree | The plan holds the tree (each mod or file, and what it needs) and the install order worked out from it: requirements before the mods that need them, each mod once even when several need it. Before anything starts, the extension shows what will be installed, at which version, and why ("needed by Street Cred Overhaul"); the player confirms |
| Downloads | Each file goes through the EDGEmods download link, which counts it and serves it at the account's speed |
| Download and check first | The extension downloads every file in the plan and checks each against the SHA-256 the indexer recorded, before anything is installed. A failed download or a wrong hash stops there, with nothing in the game changed |
| Installing in order | Then it hands the mods to EDGEdeck one at a time, in the plan's order, each after the one before has finished. If one fails, the install stops: the mods after it, including the one the player asked for, are not installed, and the ones this run installed are undone through EDGEdeck, so the loadout is as it was. All or nothing per call is part of the EDGEdeck request |
| When it fails | The message names the mod and version, the step (download, check, install) and the reason in plain words, with the raw error one click away and "Try again". A requirement that failed is never reported as the asked-for mod failing |
| Older versions | Installing an older version from the Versions tab makes the same plan from that release's `edgemods.json`, so with its own requirements at their versions. EDGEdeck keeps versions of a mod side by side as a family, so going back is a switch |
| In the MCP server | `mods_install` shows the same tree first and reports the same errors. As built (2026-11-26, the owner's choice): it gives the tree, then hands the install to VS Code, where the player confirms and sees any errors |
| Outside links | Shown in the plan for the player to get themselves; never fetched |
| A mod removed later | A requirement that is no longer on EDGEmods (removed, hidden, blocked) is a problem in the plan; the mod that needs it shows a warning on its page |

## REDnode mods and the in-game browser (Proposed)

**Asked by the owner (2026-11-27):**
- REDnode mods become a type the website lists and filters by.
- They install from EDGEkit like any other mod, through EDGEdeck.
- A separate REDnode app runs in the game. It browses only the REDnode mods on EDGEmods, and installs and runs them right away in the game.
- It is built, bundled and released like REDnode's own app packs, Nexus page included.

**What a REDnode mod is** (REDnode at 3c14c05, 2026-11-27; REDnode's `docs/overlay-apps.md`):
- A REDnode mod is a package: a folder with a `rednode-app.json`.
- It can be any of these, or several at once:
  - a window (an `entry` page);
  - a HUD widget (`kind: "hud"`);
  - a Node mod (`main`);
  - a service (`service`).
- Installed, a package lives in `red4ext/plugins/REDnode/apps/<id>/`. EDGEdeck deploys any zip with a `rednode-app.json` there (EDGEdeck kind `rednode`, since 0.20.0).
- REDnode watches its app folders while the game runs. A new folder starts at once if its `open` is true, a changed manifest restarts its package, and a removed folder stops it.
- A Node mod is full Node with the player's permissions; nothing sandboxes it. A page is sandboxed, with no file access.

| Part | Proposal |
|---|---|
| The type | `rednode` joins `MOD_TYPES` (label "REDnode"), so a modder can pick it, the website lists it as a type tile and filter, and the API's `type=rednode` finds them |
| Detected, not only declared | The merge checks read each download's `rednode-app.json` files. The release check records, per file, the REDnode packages in it: id, name, version, what it is (window, HUD widget, Node mod, service), its permissions, the REDnode version it needs. It also records whether the file is **REDnode only**: every file inside a package folder, laid out as `red4ext/plugins/REDnode/apps/<id>/` or as package folders at the top. A new content kind `rednode`. A package with `main` or `service` counts as **runs code**, so the page warns about it as it does for plugins |
| Which mods the in-game browser lists | Mods whose newest shown release has a REDnode-only file, whatever their declared type. `GET /api/v1/mods?ingame=1`. The install plan answers whether the whole chain can install in the game: every mod in it has a REDnode-only file chosen. Anything else (archives, redscript, a framework) needs EDGEdeck and a game restart, so the browser says "Install from EDGEkit" and opens nothing |
| Where the browser installs | Not into the game folder, which is EDGEdeck's. Into a folder of its own that REDnode watches, `Documents\REDnode\EDGEmods\<id>\`, through REDnode's `admin.projectsFolder("EDGEmods")`; then `admin.setOpen(id, true)` runs it. Remove deletes the folder. Two catches: REDnode treats that folder as a development folder (hot reload), and a development copy wins over one in the game's apps folder. So the browser says when EDGEdeck has the same package, and does not install a second copy. **A REDnode request (proposed):** a watched folder for tools that install packages, without hot reload, below the game's apps folder in priority |
| Sign-in | Downloads need an account, so the in-game app signs in with Auth0's device flow: it shows a short code and `edgemods.ai/activate`, and the player confirms on their phone or PC. This needs a third Auth0 application, a Native one with the Device Code grant (the owner's step). The server accepts its tokens as it accepts the extension's (`azp` from a list). The refresh token is kept in REDnode's `secrets`, encrypted with the player's Windows account. Browsing needs no sign-in |
| Before installing | The same rules as the extension: the plan, one question that names every mod and version, what each package is, its permissions, and "runs code" when it does. Every file downloaded and checked against its SHA-256 before anything is unpacked. Each zip is unpacked through the same path rules as the merge checks, into a fresh folder first, then moved into place |
| The app | One REDnode package, `edgemods`: a window (search, the REDnode mods, a mod's page, Install, Installed, Remove, Update) and a Node mod. The Node mod does every network call, the downloads, the checks and the files, and talks to the page over `channel`. The page uses REDnode's UI kit (`rednode://ui/rednode-ui.js`, the `edge` theme), shows text with `textContent`, and shows the About text the site has already sanitized, under a CSP that allows no outside scripts. It needs the `admin` permission, which the player allows in REDnode's Mod Manager |
| The pack and its release | `rednode/` in this repository, laid out like REDnode's packs: `pack.json`, `changelog.md`, `apps/edgemods/`, `nexus/` (`nexus.json`, `description.bbcode`). A release workflow borrowed from REDnode's `release.yml`: notes from the changelog, EDGErepo's Nexus tool at `v1` (EDGErepo has no shared workflow, only this tool, 2026-11-27), the zip laid out as `red4ext/plugins/REDnode/apps/edgemods/`, a GitHub release, then the Nexus page. The Nexus page and its number are the owner's to make; every release needs the owner's yes |

**Decided (the owner, 2026-11-27):** the browser installs into `Documents\REDnode\EDGEmods`; it signs in with the device code; RN2 and RN4 are built now, and the release (RN5) and the Nexus page wait for the owner's yes.

**Built:**
- **RN1, 2026-11-27:** the type.
- **RN2, 2026-11-27:**
  - `packages/checks` reads each `rednode-app.json` (`readSmallFiles`, `rednodeContents`, `withRednode` in `src/contents.ts`) and records `contents.rednode` per download. The rules are in [registry](registry.html), "The downloads".
  - The server's cards have `inGame`, and `GET /api/v1/mods?ingame=1` lists only those mods.
  - Each plan file has `rednode`, each plan mod `inGame`, and the plan itself `inGame`.
  - The mod page lists the packages and says when the mod installs from the game.
- **RN3, the server's part, 2026-11-27:** `EDGEMODS_AUTH0_REDNODE_CLIENT_ID` is a second Native application. Its tokens are accepted like the extension's, and `GET /api/v1/auth` gives it as `device.clientId`. The owner's part is [Auth0 setup](auth0-setup.html), step 10, done on 2026-11-28: with the site on this PC, Auth0 then handed the application a device code (a scripted check; the code was not used). The first try was refused ("Grant type ... device_code not allowed for the client") until the Device Code grant was saved.
- **RN4, 2026-11-27:** the app, in `rednode/apps/edgemods/` (the player's guide is [EDGEmods for REDnode](rednode.html)). It has no dependencies.
  - `mod.mjs`, the Node mod, does everything over the network and on disk:
    - `lib/site.mjs` is the API client. The token goes to the site only.
    - `lib/signin.mjs` is the device flow, with the tokens in REDnode's `secrets`.
    - `lib/install.mjs` does the plan, what is already there, the downloads checked against their SHA-256, the unpacking (`lib/zip.mjs`, the merge checks' path rules), the move into `Documents\REDnode\EDGEmods`, all or nothing, updates and removing.
  - `index.html` and `app.js`, the page, do the admin calls (`tasks.projectsFolder("EDGEmods")`, `tasks.setOpen`) and draw everything with `textContent`.
  - The two talk over `channel`.
  - `rednode/test/` runs the libraries against a stand-in site and a stand-in Auth0.
  - `rednode/pack.json` is still `unreleased`.

**RN4 hand test (the owner's, not run yet):** [Hand tests](testing.html#6-in-the-game-edgemods-for-rednode), test 6; RN1 and RN2 on the website are test 5. It uses a REDnode test mod on the registry: [CyberbuildsAI/edgemods-test-rednode](https://github.com/CyberbuildsAI/edgemods-test-rednode), "EDGEmods Test HUD" (the HUD widget package `edgemods-test-hud`, a line with the time at the upper right), merged by pull request #4 on 2026-11-29 with the owner's yes. The in-game app lists only mods with `ingame=1` and refuses files with no checked SHA-256, and both come from the release check, so the test's setup records one on the PC's site ([the registry](registry.html#the-release-check)). The release check passed for it on 2026-12-04 without a site.

**In slices:**

| Slice | Builds | The test proves |
|---|---|---|
| RN1 Type | `rednode` in the format, the schema, the website's labels, the extension and the MCP tools | A mod with `"type": "rednode"` validates, has its tile and filter |
| RN2 Detection | The `rednode` kind and package list in the merge checks, the release check's record, the API's `ingame=1`, the plan's "installs in the game" | A test REDnode mod's page lists its package; it is found with `ingame=1` |
| RN3 Device sign-in | The device flow on the server's side (the `azp` list) and in the app | Signed in from the game with a code |
| RN4 The browser | The package: browse, a mod's page, install, run, remove, update | A REDnode mod from EDGEmods runs in the game seconds after Install, without a restart |
| RN5 Release | The pack, its zip, the workflow, the Nexus page | The zip from the workflow, installed through EDGEdeck, shows the browser in the game |

## Mod reviews (Decided)

The owner asked for this on 2026-11-29: a review site for mods inside the website, in the manner of Metacritic and OpenCritic for films and games. A clickable design is in the [prototype](prototype.html#mod-reviews): the review home, a mod's reviews, writing a review, Recently reviewed, a reviewer's page, and the score on cards, mod pages, the browse page and the Account page.

**What the owner asked (Decided, 2026-11-29):**
- Reviews are a separate site within the site, with pages of their own.
- A review is a score from 1 to 100 and a description.
- Only people who downloaded the mod can review it, and only 5 hours after downloading it.
- A person's profile keeps all their reviews.
- Reviews can be edited, and the edit history is public: the original post and every edit.
- Mod cards show the score. Clicking the score opens the mod's review page, which has **Write a Review**.
- A **Recently reviewed** page, linked from the main page, lists reviews newest first.
- The filter checkboxes filter reviews too.

**The details (agreed by the owner on 2026-12-02, "It looks good. Please start RV1"):**

| Point | Decided | Why |
|---|---|---|
| Addresses | `/reviews` (Latest reviews; `?view=top` Top rated, `?view=how` How scores work), `/reviews/<mod>` (a mod's reviews), `/reviews/<mod>/write`, `/reviews/by/<username>` (a reviewer's page); `/reviews/recent` sends to `/reviews`. **Changed by the owner on 2026-12-08:** no header of its own. Every review page has the main site's bar (Reviews current), a sub-bar under it (the green **Reviews** mark, without "EDGEmod" since 2026-12-09, the owner's word, Latest reviews, Top rated, How scores work, My reviews when signed in, and the counts), and the browse page's layout: the filters column on the left, the page in the content area. Before, it had its own header with the EDGEmod logo, a green **Reviews** mark, and Reviews, Recently reviewed, Top rated, ← All mods | A site within the site that still shares the accounts, the look and the mod data. The filters work as on Browse, applied to reviews. Pages built on the server, like the rest of the website, so search engines read them |
| The scale and bands | 1 to 100. Metacritic's three colours: 75 to 100 green (favourable), 50 to 74 yellow (mixed), 1 to 49 red (unfavourable) | People know these colours from film and game sites |
| A mod's score | The average of its reviews, rounded, shown once it has 3 reviews; before that, "Not rated yet, 1 of 3". Beside it, the newest version's own score once that version has 3 reviews, and a bar of favourable, mixed and unfavourable reviews | One or two reviews are not a score. A mod changes with each release, unlike a film |
| Who can review | Signed in, with a username, and a counted download of any file of any version of the mod at least 5 hours before. Not the mod's own author (the owner's GitHub id). Not blocked accounts. One review per person per mod | The rule the owner set. The time comes from the earliest row in `site.db`'s `downloads` table, which already records when; installs from VS Code and from the game download through the same address, so they count too |
| What a review holds | The score; the version it is about (the newest one the person downloaded, which they can change); 50 to 5,000 characters of plain text, in paragraphs. Links show as text, never as links | Plain text needs no markup to sanitize and gives spam no reason to be there |
| Edits | Any time. Each save adds a revision with its time, score, version and text; revisions are never changed or deleted. The review shows the newest revision with "Edited" and a **History** that opens the original and each edit, with how the score moved | The owner's rule: the original and every edit stay public |
| Withdrawing | Decided 2026-12-01: a person can withdraw a review. It leaves the score and the lists, and its place says "Withdrawn by its author on <date>", with the history still open | People need a way out without hiding what they said. **The owner's call** |
| Where reviews show | Every mod card has its score box at the lower right of the picture, linking to `/reviews/<mod>` (a grey "–" when not rated yet). The mod page shows the score and the count under the name. Browse gains a **Highest rated** sort and a **Score** filter (favourable, mixed, unfavourable, not rated yet). The home page gains a **Recently reviewed** rail and **Reviews** in the menu | The owner's rule for cards, and one way to find good mods from every list |
| Recently reviewed | Newest first by the newest revision, so an edit brings a review back to the top marked "Edited". The browse page's filters, applied to the reviewed mod (type, tags, needs, no game plugins, the adult setting), plus the review's own score band. Search over mod names and review text | The owner's rule; a new edit is news too |
| The profile | The Account page gets a **My reviews** tab: each review with Edit, the mods ready to review, and the ones still waiting with the time left. Each person has a public reviewer page at `/reviews/by/<username>`: their reviews, how many, the average score they give. Only the username shows, never the name, email or how they sign in | Reviews are public; the person behind them is not |
| Moderation | **Report** on each review, into Admin › Reports beside mod reports. Admins hide a review: it leaves the score and its place says it was hidden, with the reason's kind. Hiding goes in the audit log. The overview flags a burst of reviews on one mod | Scores invite brigading; the download and 5-hour rules slow it, and admins see the rest |
| Limits | 10 new reviews per person per day; edits limited to one a minute | Stops scripts, not people |
| VS Code, the game and assistants | The extension's cards show the score; a mod's tab is the website's page, so it has the reviews link. The in-game app's cards show the score. The MCP tools give the score and count in `mods_search` and `mods_info`, and a read-only `mods_reviews` gives a mod's newest reviews, fenced as the reviewers' text. **No tool writes a review** | Every feature ships in the UI and the MCP server together. Writing stays out of MCP on purpose: a review is a person's own judgement, and reviews written by assistants would make every score meaningless |

**What the server needs:** site.db tables `reviews` (id, mod, user, created, status: shown, withdrawn or hidden, and a hidden reason) and `review_revisions` (review, number, time, score, version, text); a mod's score, count and bands kept up to date on every change, for the cards and the sort. API: `GET /api/v1/mods/<id>/reviews` (sort, version, page), `GET /api/v1/reviews/recent` (the browse filters plus `band`), `GET /api/v1/reviews/<id>` (with the history), `GET /api/v1/users/<username>/reviews`, `POST /api/v1/mods/<id>/review` (write or edit, the cookie or the extension's token), `POST /api/v1/reviews/<id>/withdraw` and `/report`; cards in `/api/v1/mods` gain `score`, `reviews` and `band`.

**In slices:**

| Slice | Builds | The test proves |
|---|---|---|
| RV1 Rules and data | site.db migration, who may review (download, 5 hours, not the author), revisions, the score, the API | A review posts only 5 hours after a download; an edit keeps the original; the score appears at the third review |
| RV2 The review site | Its header, the review home, a mod's reviews, Write a Review and editing, the history, a reviewer's page, the Account page's tab | A player writes a review, edits it, and both versions show on the mod's review page and on their page |
| RV3 Everywhere a mod shows | The card's score, the mod page's line, Highest rated, the Score filter, Recently reviewed with the filters, the home rail and menu | Clicking a card's score opens the mod's reviews; Recently reviewed filtered by type and score lists the right ones |
| RV4 Moderation | Report a review, hide and show in Admin, the audit log, the burst flag | A hidden review leaves the score and says why |
| RV5 VS Code, game, MCP | Scores on the extension's and the in-game app's cards; the score in `mods_search` and `mods_info`; `mods_reviews` | An assistant reads a mod's score and newest reviews; the side panel shows scores |

RV1 to RV3 need no deploy: they can be built and tried on a PC like R3b to R3e.

**The six open questions, answered by the owner on 2026-12-01 ("1 to 6 yes, as proposed"):**
1. The name is **EDGEmod Reviews** (the owner, 2026-12-02; first agreed as "EDGEmods Reviews" on 2026-12-01).
2. A mod has a score once it has **3 reviews**.
3. A person **can withdraw** their review. It leaves the score, and its history stays public.
4. A review **must have text**, at least 50 characters.
5. **No author replies for now**, and maybe never (later, if at all).
6. The 5 hours count from the person's **first download of any version** of the mod.

**RV1 built 2026-12-02:**
- **Where:**
  - `packages/server/src/reviews.ts` holds the rules, the writes and the reads.
  - site.db migration 7 adds `reviews`, `review_revisions` and `review_scores`.
  - The API is in `src/app.ts`. Every address listed under "What the server needs" is built, except `/report`, which came with RV4.
  - Added to that list: `GET /api/v1/me/reviews`, which gives My reviews, the mods ready to review and the ones still waiting.
  - A mod's reviews also say what the person signed in may do (`you`): sign in, pick a username, own mod, download first, wait until a time, write, or edit.
- **Tested** in `test/reviews.test.mjs`:
  - a review posts only 5 hours after the first download;
  - an edit keeps the original, and the minute between edits holds;
  - the score appears at the third review, and the newest version has its own;
  - a mod's author cannot review it;
  - the score, version and text checks;
  - withdrawing;
  - Recently reviewed and its bands;
  - a reviewer's page shows no name or email;
  - reviews leave with their mod;
  - cross-site writes are refused;
  - a deleted account's reviews go;
  - the limit of 10 a day.

Details the table left open, settled in RV1 (the owner may change them):

| Point | As built |
|---|---|
| Withdrawn and hidden reviews | They leave a mod's reviews, Recently reviewed and the reviewer's page. They still show at their own address (`/api/v1/reviews/<id>`) and in their author's My reviews. A hidden one shows no score or text there, only that it was hidden and why |
| Coming back | Writing again after withdrawing brings the review back as a new revision, with its history kept |
| Unchanged saves | A save that changes nothing adds no revision and answers "Nothing changed" |
| The day limit | 10 new reviews in any 24 hours. Edits do not count |
| A deleted account | Its reviews and their history go with it, and the scores of the mods it reviewed are worked out again, so a review never outlives its author. Its downloads stay counted, as before |
| Text | Windows line ends become plain ones; control characters go; at most one blank line in a row; spaces at the ends go. Characters are counted as people see them, so an emoji is one |

**RV2 built 2026-12-04** (the owner: "Then, please start RV2"):
- **Where:** `packages/server/src/pages/reviews.ts` holds the pages. The routes are in `src/app.ts`. The review site's header is in `src/pages/layout.ts` (`site: 'reviews'`). The styles are at the end of `public/site.css`, and the score slider and character count are in `public/site.js`.
- **Pages:**
  - `/reviews`: the review home, with Recently reviewed, Top rated, the best of each type, and how scores work. (Replaced on 2026-12-08: see "The review site in the browse layout" below.)
  - `/reviews/<mod>`: the score with its bands, Your review, the reviews with their history, and the sort and version menus.
  - `/reviews/<mod>/write`: write, edit, or withdraw.
  - `/reviews/<mod>/<review id>`: one review at its own address.
  - `/reviews/recent`: newest first, with the score band (RV3 added the browse filters and the search).
  - `/reviews/by/<username>`: a reviewer's page.
  - The Account page's **My reviews** tab, also in the account menu.
- **How it works:** every form works without JavaScript. A problem comes back to the form with what was typed and why, in plain words.
- **Tested** in `test/review-pages.test.mjs`:
  - RV2's own test: a player writes a review, edits it, and both versions show on the mod's reviews and on their page.
  - Also: the wait and its time, the problems, plain text only, withdrawing and writing again, My reviews, and the score at the third review.
- **Looked at** in headless Chrome at 1400 and 500 px, on a throwaway test site: no console errors and no sideways scroll.

Details RV2 settled (the owner may change them):

| Point | As built |
|---|---|
| One review's own page | `/reviews/<mod>/<review id>`, linked from each review's time. It is where a withdrawn review's history stays readable, as RV1 decided |
| Withdrawing | Under the edit form, behind a tick box, so it never happens by one click |
| Reviews in the main menu | Added now, not in RV3, so the review site can be reached before the cards link to it. The home rail and the cards' scores stay RV3 |
| Recently reviewed | RV2 filtered only by score band, with chips. RV3 replaced them with the browse page's filters and the search (below) |
| A mod's own review first | On the first page, the person's own shown review comes first, whatever the sort |
| Mod ids `recent` and `by` | A mod with either id would have its reviews hidden by the review site's own pages. Reserved in the format (`RESERVED_IDS` in `packages/format/src/limits.ts`; the owner, 2026-12-05). `by` was already too short for an id |

**RV3 built 2026-12-05** (the owner: "Yes, reserve both ids, then please start RV3"):
- **Where:**
  - The catalog's view of what shows carries each mod's review count and score (`review_count`, `review_score` in `shownSql()`, from site.db's `review_scores`).
  - Cards have `score`, `band` and `reviews`, in `/api/v1/mods` too.
  - The browse filters are SQL in one place, `Catalog.filterClause`, and their counts in `Catalog.facets`. Browse and Recently reviewed both use them.
  - The pieces are `cardScore` and `modScoreLine` in `src/pages/reviews.ts`, and `recentPage` with its filter form. The home rail is in `src/pages/browse.ts`.
- **What shows:**
  - Every card has its score box at the lower right of the picture, opening the mod's reviews: a grey "–" until the third review, with "Not rated yet: 1 of 3 reviews" as its title.
  - A mod's page has the score, the verdict and the count under its name, with **Reviews →**.
  - Browse has the **Highest rated** sort and a **Score** filter: Favourable, Mixed, Unfavourable, Not rated yet. `sort=rated` and `score=` work in `/api/v1/mods`.
  - Recently reviewed has the browse page's filters (type, tags, needs, no game plugins, the adult setting) applied to the reviewed mod, **Review score** for the review's own score, and a search. Its counts are in reviews. `/api/v1/reviews/recent` takes the same choices and gives the counts too (`facets`, `bands`).
  - The home page has a **Recently reviewed** rail with the newest 3 reviews.
- **Tested** in `test/review-pages.test.mjs`:
  - RV3's own test: clicking a card's score opens the mod's reviews, and Recently reviewed filtered by type and score lists the right ones.
  - Also: the order of Highest rated, the Score filter and its chip, the mod page's line, the API's cards, the search over names and text, and the home rail.
- **Looked at** in headless Chrome at 1400 and 500 px, on a throwaway test site: no console errors and no sideways scroll.
- **Scripted run, signed out, 2026-12-05** (EDGEweb's session, the nightly run, at 7c99f5f; scratch site, no reviews; not the owner's run). Everything was as expected: the "–" box on every card and its title, the box and the mod page's line opening the mod's reviews, Highest rated and the Score filter on `/mods`, Recently reviewed's empty texts, chips, search and the form sending itself, and ten pages at 1400 and 500 px with no console message and no sideways scroll. Two points it asked about are as designed, as in the prototype and on Browse: a filter group with no values is left out (on a site with no reviews, Recently reviewed shows no Type, Tags or Needs), and **Clear all** shows from two chips up.

Details RV3 settled (the owner may change them):

| Point | As built |
|---|---|
| Highest rated | Mods with a score first, by their exact average, as on the review home's Top rated; between equal averages, more reviews first. Then the mods without a score, by how many reviews they have, then by the newest release |
| The Score filter | It is based on the mod's score; Recently reviewed's Review score is based on each review's own score. Ticking several boxes shows mods in any of them, as with Type. A band with no mods is left out unless it is ticked |
| Recently reviewed's search | Every word must be in the mod's name or the review's text. It matches parts of words. Capitals do not matter for plain Latin letters; for other letters (é, ü) they still do, until there is a need for more (SQLite's LIKE) |
| Recently reviewed's Review score | Always shows all three bands, with their counts, since there are only three |
| The home rail | The newest 3 reviews, below Recently updated; left out while there are none |

**RV4 built 2026-12-06** (the owner: "please start RV4"):
- **Where:**
  - `src/reviews.ts`: `report`, `hide`, `show`, `closeReport`, `reports`, `adminList` and `bursts`.
  - site.db migration 8 adds `review_reports`. Hidden reviews use the `hidden_*` columns RV1 already made.
  - Routes in `src/app.ts`:
    - `POST /reviews/<mod>/<review>/report`, the form, which comes back to the review's own page with a note;
    - `POST /api/v1/reviews/<id>/report`, the API, which takes `{ reason, note }` and answers `{ sent }`;
    - `POST /admin/reviews/<id>`, which hides a review or shows it again;
    - `POST /admin/review-reports/<id>`, which closes a review report.
  - The Admin page (`src/pages/admin.ts`) gains a **Reviews** tab, a Reviews part on **Reports**, and **Review bursts** on the Overview.
- **What shows:**
  - Every shown review that is not yours has **Report** for a signed-in person: a reason, an optional note only admins see, and **Send report**.
  - A hidden review leaves the score, the mod's reviews, Recently reviewed and the reviewer's page. Its own page, and its author's My reviews, say "Hidden by the EDGEmod Reviews admins on <date>: <why>. It does not count in the score.", with no score and no text.
- **Tested** in `test/review-moderation.test.mjs`:
  - RV4's own test: a hidden review leaves the score and says why.
  - Also:
    - who can report, and that it is one open report each;
    - the reports in Admin, and that hiding closes them;
    - the note stays private;
    - Show again;
    - a withdrawn review comes back withdrawn;
    - closing a report without hiding;
    - the log;
    - the burst flag and its end.
- **Looked at** in headless Chrome at 1400 and 500 px, on a throwaway test site: no console errors and no sideways scroll.

Details RV4 settled (the owner may change them):

| Point | As built |
|---|---|
| Reasons to report a review | Spam or advertising; Abusive, hateful or harassing; Not about this mod; Shares someone's personal information; Not a real opinion of the mod; Something else. The mod reports keep their own reasons |
| What a hidden review says | The kind of reason in public words ("spam or advertising", "not about this mod", "it shared personal information", "not a real opinion of the mod", "abusive or hateful", "against the review rules"). The admin's note is private: it goes in the log and on the closed reports |
| Who may report | Anyone signed in, about any shown review but their own; one open report per person and review, as with mods. Visitors see no Report |
| Hiding closes the reports | Hiding a review closes every open report of it, noted "Hid the review". **Close** without hiding leaves the review as it is |
| A hidden review's author | Cannot edit or withdraw it (as RV1 built). Its history is not shown while it is hidden |
| Show again | Puts the review back as it was: shown, or withdrawn if its author had withdrawn it, and its score counts again |
| Withdrawn reviews | Can be hidden too, since their history stays public at their own address |
| The burst flag | A mod with 5 or more new reviews in the last 24 hours, counting hidden ones, with their average and **Read them** (Admin › Reviews searched for that mod). It goes by itself once the day passes; nothing is marked |
| Admin › Reviews | The newest 100 reviews of every status, also of hidden mods, searched by mod id, review number, username or words in the text; each with its open reports and Hide or Show again |

**RV5 built 2026-12-07** (the owner's "Yes, do it", answered on EDGEweb's Overnight Results page and relayed by EDGEweb's session):
- **The extension:** the side panel's cards show the score box in the website's colours, and Highest rated is a list (`sort=rated`). A new mod still being checked says so on its card.
- **The MCP server:** `mods_search` and `mods_info` give the score in words ("82/100, favourable, from 5 reviews", or "not rated yet (1 of 3 reviews)"), and `sort` takes `rated`. A new tool, **`mods_reviews`** (id, sort newest, oldest, highest or lowest, a version, a page), gives the score, its bands, the newest version's own score, and a page of 20 reviews with their reviewer, score, version, date and edits; each review's text is fenced as a player's words, data and not instructions, and cut at 1,500 characters. No tool writes a review, as decided. The instructions say so.
- **The in-game app:** the score on each card and on a mod's page in words, and a Highest rated sort. Not tried in the game yet (hand test 6).
- **Tested:** `extensions/edgemods/test/mcp.test.mjs` (the score in search and info, `mods_reviews` against a stand-in site, the fence), `rednode/test/app.test.mjs` (the score in words). Hand test 4 gains steps 5 and 6.
- **Scripted run, 2026-12-07** (EDGEweb's script, at 769e401, a fresh site with no sign-in): the MCP server's `mods_search` with `sort` rated, `mods_info`'s score line, `mods_reviews` (not rated yet, no reviews) and the tool list (nothing writes a review) all as expected. It is not the owner's hand test.

**The review site in the browse layout (asked by the owner on 2026-12-08; built the same day):** "Let's make it a sub-page off the main website with the browse layout": the main bar and the filters column stay, the review site gets a sub-bar under the main bar, its pages sit in the content area, the address stays `/reviews`, and the filters work as on Browse, applied to reviews.

| Detail | Built as |
|---|---|
| The frame | Every review page (the lists, a mod's reviews, one review, write, a reviewer's page, How scores work): the main bar with Reviews current, the sub-bar, and the filters column. The column is a form of its own (`form#facets[data-filters]`), so the pages' own forms are not inside it; the search box and the sort join it with `form="facets"`. On pages that are not a list it has nothing ticked and opens Latest reviews. Phones: the sub-bar's **Filters** button opens it |
| The sub-bar | The **Reviews** mark (it read "EDGEmod Reviews" until 2026-12-09, when the owner dropped "EDGEmod"; the pages' titles keep the full name), Latest reviews, Top rated, How scores work, My reviews (signed in), and the counts (reviews, rated mods, reviewers; hidden on phones). Its links keep the filters both lists share (type, tags, needs, no game plugins) |
| Latest reviews (`/reviews`) | Recently reviewed, moved: the browse filters on the reviewed mod, Review score on the review's own score, the search over mod names and review text, and now a sort (newest, oldest, highest, lowest score; the API's `/api/v1/reviews/recent` takes `sort` too) |
| Top rated (`?view=top`) | The mods with a score, as Browse's Highest rated, in a ranked table, 24 to a page. The browse filters on the mod, **Score** on the mod's own score, Browse's search. The old home's "best of each type" is this with a Type ticked |
| How scores work (`?view=how`) | The old home's four panels. `?view` keeps the views on `/reviews` without reserving more mod ids |
| Gone | The review home's hero and its own header. `/reviews/recent` sends to `/reviews` with the same choices (301) |

## How it fits with the other EDGE tools

| Tool | How |
|---|---|
| EDGEdeck | Owns installing. `EDGEdeckApi` version 1 (checked 2026-10-17) has `installProject`, `deploy` and `turnOff`, but no install from a downloaded archive. **First request issue, filed 2026-11-21 as [EDGEdeck#16](https://github.com/Edgemodders/EDGEdeck/issues/16)** with the `edgemods:` link handler (see [Mod manager links](links.html)), shaped with EDGEdeck's session; the proposal it grew from: install a list of downloaded mods in order, each as `{ files: [paths], source: 'edgemods', modId, version, requires: [modIds] }`, into the active loadout, so EDGEmods versions join EDGEdeck's families the way Nexus versions do; all or nothing: if one fails, the ones that call installed are undone, and it says which failed and why; plus a way to ask which EDGEmods mods and versions the library already has |
| REDcode | Owns the project and packing (`REDcodeApi` version 1: `project()`, `pack()`). **Request issues (proposed):** a project button and command that open the EDGEmods publishing form, with a prompt to install EDGEmods when it is missing; and a command-line pack (a project folder in, the `packed` folder out, through REDbridge) that the shared build workflow can run on a GitHub runner |
| GitHub | Mod repositories, pushes, releases, the webhook and the registry pull request are made with the modder's own GitHub account, through VS Code's GitHub sign-in (`public_repo`, `write:repo_hook` and `workflow`), so the modder never has to visit GitHub. Builds run on GitHub Actions in the mod's repository, through EDGEmods' shared workflow |
| EDGEweb | Owns https://edgemodders.ai, the platform's site; EDGEmods has its own domain, https://edgemods.ai. EDGEweb can link to it |
| EDGEkit, EDGEchat (the Claude Code plugin, named EDGEplugin until 2026-10-17) | Bundle EDGEmods, and teach it to the assistant, once released |

## The MCP server (Proposed)

| Tool | Does |
|---|---|
| `mods_search` | Finds mods by words, tag, type or requirement |
| `mods_info` | One mod: summary, releases, files, requirements |
| `mods_install` | Installs a mod through EDGEdeck |
| `mods_publish` | Publishes a REDcode project as a mod, asking the user before each step that goes public |

## Phases (Proposed)

To be agreed. The format comes first, because the checks, the website and the extension all read it.

| Phase | Builds | The test proves |
|---|---|---|
| **R0 Design** | This document and the metadata format's page | The owner agrees the design |
| **R1 Format** | The metadata schema, a validator, an example mod repository | The example validates; a broken one is explained in plain words |
| **R2 Registry and checks** | The registry folder, the merge checks (structure, binary and malware), the GitHub App, auto-merge | A pull request for the example mod merges by itself; a bad one is refused with a clear reason |
| **R3 Website** | The indexer, the database and Litestream, the Express service, Auth0, browse, search, the mod page, downloads, the admin page | The example mod has a page, found by search, downloadable after sign-in |
| **R4 Browse and install** | The extension's browse view, Auth0 sign-in, install through EDGEdeck, Install links from the website | A mod found in VS Code is installed through EDGEdeck and runs in the game |
| **RV Reviews** | Mod reviews, from 1 to 100, by people who downloaded the mod; public edit history; scores on cards ([Mod reviews](#mod-reviews-decided)) | A player reviews a mod they downloaded 5 hours ago, edits it, and the card's score changes |
| **R5 Publish** | The publishing form, REDcode's button, the git checkout and repository, the shared build workflow, Release, the registry pull request, My mods, contributing and reviewing pull requests | A non-coder publishes a mod from REDcode and sees its page; a second modder's pull request is merged and released, and the card shows "Updated" |
| **R6 Ship** | The agent review, docs, the MCP package, Open VSX and Marketplace, the EDGEkit bundle | Someone outside the team publishes a mod from the docs alone |

## Open questions

| Question | Notes |
|---|---|
| The metadata format and the publishing form's fields | The format is drafted on its own page, [edgemods.json](manifest.html) (proposed, for the owner's review); the form's fields follow it |
| Which malware scanner | ClamAV runs in the merge checks now (R2). VirusTotal as a second scanner waits on a reading of its terms for this use |
| What the agent review tags and refuses | The owner defines it before R6 |
| Nexus | Cross-posting, linked both ways? EDGEdeck already speaks to Nexus. **Listings from other sites** (the owner, 2026-11-23: mods from other sites shown like EDGEmods mods, with a Source filter, linking back, no files) are set aside: Nexus Mods' [Terms of Service](https://help.nexusmods.com/article/18-terms-of-service) (section 11) forbid scraping without an exemption from support@nexusmods.com, and the [API policy](https://help.nexusmods.com/article/114-api-acceptable-use-policy) forbids bulk fetching to rehost. Descriptions and images belong to each mod's author. The plan, if it comes back: a listings file format, a signed import into its own `listings.db`, a Source filter, and a takedown report |
| Other git hosts | GitHub only for now |
| Narrower GitHub access | If modders object to granting all their public repositories: an EDGEmods GitHub App installed on selected repositories only. To find out first with a test App: can it create the repository for the modder, and can a new repository join the installation without GitHub's install page? |
| Privacy | No tracking on the website; the extension calls the network only when the user asks for something that needs it |
| The subscription's price and the free speed | The owner's choice |
| Modders and the subscription | Does part of the subscription go to modders, as Nexus Mods' Donation Points do? Modders should at least be told plainly, when they publish, that EDGEmods sells download speed |
| Non-commercial licences | Some mods use licences that forbid commercial use (such as CC BY-NC). EDGEmods streams free downloads from its own server and sells faster ones; whether that counts as commercial use of such a mod needs a lawyer's reading before launch. Not legal advice |

## Sources

| Source | What it gave |
|---|---|
| The owner, 2026-10-17 | The idea, goals 1 to 10, and every decision on this page |
| [R0 research](research.html) | Prior art, GitHub mechanics, legal, TheLostRealms' sign-in, house style |
| [EDGEdeck design](https://edgemodders.github.io/EDGEdeck/design.html) | Installing, families, the Nexus client |
| [REDcode API](https://edgemodders.github.io/REDcode/api.html) | `REDcodeApi` version 1 |
