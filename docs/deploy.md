# Deploy

How to put the EDGEmods website on the server at https://edgemods.ai, and how to update it. It is written to be followed step by step, by a person or by the Claude session that looks after the server. Written 2026-11-22 for R3h. **Steps 1 to 7 are done on the server (2026-12-18 and 19; step 4 by hand, the site open to the owner's address only, the four signed API addresses open to all; step 5's backup to `s3://edgemodders/site.db`)**, so read what each step prints. On 2026-11-22 the scripts ran in an Amazon Linux 2023 container with systemd and Node 22.23 (on a PC, with Docker):

| Tried | Result |
|---|---|
| `setup-edgemods.sh`: first install, a second run, an update, a broken update, a dry run | All worked. The broken build was rolled back in 3 seconds, and the old one answered again. The first install took about 2 minutes, most of it downloading packages. The unit's hardening scores 1.7 ("OK") in `systemd-analyze security`; the service used 23 MB and cannot write its own code |
| The nginx site, written as `add-domain.sh` writes it | `nginx -t` passes, www redirects, the internal download location answers 404 from outside, a 2 MB body is refused on ordinary paths |
| The index handover | Through nginx and with the send script; `systemctl reload edgemods` reloads an index |
| Not tried | certbot and the DNS check (`add-domain.sh`), Litestream with a real bucket (`setup-litestream.sh`), downloads at the free speed through nginx. These need the server |
| On the server, 2026-12-18 (the server session, at 7101874, local only) | Steps 1 to 3: `setup-edgemods.sh` ran in about 14 seconds with Node 24.18.0, no `STOPPED`, and `/healthz` answered `{"ok":true,"mods":0,...}` on `127.0.0.1:8800`. No nginx site yet: the owner gives the server blocks' details first. Two fixes to this page came from it (step 3's log lines, step 6's commands run from `/opt/edgemods/current`). Then at 405a275: the two test mods added and an index built on the server, `"mods":2`, both "checking" as expected |
| On the server, 2026-12-18 and 19 (the owner and the server session) | Step 4 done by hand, not with `add-domain.sh`: `/etc/nginx/conf.d/edgemods.ai.conf` written from `deploy/nginx/edgemods.ai.conf`, HTTPS from certbot for `edgemods.ai` and `www`, open to the owner's address only for testing (403 for everyone else, so GitHub's calls in steps 6 and 7 cannot reach it yet). The server's shared drop rules for scanner paths are included, with `.7z` allowed for downloads. The limit is in the 443 block only, so `certbot renew --dry-run` passed (2026-12-19) and the renewal job runs twice a day. The production Auth0 tenant set up from [Auth0 for the live site](auth0-prod-setup.html) on 2026-12-19: the log says `Sign-in: on, with login.edgemods.ai`, nothing missing. Signing in with GitHub, Google and email worked on 2026-12-19 (the owner), after one fix: the GitHub connection in Auth0 held a client secret GitHub refused ("The client_id and/or client_secret passed are incorrect"), replaced with a new one from the "EDGEmods" OAuth App. Not tried yet: a download through nginx |
| Steps 6 and 7 on the live site, 2026-12-19 (the owner, with the server session) | The four signed addresses (`registry/lookup`, `admin/index`, `checks`, `blocklist/check`; POST only) opened to everyone, the rest still limited to the owner's address; the two secrets in `/etc/edgemods.env` and in GitHub. **Index rebuild** run 50463631217: `edgemods.ai took the index`, then a **Release check** for each test mod (runs 50463666246 and 50463663774): each asked the site's registry and blocklist, ClamAV clean, "The passing result is recorded on edgemods.ai." Both test mods then showed with `"checking": false`. The first rebuild before the addresses were opened got 403 from nginx. The server session's review of `admin/index` led to the upload signature checked before writing (d733a2b) |

