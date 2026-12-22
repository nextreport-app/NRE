"use client";
import { announceConnectionChange } from "./connection-workflow";
import { useCallback, useEffect, useState } from "react";
import { MetaAdsBrandIcon } from "./platform-brand-icons";
type Profile = {
  id: string;
  name: string;
  connected: boolean;
  isDefault: boolean;
  facebookId?: string;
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
    [profilesLoading, setProfilesLoading] = useState(true),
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
    const refresh = () =>
      void load()
        .catch((e) => setError(e.message))
        .finally(() => setProfilesLoading(false));
    refresh();
    window.addEventListener("nextreport:connections-changed", refresh);
    return () => window.removeEventListener("nextreport:connections-changed", refresh);
  }, [load]);
  async function action(profile: Profile, disconnect = false) {
    setBusy(`${disconnect ? "disconnect" : "load"}:${profile.id}`);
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
        announceConnectionChange();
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
  const primary = `${button} nre-account-primary bg-dash-accent text-white hover:bg-dash-accent-hover`;
  const profileAction = "nre-meta-profile-action disabled:opacity-50";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <p className="text-dash-ink-secondary">
          Save Facebook profiles here for API sync.
        </p>
        <div className="ml-auto flex items-center gap-2 text-xs text-dash-ink-secondary">
          <span className="font-semibold">Live</span>
          <span>Read-only API reporting.</span>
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
          Facebook connection was not completed. Try again with the intended
          profile.
        </p>
      )}
      <div className="space-y-3">
        {profiles.map((profile) => (
          <section
            key={profile.id}
            aria-label={profile.name}
            className="overflow-hidden rounded-xl border border-dash-border bg-dash-bg/50"
          >
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="shrink-0">
                  <MetaAdsBrandIcon />
                </span>
                <div className="min-w-0">
                  <h3 className="break-words text-base font-semibold text-dash-ink">
                    {profile.name}
                  </h3>
                  {profile.facebookId && !profile.name.includes("@") && <p className="mt-1 text-xs text-dash-ink-secondary">Facebook ID: {profile.facebookId} · Email not shared by Meta</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${profile.connected ? "nre-account-live border-emerald-500/25 text-emerald-400" : "border-dash-border text-dash-ink-secondary"}`}
                    >
                      {profile.connected ? "✓ Connected" : "Disconnected"}
                    </span>
                    {profile.isDefault && (
                      <span className="text-xs font-medium text-dash-ink-secondary">
                        Default profile
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {profile.connected ? (
                  <>
                    <button
                      type="button"
                      className={`${profileAction} nre-meta-profile-action--load`}
                      disabled={!!busy}
                      onClick={() => void action(profile)}
                    >
                      {busy === `load:${profile.id}`
                        ? "Loading…"
                        : "Load ad accounts"}
                    </button>
                    <button
                      type="button"
                      className={profileAction}
                      disabled={!!busy}
                      onClick={() => void action(profile, true)}
                    >
                      {busy === `disconnect:${profile.id}`
                        ? "Disconnecting…"
                        : "Disconnect"}
                    </button>
                  </>
                ) : (
                  <a className={profileAction} href="/api/meta/connect" target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
                    Reconnect profile
                  </a>
                )}
              </div>
            </div>
            {accounts[profile.id] && (
              <MetaAccountList
                accounts={accounts[profile.id]}
                profileName={profile.name}
              />
            )}
          </section>
        ))}
        {!profiles.length && !error && (
          <p className="rounded-xl border border-dashed border-dash-border p-4 text-sm text-dash-ink-secondary">
            {profilesLoading
              ? "Loading Facebook profiles…"
              : "No saved Facebook profiles."}
          </p>
        )}
      </div>
      <div className="nre-account-actions space-y-2 border-t border-dash-border pt-4">
        {metaConfigured ? (
          <>
            <a href="/api/meta/connect" className={primary} target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
              <span aria-hidden="true" className="mr-1.5">
                ＋
              </span>
              Add Facebook profile
            </a>
            <p className="text-xs leading-relaxed text-dash-ink-secondary">
              To connect another login, switch accounts on Facebook first.
            </p>
          </>
        ) : (
          <p className="text-sm text-dash-ink-secondary">
            Meta connections are unavailable. Use CSV reporting.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
    </div>
  );
}

function MetaAccountList({
  accounts,
  profileName,
}: {
  accounts: Account[];
  profileName: string;
}) {
  const [query, setQuery] = useState("");
  const filtered = accounts.filter((account) =>
    `${account.name} ${account.accountId ?? account.id}`
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <div className="border-t border-dash-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          {accounts.length} accessible ad accounts
        </p>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={`Search ad accounts for ${profileName}`}
          placeholder="Search name or account ID"
          className="min-h-10 min-w-0 w-full rounded-lg border border-dash-border bg-dash-card px-3 text-sm sm:w-64"
        />
      </div>
      <p className="mt-2 text-xs text-dash-ink-secondary">
        Choose a profile and ad account on Import to sync a report.
      </p>
      {filtered.length ? (
        <ul
          aria-label={`Ad accounts for ${profileName}`}
          className="mt-3 max-h-72 overflow-y-auto rounded-lg border border-dash-border bg-dash-card divide-y divide-dash-border"
        >
          {filtered.map((account) => (
            <li
              key={account.id}
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-3 text-sm"
            >
              <span className="min-w-0 break-words font-semibold">
                {account.name || "Unnamed ad account"}
              </span>
              <span className="shrink-0 text-xs text-dash-ink-secondary">
                ID:{" "}
                <span className="font-mono">
                  {account.accountId ?? account.id}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-dash-border p-4 text-sm text-dash-ink-secondary">
          {accounts.length
            ? "No matching ad accounts."
            : "No ad accounts available for this profile."}
        </p>
      )}
      {!!query && (
        <p className="mt-2 text-xs text-dash-ink-secondary">
          Showing {filtered.length} of {accounts.length} accounts
        </p>
      )}
    </div>
  );
}
