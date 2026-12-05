# The registry and its merge checks

The registry is the list of mods on EDGEmods: one small file per mod in [`registry/`](https://github.com/Edgemodders/EDGEmods/tree/main/registry). Publishing a mod opens a pull request that adds its file. The merge checks look at the mod's repository and release, report in plain words on the pull request, and merge it by themselves when every check passes.

**Status: R2, built 2026-10-17, for the owner's review.** The checks run, and the EDGEmods GitHub App (`edgemods-registry`) is set up to merge. **First end-to-end test, 2026-10-17:** [pull request #1](https://github.com/Edgemodders/EDGEmods/pull/1) published the test mod [CyberbuildsAI/edgemods-test-mod](https://github.com/CyberbuildsAI/edgemods-test-mod); every step passed, ClamAV found it clean, and the App merged it by itself. **The first REDnode mod, 2026-11-29** (the owner's yes that day): [pull request #4](https://github.com/Edgemodders/EDGEmods/pull/4) published [CyberbuildsAI/edgemods-test-rednode](https://github.com/CyberbuildsAI/edgemods-test-rednode), one HUD widget package (`edgemods-test-hud`); the checks found the package, marked the download "REDnode only, so it can install from the game", and it merged by itself. The code is in [`packages/checks`](https://github.com/Edgemodders/EDGEmods/tree/main/packages/checks) and the workflow in [`.github/workflows/registry.yml`](https://github.com/Edgemodders/EDGEmods/blob/main/.github/workflows/registry.yml).

## A registry file

`registry/<github-login>/<mod-id>.json`:

```json
{
  "schemaVersion": 1,
  "repo": "https://github.com/octocat/better-car-radio",
  "repoId": 123456789,
  "ownerId": 583231
}
```

One file per mod, so two modders publishing at once never conflict. The numeric ids survive renames, and tie the file to the account that owns the repository.

## The checks

A chain of steps. Each passes or fails with reasons; once one fails, the rest wait, so the modder sees the first thing to fix. Problems are errors; advice (warnings) never stops a mod.

| Step | Passes when |
|---|---|
| The pull request | It is open and adds exactly one file, `registry/<login>/<mod-id>.json`, in the folder of the person who opened it. The file is valid, and its `ownerId` is that person's GitHub id. Removing or editing registry files is for admins; new versions need no pull request |
| The mod's repository | It exists, is public, not archived, and belongs to the person who opened the pull request (a personal account for now). Its `repoId` matches. The account and repository are not on the private blocklist. The mod id is not used by anyone else, and the repository is not registered under another id. A fork, or an id one letter away from another, is advice for the admins' spot review |
| edgemods.json | It is on the default branch, passes the [format's](manifest.html) checks, has the same id as the registry file, and names the repository's owner as `author.github` |
| Requirements on EDGEmods | Every EDGEmods mod the release needs, for the whole mod or for one file, is on the registry and has a published release at the `version` picked (`v<version>`). Outside links are listed, not checked |
| The release | A published release is tagged `v<version>`, has every file `edgemods.json` lists (same names, not empty, under 2 GiB), and its tagged commit has `edgemods.json` for that same id and version |
| The mod page and images | At the release's tag: the page and every image exist with exactly the same capitals, the images are real PNG, JPEG or WebP files, the card is 2:1, and no file is too large for git |
| The downloads | Each listed file is downloaded and hashed (SHA-256), and its contents listed without extracting anything. It fails for paths that climb out of the folder or are absolute, names with text-reversing characters, password-protected files, an empty archive, or anything the malware scanner finds. Game plugins (`.dll`, `.asi`) and programs are allowed; they are listed, and the mod page will say the mod runs code. **REDnode packages:** each `rednode-app.json` is read (at most 64 KB), and the packages are recorded (id, name, version, window, HUD widget, Node mod or service, permissions, the REDnode version needed). A Node mod or a service counts as running code. A file that is nothing but packages, at the top or under `red4ext/plugins/REDnode/apps/`, with at most a licence or readme beside them, is **REDnode only**: the in-game browser can install it. A `rednode-app.json` that is not JSON or has no valid id fails, and so does a mod of type `rednode` with no package in any file |

The report on the pull request lists every step, the problems and advice, and a table of what each download contains, with its scan result and hash. Text from the mod's repository is escaped so it cannot become markup or mention anyone.

### Safety of the workflow

| Rule | Why |
|---|---|
| `pull_request_target`, which runs without waiting for approval | Every new modder is a first-time contributor, whose plain `pull_request` workflows would wait for an admin |
| The pull request's code is never checked out or run | `pull_request_target` has write access and secrets |
| The mod's files are read as data: parsed, measured, hashed, listed | Nothing from a mod runs on the runner. ClamAV and 7-Zip read the downloads; neither runs them |
| Values from the pull request reach the shell only through environment variables | No script injection |
| The merge names the exact commit that was checked (`--match-head-commit`) | A push after the checks cannot slip in |
| Least permissions: read contents, write pull request comments; the App token only for the merge | |

## The release check

A new release of a mod already on the registry needs no pull request. It gets the **release check**, built 2026-12-04: the same steps for that one release, from the registry file on `main`, and the result recorded on the website. The website shows a release only once it passed. A failing release is recorded too, so the website keeps showing the release before it.

| Step | Passes when |
|---|---|
| The registry file | The mod's `registry/<login>/<mod-id>.json` is on `main`. The mod is found through it only, never through what the release says about itself |
| The mod's repository | It still exists and is public. Its GitHub id is the one in the registry file, so it is the repository that was published, not one made again under the same name. It still belongs to the modder who published it. It is not on the blocklist |
| edgemods.json at the release | At the tag `v<version>`, it passes the format's checks and names the same mod id, this version, and the repository's owner as `author.github` |
| Requirements, the release, the page and images, the downloads | The same as the merge checks above |

A check that could not finish, because GitHub or the scanner failed and not the mod, records nothing and is started again.

| Where | How it starts |
|---|---|
| GitHub (`.github/workflows/release-check.yml`) | The index rebuild (`index.yml`, hourly and after each publish) hands its index to the website, which answers with the releases that have no check yet (up to 20, newest first). The rebuild starts **Release check** for each. It can also be started by hand from the Actions tab (mod id and version), or by a `repository_dispatch` event `release-check` with `{ mod, version }`. It runs on GitHub's runner with ClamAV, and needs the same `EDGEMODS_SITE` variable and `EDGEMODS_CHECKS_SECRET` secret as the merge checks |
| A PC | `node packages/checks/bin/release-check.mjs --mod <id> --version <version>` (below) |

Run it by hand, here for the REDnode test mod, recording the result on the website running on this PC:

```bash
npm run build
GITHUB_TOKEN=$(gh auth token) EDGEMODS_SITE=http://localhost:8800 node packages/checks/bin/release-check.mjs --mod edgemods-test-rednode --version 1.0.0 --no-scan
```

- It reads `EDGEMODS_CHECKS_SECRET` from the checkout's `.env`, as the website does. Any random value works on a PC, as long as the website started with the same one.
- Without `EDGEMODS_SITE` it only reports.
- `--no-scan` leaves out the malware scan, because this PC has no ClamAV. It is allowed only for a website on this machine. The report and the mod page then say the files were checked but not scanned. With ClamAV installed, leave it out, or name the program with `--scanner <path to clamscan>`.
- Exit code: 0 passed, 1 did not pass (both recorded when a site is set), 2 could not run or finish (nothing recorded).

Both test mods passed it on this PC on 2026-12-04, reporting only, without a scan. The same day, **Release check** started by hand on GitHub (run 47454131134) passed the REDnode test mod, ClamAV clean, reporting only, as the site is not live yet.

## Setup (the owner, on GitHub)

Steps 1 to 3 were done on 2026-10-17. Without them, the checks still run and report, and the report says the pull request will merge once the App is set up. To check the setup at any time, run the **App check** workflow from the Actions tab ([`.github/workflows/app-check.yml`](https://github.com/Edgemodders/EDGEmods/blob/main/.github/workflows/app-check.yml)): it gets an App token and fails if the variable, the key or the installation is missing. `EDGEMODS_APP_ID` must be a variable, not a secret.

| Step | Where | What |
|---|---|---|
| 1. Create the EDGEmods GitHub App | github.com/organizations/Edgemodders/settings/apps/new (the organization's settings, so the App belongs to Edgemodders, not a personal account) | Name "EDGEmods registry". Untick Webhook "Active". Repository permissions: Contents read and write, Pull requests read and write, Metadata read. "Where can this GitHub App be installed?": Only on this account. Create it |
| 2. Install it on EDGEmods only | The App's page > Install App > Edgemodders > Install | Choose "Only select repositories" and pick EDGEmods. The repository is chosen here, not on the create form |
| 3. Give the workflow the App | EDGEmods > Settings > Secrets and variables > Actions | Variable `EDGEMODS_APP_ID` (the App ID shown on the App's page). Secret `EDGEMODS_APP_PRIVATE_KEY`: on the App's page, Private keys > Generate a private key, then paste the whole downloaded `.pem` file |
| 4. Allow it to merge (only if `main` has rules) | EDGEmods > Settings > Rules > Rulesets | Skip this when there are no rulesets (true on 2026-10-17). If one is added later that requires pull requests or reviews on `main`, add the App to its bypass list. Do not create a ruleset just for this |
| 5. Once the website is live (R3h) | The same Actions settings | Variable `EDGEMODS_SITE` (`https://edgemods.ai`) and secret `EDGEMODS_CHECKS_SECRET` (the same value as on the server) connect the website: the checks ask its private blocklist, and record a passing result there before the merge, so the release shows. The release check and the index rebuild use the same two. Until then the report says "Blocklist: not connected yet". The variable without the secret stops the checks rather than skipping the blocklist. [Deploy](deploy.html), step 7 |

## Run the checks by hand

```powershell
npm run build
$env:GITHUB_TOKEN = gh auth token
node packages/checks/bin/registry-check.mjs --repo Edgemodders/EDGEmods --pr 12 --report report.md
```

ClamAV (`clamscan`) and 7-Zip (`7z`) must be installed for the downloads step; on Windows that step fails with "ClamAV is not installed", and the earlier steps still run.

## Open points

| Point | Notes |
|---|---|
| Organization-owned mods | Refused for now: the checks cannot see who in an organization may publish |
| VirusTotal | ClamAV runs now. VirusTotal's terms for this use still need reading; it could be added as a second scanner |
| Further end-to-end tests | The first passed (pull request #1). Failing cases on GitHub (a bad release, a dirty download) need new public pull requests: the owner's go-ahead first. The unit tests cover them with a fake GitHub |
