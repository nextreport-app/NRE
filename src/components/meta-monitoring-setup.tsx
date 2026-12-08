"use client";
import { MetaClientAccountSelector } from "./meta-client-account-selector";
import type { OverviewRow } from "@/lib/agency-overview";
export function MetaMonitoringSetup({
  client,
  busy,
  onEnable,
  onLinked,
  onActivity,
}: {
  client: OverviewRow;
  busy: boolean;
  onEnable: (emailEnabled: boolean) => void;
  onLinked: () => Promise<void>;
  onActivity: (busy: boolean) => void;
}) {
  const loaded = !!client.performance?.facts;
  if (!client.linked)
    return (
      <MetaClientAccountSelector
        clientId={client.id}
        clientName={client.name}
        busy={busy}
        onLinked={onLinked}
        onActivity={onActivity}
      />
    );
  if (loaded && client.performanceEnabled) return null;
  return (
    <div
      className={
        loaded && client.performanceEnabled
          ? "mt-4 border-l-2 border-emerald-400 pl-3 py-1"
          : "mt-4 rounded-xl border border-dash-border bg-dash-bg p-5"
      }
    >
      <h3 className="font-semibold">
        {loaded
          ? client.performanceFresh
            ? "Performance data updated"
            : "Saved performance comparison"
          : "Load your first performance comparison"}
      </h3>
      {!loaded && (
        <p className="mt-2 max-w-2xl text-sm text-dash-ink-secondary">
          {loaded
            ? "Review account totals and campaign comparisons below."
            : "Compare campaign results with the previous period. This only reads your ad data; it does not change your campaigns."}
        </p>
      )}
      {(!client.performanceEnabled || !loaded) && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => onEnable(client.emailEnabled)}
            className="mt-4 min-h-11 rounded-xl bg-dash-accent px-5 py-2.5 text-sm font-semibold text-[#102033] disabled:opacity-50"
          >
            {busy
              ? "Loading performance…"
              : loaded
                ? "Enable & refresh performance"
                : "Enable & load performance"}
          </button>
        </>
      )}
    </div>
  );
}
