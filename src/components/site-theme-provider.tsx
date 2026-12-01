"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  DEFAULT_SITE_LOCALE,
  DEFAULT_SITE_THEME,
  themeAreaForPath,
  readSiteThemePreference,
  isThemeMode,
  SITE_LOCALE_STORAGE_KEY,
  SITE_THEME_STORAGE_KEY,
  resolveSiteTheme,
  isSiteLocaleId,
  type SiteLocaleId,
  type SiteThemeMode,
} from "@/lib/site-theme";

type SiteThemeContextValue = {
  themeMode: SiteThemeMode;
  resolvedTheme: "light" | "dark";
  setThemeMode: (mode: SiteThemeMode) => void;
  locale: SiteLocaleId;
  setLocale: (locale: SiteLocaleId) => void;
};

const SiteThemeContext = createContext<SiteThemeContextValue | null>(null);

function readStoredLocale(): SiteLocaleId {
  if (typeof window === "undefined") return DEFAULT_SITE_LOCALE;
  try {
    const raw = localStorage.getItem(SITE_LOCALE_STORAGE_KEY);
    if (raw && isSiteLocaleId(raw)) return raw;
  } catch {
    /* ignore */
  }
  return DEFAULT_SITE_LOCALE;
}

function applyDocumentTheme(resolved: "light" | "dark") {
  document.documentElement.dataset.siteTheme = resolved;
  document.documentElement.style.colorScheme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "light" ? "#f8fbff" : "#101217");
}

function applyDocumentLocale(locale: SiteLocaleId) {
  document.documentElement.lang = locale === "zh" ? "zh-Hans" : locale;
}

export function SiteThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const area = themeAreaForPath(pathname ?? "/");
  const [themeMode, setThemeModeState] = useState<SiteThemeMode>(DEFAULT_SITE_THEME);
  const [loaded, setLoaded] = useState(false);
  const [locale, setLocaleState] = useState<SiteLocaleId>(DEFAULT_SITE_LOCALE);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(
    "light",
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setThemeModeState(readSiteThemePreference(window.localStorage));
      } catch {
        /* storage unavailable */
      }
      setLocaleState(readStoredLocale());
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!loaded) return;
    const apply = () => {
      const resolved = resolveSiteTheme(themeMode);
      setResolvedTheme(resolved);
      applyDocumentTheme(resolved);
      document.documentElement.dataset.siteArea = area;
      applyDocumentLocale(locale);
    };
    apply();
    if (themeMode !== "system" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [themeMode, area, locale, loaded]);

  const setThemeMode = useCallback((mode: SiteThemeMode) => {
    if (!isThemeMode(mode)) return;
    setThemeModeState(mode);
    const resolved = resolveSiteTheme(mode);
    setResolvedTheme(resolved);
    applyDocumentTheme(resolved);
    try { localStorage.setItem(SITE_THEME_STORAGE_KEY, mode); } catch { /* storage unavailable */ }
  }, []);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== SITE_THEME_STORAGE_KEY && event.key !== null) return;
      try { setThemeModeState(readSiteThemePreference(window.localStorage)); } catch { /* storage unavailable */ }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const setLocale = useCallback((next: SiteLocaleId) => {
    setLocaleState(next);
    try {
      localStorage.setItem(SITE_LOCALE_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(
    () => ({ themeMode, resolvedTheme, setThemeMode, locale, setLocale }),
    [themeMode, resolvedTheme, setThemeMode, locale, setLocale],
  );

  return (
    <SiteThemeContext.Provider value={value}>
      {children}
    </SiteThemeContext.Provider>
  );
}

export function useSiteTheme() {
  const ctx = useContext(SiteThemeContext);
  if (!ctx)
    throw new Error("useSiteTheme must be used within SiteThemeProvider");
  return ctx;
}

export { SITE_THEME_BOOT_SCRIPT } from "@/lib/site-theme";
