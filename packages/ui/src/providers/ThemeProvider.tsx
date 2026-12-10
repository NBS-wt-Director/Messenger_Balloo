// Theme Provider — переключение тем (dark / light / russian / ural)
// Uses CSS data-theme attribute and CSS custom properties
// Вынесено из packages/web в @balloo/ui (тик. №1) — общий контракт всех сайтов.

import { createContext, useContext, useCallback } from 'react';
import { useUIStore, type Theme } from '../store/uiStore';

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  themes: Theme[];
}

export const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
  themes: ['dark', 'light', 'russian', 'ural'],
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);

  const themes: Theme[] = ['dark', 'light', 'russian', 'ural'];

  const value = useCallback(
    () => ({ theme, setTheme, themes }),
    [theme, setTheme]
  );

  return (
    <ThemeContext.Provider value={value()}>
      {children}
    </ThemeContext.Provider>
  );
}
