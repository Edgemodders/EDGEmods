# Changelog

What changed in each release of EDGEmods for REDnode, the in-game browser. Same convention as every Edgemodders repo: a line under **Unreleased** with each change a player would notice, grouped **New**, **Changed**, **Fixed**, **Other**; renamed to the version at each release. The release workflow (RN5, not written yet) will stop if anything is still under Unreleased, as REDnode's `pack-zip.mjs` does.

## Unreleased

### Fixed

- The window's tabs read Browse, Installed and Account (they read TAB 1, TAB 2, TAB 3 in REDnode 0.106).
- The window waits for the mod however long it takes to answer, and says what went wrong when it answers with a problem, instead of "did not start".
- Browsing and signing in work in the game: the sign-in was kept under a name REDnode does not allow, so every read of it failed and the window stopped with "A secret name is 1 to 64 letters, digits, _ . or -". A sign-in that cannot be read now leaves browsing working, signed out.
- One mod in the list reads "1 REDnode mod that installs from the game".

### New

- EDGEmods in the game: search the REDnode mods on EDGEmods, open a mod's page, and install it while you play. Windows, HUD widgets and Node mods start a moment after Install, without restarting the game.
- Everything a mod needs comes with it, when it is a REDnode mod too. You see what comes, what each package is, the permissions it asks for and whether it runs code, then say yes. Every file is checked against the one EDGEmods checked before anything is unpacked, and if any part fails, nothing changes.
- Mods that need files in the game folder say so, and point you to EDGEkit or VS Code, where EDGEdeck installs them.
- Installed: the mods EDGEmods installed in the game, with Remove. Updates replace the old version.
- Sign in with a code: the game shows a short code, you confirm it on your phone or PC, and the game stays signed in. Browsing needs no account.
- Installed mods live in `Documents\REDnode\EDGEmods`, not in the game folder, so EDGEdeck's mods are never touched.
- EDGEmod Reviews scores on the cards and a mod's page, and a Highest rated sort.
