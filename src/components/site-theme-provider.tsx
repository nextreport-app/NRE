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
  DEFAULT_WORKSPACE_THEME,
  WORKSPACE_THEME_STORAGE_KEY,
  WORKSPACE_PATHS,
  themeAreaForPath,
  readThemePreferences,
  type ThemeArea,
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
}

function applyDocumentLocale(locale: SiteLocaleId) {
  document.documentElement.lang = locale === "zh" ? "zh-Hans" : locale;
}

export function SiteThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const area = themeAreaForPath(pathname ?? "/");
  const [preferences, setPreferences] = useState<
    Record<ThemeArea, SiteThemeMode>
  >({ site: DEFAULT_SITE_THEME, workspace: DEFAULT_WORKSPACE_THEME });
  const [loaded, setLoaded] = useState(false);
  const themeMode = preferences[area];
  const [locale, setLocaleState] = useState<SiteLocaleId>(DEFAULT_SITE_LOCALE);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(
    area === "workspace" ? "light" : "dark",
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setPreferences(readThemePreferences(window.localStorage));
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
    if (themeMode !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [themeMode, area, locale, loaded]);

  const setThemeMode = useCallback(
    (mode: SiteThemeMode) => {
      setPreferences((previous) => ({ ...previous, [area]: mode }));
      try {
        localStorage.setItem(
          area === "workspace"
            ? WORKSPACE_THEME_STORAGE_KEY
            : SITE_THEME_STORAGE_KEY,
          mode,
        );
      } catch {
        /* ignore */
      }
    },
    [area],
  );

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

/** Inline boot script — runs before paint to avoid theme flash. */
export const SITE_THEME_BOOT_SCRIPT = `(function(){try{
var t=localStorage.getItem("${SITE_THEME_STORAGE_KEY}");
var l=localStorage.getItem("${SITE_LOCALE_STORAGE_KEY}");
var locales=${JSON.stringify(["en", "es", "fr", "pt", "de", "ru", "it", "zh", "bn", "mr", "te", "ta"])};
if(l&&locales.indexOf(l)!==-1){document.documentElement.lang=l==="zh"?"zh-Hans":l;}
var w=localStorage.getItem("${WORKSPACE_THEME_STORAGE_KEY}");
var valid=function(v){return v==="light"||v==="dark"||v==="system";};
if(!valid(w)){w=valid(t)?t:"light";try{localStorage.setItem("${WORKSPACE_THEME_STORAGE_KEY}",w);}catch(e){}}
var path=window.location.pathname;
var workspace=${JSON.stringify(WORKSPACE_PATHS)}.some(function(p){return path===p||path.indexOf(p+"/")===0;});
document.documentElement.dataset.siteArea=workspace?"workspace":"site";
var mode=workspace?w:valid(t)?t:"dark";
var light=mode==="light"||(mode==="system"&&window.matchMedia("(prefers-color-scheme: light)").matches);
document.documentElement.dataset.siteTheme=light?"light":"dark";
document.documentElement.style.colorScheme=light?"light":"dark";
}catch(e){var app=${JSON.stringify(WORKSPACE_PATHS)}.some(function(p){return location.pathname===p||location.pathname.indexOf(p+"/")===0;});document.documentElement.dataset.siteArea=app?"workspace":"site";document.documentElement.dataset.siteTheme=app?"light":"dark";document.documentElement.style.colorScheme=app?"light":"dark";}})();`;
