"use client";
import { fetchWithTimeout } from "@/lib/browser-request";
import { announceConnectionChange } from "./connection-workflow";
import { useCallback, useEffect, useRef, useState } from "react";
export type MetaProfileChoice = {
  id: string | null;
  connected: boolean;
  name: string;
};
type Profile = {
  id: string;
  name: string;
  connected: boolean;
  isDefault: boolean;
  facebookId?: string;
};
export function MetaProfileSelect({
  clientId,
  disabled = false,
  showDisconnect = false,
  onReady,
  onChanging,
  onChanged,
}: {
  clientId: string;
  disabled?: boolean;
  showDisconnect?: boolean;
  onReady?: (profile: MetaProfileChoice) => void;
  onChanging?: () => void;
  onChanged?: (profile: MetaProfileChoice) => void;
}) {
  const [profiles, setProfiles] = useState<Profile[]>([]),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  const callbacks = useRef({ onReady, onChanging, onChanged });
  useEffect(() => {
    callbacks.current = { onReady, onChanging, onChanged };
  }, [onReady, onChanging, onChanged]);
  const previous = useRef<string | null>(null);
  const requestSequence = useRef(0);
  const changing = useRef(false);
  const load = useCallback(async (clearPreviousError = false) => {
    const sequence = ++requestSequence.current;
    const res = await fetchWithTimeout(
      `/api/meta/profiles?clientId=${encodeURIComponent(clientId)}`,
      { cache: "no-store" },
    );
    const data = await res.json();
    if(sequence !== requestSequence.current)return;
    if (!res.ok) throw Error(data.error ?? "Could not load Facebook profiles.");
    if (clearPreviousError) setError("");
    setProfiles(data.profiles);
    setSelected(data.selectedId ?? "");
    const item = data.profiles.find((p: Profile) => p.id === data.selectedId);
    const value = {
      id: data.selectedId ?? null,
      connected: item?.connected ?? false,
      name: item?.name ?? "",
    };
    const key = `${value.id}|${value.connected}`;
    if (previous.current !== null && previous.current !== key)
      callbacks.current.onChanged?.(value);
    else callbacks.current.onReady?.(value);
    previous.current = key;
  }, [clientId]);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if(changing.current)return;
      void load(true)
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setBusy(false);
        });
    };
    refresh();
    window.addEventListener("nextreport:connections-changed", refresh);
    window.addEventListener("meta-profiles-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("nextreport:connections-changed", refresh);
      window.removeEventListener("meta-profiles-changed", refresh);
    };
  }, [load]);
  async function choose(id: string) {
    changing.current = true;
    requestSequence.current++;
    setBusy(true);
    setError("");
    callbacks.current.onChanging?.();
    try {
      const res = await fetchWithTimeout(`/api/clients/${clientId}/meta-profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: id }),
      });
      const data = await res.json();
      if (!res.ok)
        throw Error(data.error ?? "Could not choose Facebook profile.");
      announceConnectionChange();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not choose profile.");
      await load().catch(() => {});
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }
  async function disconnect() {
    const profile = profiles.find(p => p.id === selected);
    if (!profile?.connected) return;
    const clientOnly = selected === "client";
    if (!window.confirm(clientOnly
      ? "Remove this client’s separate Facebook connection and return to the default profile? Saved reports are kept."
      : `Disconnect ${profile.name} from NextReport? Sync and automated reports will stop for every client using this Facebook profile. Saved reports are kept.`)) return;
    changing.current = true;
    requestSequence.current++;
    setBusy(true);
    setError("");
    callbacks.current.onChanging?.();
    try {
      const res = await fetchWithTimeout(clientOnly ? `/api/clients/${encodeURIComponent(clientId)}/connections/meta` : "/api/meta/profiles", {
        method:"DELETE",
        ...(!clientOnly ? {headers:{"Content-Type":"application/json"},body:JSON.stringify({profileId:selected})} : {}),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Could not disconnect Facebook profile.");
      announceConnectionChange();
      await load();
    } catch(e) {
      setError(e instanceof Error ? e.message : "Could not disconnect Facebook profile.");
      await load().catch(() => {});
    } finally { changing.current = false; setBusy(false); }
  }
  return (
    <div className={showDisconnect ? "nre-client-meta-profile" : "mb-4 space-y-2"}>
      <label className="block text-sm font-semibold">
        Facebook profile
        <select
          aria-label="Facebook profile"
          disabled={disabled || busy}
          value={selected}
          onChange={(e) => void choose(e.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink"
        >
          <option value="" disabled>
            {busy ? "Loading profiles…" : "Choose a Facebook profile"}
          </option>
          {profiles.map((profile) => (
            <option
              key={profile.id}
              value={profile.id}
              disabled={!profile.connected}
            >
              {profile.name}
              {profile.isDefault ? " · default" : ""}
              {profile.connected ? "" : " · reconnect needed"}
            </option>
          ))}
        </select>
      </label>
      <div className={showDisconnect ? "nre-client-meta-actions" : "contents"}>
      <a
        aria-label="Add Facebook profile"
        href="/api/meta/connect"
        target="_blank"
        rel="noopener noreferrer"
        className={showDisconnect ? "nre-client-meta-add" : "inline-flex min-h-10 items-center text-xs font-semibold text-dash-accent underline"}
      >
        {showDisconnect ? "Add profile ↗" : "Add Facebook profile ↗"}
      </a>
      {showDisconnect && <button aria-label="Disconnect Facebook profile" type="button" disabled={disabled || busy || !profiles.some(p => p.id === selected && p.connected)} onClick={() => void disconnect()} className="nre-client-meta-disconnect">{busy ? "Updating…" : "Disconnect"}</button>}
      </div>
      {error && (
        <div>
          <p role="alert" className="text-sm text-dash-error">
            {error}
          </p>
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => {
              setBusy(true);
              void load(true)
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
            className="min-h-10 text-xs font-semibold text-dash-accent underline"
          >
            Retry profiles
          </button>
        </div>
      )}
    </div>
  );
}
