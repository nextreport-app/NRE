"use client";
import Link from "next/link";
import { PERFORMANCE_DATA_EVENT, loadMetaRange } from "@/lib/performance-jobs";

import { usePerformanceCache } from "./performance-cache-provider";
import { PerformanceEmptyState } from "./performance-empty-state";
import { ExternalDashboardLink } from "./performance-presentation";
import { useRouter } from "next/navigation";
import { PerformanceBackLink } from "./performance-back-link";
import dynamic from "next/dynamic";
import { performanceClientSlugs } from "@/lib/performance-client-slug";
import { MetaBudgetPanel } from "./meta-budget-panel";
import { usePerformanceSearch } from "@/hooks/use-performance-navigation";
import { MetaMonitoringSetup } from "./meta-monitoring-setup";
import { PerformancePageHeader } from "./performance-page-header";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OverviewRow } from "@/lib/agency-overview";
import { DecisionSettingsPanel } from "./performance-decision-controls";
import {
  PortfolioBoard,
  AccountStatusBadges,
  PORTFOLIO_FILTERS,
  matchesPortfolio,
} from "./portfolio-board";
import { PortfolioRefresh } from "./portfolio-refresh";
import { portfolioRank } from "@/lib/performance-monitor/portfolio";

const MetaPerformanceDashboard = dynamic(
  () => import("./meta-performance-dashboard").then((m) => m.MetaPerformanceDashboard),
  { loading: () => <p role="status">Loading campaign details…</p> },
);

