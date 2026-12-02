import { useState, useEffect, useCallback } from 'react';

export const THEME_STORAGE_KEY = 'sitetactix_theme';
export const THEME_LIGHT = 'light'; // Travertine & Ink (Default)
export const THEME_DARK = 'dark';   // Obsidian Liquid Glass

export const THEME_META_COLORS = {
  [THEME_LIGHT]: '#F3EFE8',
  [THEME_DARK]: '#050608'
};

export function readStoredTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === THEME_DARK || saved === THEME_LIGHT) return saved;
  } catch {
    // Ignore storage access errors (private browsing / sandbox)
  }
  return THEME_LIGHT;
}

export function applyThemeToDocument(theme) {
  if (typeof document === 'undefined') return;
  const normalized = theme === THEME_DARK ? THEME_DARK : THEME_LIGHT;
  document.documentElement.dataset.theme = normalized;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_META_COLORS[normalized]);
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState(() => {
    const initial = readStoredTheme();
    applyThemeToDocument(initial);
    return initial;
  });

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme) => {
    setThemeState(nextTheme === THEME_DARK ? THEME_DARK : THEME_LIGHT);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === THEME_DARK ? THEME_LIGHT : THEME_DARK));
  }, []);

  return {
    theme,
    isDark: theme === THEME_DARK,
    setTheme,
    toggleTheme
  };
}
