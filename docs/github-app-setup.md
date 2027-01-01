# The EDGEmods GitHub App

Add a mod, on the website, works through a GitHub App: a modder installs it on the repositories they choose, and EDGEmods can write to those only ([the design](design.html#publishing-on-the-website-decided-the-owner-2026-12-07)). This page is the owner's part: making the App on GitHub, and giving the website its keys. About 10 minutes.

It is a different App from the **EDGEmods registry** App (2026-10-17), which merged the old publish pull requests.

## The one-step way (since 2027-01-01)

GitHub's App manifest flow: the site sends GitHub the App's whole setup, you press **Create GitHub App** on GitHub's own page, and GitHub hands the App's keys straight back to the site, which keeps them in its data folder (`github-app.json` and `github-app.pem`, readable by the service only). No key passes through you, a chat or a settings file.

1. Signed in as an admin, open **Admin › GitHub App** (`/admin/github-app`; the Admin overview links it while publishing is off).
2. **Make it under Edgemodders** (you must be an owner of the organisation on GitHub), or **Make it under my own account**.
3. On GitHub's page, check the name and press **Create GitHub App**. GitHub sends you back: "GitHub made EDGEmods, and this server keeps its keys."
4. Restart the site (on the server: the server session, with your yes). Admin › GitHub App then says **On**, and the start line `Add a mod: on, with the GitHub App <name>`.

What the site asks GitHub for (`src/github-app-setup.ts`, `manifestFor`): **Contents: read and write** (and Metadata: read-only), installable by any account, Connect GitHub's callback `<site>/github/callback`, Add a mod as the setup page (redirect on update), and on edgemods.ai the webhook `<site>/api/v1/github/webhook` with the Release and Push events and a secret GitHub makes. The name is **EDGEmods** on edgemods.ai and **EDGEmods Dev** on a PC (no webhook: GitHub cannot reach a PC), so the PC's App and the live one never mix; make each from its own site. Settings in `.env` or `/etc/edgemods.env`, when set, win over the kept App.

The steps below are the same by hand, for when the one-step way cannot be used.

## 1. Make the App

On GitHub, in the Edgemodders organisation's settings, so the App belongs to Edgemodders: **https://github.com/organizations/Edgemodders/settings/apps/new**

| Field | Value |
|---|---|
| GitHub App name | `EDGEmods`. If GitHub says it is taken, `EDGEmods Publishing` |
| Homepage URL | `https://edgemods.ai` |
| Callback URL | `http://localhost:8800/github/callback`. Then **Add Callback URL** for each address you open the site at: `http://192.168.1.232:8800/github/callback` for the other computer on your network. Later, `https://edgemods.ai/github/callback` |
| Expire user authorization tokens | Ticked (GitHub's default) |
| Request user authorization (OAuth) during installation | Not ticked |
| Enable Device Flow | Not ticked |
| Setup URL | `http://192.168.1.232:8800/publish`, with **Redirect on update** ticked: after someone installs the App, GitHub sends them back to Add a mod. One address only; change it to `https://edgemods.ai/publish` at launch |
| Webhook, Active | Not ticked for now. New releases are picked up by the index rebuild until the webhook comes (PW5) |
| Repository permissions | **Contents: Read and write**. **Metadata: Read-only** is added by itself. Nothing else |
| Organization and account permissions | None |
| Where can this GitHub App be installed? | **Any account** |

**Create GitHub App.**

## 2. Its keys

On the App's page (General):

1. Note the **Client ID** (it starts with `Iv`), and the App's name in its public address: `https://github.com/apps/<this part>`.
2. **Client secrets › Generate a new client secret.** Copy it now; GitHub shows it once.
3. **Private keys › Generate a private key.** A `.pem` file downloads. Move it out of Downloads to a folder of its own that nothing syncs, such as `C:\Users\<you>\.edgemods\edgemods-app.pem`. It is the App's password: never in a repository, a chat or an issue.

## 3. Tell the website

Add these lines to `.env` at the checkout's top (git ignores it):

```
EDGEMODS_GITHUB_APP_SLUG=<the name in the App's address, such as edgemods>
EDGEMODS_GITHUB_APP_CLIENT_ID=<the Client ID>
EDGEMODS_GITHUB_APP_CLIENT_SECRET=<the client secret>
EDGEMODS_GITHUB_APP_PRIVATE_KEY_FILE=C:/Users/<you>/.edgemods/edgemods-app.pem
EDGEMODS_RELEASE_CHECK=local
EDGEMODS_CHECKS_SECRET=<any random text, if the line is not there yet>
```

`EDGEMODS_RELEASE_CHECK=local` checks a newly published mod on this PC, without a malware scan (this PC has no ClamAV), and records the result on this PC's site, so it stops showing **Checking files** a minute or two after Publish. The live site uses `github` instead ([deploy](deploy.html), step 7).

Then start the website ([dev setup](dev-setup.html#run-the-website-on-this-pc)). It prints `Add a mod: on, with the GitHub App <name>`, or which setting is missing.

## 4. Try it

[Hand tests](testing.html), test 7. In short: open **Add a mod**, **Connect GitHub**, **Give EDGEmods access to a repository** and pick a test repository of yours, then fill in the draft and Publish. Publishing writes to that repository (a commit and a release), so use one made for the test.

## At launch

| What | Change |
|---|---|
| Callback URL | Add `https://edgemods.ai/github/callback` |
| Setup URL | `https://edgemods.ai/publish` |
| Webhook (PW5) | Active, `https://edgemods.ai/api/v1/github/webhook`, a secret also in `EDGEMODS_GITHUB_APP_WEBHOOK_SECRET`, events Release and Push |
| The server's settings | The same lines in `/etc/edgemods.env`, the key file root:edgemods 0640, `EDGEMODS_RELEASE_CHECK=github` and `EDGEMODS_DISPATCH_TOKEN` |
