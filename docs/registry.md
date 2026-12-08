# The registry and the release check

The registry is the list of mods on EDGEmods: each mod's id and the GitHub repository it lives in. Since 2026-12-07 it lives in the website's database (`site.db`, its `registry` table), not in this repository ([the design](design.html#publishing-on-the-website-decided-the-owner-2026-12-07)). A mod joins it when it is published on the website (**Add a mod**), and the website shows it at once while its first release is checked.

**History.** From R2 (2026-10-17) to 2026-12-06 the registry was a folder in this repository, `registry/<github-login>/<mod-id>.json`, and publishing opened a pull request that the merge checks merged by themselves. Both test mods were published that way: [pull request #1](https://github.com/Edgemodders/EDGEmods/pull/1) ([CyberbuildsAI/edgemods-test-mod](https://github.com/CyberbuildsAI/edgemods-test-mod)) and [pull request #4](https://github.com/Edgemodders/EDGEmods/pull/4) ([CyberbuildsAI/edgemods-test-rednode](https://github.com/CyberbuildsAI/edgemods-test-rednode)). The folder and the pull request's checks were retired on 2026-12-07; their steps live on as the release check below.

## A registry entry

| Field | What it is |
|---|---|
| Mod id | The mod's id on EDGEmods, unique across EDGEmods: requirements point at it |
| Repository | `owner/name` when it was published |
| Repository id | GitHub's numeric id for the repository, which stays the same if it is renamed or moved. One repository is one mod |
| Owner id and login | The repository's owner: a person or an organisation |
| Added by | The EDGEmods account, and the GitHub user, that published it |

EDGEmods' own workflows ask the website for entries with `POST /api/v1/registry/lookup`, signed with `EDGEMODS_CHECKS_SECRET`: the index rebuild asks for every mod, the release check for the mod it checks and the mods its requirements name.

### By hand, on the server

`edgemods-registry` works on `site.db` in `EDGEMODS_DATA`, and may run while the website runs:

```bash
node packages/server/bin/edgemods-registry.mjs list
node packages/server/bin/edgemods-registry.mjs add CyberbuildsAI/edgemods-test-mod     # id from its edgemods.json, or --mod <id>
node packages/server/bin/edgemods-registry.mjs remove edgemods-test-mod
node packages/server/bin/edgemods-registry.mjs import <a registry folder from before 2026-12-07>
```

A mod added or removed this way shows or goes at the next index rebuild.

## The release check

Every release of a mod on the registry, its first included, gets the **release check** before the website offers its files. The website shows a release only once it passed. A failing release is recorded too: the website keeps showing the release before it, or, for a new mod, takes its page down and tells the modder why.

| Step | Passes when |
|---|---|
| On the EDGEmods registry | The mod is on the registry. It is found through the registry only, never through what the release says about itself |
| The mod's repository | It still exists and is public. Its GitHub id is the registered one, so it is the repository that was published, not one made again under the same name. It still belongs to the account that owned it when it was published (a person or an organisation). It is not on the blocklist |
| edgemods.json at the release | At the tag `v<version>`, it passes the [format's](manifest.html) checks and names the same mod id, this version, and the repository's owner as `author.github` |
| Requirements on EDGEmods | Every EDGEmods mod the release needs, for the whole mod or for one file, is on the registry and has a published release at the `version` picked (`v<version>`). Outside links are listed, not checked |
| The release | A published release is tagged `v<version>`, has every file `edgemods.json` lists (same names, not empty, under 2 GiB), and its tagged commit has `edgemods.json` for that same id and version |
| The mod page and images | At the release's tag: the page and every image exist with exactly the same capitals, the images are real PNG, JPEG or WebP files, the card is 2:1, and no file is too large for git |
| The downloads | Each listed file is downloaded and hashed (SHA-256), and its contents listed without extracting anything. It fails for paths that climb out of the folder or are absolute, names with text-reversing characters, password-protected files, an empty archive, or anything the malware scanner finds. Game plugins (`.dll`, `.asi`) and programs are allowed; they are listed, and the mod page will say the mod runs code. **REDnode packages:** each `rednode-app.json` is read (at most 64 KB), and the packages are recorded (id, name, version, window, HUD widget, Node mod or service, permissions, the REDnode version needed). A Node mod or a service counts as running code. A file that is nothing but packages, at the top or under `red4ext/plugins/REDnode/apps/`, with at most a licence or readme beside them, is **REDnode only**: the in-game browser can install it. A `rednode-app.json` that is not JSON or has no valid id fails, and so does a mod of type `rednode` with no package in any file |

A check that could not finish, because GitHub, the website or the scanner failed and not the mod, records nothing and is started again.

| Where | How it starts |
|---|---|
| GitHub (`.github/workflows/release-check.yml`) | The website starts it when a mod is published or gets a release (`EDGEMODS_RELEASE_CHECK=github`). The index rebuild (`index.yml`, hourly) hands its index to the website, which answers with the releases that have no check yet (up to 20, newest first); the rebuild starts **Release check** for each. It can also be started by hand from the Actions tab (mod id and version), or by a `repository_dispatch` event `release-check` with `{ mod, version }`. It runs on GitHub's runner with ClamAV, and needs the `EDGEMODS_SITE` variable and the `EDGEMODS_CHECKS_SECRET` secret |
| The website's own machine | `EDGEMODS_RELEASE_CHECK=local`: the website runs the command below itself, for a PC |
| By hand | `node packages/checks/bin/release-check.mjs --mod <id> --version <version>` (below) |

Run it by hand, here for the REDnode test mod, recording the result on the website running on this PC:

```bash
npm run build
GITHUB_TOKEN=$(gh auth token) EDGEMODS_SITE=http://localhost:8800 node packages/checks/bin/release-check.mjs --mod edgemods-test-rednode --version 1.0.0 --no-scan
```

- It reads `EDGEMODS_CHECKS_SECRET` from the checkout's `.env`, as the website does. Any random value works on a PC, as long as the website started with the same one.
- Without `EDGEMODS_SITE` there is no registry to ask: `--mod-repo owner/name` names the repository, and the check only reports.
- `--no-scan` leaves out the malware scan, because this PC has no ClamAV. It is allowed only for a website on this machine. The report and the mod page then say the files were checked but not scanned. With ClamAV installed, leave it out, or name the program with `--scanner <path to clamscan>`.
- Exit code: 0 passed, 1 did not pass (both recorded when a site is set), 2 could not run or finish (nothing recorded).

Both test mods passed it on this PC on 2026-12-04, reporting only, without a scan. The same day, **Release check** started by hand on GitHub (run 47454131134) passed the REDnode test mod, ClamAV clean, reporting only, as the site is not live yet.

### Safety of the workflow

| Rule | Why |
|---|---|
| Never started by a pull request | It has a secret, and reads strangers' repositories |
| The mod's files are read as data: parsed, measured, hashed, listed | Nothing from a mod runs on the runner. ClamAV and 7-Zip read the downloads; neither runs them |
| The mod id and version reach the shell only through environment variables, and the command refuses malformed ones | No script injection |
| Least permissions: read contents | |

## Setup (the owner, on GitHub)

| Step | Where | What |
|---|---|---|
| Once the website is live (R3h) | EDGEmods > Settings > Secrets and variables > Actions | Variable `EDGEMODS_SITE` (`https://edgemods.ai`) and secrets `EDGEMODS_CHECKS_SECRET` and `EDGEMODS_INDEX_SECRET` (the same values as on the server) connect the website: the release check and the index rebuild ask its registry and record their results there. [Deploy](deploy.html), step 7 |

The **EDGEmods registry** GitHub App (made 2026-10-17 to merge the publish pull requests) is no longer needed for that. The **App check** workflow still checks it, until the owner decides whether it keeps a use. Publishing uses a different App, the **EDGEmods** App ([its setup](github-app-setup.html)).

## Open points

| Point | Notes |
|---|---|
| VirusTotal | ClamAV runs now. VirusTotal's terms for this use still need reading; it could be added as a second scanner |
| The registry App | Remove it, or keep it for the website to start the release check (it would need Actions: write)? The owner's call |
