/**
 * Light or dark appearance. The user picks Match phone (the default), Light or
 * Dark; the choice is remembered on this device. The page carries the result
 * as <html data-theme="light|dark">, which the CSS and the map follow.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'trailback.theme';
/** Browser bar colour per theme (matches --bg in styles.css). */
const BAR_COLOUR: Record<Theme, string> = { light: '#eef1f6', dark: '#0b0f17' };

const phoneDark = typeof window === 'undefined' ? null : window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<(theme: Theme) => void>();

export function themeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

export function currentTheme(): Theme {
  const choice = themeChoice();
  if (choice !== 'system') return choice;
  return phoneDark?.matches ? 'dark' : 'light';
}

function apply() {
  const theme = currentTheme();
  document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = BAR_COLOUR[theme];
    meta.removeAttribute('media');
  }
  for (const listener of listeners) listener(theme);
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    /* the choice just won't be remembered */
  }
  apply();
}

/** Calls `listener` whenever the theme changes (a new choice, or the phone switching while on Match phone). */
export function onThemeChange(listener: (theme: Theme) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Call once at start-up, before the first render, so the app never flashes the wrong colours. */
export function initTheme() {
  apply();
  phoneDark?.addEventListener('change', () => {
    if (themeChoice() === 'system') apply();
  });
}

export const THEME_LABEL: Record<ThemeChoice, string> = { system: 'Match phone', light: 'Light', dark: 'Dark' };
