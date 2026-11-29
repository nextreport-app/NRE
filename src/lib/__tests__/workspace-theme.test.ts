import { expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";
import {
  readThemePreferences,
  themeAreaForPath,
  WORKSPACE_THEME_STORAGE_KEY,
  SITE_THEME_STORAGE_KEY,
} from "../site-theme";
import { SITE_THEME_BOOT_SCRIPT } from "@/components/site-theme-provider";
const store = (values: Record<string, string> = {}) => ({
  getItem: (key: string) => values[key] ?? null,
  setItem: (key: string, value: string) => {
    values[key] = value;
  },
});
it.each([
  "/clients",
  "/clients/id/reports/new",
  "/performance/meta-ads",
  "/performance/google-analytics",
  "/performance/search-console",
  "/reports",
  "/account",
  "/billing",
  "/support",
  "/admin/support",
])("classifies %s as a workspace", (p) =>
  expect(themeAreaForPath(p)).toBe("workspace"),
);
it.each([
  "/",
  "/pricing",
  "/login",
  "/help/metrics",
  "/r/share",
  "/clients-example",
])("keeps %s in the public theme", (p) =>
  expect(themeAreaForPath(p)).toBe("site"),
);
it("starts dark outside and light inside without turning defaults into a shared preference", () => {
  const storage = store();
  expect(readThemePreferences(storage)).toEqual({
    site: "dark",
    workspace: "light",
  });
  storage.setItem(SITE_THEME_STORAGE_KEY, "dark");
  expect(readThemePreferences(storage).workspace).toBe("light");
});
it.each(["light", "dark", "system"])(
  "does not inherit the old %s site/workspace preference",
  (mode) => {
    const storage = store({
      [SITE_THEME_STORAGE_KEY]: mode,
      "nre.workspace-theme": mode,
    });
    expect(readThemePreferences(storage)).toEqual({
      site: mode,
      workspace: "light",
    });
    storage.setItem(SITE_THEME_STORAGE_KEY, "light");
    expect(readThemePreferences(storage).workspace).toBe("light");
  },
);
it("keeps readable preferences when storage writes are blocked", () => {
  expect(
    readThemePreferences({
      getItem: () => "dark",
      setItem: () => {
        throw Error("blocked");
      },
    }).workspace,
  ).toBe("dark");
  expect(
    readThemePreferences({
      getItem: () => {
        throw Error("blocked");
      },
      setItem: vi.fn(),
    }),
  ).toEqual({ site: "dark", workspace: "light" });
});
it.each(["/clients", "/", "/account"])(
  "boot script agrees before paint on %s",
  (path) => {
    const element = {
      dataset: {} as Record<string, string>,
      style: {} as Record<string, string>,
    };
    const storage = store();
    runInNewContext(SITE_THEME_BOOT_SCRIPT, {
      localStorage: storage,
      document: { documentElement: element },
      window: {
        location: { pathname: path },
        matchMedia: () => ({ matches: false }),
      },
      location: { pathname: path },
    });
    expect(element.dataset.siteTheme).toBe(
      themeAreaForPath(path) === "workspace" ? "light" : "dark",
    );
    expect(element.dataset.siteArea).toBe(themeAreaForPath(path));
    expect(storage.getItem(WORKSPACE_THEME_STORAGE_KEY)).toBe("light");
  },
);

it.each(["light", "dark", "system"])(
  "persists a new explicit workspace %s choice",
  (mode) => {
    const storage = store({
      [SITE_THEME_STORAGE_KEY]: "dark",
      [WORKSPACE_THEME_STORAGE_KEY]: mode,
    });
    expect(readThemePreferences(storage).workspace).toBe(mode);
    storage.setItem(SITE_THEME_STORAGE_KEY, "light");
    expect(readThemePreferences(storage).workspace).toBe(mode);
  },
);
it.each([
  { path: "/clients", saved: null, expected: "light" },
  { path: "/performance/meta-ads", saved: null, expected: "light" },
  { path: "/clients", saved: "dark", expected: "dark" },
  { path: "/clients", saved: "system", expected: "dark" },
  { path: "/", saved: null, expected: "dark" },
])(
  "boot and hydrated preferences agree with old dark storage on $path ($saved)",
  ({ path, saved, expected }) => {
    const storage = store({
      [SITE_THEME_STORAGE_KEY]: "dark",
      "nre.workspace-theme": "dark",
      ...(saved ? { [WORKSPACE_THEME_STORAGE_KEY]: saved } : {}),
    });
    const element = {
      dataset: {} as Record<string, string>,
      style: {} as Record<string, string>,
    };
    runInNewContext(SITE_THEME_BOOT_SCRIPT, {
      localStorage: storage,
      document: { documentElement: element },
      window: {
        location: { pathname: path },
        matchMedia: () => ({ matches: false }),
      },
      location: { pathname: path },
    });
    expect(element.dataset.siteTheme).toBe(expected);
    const preferences = readThemePreferences(storage);
    const mode = preferences[themeAreaForPath(path)];
    expect(mode === "system" ? "dark" : mode).toBe(expected);
  },
);