The plan behind it is in [the design](design.html#hosting) ("Hosting" and "Runners"). In short: EDGEmods runs on the same server as TheLostRealms, beside it and never inside it. It has its own user, folder, settings, service, nginx file, backup unit and S3 bucket, and changes nothing of TheLostRealms'.

## What goes where

| Thing | Where | Made by |
|---|---|---|
| The code, one folder per commit | `/opt/edgemods/releases/<commit>`, and `/opt/edgemods/current` pointing at the one that runs. Owned by root; the service can read it but not change it | `setup-edgemods.sh` |
| The settings | `/etc/edgemods.env`, root:edgemods, mode 0640 | `setup-edgemods.sh` copies `deploy/edgemods.env.example` the first time; you fill it |
| The data | `/var/lib/edgemods`: `site.db` (accounts, likes, downloads, moderation, check results), `index.db` (the mods, rebuilt from the registry), `images/` (a cache) | The service |
| The service | `edgemods.service`, user `edgemods`, listening on `127.0.0.1:8800` only | `setup-edgemods.sh`, from `deploy/systemd/` |
| nginx | `/etc/nginx/conf.d/edgemods.ai.conf` (the site) and `/etc/nginx/edgemods/edgemods-downloads.conf` (free downloads at a set speed) | `add-domain.sh` and `setup-edgemods.sh` |
| Backups | `litestream-edgemods.service` and `/etc/litestream-edgemods.yml`, `site.db` only, to EDGEmods' own bucket | `setup-litestream.sh` |
| New indexes | `.github/workflows/index.yml` in this repository, which sends a fresh `index.db` to the site | GitHub Actions |

Ports on the server: EDGEmods uses 8800; TheLostRealms uses 8787 and 8790 to 8794.

## Before you start: the owner's part

These need the owner's accounts or decisions. A session on the server cannot do them.

| What | Details |
|---|---|
| DNS | `A` records for `edgemods.ai` and `www.edgemods.ai`, pointing at the server's public address. Add them first: Let's Encrypt checks them, and limits retries after failures |
| Auth0, production | The production tenant, step by step in [Auth0 for the live site](auth0-prod-setup.html), with its login domain `login.edgemods.ai`, its own Google and GitHub keys, and email through Amazon SES |
| Privacy and terms pages | Google's consent screen asks for both, and a site with accounts needs them. Drafted 2026-11-23 at `/privacy` and `/terms` (`packages/server/src/pages/legal.ts`), with the facts from the code; the owner fills the [bracketed] gaps (who runs EDGEmods, contact, log and backup days, the minimum age, the law), agrees the text and sets `LEGAL_DRAFT` to false |
| The bucket | A new S3 bucket for EDGEmods' backups: versioned, private (block all public access), encrypted. The policy for the server's role is in step 5 |
| Secrets | Two random values: `EDGEMODS_CHECKS_SECRET` and `EDGEMODS_INDEX_SECRET`, each made with `openssl rand -base64 48`. Each goes in two places: `/etc/edgemods.env` on the server, and the EDGEmods repository's Actions secrets. Also `EDGEMODS_SESSION_SECRET`, on the server only |
| A GitHub token for the server | Optional: a fine-grained token with public read only, for `EDGEMODS_GITHUB_TOKEN`. Without one, GitHub allows the server 60 reads an hour |
| The EDGEmods GitHub App, for Add a mod | The App from [GitHub App setup](github-app-setup.html), with its **At launch** changes: the live callback and setup addresses, the webhook and its secret. Its lines go in `/etc/edgemods.env`, its private key in a file such as `/etc/edgemods-github-app.pem` (root:edgemods, 0640). Without the App the site runs, and Add a mod says it is not set up |
| A token that starts the release check | `EDGEMODS_DISPATCH_TOKEN`: a fine-grained token for Edgemodders/EDGEmods only, with Actions: read and write (step 7). Without it, a mod published on the site waits for the hourly rebuild to be checked |

Secrets go straight into the file on the server, or into GitHub's settings page. Never put them in a chat, an issue, a commit or a log.

Steps 1 to 3 can run before the owner's part is done: the service then runs on `127.0.0.1:8800` only, with sign-in off, and the log names each missing setting. Step 4 needs DNS, step 5 the bucket, steps 6 and 7 the secrets in GitHub. Stop at the first step whose part is missing and tell the owner which.

## 1. Check the server

```sh
node -v                        # 22.13 or newer (node:sqlite); the service runs /usr/bin/node
command -v nginx certbot git curl
litestream version             # v0.5.17, as TheLostRealms installed it
sudo ss -ltnp | grep 8800      # nothing should answer here yet
```

| If | Do |
|---|---|
| Node is older than 22.13, or not at `/usr/bin/node` | Install a newer Node there first. TheLostRealms' services use `/usr/bin/node` too, so check with the owner before changing it |
| Something already listens on 8800 | Stop. Set `EDGEMODS_PORT` to a free port in `/etc/edgemods.env` after step 3, and tell the owner |

## 2. Get the code

Clone into the home folder of the account you log in with, not into `/opt` (the script builds from the clone and installs into `/opt`):

```sh
cd ~
git clone https://github.com/Edgemodders/EDGEmods.git
cd EDGEmods
```

## 3. Install the service

```sh
sudo ./deploy/setup-edgemods.sh --dry-run    # what it would do
sudo ./deploy/setup-edgemods.sh
```

The first run:

1. checks the server;
2. makes the `edgemods` user;
3. builds the commit you have checked out in a temporary folder, as your account, and copies it to `/opt/edgemods/releases/<commit>`;
4. copies the settings example to `/etc/edgemods.env`;
5. installs the unit and the nginx snippet;
6. builds the first `index.db` from the registry in `site.db` (empty on a new server);
7. starts the service and checks `http://127.0.0.1:8800/healthz`.

Each line starting `ok` is a step done. `STOPPED` names what failed, and nothing after it ran.

Then fill the settings. The owner, or whoever the owner gives the values to, types them in on the server:

```sh
sudo nano /etc/edgemods.env
sudo systemctl restart edgemods
journalctl -u edgemods -n 20 --no-pager
```

Once the sign-in settings are filled, the log should say `Sign-in: on, with <tenant>; come back to https://edgemods.ai/auth/callback`. While none of them is set, it says `Sign-in: off (none of EDGEMODS_AUTH0_DOMAIN, ... is set ...)`; with some set, each one still missing is named under `Sign-in: off.`. `Add a mod: off (no GitHub App ...)` shows until the App's lines are in. Every setting is described in the file itself.

**Check:** `curl -s http://127.0.0.1:8800/healthz` answers `{"ok":true,...}`. `mods` is 0 on a new server: the registry is empty until step 6.

## 4. The domain and HTTPS

```sh
sudo ./deploy/add-domain.sh --dry-run
sudo ./deploy/add-domain.sh
```

It checks that `edgemods.ai` and `www.edgemods.ai` point at this server. Then it writes `/etc/nginx/conf.d/edgemods.ai.conf` from `deploy/nginx/edgemods.ai.conf` and tests nginx; if the test fails, it removes the file. Then it asks certbot for the certificate (certbot asks for an email the first time on a machine), and checks `https://edgemods.ai/healthz` from outside.

It edits no other nginx file. If another file already serves `edgemods.ai`, it stops and names it.

**If the site is open to some addresses only while it is tested** (a security group or a firewall rule): certbot's check needs port 80 reachable from anywhere, as Let's Encrypt fetches a file from its own servers, and again at each renewal, about every 60 days. So keep port 80 open to all, which only redirects to HTTPS and serves that file, and limit 443 alone. If the limit is in nginx instead, allow `/.well-known/acme-challenge/` to everyone on port 80, and check with `sudo certbot renew --dry-run`. The script's last check calls `https://edgemods.ai/healthz` from the server itself, so allow the server's own public address on 443 too.

**Check:** `https://edgemods.ai` shows the home page; `https://www.edgemods.ai` goes to it; signing in works.

**Also check** (the downloads snippet has never run on a server):

- Download a file while signed in. It should arrive at about `EDGEMODS_FREE_SPEED` MB a second.
- `sudo ls /var/lib/nginx/tmp/proxy` (or the distribution's proxy temp folder) stays empty during a download.
- If downloads fail, look at the resolver and CA bundle lines in `/etc/nginx/edgemods/edgemods-downloads.conf`, then `sudo tail /var/log/nginx/error.log`.

## 5. Backups

Add this statement to the server's instance role, with the bucket's name in place of `<bucket>`. It lets the server write backups but never destroy old versions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "EdgemodsLitestream", "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket", "s3:GetBucketLocation"],
      "Resource": ["arn:aws:s3:::<bucket>", "arn:aws:s3:::<bucket>/*"] },
    { "Sid": "EdgemodsLitestreamKeepHistory", "Effect": "Deny",
      "Action": ["s3:DeleteObjectVersion", "s3:PutBucketVersioning", "s3:PutLifecycleConfiguration", "s3:DeleteBucket"],
      "Resource": ["arn:aws:s3:::<bucket>", "arn:aws:s3:::<bucket>/*"] }
  ]
}
```

Then:

```sh
sudo BUCKET=<bucket> ./deploy/setup-litestream.sh --dry-run
sudo BUCKET=<bucket> ./deploy/setup-litestream.sh
```

**On the live server (since 2026-12-19):** site.db is backed up to `s3://edgemodders/site.db`, at the top of the shared, versioned `edgemodders` bucket, beside EDGEdb's nightly database dumps (`postgres/edgedb/`). The server session set it up with the owner's yes (`BUCKET=edgemodders`). A restore test passed, and `backup-restore-test.timer` repeats it monthly. It stays there: a working, tested backup is worth more than a tidier folder.

