"use client";
import { useCallback, useEffect, useState } from "react";
type Profile = {
  id: string;
  name: string;
  connected: boolean;
  isDefault: boolean;
};
type Account = { id: string; name: string; accountId?: string };
export function MetaAdsSettings({
  initialConnected = true,
  initialConnectedName,
  initialConnectedUserId,
  justConnected,
  connectError,
  metaConfigured,
}: {
  initialConnected?: boolean;
  initialConnectedName: string | null;
  initialConnectedUserId: string | null;
  justConnected: boolean;
  connectError: string | null;
  metaConfigured: boolean;
}) {
  const [profiles, setProfiles] = useState<Profile[]>(
      initialConnectedName || initialConnectedUserId
        ? [
            {
              id: "default",
              name: initialConnectedName ?? "Facebook profile",
              connected: initialConnected,
              isDefault: true,
            },
          ]
        : [],
    ),
    [accounts, setAccounts] = useState<Record<string, Account[]>>({}),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/meta/profiles", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw Error(data.error ?? "Could not load Facebook profiles.");
    setProfiles(data.profiles);
  }, []);
  useEffect(() => {
    const refresh = () => void load().catch((e) => setError(e.message));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);
  async function action(profile: Profile, disconnect = false) {
    setBusy(profile.id);
    setError("");
    try {
      const res = await fetch(
        disconnect
          ? "/api/meta/profiles"
          : `/api/meta/adaccounts?profileId=${encodeURIComponent(profile.id)}`,
        disconnect
          ? {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ profileId: profile.id }),
            }
          : undefined,
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Could not update this profile.");
      if (disconnect) {
        setAccounts((old) => {
          const next = { ...old };
          delete next[profile.id];
          return next;
        });
        await load();
      } else
        setAccounts((old) => ({ ...old, [profile.id]: data.accounts ?? [] }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy("");
    }
  }
  const button =
    "inline-flex min-h-10 items-center justify-center rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold disabled:opacity-50";
  return (
    <div className="space-y-4 rounded-lg border border-dash-border bg-dash-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <p>Save Facebook profiles here for API sync.</p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 text-right">
        <span className="nre-account-availability rounded-full border border-blue-600 bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">
          Live
        </span>
        <p>Read-only API reporting.</p>
        </div>
      </div>
      {justConnected && (
        <p role="status" className="text-sm text-dash-success">
          Facebook profile saved. Choose it on Import before selecting an ad
          account.
        </p>
      )}
      {connectError && (
        <p role="alert" className="text-sm text-dash-error">
          Facebook connection was not completed. Try again and authorize the
          intended profile.
        </p>
      )}
      {profiles.map((profile) => (
        <section
          key={profile.id}
          className="space-y-3 rounded-xl border border-dash-border bg-dash-bg/50 p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2 py-1 text-xs font-semibold ${profile.connected ? "nre-account-live border-emerald-500/25 text-emerald-400" : "border-dash-border text-dash-ink-secondary"}`}
            >
              {profile.connected ? "✓ Connected" : "Disconnected"}
            </span>
            <h3 className="min-w-0 break-words text-sm font-semibold">
              {profile.name}
              {profile.isDefault ? " · default" : ""}
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {profile.connected ? (
              <>
                <button
                  className={`${button} nre-account-primary bg-dash-accent text-white hover:bg-dash-accent-hover`}
                  disabled={!!busy}
                  onClick={() => void action(profile)}
                >
                  {busy === profile.id ? "Loading…" : "Load ad accounts"}
                </button>
                <button
                  className={button}
                  disabled={!!busy}
                  onClick={() => void action(profile, true)}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <a className={`${button} nre-account-primary bg-dash-accent text-white hover:bg-dash-accent-hover`} href="/api/meta/connect">
                Reconnect profile
              </a>
            )}
          </div>
          {accounts[profile.id] && (
            <div>
              <p className="text-xs text-dash-ink-secondary">
                {accounts[profile.id].length} accessible ad accounts
              </p>
              <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">
                {accounts[profile.id].map((account) => (
                  <li key={account.id} className="break-words">
                    {account.name} · {account.accountId ?? account.id}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
      {!profiles.length && (
        <p className="text-sm text-dash-ink-secondary">
          No saved Facebook profiles.
        </p>
      )}
      <div className="border-t border-dash-border pt-4">
        {metaConfigured ? (
          <a
            href="/api/meta/connect"
            className={`${button} nre-account-primary bg-dash-accent`}
          >
            Add Facebook profile
          </a>
        ) : (
          <p className="text-sm text-dash-ink-secondary">
            Meta connections are unavailable. Use CSV reporting.
          </p>
        )}
        <p className="mt-2 text-xs text-dash-ink-secondary">
          Facebook uses your current login. To add another profile, switch to that
          account on Facebook first.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
    </div>
  );
}
