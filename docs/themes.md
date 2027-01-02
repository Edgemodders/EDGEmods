# Website themes

The website has two colour themes. **Yellow HUD** is the default, the EDGE house style. **Red HUD** is REDnode's in-game overlay look. The owner asked for themes, and the red one, on 2027-01-01.

**Status: built 2027-01-01, for the owner to look at (Proposed).** The red theme's choices below are this session's.

## How they work

| Part | Where | What it does |
|---|---|---|
| The choice | Cookie `edgemods_theme` (`hud` or `hud-red`), a year, `SameSite=Lax` | Kept in the browser, for visitors and signed-in people alike. Not kept with the account (no database change). |
| The page | `packages/server/src/pages/layout.ts`, `page()` | Puts `data-theme="<theme>"` on `<html>`, read from the cookie in `ctxOf()` (`src/app.ts`). The page arrives in the right colours, with no flash. |
| The picker | `themePicker()` in `layout.ts` | A small form in the footer, and in the account menu: one button per theme. |
| Saving | `POST /theme` in `src/app.ts` | Sets the cookie and sends the browser back to the page (`return`). It works without JavaScript. With JavaScript, `public/site.js` asks for JSON and switches the page in place. Refused from another site, like every cookie write. |
| The themes | `src/themes.ts` | The list, the default, the cookie. |
| The colours | `public/site.css` (`:root` and `:root[data-theme="hud-red"]`) and `public/header.css` | Every rule uses a role name (`--accent`, `--danger`, `--sub`), never a hue. Each theme sets the roles. |

**EDGEdb's pages follow the theme too (the owner, 2027-01-02).** They share the cookie, as they share the address. EDGEdb's `tools/sync-web.mjs` writes a twin of each page, stylesheet and script for the Red HUD (`<name>.hud-red.<ext>`): made with a red chart palette (`red` in EDGEdb's `api/palette.json`) and its page colours (the Yellow HUD's own colours as the Red HUD's roles above), each page marked `data-theme="hud-red"` and linking the twins. EDGEdb's API sends a page's twin, and its graph answers in the red palette, when the cookie says `hud-red`. The header row sets its own colours on `.edgemods-header`, from `data-theme`, so it follows. The header that `GET /api/v1/header` sends has the theme picker in the account menu, returning to the EDGEdb page (`return=`, only `/edgedb/...`); EDGEdb's `edgemods-header.js` sends the choice and loads the page again, keeping the explorer's `#/...`.

The VS Code extension's mod tabs (`embed`) have no `<html>` of the site's, so they stay yellow.

## The roles

| Role | Used for |
|---|---|
| `--bg`, `--panel`, `--panel-2`, `--line` | Page, panels, table heads and hovers, borders |
| `--field-line` | The edge of text boxes, menus and text areas |
| `--fg`, `--soft`, `--dim` | Text, softer text, labels |
| `--accent`, `--accent-hover`, `--on-accent` | Main buttons, headings' highlight, the logo, tabs, table heads; text on the accent |
| `--accent-2` | Links, small headings, hovers |
| `--ok`, `--danger` | Done and connected; errors, warnings, blocked |
| `--like` | The heart |
| `--sub`, `--on-sub`, `--sub-bg` | EDGEmod Reviews' sub-bar |
| `--score-good`, `--score-mixed`, `--score-bad` | Score boxes, verdicts and score bars |
| `--grid-rgb`, `--focus`, `--scroll`, `--glow` | The background grid, focus rings, scrollbars, the accent's glow |
| `--display`, `--cut` | The heading font, the size of cut corners |

A colour used with transparency has an `-rgb` twin (`--accent-rgb: 252, 238, 10`), written `rgba(var(--accent-rgb), .5)`.

## Red HUD's colours

From REDnode's HUD red theme, `theme="hud"` in `packages/ui/src/rednode-ui.js`, lines 61 to 91 (REDnode at 3df8792). REDnode has one red theme; its host title bar (`packages/overlay/main.js`, line 6167) uses the same values. REDnode's backgrounds are see-through over the game. Here they are laid over REDnode's own `--rn-bg` colour.

| Role | Value | From |
|---|---|---|
| `--bg` | `#0c0608` | `--rn-bg` `rgba(12, 6, 8, .86)`, solid as in `main.js` |
| `--panel` | `#17090b` | `--rn-panel` `rgba(24, 9, 11, .88)` over `--bg` |
| `--panel-2` | `#2d0d10` | `--rn-panel-2` `rgba(48, 14, 17, .92)` over `--bg` |
| `--line` | `rgba(255, 97, 88, .38)` | `--rn-line` |
| `--fg` | `#f2e4e2` | `--rn-fg` |
| `--dim` | `#c97670` | `--rn-dim` |
| `--accent` | `#ff6158` | `--rn-accent` |
| `--accent-hover` | `#ff7065` | REDnode's buttons brighten by 1.15 on hover |
| `--on-accent` | `#160708` | `--rn-on-accent` |
| `--accent-2`, `--ok` | `#5ef6ff` | `--rn-accent-2`, `--rn-ok` |
| `--danger` | `#ff2a52` | `--rn-danger` |
| `--focus` | `#5ef6ff` | REDnode's buttons' focus ring is `--rn-accent-2` |
| `--scroll` | `rgba(255, 97, 88, .4)` | `--rn-scroll-thumb` |
| `--glow` | `0 0 12px rgba(255, 97, 88, .45)` | `--rn-glow`, as a text shadow on the logo and headings' highlight |
| `--display` | Rajdhani | `--rn-display` |
| `--cut` | `9px` | `--rn-cut` is 8px against the yellow theme's 12px; the site's 14px scaled the same way |

Colours REDnode's overlay has no role for, taken from neighbours of its reds (none from the yellow theme):

| Role | Value | Why |
|---|---|---|
| `--soft` | `#e2bcb8` | Between `--rn-fg` and `--rn-dim` |
| `--field-line` | `#a8433d` | A stronger `--rn-line`, so text boxes meet 3:1 |
| `--sub`, `--score-mixed` | `#ff9a5c` | A warmer orange neighbour of the accent, for EDGEmod Reviews' sub-bar (and EDGEdb's, on a page that sets the theme) and the middle score |
| `--sub-bg` | `#1c0a09` | A warmer `--panel`, so the sub-bar reads as its own row |
| `--like` | `#ff6158` | The accent: the yellow theme's red heart would read as an error here |