export function AgencyOverview({
  initialClientId = "",
  initialPortfolio = null,
}: {
  initialClientId?: string;
  initialPortfolio?: { asOf: string; clients: OverviewRow[] } | null;
}) {
  const cache = usePerformanceCache();
  const [clients, setClients] = useState<OverviewRow[] | null>(initialPortfolio?.clients ?? null),
    [error, setError] = useState(""),
    [singleBusy, setBusy] = useState<string | null>(null),
    [activationBusy, setActivationBusy] = useState<string | null>(null),
    [bulkRunning, setBulkRunning] = useState(false),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const expanded = initialClientId;
  const performanceSearch = usePerformanceSearch();
  const router = useRouter();
  const busy = activationBusy ?? singleBusy ?? (bulkRunning ? "bulk" : null);
  const loaded = clients !== null;
  useEffect(() => {
    if (!expanded || !loaded) return;
    const section = new URLSearchParams(performanceSearch).get("section"),
      budget =
        section === "budget" ||
        window.location.hash === `#meta-budget-${expanded}`,
      target = document.getElementById(
        budget ? `meta-budget-${expanded}` : `account-${expanded}`,
      );
    if (target && (budget || section === "performance")) {
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    }
  }, [expanded, loaded, performanceSearch]);
  const slugs = useMemo(() => performanceClientSlugs(
    (clients ?? []).map(c => ({ id: c.id, accountName: c.name })),
  ), [clients]);
  function selectAccount(id: string) {
    router.push(`/performance/meta-ads?client=${encodeURIComponent(slugs.get(id) ?? id)}`);
  }
  const opening = useRef<Promise<OverviewRow[]> | null>(null);
  const opened = useRef(!!initialPortfolio);
  const load = useCallback(async () => {
    let rows: OverviewRow[];
    if (!opened.current) {
      opening.current ??= loadMetaRange(
        cache.owner,
        initialClientId,
        { days: 7 },
      );
      try {
        rows = await opening.current;
        opened.current = true;
      } catch (error) {
        opening.current = null;
        cache.forget(
          `meta:${initialClientId}:${JSON.stringify({ days: 7 })}`,
        );
        throw error;
      }
    } else {
      rows = (
        await cache.read<{ clients: OverviewRow[] }>(
          "/api/agency-overview",
          true,
        )
      ).clients;
    }
    setClients(rows);
    setError("");
  }, [cache, initialClientId]);
  useEffect(() => {
    const refresh = () => void load().catch((e) => setError(e.message));
    if (!initialPortfolio) {
      refresh();
    } else {
      // A back navigation can restore a list rendered before an account refresh.
      const recent = cache.peekRead<{ asOf: string }>("/api/agency-overview");
      if (recent && recent.asOf > initialPortfolio.asOf) refresh();
    }
    const prepared=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.owner===cache.owner&&detail.key?.startsWith("meta:"))refresh();};
    window.addEventListener(PERFORMANCE_DATA_EVENT,prepared);
    window.addEventListener("nextreport:connections-changed", refresh);
    return () =>{window.removeEventListener(PERFORMANCE_DATA_EVENT,prepared);
      window.removeEventListener("nextreport:connections-changed", refresh);};
  }, [load, cache, initialPortfolio]);
  async function action(
    id: string,
    kind: "performance-monitor" | "budget-monitor",
    body: object,
  ) {
    setBusy(id);
    setError("");
    if (
      kind === "performance-monitor" &&
      "enabled" in body &&
      "emailEnabled" in body
    ) {
      const enabled = !!body.enabled,
        emailEnabled = !!body.emailEnabled;
      setClients(
        (previous) =>
          previous?.map((c) =>
            c.id === id
              ? { ...c, performanceEnabled: enabled, emailEnabled }
              : c,
          ) ?? null,
      );
    }
    try {
      const r = await fetch(`/api/clients/${encodeURIComponent(id)}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok || result.snapshot?.error)
        throw Error(result.error ?? result.snapshot?.error ?? "Check failed.");
      await load();
      return true;
    } catch (e) {
      await load().catch(() => {});
      setError(e instanceof Error ? e.message : "Check failed.");
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function enableAndLoad(client: OverviewRow, emailEnabled: boolean) {
    setActivationBusy(client.id);
    try {
      await action(client.id, "performance-monitor", {
          action: "settings",
          enabled: true,
          emailEnabled,
          refresh: true,
        });
    } finally {
      setActivationBusy(null);
    }
  }
  const visible = clients?.filter(
    (c) =>
      (!search || c.name.toLowerCase().includes(search.toLowerCase())) &&
      matchesPortfolio(c, filter),
  );
  visible?.sort(
    (a, b) =>
      Number(b.id === initialClientId) - Number(a.id === initialClientId) ||
      portfolioRank[a.portfolio.state] - portfolioRank[b.portfolio.state] ||
      Number(b.linked) - Number(a.linked) ||
      a.name.localeCompare(b.name),
  );

  return (
    <div className="nre-performance-page nre-meta-performance mx-auto w-full min-w-0 text-dash-ink">
      {expanded && <PerformanceBackLink view="meta" />}
      <PerformancePageHeader view="meta" clientId={expanded} />
      {clients?.length &&
      !expanded &&
      !clients.some((c) => c.performanceEnabled || c.budgetEnabled) ? (
        <section className="mt-5 rounded-2xl border border-dash-border bg-dash-card p-5">
          <h2 className="text-lg font-semibold">
            Load your client accounts to get started
          </h2>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            Ad account selected for {clients.filter((c) => c.linked).length} of {clients.length} client{clients.length === 1 ? "" : "s"}. Choose a client below, select its ad
            account if needed, then load performance.
          </p>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            {[
              "1 · Choose the client’s ad account",
              "2 · Enable & load performance",
              "3 · Review campaigns and budgets",
            ].map((step) => (
              <p
                key={step}
                className="rounded-xl border border-dash-border bg-dash-bg p-3"
              >
                {step}
              </p>
            ))}
          </div>
        </section>
      ) : null}
      {!expanded &&
        clients?.some((c) => c.performanceEnabled || c.budgetEnabled) && (
          <section
            className="mt-5 rounded-2xl border border-dash-border bg-dash-card p-5"
            aria-label="Agency priorities"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-dash-ink-secondary">
              Across your accounts
            </p>
            <h2 className="mt-2 text-xl font-semibold">
              {clients.filter((c) => matchesPortfolio(c, "critical")).length}{" "}
              critical ·{" "}
              {clients.filter((c) => matchesPortfolio(c, "review")).length} need
              review
            </h2>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              Start with the accounts that need your attention.
            </p>
            <nav
              aria-label="Account status"
              className="mt-4 flex flex-wrap gap-2"
            >
              {PORTFOLIO_FILTERS.map((f) => (
                <button
                  key={f.key}
                  aria-pressed={filter === f.key}
                  onClick={() => {
                    setFilter(f.key);
                  }}
                  className={`rounded-full border px-3 py-2 text-sm ${filter === f.key ? "border-dash-accent bg-dash-accent text-white" : "border-dash-border text-dash-ink-secondary"}`}
                >
                  {f.label}{" "}
                  <span className="ml-1 font-semibold">
                    {f.key === "all"
                      ? clients.length
                      : clients.filter((c) => matchesPortfolio(c, f.key))
                          .length}
                  </span>
                </button>
              ))}
            </nav>
          </section>
        )}
      {!expanded && !!clients?.length && (
        <div className="mt-5 flex flex-wrap gap-3">
          <input
            aria-label="Search clients"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a client"
            className="w-full min-w-0 rounded-lg border border-dash-border bg-dash-bg px-3 py-2 sm:w-auto sm:flex-1"
          />
        </div>
      )}
      {expanded && clients && !clients.some((c) => c.id === expanded) && (
        <p className="mt-5 text-sm text-dash-ink-secondary">
          This client is unavailable. Return to all Meta ad accounts to choose
          another.
        </p>
      )}
      {!expanded &&
        clients?.some((c) => c.performanceEnabled || c.budgetEnabled) && (
          <PortfolioRefresh
            clients={clients}
            scopeId={expanded}
            disabled={!!singleBusy || !!activationBusy}
            onActivity={setBulkRunning}
            onComplete={load}
          />
        )}
      {error && (
        <div role="alert" className="mt-3 rounded-xl border border-dash-border bg-dash-card p-4 text-sm">
          <p>{error}</p>
          {!clients && (
            <button type="button" className="mt-3 min-h-11 rounded-lg border border-dash-border px-4"
              onClick={() => {
                setError("");
                void load().catch((e) => setError(e.message));
              }}
            >
              Retry loading accounts
            </button>
          )}
        </div>
      )}
      {!clients && !error && <p role="status" className="mt-5">Loading accounts…</p>}
      {clients?.length === 0 && (
        <PerformanceEmptyState
          title="See how your ad campaigns are performing"
          description="Add a client, then link their Meta ad account to compare results, costs and spending."
        />
      )}
      {clients && clients.length > 0 && visible?.length === 0 && (
        <p className="mt-5 text-sm">No clients match this view.</p>
      )}
      {visible
        ?.filter((c) => c.id === expanded)
        .map((c) => (
          <section
            id={`account-${c.id}`}
            tabIndex={-1}
            aria-label={`${c.name} performance and settings`}
            key={c.id}
            className="mt-8 min-w-0 rounded-xl border border-dash-border bg-dash-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="nre-performance-account-name">{c.name}</h2>
                <Link
                  href={`/clients/${encodeURIComponent(slugs.get(c.id) ?? c.id)}/reports/new`}
                  className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
                >
                  {c.performance?.facts ? "Start a blank report →" : "Generate a client report →"}
                </Link>
              </div>
              <AccountStatusBadges client={c} />
            </div>
            <MetaMonitoringSetup
              key={c.id}
              client={c}
              busy={!!busy}
              onEnable={(emails) => void enableAndLoad(c, emails)}
              onLinked={load}
              onActivity={(value) => setActivationBusy(value ? c.id : null)}
            />
            {c.performance?.error && (
              <p role="alert" className="mt-3 text-sm text-amber-400">
                {c.performance.error}
              </p>
            )}

            <MetaPerformanceDashboard
              onRefreshComparison={load}
              client={c}
              dateControls={
                c.linked
                  ? ({
                      beforeSave,
                      busy: selectionBusy,
                      disabled,
                      resetControl,
                      dirty,
                    }) => (
                      <DecisionSettingsPanel
                        unified
                        beforeSave={async () => {
                          setActivationBusy(c.id);
                          const saved = await beforeSave();
                          if (!saved) setActivationBusy(null);
                          return saved;
                        }}
                        resetControl={resetControl}
                        selectionDisabled={disabled}
                        selectionDirty={dirty}
                        client={c}
                        busy={!!busy || selectionBusy}
                        save={async (body) => {
                          setActivationBusy(c.id);
                          setError("");
                          try {
                            // Save the settings and refresh in one request; preserve campaign selections until it finishes.
                              const response = await fetch(
                                `/api/clients/${encodeURIComponent(c.id)}/performance-monitor`,
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({ ...body, refresh: c.performanceEnabled }),
                                },
                              );
                              const result = await response.json();
                              if (!response.ok || result.snapshot?.error)
                                throw Error(
                                  result.error ??
                                    result.snapshot?.error ??
                                    "Performance could not load.",
                                );
                            await load();
                            return true;
                          } catch (error) {
                            await load().catch(() => {});
                            setError(
                              error instanceof Error
                                ? error.message
                                : "Performance could not load.",
                            );
                            return false;
                          } finally {
                            setActivationBusy(null);
                          }
                        }}
                      />
                    )
                  : undefined
              }
            />
            <MetaBudgetPanel
              clientId={c.id}
              revision={`${c.budget?.checkedAt ?? ""}:${c.budget?.error ?? ""}`}
              disabled={!!busy}
              onUpdated={load}
            />
            {c.adsManagerUrl && (
              <ExternalDashboardLink href={c.adsManagerUrl}>
                Open this account in Ads Manager
              </ExternalDashboardLink>
            )}
          </section>
        ))}
      {visible && !expanded && (
        <PortfolioBoard
          rows={visible}
          selected={expanded}
          onOpen={selectAccount}
        />
      )}
    </div>
  );
}
