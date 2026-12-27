# EDGEmods for VS Code

**Preview, not released yet.** The EDGE mod registry for Cyberpunk 2077, in VS Code: sign in to [EDGEmods](https://edgemods.ai), search mods and install them, with everything they need, through [EDGEdeck](https://github.com/Edgemodders/EDGEdeck).

## What it does now

| Feature | How |
|---|---|
| Sign in | **EDGEmods: Sign in** from the Command Palette, the EDGEmods item in the status bar, or VS Code's Accounts menu. Pick GitHub, Google or Email and password, the same way you signed in on the website. Your browser opens; when you have signed in, it hands you back to VS Code |
| Your username | Other people see your username, never your name or email. Signing in from VS Code for the first time asks for one |
| Search and filter mods | The EDGEmods icon in the activity bar: the lists Updated, New, Most downloaded, Most liked and Your likes, with **Search...** (the magnifier: loose words from names, descriptions, tags and authors, asked of EDGEmods; the hits stay in the view until **Clear the Search**) and **Filter...** (the funnel: narrows what the view shows by every word in a mod's name or id, until **Clear the Filter**), as in every EDGE tool. **EDGEmods: Open a mod...** picks one from the Command Palette. A mod opens in an editor tab, in the website's look |
| Install | The **Install** button on a mod's tab, **EDGEmods: Install a mod**, or the website's **Mod manager** button. You see what comes and why, then say yes. Every file is checked before EDGEdeck (0.34.0 or newer) adds the mods, all or nothing, and turns them on; you deploy when you are ready. Without EDGEdeck, you can save the files instead |
| Publish your mod | **EDGEmods: Publish this folder as a mod**, from the Command Palette or the folder's right-click menu: the same steps as the website's Add a mod. A folder not on GitHub yet goes there with VS Code's own **Publish to GitHub** (`source/raw` left out if you agree); you connect GitHub to EDGEmods once and give the EDGEmods App that repository; then a Publish tab takes the details, the card, the zips from your folder, the requirements and the page, which you write in VS Code. Nothing is published until you press **Publish** and say yes |
| Assistants (MCP) | Agents in VS Code and Claude Code get `mods_search`, `mods_info`, `mods_plan`, `mods_reviews`, `mods_install` and `mods_publish`. `mods_install` and `mods_publish` ask you in VS Code before anything happens. **EDGEmods: Connect an Assistant (MCP)...** connects Claude Code or Codex through their own commands, and Claude Desktop, Gemini CLI, Cursor, Windsurf or OpenCode by an entry in their own settings file (a copy of the file is kept first, every other entry stays). It says so when the EDGE plugin already brings EDGEmods. Or it copies the line or a JSON entry for any other client |

## Settings

| Setting | What it is |
|---|---|
| `edgemods.site` | The EDGEmods site: `https://edgemods.ai`. A developer running the website on their PC sets `http://localhost:8800`. Only https, or http on this PC, is used, and only from your user settings, so a folder you open cannot change it |

## Privacy

Nothing is sent anywhere until you sign in or ask for something that needs EDGEmods. Your sign-in is kept in VS Code's secret storage. The extension never uses VS Code's own GitHub sign-in for EDGEmods. When you publish a folder that is not on GitHub yet, VS Code's own Publish to GitHub uses it, for that step only.

MIT licensed. Source and design: https://github.com/Edgemodders/EDGEmods