**In a folder of a shared bucket, for a new install:** `PREFIX` puts the backup in its own folder, and this statement covers only that folder, so it cannot touch the other backups:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "EdgemodsLitestreamObjects", "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::edgemodders/edgemods/*" },
    { "Sid": "EdgemodsLitestreamList", "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetBucketLocation"],
      "Resource": "arn:aws:s3:::edgemodders",
      "Condition": { "StringLike": { "s3:prefix": ["edgemods/*", "edgemods"] } } },
    { "Sid": "EdgemodsLitestreamKeepHistory", "Effect": "Deny",
      "Action": ["s3:DeleteObjectVersion"],
      "Resource": "arn:aws:s3:::edgemodders/edgemods/*" }
  ]
}
```

`s3:GetBucketLocation` takes no prefix, so the condition only narrows the list. The history is kept only if the bucket is versioned: check that it is. Then:

```sh
sudo BUCKET=edgemodders PREFIX=edgemods/site.db ./deploy/setup-litestream.sh --dry-run
sudo BUCKET=edgemodders PREFIX=edgemods/site.db ./deploy/setup-litestream.sh
```

**Moving the backup** of a site that is already backed up is not a re-run with a new `PREFIX`. Litestream's local state (`/var/lib/edgemods/.site.db-litestream`) belongs to the old place, and its first sync to a new, empty place fails with "open ltx file ... no such file or directory" (seen 2026-12-24). It needs the unit stopped, that folder moved aside and a fresh first sync. Do that only on purpose, with the owner's yes, and keep the old backup until the new one has passed a restore.

It writes `/etc/litestream-edgemods.yml` and the `litestream-edgemods` unit. Before enabling anything, it syncs once as the `edgemods` user. After enabling, it looks in the bucket for the backup files; a running unit alone proves nothing. TheLostRealms' `litestream.service` and `/etc/litestream.yml` are not touched.

**Check:** the script ends with `Done` and lists files in the bucket. Then try the restore it prints, once, now.

**Files beside site.db:** Litestream backs up site.db only. News stories' pictures (since 2027-01-02) are files in `<data>/news/` (`/var/lib/edgemods/news`), named `<story id>.<png|jpeg|webp>`; site.db holds the stories and which picture each has. A lost picture leaves its story without one, and an admin uploads it again. The proposal for the live server is a daily `aws s3 sync /var/lib/edgemods/news s3://edgemodders/news/` (no `--delete`, so the versioned bucket keeps removed pictures). It is a backup change, so it waits for the owner's yes; the server session has it on the owner's pre-launch list.

