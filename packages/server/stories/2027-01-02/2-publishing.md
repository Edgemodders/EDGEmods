---
title: Put your mod on EDGEmods from the website
summary: Add a mod is open: connect GitHub, pick your repository, fill in a short form and press Publish. Fixing your page, tags or card no longer needs a new version.
---
Since 1 January, **Add a mod** works on edgemods.ai. If your mod is in a GitHub repository, it can be on EDGEmods in a few minutes.

## How it works

1. Sign in, then **Add a mod** in the menu.
2. **Connect GitHub**. EDGEmods uses its own GitHub App, and you choose which repositories it can see. It never gets your whole account.
3. Pick the repository. The name, summary and tags are filled in from it.
4. Upload a card picture and your zips, and write the mod page in the editor on the site. Or use your README as the page.
5. Press **Publish**.

EDGEmods commits `edgemods.json` and the page (`edgemods/page.md`, with its pictures) to your repository and makes the release. Your mod shows at once, marked **New: checking files**. Downloads open as soon as the files pass the release check, malware scan included.

## Your repository, your mod

Your files, text, pictures and history stay in your repository, under your license. EDGEmods reads them from there. Nothing is uploaded twice, and leaving EDGEmods loses nothing.

## Upkeep without a release

A typo in the summary, a missing tag or a better card picture no longer needs a new version. On your mod's page, **Edit the page** changes the page, name, summary, type, tags, links and card in one commit. Versions, files, requirements and the license still change only with a release, so players always know what they downloaded.

## From VS Code, soon

The EDGEmods extension for VS Code, not released yet, publishes the same way from the editor. It can publish a folder, or the REDcode project you have open, with the form filled in from the project and the pack zipped for you. An assistant connected to it can do the same, asking you before anything is sent.
