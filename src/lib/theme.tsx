'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { lightAllowed, isAppSurface } from '@/lib/theme-routes';

type Theme = 'dark' | 'light';
const KEYS = ['wyber-sg-theme', 'wyber-theme'] as const;
const ThemeCtx = createContext<{ theme: Theme; toggle: () => void; canSwitch: boolean }>({ theme: 'dark', toggle: () => {}, canSwitch: false });

const saved = (): Theme | null => {
  try { for (const k of KEYS) { const v = localStorage.getItem(k); if (v === 'light' || v === 'dark') return v } } catch { /* storage blocked */ }
  return null;
};

/**
 * Pages that have been migrated to the app colour tokens (src/lib/theme-routes.ts) follow the visitor's saved choice (light by
 * default); every other page stays dark, because it was designed dark-only. One saved choice (wyber-sg-theme) is shared with the
 * refreshed marketing pages, so the choice carries across the whole site.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const canSwitch = lightAllowed(path);
  const [theme, setTheme] = useState<Theme>('dark');

  useEffect(() => {
    const t: Theme = canSwitch ? (saved() ?? 'light') : 'dark';
    setTheme(t);
    document.documentElement.setAttribute('data-theme', t);
    if (isAppSurface(path)) document.body.setAttribute('data-app-surface', ''); else document.body.removeAttribute('data-app-surface');
  }, [canSwitch, path]);

  const toggle = () => {
    if (!canSwitch) return;
    setTheme(t => {
      const next: Theme = t === 'dark' ? 'light' : 'dark';
      try { for (const k of KEYS) localStorage.setItem(k, next) } catch { /* storage blocked */ }
      document.documentElement.setAttribute('data-theme', next);
      return next;
    });
  };

  return <ThemeCtx.Provider value={{ theme, toggle, canSwitch }}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
