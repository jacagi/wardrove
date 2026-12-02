// Appearance preferences (theme, accent colour, grid size), kept per device.

export type Theme = 'system' | 'light' | 'dark';
export type GridSize = 'comfortable' | 'compact';

/** Accent colours with a light-theme and a dark-theme shade, and the text colour on them. */
export const ACCENTS = {
  forest: { label: 'Forest', light: '#2f5d4e', dark: '#7fbfa6', inkLight: '#ffffff', inkDark: '#10241c' },
  navy: { label: 'Navy', light: '#2a4675', dark: '#93b3e8', inkLight: '#ffffff', inkDark: '#0f1c33' },
  terracotta: { label: 'Terracotta', light: '#a9502d', dark: '#e8a07e', inkLight: '#ffffff', inkDark: '#3a1608' },
  plum: { label: 'Plum', light: '#6b3a6e', dark: '#cba3cf', inkLight: '#ffffff', inkDark: '#2a1230' },
  rose: { label: 'Rose', light: '#a83a5a', dark: '#f0a6bb', inkLight: '#ffffff', inkDark: '#3d0f1d' },
  graphite: { label: 'Graphite', light: '#2b2a28', dark: '#e4dfd6', inkLight: '#ffffff', inkDark: '#1a1917' },
} as const;
export type AccentId = keyof typeof ACCENTS;

export interface Appearance {
  theme: Theme;
  accent: AccentId;
  grid: GridSize;
}

const KEY = 'wardrove.appearance.v1';
const DEFAULT: Appearance = { theme: 'system', accent: 'forest', grid: 'comfortable' };

export function loadAppearance(): Appearance {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>;
    return {
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'system',
      accent: raw.accent && raw.accent in ACCENTS ? raw.accent : 'forest',
      grid: raw.grid === 'compact' ? 'compact' : 'comfortable',
    };
  } catch {
    return DEFAULT;
  }
}

export function saveAppearance(a: Appearance) {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    /* ignore */
  }
  applyAppearance(a);
}

const systemDark = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches === true;

/** Apply to the page: data attributes for the CSS, accent variables, status bar colour. */
export function applyAppearance(a: Appearance = loadAppearance()) {
  const root = document.documentElement;
  if (a.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = a.theme;
  root.dataset.grid = a.grid;
  const dark = a.theme === 'dark' || (a.theme === 'system' && systemDark());
  const accent = ACCENTS[a.accent];
  root.style.setProperty('--accent', dark ? accent.dark : accent.light);
  root.style.setProperty('--accent-ink', dark ? accent.inkDark : accent.inkLight);
  // The iPhone status bar / browser bar follows the page background.
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.removeAttribute('media');
    meta.content = bg;
  }
}

/** Apply now and whenever the system switches between light and dark. */
export function startAppearance() {
  applyAppearance();
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyAppearance());
}
