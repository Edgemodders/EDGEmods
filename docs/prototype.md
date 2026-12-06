# Website prototype

A clickable prototype of https://edgemods.ai, built on 2026-10-17 so the owner can shape the website before the server (R3) is designed around it. **[Open the prototype](prototype/index.html).** The owner reviewed it on 2026-10-23, and the real website (`packages/server`, from R3b) reuses its look; the prototype stays as the picture of the pages still to build.

It is plain HTML, CSS and JavaScript in [`docs/prototype`](https://github.com/Edgemodders/EDGEmods/tree/main/docs/prototype), with invented mods, authors and numbers, and no server. The strip at the top switches who is looking: a **visitor** (not signed in), a **player** (signed in with email or Google), a **modder** (signed in with GitHub, owns two mods) or an **admin**. Likes and settings are kept in the browser only.

| Page | What it shows |
|---|---|
| [Home](prototype/index.html) | Counts, the mod types, rails of new, recently updated and most liked mods |
| [Browse](prototype/browse.html) | Search, sort, facets with counts (type, tags, requirements, "no game plugins"), active filters as chips, all kept in the address |
| [A mod](prototype/mod.html?id=arasaka-tactical-wear) | Gallery, actions, facts, what the download contains, and tabs for the page, the files (required, choose-one groups, optional), versions (rows that open to the changes, files and requirements of each), requirements, comments with likes, and the repository's Discussions and Issues. Try the post boxes as each persona: a visitor is asked to sign in, a player (email) to link GitHub, a modder to connect GitHub for posting once |
| [Account](prototype/me.html?as=modder) | Profile (name, email, sign-in methods and linking, posting to GitHub, your data), liked mods, My mods (or how to publish, without GitHub), the subscription, settings. The player starts on the free plan and the modder subscribed; Subscribe and Cancel switch them, as Stripe would |
| [Admin](prototype/admin.html?as=admin) | Overview and spot review, mods, users, reports, the blocklist, the audit log |
| [Publish](prototype/publish.html) | How publishing from REDcode and VS Code works |

## Mod reviews

Added 2026-11-29 for the owner's review: the design of [mod reviews](design.html#mod-reviews-decided), a review site inside the website with scores from 1 to 100. The reviews are invented; what you write is kept in this browser only. The prototype's "now" is 17 October 2026, as for the rest of it.

The real pages are being built from this design (RV1 to RV5, [the design](design.html#mod-reviews-decided)). As of 2026-12-04, RV2 built the review site's own pages on the website: the review home, a mod's reviews, writing, editing and withdrawing, a reviewer's page and My reviews. On 2026-12-05, RV3 built the rows under "Elsewhere" (scores on cards and mod pages, Highest rated, the Score filter, the home rail) and Recently reviewed's full filters and search. On 2026-12-06, RV4 built reporting a review and hiding it in Admin (the prototype only shows Report's toast). Still to come: scores in VS Code, the game and the MCP tools (RV5). To see them, run the website on a PC ([dev setup](dev-setup.html#run-the-website-on-this-pc)) and open `/reviews`.

| Page | What it shows |
|---|---|
| [Reviews](prototype/reviews.html) | The review site's own header, named EDGEmod Reviews, recently reviewed, the top-rated table, the best mod of each type, how scores work |
| [A mod's reviews](prototype/reviews-mod.html?id=neon-rain-weather&as=player) | The score with its band and the favourable, mixed and unfavourable bar; Write a Review; the reviews with version, date, "Edited" and the history of each edit; sort and version filter |
| [Write a review](prototype/reviews-write.html?id=street-cred-overhaul&as=player) | The score's slider and box, coloured as you move it; the version; the text, 50 to 5,000 characters; what becomes public |
| [Recently reviewed](prototype/reviews-recent.html) | Newest reviews and edits first, with the browse page's filters plus the review's score |
| [A reviewer](prototype/reviews-by.html?u=vee-morales) | One person's reviews, their count and average |
| Elsewhere | The score box on every card (it opens the mod's reviews), the score line on [a mod's page](prototype/mod.html?id=neon-rain-weather), **Highest rated** and the **Score** filter on [Browse](prototype/browse.html?sort=score), the **Recently reviewed** rail on [Home](prototype/index.html), and **My reviews** on [the Account page](prototype/me.html?as=player#reviews) |

What **Write a Review** shows depends on who looks. Try each in the "view as" strip:

| As | On | Shows |
|---|---|---|
| Visitor | any mod | Sign in to review |
| Player | Street Cred Overhaul, Loadout Saver | Write a review: downloaded more than 5 hours ago |
| Player | Kabuki Night Market | The time left: downloaded 2 hours ago. A prototype button pretends the download was 6 hours ago |
| Player | Neon Rain Weather | Edit your review: it was edited once, so its history opens |
| Player or admin | a mod they never downloaded | Download it first |
| Modder | Arasaka Tactical Wear | You made this mod, so you cannot review it |

A `?as=` in a link now also picks the persona for the pages after it, as the strip does (since 2026-11-29).

**Scripted click-through, 2026-11-29** (EDGEweb's session, the owner's nightly run, against e537f2a). It used headless Edge with the files opened from disk, at 1400 px and at 500 px with phone emulation.

| Check | Result |
|---|---|
| The pages load | All five review pages, plus Home, Browse, a mod and Account, load with no console error, no failed request, and no sideways scroll at either width |
| Write a Review by persona | Every row of the table above shows what it says |
| Write, then edit | As player, a review of 82 on Street Cred Overhaul shows on the mod's reviews, Recently reviewed, My reviews and the reviewer page. Saving it unchanged says "Nothing changed." Changed to 70, it reads "Edited just now", and its history shows the original 82 and the edit to 70 |
| Filters | On Recently reviewed, Gameplay gives 34 reviews, and Gameplay with Favourable gives 8; the chips clear both. On Browse, Highest rated orders by score, and the Score facet filters. At 500 px the filters sit behind Filters and work the same |
| Refusals | Under 50 characters is refused in words. A score outside 1 to 100 could not be posted, but the box corrected it silently |

Fixed after the run, the same day:
- The score box now says why it changed a number, for example "0 became 1".
- `?as=` now carries to the next page. Before, the doc's own links lost the player on the way to Write a review.
- Ages read "1 year ago" and "1 month ago", not "1 years ago".

The pretend button's toast was not caught on screen, though the box did change.

**Retest, 2026-11-30** (EDGEweb's session, against 58c11b6, same setup). All three fixes worked as expected:
- The score box gave its message for 0, -5, 101, 150, 50.5 and an empty box, and none for 64.
- `?as=player` carried to the edit form and to Recently reviewed, in a fresh profile.
- No "1 years ago" or "1 months ago" appeared anywhere.

The pretend button's toast never showed, and EDGEweb found why. The button showed the toast, then redrew the page, which replaced the toast's element. It now redraws first and shows the toast after.

**Retest, 2026-12-01** (EDGEweb's session, against ba0d685, same setup). The fix worked as expected:
- The pretend button's toast showed on screen at both widths. It disappeared after about 4 seconds, and the box turned to Write a review at the same moment.
- Write a review opened the form as the player.
- Report and "Nothing changed." still show their toasts without a redraw.

## What the website asks of the server

The point of building the prototype first: each item below is something the R3 server has to provide. All are proposals for the owner to confirm or change.

| Area | The server needs |
|---|---|
| Mod cards | Per mod: id, name, short description, author's name, type, tags, version, size, downloads, likes, first published, last updated, and flags: runs code, adult. **Size** is the required files plus the first file of each choose-one group |
| Search and facets | Search over name, short description, tags and author name. Facets with counts: type (any of), tags (all of), requirements (all of), no game plugins. Sorts: newest, recently updated, most downloaded, most liked, name. Paging. The browse page's address is the query |
| What visitors may not see | For visitors the API leaves out download links, the repository address, the author's GitHub login (it gives the repository away) and adult mods: hidden in the data, not only in the page |
| The mod page | The README rendered to safe HTML on the server; images served from EDGEmods' own cache; each release's version, date, notes and files (role, group, title, note, size); requirements (the whole mod's and each file's) resolved to EDGEmods mods with their version ("1.2.0 or newer", "exactly 2.0.0") or labelled as outside links |
| What a download contains | Per release file: kinds of files, which files run code, SHA-256, scanner and scan date. These come from the merge checks; for each new release, EDGEmods' own workflow runs the same step on GitHub and sends the result to the server (see [the registry and its checks](design.html#the-registry-and-its-checks)) |
| Release notes | Proposed: each version's section of the mod's `CHANGELOG.md`, which the extension drafts from the commits at Release; the GitHub release's text when there is no section. Sanitized |
| Versions | Every release that passed the release checks, newest first, each with its notes, files (with download links), requirements and the game version, from that release's tag. The Versions tab shows them as rows that open |
| Install plan | The mod with its chain of requirements, resolved on the server, for any of its versions: the tree of who needs what, mods in install order, versions chosen, files with sizes, hashes and download links, outside links, problems. See [installing](design.html#installing-a-mod-and-its-requirements) |
| Downloads | One endpoint per file that counts, then streams it through nginx at the free speed, or redirects a subscriber to GitHub. Repeats from the same account count once per file per day. "Install in VS Code" opens `vscode://edgemodders.edgemods/install?mod=…&version=…`. See [subscriptions](design.html#subscriptions-and-download-speed) |
| Likes | One per account per mod, toggled; a list of liked mods |
| Profile | From Auth0: name, email and whether it is verified, sign-in methods, member since. Edit the name; change the email or password for email accounts (Auth0's reset email); link Google, GitHub or email sign-ins to one account (Auth0 account linking); connect or disconnect GitHub for posting. These go through Auth0's Management API from the server, so the server needs a Management API client with only the scopes these need |
| Subscription | The plan and its state (free, active, ending on a date) from the Stripe webhook; Subscribe opens Stripe Checkout; "Manage billing and invoices" opens Stripe's customer portal (card, invoices, change, cancel). The card's last four digits and the renewal date come from Stripe, never a card number |
| Settings | Show adult mods (off by default, never for visitors) |
| Your data | Download my data; delete my account, which cancels the Stripe subscription first, then deletes the Auth0 user and EDGEmods' records |
| My mods | The modder's mods by their GitHub id (from the Auth0 GitHub sign-in), **including publish attempts whose checks failed**. So the registry workflow reports each result to the server (with the registry secret), not only on the pull request |
| Comments, Discussions, Issues | Comments and comment likes in the database. Discussions and Issues read live from GitHub, cached briefly, the cache dropped by the mod repository's webhook (which the extension adds when publishing); posting from the website as the person for GitHub accounts, after a one-time "connect GitHub for posting", with their token kept encrypted |
| Reports | Signed-in people report a mod with a reason; admins see a queue and close reports |
| Admin | Overview counts; spot review of recently merged mods, marked reviewed; mods: edit EDGEmods' tags, type, featured, hide, remove (which opens a pull request deleting the registry file, so the server needs the GitHub App too); users: sign-in method, joined, last seen, block; the private blocklist (GitHub accounts, repositories, site accounts, with a private reason); the audit log |

## Open points for the owner

| Point | In the prototype |
|---|---|
| Adult mods | Hidden from visitors; signed-in people opt in from settings |
| "Runs code" | A red tag on cards and a plain warning on the mod page for mods with game plugins (`.dll`, `.asi`) or programs |
| Featured mods | An admin action exists; the home page does not show a featured rail yet |
| Comments, Discussions, Issues | Decided 2026-10-17: EDGEmods' own comments with likes, plus Discussions and Issues from the mod's GitHub repository. In the prototype; the design is in [Talking about a mod](design.html#talking-about-a-mod) |
| The home page | Counts, types and three rails. Anything else? |
