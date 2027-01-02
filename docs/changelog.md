# Changelog

What changed in each EDGEmods release, for players and modders. Each release takes its notes from its section here: the GitHub release, written by the release workflow once there is one.

The server and the extension have their own tags (`server-vX.Y.Z`, `extension-vX.Y.Z`; see [the design](design.html)). This file is the server's and the website's. The extension gets its own `CHANGELOG.md` in its folder when it is built, because the VS Code Marketplace and Open VSX show that one.

How to keep it (the convention in every Edgemodders repo, 2026-10-19):

- With each change a player or modder would notice, add a line under **Unreleased** in the same commit, in its group: **New**, **Changed**, **Fixed** or **Other**. One change per line. Leave out what only the tests see.
- Before a release, rename **Unreleased** to `## <version> (<date>)` and start a new empty **Unreleased** above it. The release workflow will stop if the version has no section.
- Links are full URLs, since the same text goes to GitHub and other sites.

## Unreleased

### New

- News: a **News** page (in the header row) with a card for each story, each story on its own page, and the five newest on the home page. EDGEmods' admins write them in **Admin › News**, as drafts until published, with a picture.
- **Trending** on the home page: the ten mods downloaded most in the last 7 days, beside the news. Recently reviewed moves down to 05.

- From the web, stored (not shown on the site yet): the taxonomy of mod types and their subcategories (Clothing › Shoes, Vehicles › Cars, ...), a store for cards from a weekly web search per subcategory, and the command that fills it (`edgemods-webcards.mjs`, with a dry run that lists the searches and their cost). Nexus Mods is never kept. It goes on edgemods.ai only after Perplexity's answer.

