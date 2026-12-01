"use client";
import { useSiteTheme } from "./site-theme-provider";
import type { SiteThemeMode } from "@/lib/site-theme";
export function AccountAppearance() {
  const { themeMode, setThemeMode } = useSiteTheme();
  return <div className="space-y-3">
    <p className="text-sm text-dash-ink-secondary">Use the same appearance across NextReport, including Home, Pricing and guides.</p>
    <label htmlFor="account-appearance" className="block text-sm font-semibold">Theme</label>
    <select id="account-appearance" value={themeMode} onChange={e => setThemeMode(e.target.value as SiteThemeMode)} className="w-full max-w-xs rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink">
      <option value="light">Light (default)</option><option value="dark">Dark</option><option value="system">System</option>
    </select>
    <p className="text-xs text-dash-ink-secondary">Changes apply immediately and are remembered on this browser. Report-template colors stay separate.</p>
  </div>;
}
