/** One appearance preference across public pages, auth and the workspace. */
export type SiteThemeMode = "system" | "light" | "dark";
export const SITE_THEME_STORAGE_KEY = "nre.theme.v3";
export const LEGACY_SITE_THEME_STORAGE_KEY = "nre.site-theme";
export const WORKSPACE_THEME_STORAGE_KEY = "nre.workspace-theme.v2";
export const DEFAULT_SITE_THEME: SiteThemeMode = "light";
export const DEFAULT_WORKSPACE_THEME = DEFAULT_SITE_THEME;
export const WORKSPACE_PATHS = [
  "/clients",
  "/compass",
  "/performance",
  "/reports",
  "/account",
  "/billing",
  "/support",
  "/admin",
  "/dashboard",
] as const;
export type ThemeArea = "site" | "workspace";
export function themeAreaForPath(path: string): ThemeArea {
  return WORKSPACE_PATHS.some(
    (prefix) => path === prefix || path.startsWith(prefix + "/"),
  )
    ? "workspace"
    : "site";
}
export function isThemeMode(value: unknown): value is SiteThemeMode {
  return value === "light" || value === "dark" || value === "system";
}
export function readSiteThemePreference(storage?: Pick<Storage, "getItem" | "setItem">): SiteThemeMode {
  if (!storage) return DEFAULT_SITE_THEME;
  try {
    const saved = storage.getItem(SITE_THEME_STORAGE_KEY);
    if (isThemeMode(saved)) return saved;
    const workspace = storage.getItem(WORKSPACE_THEME_STORAGE_KEY);
    const site = storage.getItem(LEGACY_SITE_THEME_STORAGE_KEY);
    const mode = isThemeMode(workspace) ? workspace : isThemeMode(site) ? site : DEFAULT_SITE_THEME;
    try { storage.setItem(SITE_THEME_STORAGE_KEY, mode); } catch { /* readable but write-protected storage */ }
    return mode;
  } catch { return DEFAULT_SITE_THEME; }
}
/** Compatibility helper: route areas describe layout, never separate themes. */
export function readThemePreferences(storage?: Pick<Storage, "getItem" | "setItem">): Record<ThemeArea, SiteThemeMode> {
  const mode = readSiteThemePreference(storage);
  return { site: mode, workspace: mode };
}
export const ANNOUNCEMENT_DISMISSED_KEY = "nre-beta-banner-dismissed";
export const SITE_LOCALE_STORAGE_KEY = "nre.locale";

export const SITE_LOCALES = [
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
  { id: "fr", label: "Français" },
  { id: "pt", label: "Português" },
  { id: "de", label: "Deutsch" },
  { id: "ru", label: "Русский" },
  { id: "it", label: "Italiano" },
  { id: "zh", label: "中文" },
  { id: "bn", label: "বাংলা" },
  { id: "mr", label: "मराठी" },
  { id: "te", label: "తెలుగు" },
  { id: "ta", label: "தமிழ்" },
] as const;

export type SiteLocaleId = (typeof SITE_LOCALES)[number]["id"];

export const DEFAULT_SITE_LOCALE: SiteLocaleId = "en";

export function isSiteLocaleId(value: string): value is SiteLocaleId {
  return SITE_LOCALES.some((l) => l.id === value);
}

export function resolveSiteTheme(mode: SiteThemeMode): "light" | "dark" {
  if (mode === "light") return "light";
  if (mode === "dark") return "dark";
  try {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function")
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch { /* unavailable system preference */ }
  return "light";
}

/** Wrapper class on logged-in dashboard + wizard — dash tokens swap under html[data-site-theme="light"]. */
export const APP_SHELL_CLASS = "nre-app-shell";

/** @deprecated Use {@link APP_SHELL_CLASS} */
export const DASHBOARD_THEME_LOCK_CLASS = APP_SHELL_CLASS;

/** Inline boot script — runs before paint to avoid theme flash. */
export const SITE_THEME_BOOT_SCRIPT = `(function(){
var root=document.documentElement;
var path=window.location.pathname;
var workspace=${JSON.stringify(WORKSPACE_PATHS)}.some(function(p){return path===p||path.indexOf(p+"/")===0;});
root.dataset.siteArea=workspace?"workspace":"site";
var mode="light";
try{
var valid=function(v){return v==="light"||v==="dark"||v==="system";};
var saved=localStorage.getItem("${SITE_THEME_STORAGE_KEY}");
if(valid(saved)){mode=saved;}else{
var oldWorkspace=localStorage.getItem("${WORKSPACE_THEME_STORAGE_KEY}");
var oldSite=localStorage.getItem("${LEGACY_SITE_THEME_STORAGE_KEY}");
mode=valid(oldWorkspace)?oldWorkspace:valid(oldSite)?oldSite:"light";
try{localStorage.setItem("${SITE_THEME_STORAGE_KEY}",mode);}catch(e){}
}
if(localStorage.getItem("${ANNOUNCEMENT_DISMISSED_KEY}")==="1")root.dataset.announcementDismissed="true";
var locale=localStorage.getItem("${SITE_LOCALE_STORAGE_KEY}");
var locales=${JSON.stringify(["en", "es", "fr", "pt", "de", "ru", "it", "zh", "bn", "mr", "te", "ta"])};
if(locales.indexOf(locale)!==-1)root.lang=locale==="zh"?"zh-Hans":locale;
}catch(e){}
var light=mode!=="dark";
if(mode==="system"){try{light=window.matchMedia("(prefers-color-scheme: light)").matches;}catch(e){light=true;}}
root.dataset.siteTheme=light?"light":"dark";
root.style.colorScheme=light?"light":"dark";
var themeMeta=document.querySelector&&document.querySelector('meta[name="theme-color"]');
if(themeMeta)themeMeta.setAttribute("content",light?"#f8fbff":"#101217");
})();`;
