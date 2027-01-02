# Changelog

What changed in each release of the EDGEmods extension for VS Code. The Marketplace and Open VSX show this file; the website's and server's changes are in [docs/changelog.md](https://github.com/Edgemodders/EDGEmods/blob/main/docs/changelog.md). Same convention as every Edgemodders repo: a line under **Unreleased** with each change a player or modder would notice, grouped **New**, **Changed**, **Fixed**, **Other**; renamed to the version at each release.

## Unreleased

### New

- A **Project** view under Mods shows the REDcode project you have open: its version, folder, last pack, what the mod looks like, and whether it is on GitHub and EDGEmods, with **Pack**, **Publish the Project...** and **Open in REDcode** at the top. You need not go back to REDcode to publish. Pack says so when there was nothing to pack.
- Publishing the project REDcode has open fills the Publish form from it (the name, summary from the README, license from LICENSE, version, type and card picture, only where the form has nothing better), offers a Pack when the project changed since the last one, and zips the pack as the release file, laid out as the game folder. Before it goes to GitHub, it lists what stays out of the repository (`source/raw`, Pack's output, logs, WolvenKit's and REDcode's own files) and writes that into `.gitignore` when you say yes.
- Assistants can read the open project with `mods_project`.
- Assistants can read EDGEmods' news (`mods_news`) and the week's most downloaded mods (`mods_trending`).

- Upkeep through an assistant: an assistant can read one of your published mods' page and details and update them (wording, pictures, summary, tags, links, card) in one commit with no new release, after you see what changes in VS Code and press Save.
- Publishing through an assistant: an assistant connected to EDGEmods (Claude Code, Claude Desktop, VS Code's own) can prepare your GitHub repositories as mods on EDGEmods (their details, which become each repository's `edgemods.json`, files, card and page) and ask to publish them, with your sign-in in VS Code. VS Code asks you first, naming every repository and every file from your PC, and again before it publishes, naming each mod and what it commits.
- Publish your mod from VS Code: **EDGEmods: Publish this folder as a mod** takes the folder through the website's Add a mod steps, puts it on GitHub with VS Code's own Publish to GitHub if it is not there yet, and opens a Publish tab for the details, card, files, requirements and page. Nothing is published until you press Publish and say yes.
- **Connect an Assistant (MCP)...** (in the Mods and Project views' **...** menu, as in the other EDGE tools, and the Command Palette) connects Claude Code or Codex in one step, each through its own command, and says how each is connected now; it adds nothing when the EDGE plugin already brings EDGEmods, and says so when EDGEmods is connected twice. Copying the line, a JSON entry or the server file is still there, as in every EDGE tool. Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode connect too, by EDGEmods' entry in their own settings file, after a copy of the file is kept beside it; a file it cannot read or write is left as it was, with the entry to copy. `claude` and `codex` are found where their installers put them, even when the PATH lacks them.
- Assistants can start publishing too: `mods_publish` opens the same steps in VS Code; only you press Publish.
- The Mods panel says what is on in a line above the list, both at once: the Search (words, type, tags) and the Filter.
- The EDGEdb extension can use your EDGEmods sign-in: VS Code asks you once, and EDGEdb then gets a short-lived pass that works only for EDGEdb, never your EDGEmods account.
- Sign in to EDGEmods from VS Code with GitHub, Google or an email address: the same account as on the website. Your browser opens Auth0's page and hands the sign-in back to VS Code; you stay signed in.
- Your EDGEmods username in the status bar and in VS Code's Accounts menu, with your account, a username change and Sign out one click away.
- Signing in from VS Code for the first time asks you to choose your username there.
- EDGEmods in the activity bar, with a jigsaw puzzle piece for its icon: search mods, and the lists Updated, New, Most downloaded, Most liked and Your likes.
- A mod's page in an editor tab, in the website's look: About, Files, Versions and Requirements, likes, reporting a mod, and Manual download to a folder you pick, each file checked against the one EDGEmods checked.
- EDGEmods: Open a mod..., from the Command Palette: type to pick a mod, and open its tab.
- The Mods view's magnifier is drawn filled while a Search is on, as the funnel is while a Filter is on.
- Search and Filter in the Mods view, as in every EDGE tool: **Search...** (the magnifier) asks EDGEmods with loose words and keeps its hits in the view until **Clear the Search**; **Filter...** (the funnel) narrows what the view shows by every word you type, in a mod's name or id, until **Clear the Filter**. Both show in the view's header and in its two boxes, and an empty list says which of the two emptied it. Escape in a box clears it; closing the Filter... box keeps what you typed. They are kept when VS Code restarts. Your likes are searched the same way, a type or tag picked on a mod's page included.
- The More button no longer shows on the last page.
- After signing in, your browser shows an EDGEmods page that says to go back to VS Code, and VS Code says who you are signed in as.
- Assistants can search mods too: Claude Code and the agents in VS Code get `mods_search`, `mods_info` (a mod in full) and `mods_plan` (what installing it brings, requirements first). Agents in VS Code see them by themselves; **EDGEmods: Connect an assistant (MCP)** gives Claude Code the line to add them. They need no sign-in.
- EDGEmods links from the website's Mod manager button (through EDGEdeck 0.33.0 or newer) open the mod's tab in VS Code and install the mod.
- Install a mod with everything it needs, through EDGEdeck 0.34.0 or newer: from the website's Mod manager button, the Install button on a mod's tab, or **EDGEmods: Install a mod**. You see what comes, why, and what EDGEdeck has already, then say yes. Every file is checked against the one EDGEmods checked before EDGEdeck adds anything, and if any mod fails, nothing is installed. EDGEdeck turns the mods on, and you deploy when you are ready.
- A mod with a choice of files asks which one you want, and offers its optional files.
- REDnode mods have their own type in the side panel and for assistants (`mods_search` with type `rednode`).
- EDGEmod Reviews scores: on the side panel's cards, and a Highest rated list. Assistants get the score in `mods_search` and `mods_info`, and a new tool, `mods_reviews`, reads a mod's score and its reviews. No tool writes a review: that stays yours, on the website.
- `mods_info` says whether Browser Deck, the website's mod manager in the browser, can install the mod, and why not when it needs EDGEdeck.
- A new mod whose files EDGEmods is still checking says so on its card.
- A mod's tab shows what EDGEdeck has of it (the version, and whether it is in the game) and offers an update when a newer version is out.
- Without EDGEdeck, installing offers to get it or to save the files instead.
- Assistants can install too: `mods_install` asks VS Code, which shows you what the mod brings and waits for your yes.
- Buttons answer as in every EDGE tool: yellow when you point at them, and a short flash on each click.

### Fixed

- The Mods panel no longer stays unstyled after starting while EDGEmods could not be reached: once the site answers again (Refresh), the panel takes its look back without reloading the window. Until then it keeps its own colours, so the chosen list and the boxes stay readable.
- The Mods panel's foot link names the site it opens (the `edgemods.site` setting), not always edgemods.ai.
- With the site down and nothing cached, the panel's boxes stay inside it, keep their magnifier and funnel without the words above them, and its buttons keep the HUD look, on a mod's tab too.
- A mod's tab and the Publish tab show the EDGEmods icon in yellow on a dark theme, not nearly black.
- The gap above the Search and Filter line is the same with a type or tag chip on.
