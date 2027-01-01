// The website's colour themes (docs/themes.md). Each is a data-theme value on <html>, styled in public/site.css and
// public/header.css; the person's choice is a cookie, so the server draws the page in it with no flash.

/** Every theme, in the picker's order, with its name in words. The first is the default. */
export const THEMES = [
  { id: 'hud', name: 'Yellow HUD' },
  { id: 'hud-red', name: 'Red HUD' },
] as const;

export type Theme = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: Theme = 'hud';

/** The cookie that keeps the choice. Not HttpOnly: it says nothing about the person, and pages may read it. */
export const THEME_COOKIE = 'edgemods_theme';

const YEAR_S = 365 * 24 * 3600;

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((t) => t.id === value);
}

/** A theme from a cookie or a form; anything else is the default. */
export function themeOf(value: unknown): Theme {
  return isTheme(value) ? value : DEFAULT_THEME;
}

/** The Set-Cookie value that keeps a theme for a year. SameSite=Lax; Secure on an https site. */
export function themeCookie(theme: Theme, secure: boolean): string {
  return `${THEME_COOKIE}=${theme}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}; Max-Age=${YEAR_S}`;
}
