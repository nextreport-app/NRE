/** Separate public-site and workspace preferences; the workspace starts light. */

export type SiteThemeMode = "system" | "light" | "dark";

export const SITE_THEME_STORAGE_KEY = "nre.site-theme";
// Versioned to discard the dark preference automatically inherited in #905.
// Explicit choices made after this rollout remain persistent.
export const WORKSPACE_THEME_STORAGE_KEY = "nre.workspace-theme.v2";
export const WORKSPACE_PATHS = [
  "/clients",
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
export const DEFAULT_WORKSPACE_THEME: SiteThemeMode = "light";
export function isThemeMode(value: unknown): value is SiteThemeMode {
  return value === "light" || value === "dark" || value === "system";
}
export function readThemePreferences(
  storage?: Pick<Storage, "getItem" | "setItem">,
): Record<ThemeArea, SiteThemeMode> {
  const defaults: Record<ThemeArea, SiteThemeMode> = {
    site: "dark",
    workspace: "light",
  };
  if (!storage) return defaults;
  try {
    const site = storage.getItem(SITE_THEME_STORAGE_KEY);
    const workspace = storage.getItem(WORKSPACE_THEME_STORAGE_KEY);
    const preferences = {
      site: isThemeMode(site) ? site : defaults.site,
      workspace: isThemeMode(workspace) ? workspace : defaults.workspace,
    };
    // Public preferences and the old auto-inherited workspace setting must not
    // override the light-first rollout. Future workspace choices stay independent.
    if (!isThemeMode(workspace)) {
      try {
        storage.setItem(WORKSPACE_THEME_STORAGE_KEY, preferences.workspace);
      } catch {
        /* readable but write-protected storage */
      }
    }
    return preferences;
  } catch {
    return defaults;
  }
}
export const SITE_LOCALE_STORAGE_KEY = "nre.locale";

export const DEFAULT_SITE_THEME: SiteThemeMode = "dark";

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
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
  ) {
    return "light";
  }
  return "dark";
}

/** Wrapper class on logged-in dashboard + wizard — dash tokens swap under html[data-site-theme="light"]. */
export const APP_SHELL_CLASS = "nre-app-shell";

/** @deprecated Use {@link APP_SHELL_CLASS} */
export const DASHBOARD_THEME_LOCK_CLASS = APP_SHELL_CLASS;
