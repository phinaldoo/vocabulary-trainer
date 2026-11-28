import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export const themeStorageKey = 'vocabulary-trainer-theme';
const systemQuery = '(prefers-color-scheme: dark)';

function preferenceFrom(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function savedPreference(): ThemePreference {
  try { return preferenceFrom(window.localStorage.getItem(themeStorageKey)); }
  catch { return 'system'; }
}

type ThemeValue = { preference: ThemePreference; setPreference(value: ThemePreference): void };
const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(savedPreference);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(systemQuery).matches);

  useEffect(() => {
    const media = window.matchMedia(systemQuery);
    const changed = () => setSystemDark(media.matches);
    changed();
    media.addEventListener('change', changed);
    const storageChanged = (event: StorageEvent) => {
      if (event.key === themeStorageKey || event.key === null) setPreferenceState(savedPreference());
    };
    window.addEventListener('storage', storageChanged);
    return () => {
      media.removeEventListener('change', changed);
      window.removeEventListener('storage', storageChanged);
    };
  }, []);

  useLayoutEffect(() => {
    const theme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#131a16' : '#f8f9f6');
  }, [preference, systemDark]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try { window.localStorage.setItem(themeStorageKey, next); }
    catch { /* Keep the preference for this visit when storage is unavailable. */ }
  }, []);
  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used within ThemeProvider');
  return value;
}