## 6. New indexes from GitHub

The site reads a mod at once when it is published on the website; everything else comes from the hourly rebuild. `.github/workflows/index.yml` builds a fresh `index.db` on GitHub's runner, every hour and when started by hand, from the website's registry (asked at `https://edgemods.ai/api/v1/registry/lookup`, signed with `EDGEMODS_CHECKS_SECRET`). It sends the index to `https://edgemods.ai/api/v1/admin/index`, signed with `EDGEMODS_INDEX_SECRET`. The site checks the index opens, is the right format, and has at least half the mods that show now. Then it swaps it in. Otherwise it keeps the old one and logs why.

GitHub's runners call the site from changing addresses, so this step and step 7 need `https://edgemods.ai/api/` reachable from anywhere: lift any limit to some addresses first.

In the EDGEmods repository on GitHub, Settings, Secrets and variables, Actions (the owner):

| Kind | Name | Value |
|---|---|---|
| Secret | `EDGEMODS_INDEX_SECRET` | The same value as in `/etc/edgemods.env` |
| Secret | `EDGEMODS_CHECKS_SECRET` | The same value as in `/etc/edgemods.env` |
| Variable | `EDGEMODS_SITE` | `https://edgemods.ai`. The workflow does nothing until this is set |
| Variable, optional | `EDGEMODS_INDEX_RUNS_ON` | Leave unset: the rebuild runs on GitHub's runner (the owner, 2026-11-22). `["self-hosted","edgemods"]` would use a runner on the server, which is not set up |

The registry starts empty on a new server. Put the two test mods on it (the server session). Run the commands from the installed build, `/opt/edgemods/current`: the checkout in your home folder has no `node_modules` or `dist`, since the script builds in a temporary folder.

```sh
cd /opt/edgemods/current
sudo -u edgemods env EDGEMODS_DATA=/var/lib/edgemods /usr/bin/node packages/server/bin/edgemods-registry.mjs add CyberbuildsAI/edgemods-test-mod
sudo -u edgemods env EDGEMODS_DATA=/var/lib/edgemods /usr/bin/node packages/server/bin/edgemods-registry.mjs add CyberbuildsAI/edgemods-test-rednode
sudo -u edgemods env EDGEMODS_DATA=/var/lib/edgemods /usr/bin/node packages/server/bin/edgemods-registry.mjs list
```