- Themes: pick Yellow HUD (the usual look) or Red HUD (REDnode's in-game overlay look) at the bottom of any page, or in your account menu. Your browser remembers it; no account needed, and it works without JavaScript.
- Upkeep without a release: a mod's name, summary, type, tags, links and card now come from its repository's latest commit, like its page, so fixing them needs no new version. Versions, files, requirements and license still change only with a release.
- Edit the page also edits the mod's name, summary, type, tags, links, adult flag and card, saved with the page in one commit; pictures the page no longer shows are taken out of the repository.
- Admin › GitHub App: admins make the EDGEmods GitHub App in one step on GitHub (its manifest), and the site keeps its keys itself; the Admin overview says when publishing is off for want of it.
- Publishing from VS Code: the website's Add a mod steps are open to the EDGEmods extension too, so a modder can publish a mod from VS Code the same way as on the website.
- EDGEdb, the game-file database, uses your EDGEmods sign-in: on the website at /edgedb/ once it is set up, and from VS Code through the EDGEmods extension. Admins only while it is being built.
- EDGEdb has its own allow list, so people besides the admins can use it without EDGEmods admin rights.
- Connect Steam, on your Account page: sign in on Steam's own page, and EDGEmods shows whether Cyberpunk 2077 is in your Steam library (Steam shows it only when your game details are public). Nothing needs it yet. Disconnect Steam deletes what EDGEmods kept.

- Browser Deck, at /deck and in the main menu: a mod manager in the browser, for players who want nothing to install. In Chrome or Edge on a computer, pick your game folder once, add mods (or press Add to Browser Deck on a mod's page), turn them on and press Deploy; the browser puts their files in the game, and Undo deploy takes them out again. A mod's .dll files, which Chrome will not write, come as a zip to unzip by hand. A first version, for feedback.
- Browser Deck is saved with your account when you are signed in: which mods, on or off, and their order. Sign in on another computer and your deck is there; a deck you built before signing in joins it at the bottom. What is deployed stays with each game folder. A panel on the page says where your deck is kept.
- Before you download, a mod's page says whether Browser Deck can install it, and why not when it needs EDGEdeck (options to choose from, a REDmod mod, only game plugins, not a zip). Browser Deck shows it too, as soon as a mod is added and in its search list. The release check works it out, so mods show it from their next release.
- The Editor page is EDGEkit's front door, with three ways in: the browser editor with nothing to install, **Open my EDGEkit** for the EDGEkit on your PC (coming with EDGEkit Remote, with **Get EDGEkit** beside it), and My PCs from another device (later).
- Editor, at /editor and in the main menu: EDGEkit, the Edgemodders editor, in a browser tab. In Chrome or Edge on a computer, open a mod's folder on your PC and edit its files (Lua, redscript, YAML, JSON), with the REDnode HUD theme and extensions from Open VSX made for the web. REDcode, packing and EDGEdeck still need EDGEkit on your PC. A prototype, for feedback.
- Add a mod, on the website: connect GitHub through the EDGEmods GitHub App (on the repositories you choose), pick a repository you administer, yours or an organisation's, fill in a short form, upload a card picture and your zips, write the mod page in an editor, and press Publish. EDGEmods commits `edgemods.json` and the page, makes the release, and lists the mod at once.
- The mod page you write on EDGEmods is its own file, `edgemods/page.md`, separate from your README; or pick Use my README.
- Edit the page: on your mod's page, open its page in the editor; saving commits it to your repository and the website shows it at once. A mod's page now comes from its repository's default branch, so a page you push shows without a new release.
- A newly published mod shows at once, marked Checking files: download and install open once its files pass the check, malware scan included. If they do not, the page comes down.
- EDGEmod Reviews, at /reviews: players who downloaded a mod can score it from 1 to 100, from 5 hours after their first download, and say why. A mod gets its score at its third review. Reviews can be edited, and the original and every edit stay public. Each reviewer has a page, and the Account page has My reviews. Reviews is in the main menu.
- Scores everywhere a mod shows: every mod card has its score at the lower right of its picture, and a mod's page has it under the name. Either one opens the mod's reviews.
- Browse can sort by Highest rated and filter by Score: Favourable, Mixed, Unfavourable or Not rated yet.
- Report a review to the admins with its Report link: spam, abuse, not about the mod, someone's personal information, or not a real opinion of the mod.
- Admins can hide a review: it leaves the mod's score, and its place says it was hidden and why. The Admin page has a Reviews tab to find reviews and show a hidden one again, review reports beside mod reports, and a flag on the overview when a mod gets 5 or more new reviews in 24 hours.
- Recently reviewed has the browse page's filters (type, tags, needs, no game plugins), a Review score filter and a search over mod names and review text. The home page shows the newest reviews.
- New releases of a mod already on EDGEmods get the release check: the same checks as the first publish, malware scan included. The website shows a new release once it passes, and keeps showing the one before if it does not.
- REDnode is a mod type: in-game windows, HUD widgets and Node mods that run in REDnode. Browse them with the REDnode tile or the Type filter, and pick the type when you publish one.
- A mod page lists the REDnode packages in its download (a window, a HUD widget, a Node mod or a service, the REDnode version it needs and the permissions it asks for), and says when it can install from the game.
- The merge checks read each REDnode package's `rednode-app.json`: one that is broken fails the check, as does a mod of type REDnode with no package. A REDnode Node mod counts as code that runs with your permissions, like a game plugin.
- Signing in from VS Code ends on an EDGEmods page in your browser that says to go back to VS Code, instead of on Auth0's page.
- Sign in with GitHub, Google or an email address, through Auth0. Signed in, you can see where each mod comes from; browsing still needs no account.
- Likes: a heart on every mod card and mod page, a Most liked sort on the browse page, and your liked mods on your account page.
- Usernames: after your first sign-in you choose the name other people see on EDGEmods; your real name and email stay private. It can change once in 60 days.
- Your account page: your profile, liked mods, your published mods (with a GitHub sign-in) and settings, including whether to show adult mods.
- Downloads: signed in, download any file of a mod from its Files and Versions tabs. Mod cards and pages show how many times a mod was downloaded, and Browse can sort by Most downloaded.
- Downloaded mods, on your account page: every mod you downloaded, the version you got, and a note when a newer version is out.
- Admins have an Admin page, from the account menu.
- Report a mod to the admins from its page, when it does not work, looks harmful, is someone else's work or is adult content not marked 18+.
- The Admin page has tabs: an overview with the newest releases to look over, mods (hide, block, mark 18+), users (block and unblock), reports, the blocklist (GitHub accounts and repositories) and the log.
- Download everything EDGEmods keeps about you, and delete your account.
- Email-and-password accounts can ask for a link to change their password.
- The EDGEmods extension for VS Code can sign in to the website: the same account, with its downloads counted the same way.
- Privacy and Terms pages, linked from the foot of every page (drafts until agreed).

### Changed

- The header row's New (the newest mods first) is now called Recent.
- The Database pages (EDGEdb) follow your theme: in the Red HUD, their pages and charts are red too, with a chart palette of their own. The account menu there has the theme picker.
- Database, the game files database (EDGEdb), is in the main menu for the people it is open to, instead of the account menu. Since 2027-01-01 that is everyone signed in.
- Database is part of the main site, as Reviews is: its pages have the site's own header (with your account menu), and a Database bar under it for the database's own pages.
- EDGEmod Reviews is part of the main site: the main menu stays, a Reviews bar sits under it (Latest reviews, Top rated, How scores work, My reviews), and every review page has the browse page's filters on the left. Latest reviews (once Recently reviewed) is now at /reviews and can be sorted by score; Top rated has the filters too.
- The menu's Publish is now Add a mod.
- A mod's page has two buttons: Mod manager, which opens your mod manager (EDGEdeck, or another that supports EDGEmods links) to install it with its requirements, and Manual download.
- Page headers wear the EDGE banner's background: its grid and a yellow glow from the bottom left.
- Scrollbars are thin yellow lines instead of the browser's own: the page's, the filters column's, and any box that scrolls.
- The mod ids `recent` and `by` are kept for the website's own pages, so a mod cannot use them.
- The list of mods on EDGEmods (the registry) lives in the website itself, not in the EDGEmods repository: a mod is no longer added by a pull request. Every release of a mod, its first included, gets the release check before its files are offered.

### Fixed

- The Database sub-bar stays on one row on narrower windows (from about 1000px): its search box and gaps give way, so Console no longer drops to a second row.
- The Database sub-bar on EDGEdb's pages looks like the Reviews sub-bar: the same font, size, spacing and gaps (it used EDGEdb's own copies of the fonts and its link spacing).
- Browser Deck's list of frameworks in the game is right: it no longer says Cyber Engine Tweaks is there when only a mod's own CET folder is, and it finds RED4ext, ArchiveXL, TweakXL and Codeware by files Chrome lets it see (it hides their `.dll` files), saying "can't tell" where only a framework's folder is there.
- Browser Deck takes in a change made in another browser when you bring its window to the front, not only when its tab comes back into view.
- The Editor page says how to open a mod's folder in the browser: Add Folder to Workspace, since Open Folder works only in EDGEkit on your PC.
- "1 months ago" now reads "1 month ago".
- On a phone, the Admin page's tables with forms (Mods, Reviews, Reports) no longer make the whole page scroll sideways; only the table scrolls.