**Errors.** In the Red HUD, errors share the accent's family of reds. So they also carry a warning mark (`public/warn.svg`, drawn in the text's colour): error lines, `.warnword`, warning panels' labels, missing requirements and Add a mod's problems. Warning panels get a thick left edge, and a text box that fails its check gets a dashed edge.

## Contrast

Checked with a small script against WCAG AA (4.5:1 for text, 3:1 for UI borders and focus rings), on `--bg`, `--panel` and `--panel-2`.

| | Yellow HUD | Red HUD |
|---|---|---|
| Lowest text contrast | 4.76 (`--danger` on `--panel-2`) | 4.85 (`--danger` on `--panel-2`) |
| `--dim` on `--panel-2` | 5.69 | 5.36 |
| Text on filled boxes (buttons, scores, sub-bar mark) | 5.41 and up | 5.34 and up |
| Text box edge | 1.34 (unchanged from before themes) | 3.27 |
| Focus ring | 15.4 | 14.9 |

`--line` is a decorative border in both themes (1.4 and 1.85) and has no target.

## Adding a theme

1. Add it to `THEMES` in `packages/server/src/themes.ts`, with its name in words.
2. Add a `:root[data-theme="<id>"]` block to `site.css` that sets every role in the `:root` block, the `-rgb` twins too.
3. Add a `:root[data-theme="<id>"] .edgemods-header` block to `header.css` with the header's roles, and one for `.edgemods-subbar` if the sub-bar changes.
4. Check contrast, and add anything that must read apart (errors) by shape as well as colour.
5. Extend `packages/server/test/themes.test.mjs`, and add a line to the changelog.
