/**
 * Light / dark theme. index.html applies the theme before the first paint
 * (same key and rule as here); the header toggle switches it. The first visit
 * follows the system setting; a click saves the choice in localStorage.
 */
export type Theme = 'light' | 'dark';

/** Must match the inline script in index.html. */
export const THEME_KEY = 'em-grid-theme';

export function savedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null; // storage blocked (private mode, sandboxed iframe)
  }
}

export function saveTheme(t: Theme) {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    // Not saved: the choice lasts until the page is reloaded.
  }
}

export const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function systemTheme(): Theme {
  return darkQuery().matches ? 'dark' : 'light';
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
}