Before the index rebuild from GitHub is connected, an index with them can be built on the server, then swapped in as below:

```sh
cd /opt/edgemods/current
sudo -u edgemods /usr/bin/node packages/indexer/bin/edgemods-index.mjs --site-db /var/lib/edgemods/site.db --out /var/lib/edgemods/index.db.new
sudo -u edgemods mv /var/lib/edgemods/index.db.new /var/lib/edgemods/index.db
sudo systemctl reload edgemods
```

`/healthz` then shows `"mods":2`. Until a release has a passing check result (step 7), its mod shows as **New: checking files**, with nothing to download, and the API's cards say `"checking": true` (the rule in [Publishing on the website](design.html#publishing-on-the-website-decided-the-owner-2026-12-07)). Never record a check result by hand on the live site.

**Check:** in Actions, run **Index rebuild** by hand. Its last step says `edgemods.ai took the index`, and `journalctl -u edgemods | grep Index` on the server shows the swap.

An index can also be put in by hand: copy it to `/var/lib/edgemods/index.db.new`, run `sudo -u edgemods mv /var/lib/edgemods/index.db.new /var/lib/edgemods/index.db`, then `sudo systemctl reload edgemods`. Use `mv`: copying straight over the open file can break it.

## 7. Connect the release check

A release shows on the website only once its release check passed ([the registry](registry.html#the-release-check)). The check asks the site's registry and private blocklist, and records its result there, passing or failing, with the same `EDGEMODS_CHECKS_SECRET` and `EDGEMODS_SITE` as step 6. After each index rebuild, the site names the releases it has no result for, and the rebuild starts **Release check** for each. The website starts it at once for a mod published on it when `/etc/edgemods.env` has `EDGEMODS_RELEASE_CHECK=github` and a token that may start workflows (`EDGEMODS_DISPATCH_TOKEN`, a fine-grained token for Edgemodders/EDGEmods with Actions: read and write).

The test mods have no result on a new site. Run **Index rebuild** by hand once the secrets are set: its last step starts a **Release check** for each of them, and each records its result.

**Check:** the **Release check** runs pass, and the test mods' pages lose **New: checking files** and offer their downloads (`curl -s https://edgemods.ai/api/v1/mods` shows `"checking": false` on both cards).

## Updating

```sh
cd ~/EDGEmods
git pull
sudo ./deploy/setup-edgemods.sh
```

The script builds the new commit, points `/opt/edgemods/current` at it and restarts. If the new build does not answer on `/healthz` within 20 seconds, it puts back the build that ran before and shows the log. It keeps the last three builds. Your settings and data are never touched. If a new version adds a setting, the script lists it at the end.

When `deploy/nginx/edgemods-downloads.conf` changes, the script installs it and reloads nginx after `nginx -t`. The site file in `conf.d` belongs to certbot once it has added HTTPS, so the script never rewrites it. A change to `deploy/nginx/edgemods.ai.conf` is made in the live copy by hand, then `sudo nginx -t && sudo systemctl reload nginx`.

## When something is wrong

| What you see | Look at |
|---|---|
| The service does not start | `journalctl -u edgemods -n 50 --no-pager`. "There is no index" means the first index failed to build: run step 3 again and read its index lines |
| Sign-in is off | The log's lines under `Sign-in:` name each missing setting |
| 502 from nginx | `systemctl status edgemods`; that it listens on the port in `/etc/edgemods.env` |
| The site shows no mods | The index has none (`curl -s 127.0.0.1:8800/healthz`; is the registry empty? step 6), or a release check failed for every release (the **Release check** runs say why) |
| A mod stays on **New: checking files** | No check result has reached the site (step 7): the **Release check** run for it, and the secrets and `EDGEMODS_SITE` |
| A new index was refused | The **Index rebuild** run's last step, and `journalctl -u edgemods | grep Index` |
| Backups | `journalctl -u litestream-edgemods -n 50`; run `setup-litestream.sh` again, which checks everything again |
| Memory | The unit caps the service at 768 MB (`MemoryMax`); `systemctl status edgemods` shows what it uses |

## Not covered yet

| What | Why it matters |
|---|---|
| The GitHub webhook (R3g) | New releases show at the next hourly index instead of at once |
| Removing a mod from the registry on the Admin page | Admins can hide or block a mod; taking it off the registry is `edgemods-registry remove` on the server for now |
| A runner on the server (`deploy/runner/`) | The fallback if updates by the server session do not work out (the owner, 2026-11-22): it would deploy each commit. Not built |
