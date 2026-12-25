"use client";
import { isReportingConnectionVisible } from "@/lib/meta-launch-scope";
import { announceConnectionChange } from "./connection-workflow";
import { SettingsSectionIcon } from "./settings-section-icon";
import { MetaProfileSelect } from "./meta-profile-select";
import { type ReactNode, useState } from "react";
import { useRouter } from "next/navigation";
import type { ClientProvider } from "@/lib/client-provider-connections";
import { SearchConsoleBrandIcon, Ga4BrandIcon, MetaAdsBrandIcon, GoogleAdsBrandIcon, TikTokAdsBrandIcon } from "@/components/platform-brand-icons";
const icons = { gsc: SearchConsoleBrandIcon, ga4: Ga4BrandIcon, meta: MetaAdsBrandIcon, "google-ads": GoogleAdsBrandIcon, tiktok: TikTokAdsBrandIcon };
const names: Record<ClientProvider, string> = {
  ga4: "Google Analytics (GA4)",
  gsc: "Google Search Console",
  meta: "Meta Ads",
  "google-drive": "Google Drive",
  "google-ads": "Google Ads",
  tiktok: "TikTok Ads",
};
export function ClientProviderSettings({
  clientId,
  connections,
  tiktokRegionRestricted = false,
  sharedDriveAvailable = false,
  ga4Property,
  gscSite,
  automations,
}: {
  clientId: string;
  tiktokRegionRestricted?: boolean;
  sharedDriveAvailable?: boolean;
  ga4Property?: ReactNode;
  gscSite?: ReactNode;
  automations?: ReactNode;
  connections: Array<{
    provider: ClientProvider;
    scoped: boolean;
    connected: boolean;
    label: string | null;
    configured: boolean;
  }>;
}) {
  const router = useRouter(),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  async function handleResetConnection(provider: ClientProvider) {
    if (provider === "google-drive" && !window.confirm(sharedDriveAvailable ? "Remove this client’s separate Drive connection and switch back to the default Drive account? Existing files stay in Drive." : "Disconnect this client’s Drive account? Existing files stay in Drive.")) return;
    setBusy(provider);
    setError("");
    try {
      const res = await fetch(
        `/api/clients/${clientId}/connections/${provider}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Could not change connection.");
      announceConnectionChange();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change connection.");
    } finally {
      setBusy("");
    }
  }
  async function disconnectSharedDrive() {
    if (!window.confirm("Disconnect default Google Drive account from NextReport? All clients using this default connection will stop saving new reports to Drive. Existing files stay in Drive.")) return;
    setBusy("google-drive");
    setError("");
    try {
      const res = await fetch("/api/google-drive/disconnect", {method:"POST"});
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Could not disconnect Google Drive.");
      announceConnectionChange();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not disconnect Google Drive.");
    } finally { setBusy(""); }
  }
  return (
    <section
      id="provider-connections"
      className="nre-client-connections rounded-xl border border-dash-border bg-dash-card p-5"
    >
      <h2 className="flex items-center gap-3 text-lg font-semibold"><SettingsSectionIcon kind="connections"/>Connections for this client</h2>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Connect this client’s Meta Ads, Google Analytics or Search Console source, then choose the matching account, property or site. Google Drive remains separate for report exports.
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {connections.filter(c => isReportingConnectionVisible(c.provider) && (c.provider !== "tiktok" || !tiktokRegionRestricted)).sort((a, b) =>
          ["ga4", "gsc", "google-drive", "meta", "google-ads", "tiktok"].indexOf(a.provider) - ["ga4", "gsc", "google-drive", "meta", "google-ads", "tiktok"].indexOf(b.provider)
        ).map((c) => {
          const Icon = c.provider === "google-drive" ? null : icons[c.provider];
          const clientGoogleProvider = c.provider === "ga4" || c.provider === "gsc";
          const identityLabel = c.provider === "google-drive" ? (c.scoped ? "Client-specific Drive account" : "Default Drive account") : clientGoogleProvider ? "Google login" : c.scoped ? "Client profile" : "Profile";
          return <article key={c.provider} id={`provider-${c.provider}`} className={`nre-client-connection-card min-w-0 rounded-xl border border-dash-border bg-dash-bg p-4 ${c.provider === "ga4" || c.provider === "gsc" || c.provider === "google-drive" || c.provider === "meta" ? "sm:col-span-2" : ""}`}>
            <div className="flex items-start gap-3">
              <span className="shrink-0" aria-hidden="true">{Icon ? <Icon /> : <svg width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="white"/><path d="M17 8h7l10 18h-8z" fill="#FFC107"/><path d="M17 8 6 27l4 6 11-19z" fill="#34A853"/><path d="M10 33h20l4-7H14z" fill="#4285F4"/></svg>}</span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold">{names[c.provider]}</h3>
                <p className="mt-1 break-words text-xs text-dash-ink-secondary">{c.connected ? `${identityLabel}${c.label ? ` · ${c.label}` : ""}` : "Not connected"}</p>
              </div>
              <span className={`nre-connection-status ${c.connected ? "nre-connection-status-connected" : ""} shrink-0 rounded-full border px-2 py-1 text-[11px] ${c.connected ? "border-emerald-500/30 text-emerald-500" : "border-dash-border text-dash-ink-secondary"}`}>{c.connected ? "Connected" : c.configured ? "Not connected" : "Unavailable"}</span>
            </div>
            {c.provider === "google-drive" && <p className="mt-3 text-xs leading-relaxed text-dash-ink-secondary">{c.scoped ? "This client uses a separate Drive connection. It takes precedence over the default Drive account." : c.connected ? "Uses the default Drive account from Account settings. No separate client connection is needed." : "Connect a default Google Drive account to use across clients."}</p>}
            {c.provider !== "meta" && <div className="mt-4 flex flex-wrap gap-2">
              {c.configured && <a href={`/api/${c.provider}/connect?clientId=${encodeURIComponent(clientId)}`} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold hover:border-dash-accent focus-visible:outline-2 focus-visible:outline-dash-accent" target="_blank" rel="noopener noreferrer" title="Opens in a new tab">{c.provider === "google-drive" ? (c.scoped ? c.connected ? "Choose a different client Drive" : "Reconnect client Drive" : "Use a different Drive for this client") : c.connected ? "Choose different login" : "Connect for this client"}</a>}
              {c.provider === "google-drive" && !c.scoped && !c.connected && c.configured && <a href="/api/google-drive/connect" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-dash-accent px-3 py-2 text-xs font-semibold text-dash-accent">Connect default Google Drive account</a>}
              {c.provider === "google-drive" && c.connected && !c.scoped && <button type="button" disabled={!!busy} onClick={() => void disconnectSharedDrive()} className="min-h-11 rounded-lg border border-dash-border px-3 text-xs hover:border-dash-accent disabled:opacity-50">{busy === "google-drive" ? "Disconnecting…" : "Disconnect default Drive account"}</button>}
              {c.scoped && <button type="button" disabled={!!busy} onClick={() => void handleResetConnection(c.provider)} className="min-h-11 rounded-lg border border-dash-border px-3 text-xs hover:border-dash-accent disabled:opacity-50">{busy === c.provider ? "Updating…" : clientGoogleProvider ? "Disconnect login" : c.provider === "google-drive" ? c.connected ? "Disconnect client Drive" : sharedDriveAvailable ? "Use default Google Drive account" : "Remove client Drive override" : "Use default profile"}</button>}
            </div>}
            {c.provider === "meta" && c.configured && <div className="mt-4 border-t border-dash-border pt-4"><MetaProfileSelect showDisconnect clientId={clientId} onChanged={() => router.refresh()}/></div>}
            {c.provider === "ga4" && ga4Property}
            {c.provider === "gsc" && gscSite}
          </article>;
        })}
      </div>
      {automations}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
