"use client";
import { loadMetaBudget, loadMetaRange } from "@/lib/performance-jobs";

import { usePerformanceCache } from "./performance-cache-provider";
import { readPerformancePeriod } from "@/lib/performance-navigation";
import { PerformanceEmptyState } from "./performance-empty-state";
import { ExternalDashboardLink } from "./performance-presentation";
import { useRouter } from "next/navigation";
import { PerformanceBackLink } from "./performance-back-link";
import { MetaPerformanceDashboard } from "./meta-performance-dashboard";
import { MetaBudgetPanel } from "./meta-budget-panel";
import { usePerformanceSearch } from "@/hooks/use-performance-navigation";
import { MetaMonitoringSetup } from "./meta-monitoring-setup";
import { OverviewNavigation } from "./overview-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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
export function AgencyOverview({
  initialClientId = "",
}: {
  initialClientId?: string;
}) {
  const cache = usePerformanceCache();
  const [clients, setClients] = useState<OverviewRow[] | null>(null),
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
  function selectAccount(id: string) {
    router.push(`/performance/meta-ads?client=${encodeURIComponent(id)}`);
  }
  const opening = useRef<Promise<OverviewRow[]> | null>(null);
  const opened = useRef(false);
  const load = useCallback(async () => {
    let rows: OverviewRow[];
    if (!opened.current) {
      opening.current ??= loadMetaRange(
        cache.owner,
        initialClientId,
        readPerformancePeriod(window.location.search) ?? { days: 7 },
      );
      try {
        rows = await opening.current;
        opened.current = true;
      } catch (error) {
        opening.current = null;
        cache.forget(
          `meta:${initialClientId}:${JSON.stringify(readPerformancePeriod(window.location.search) ?? { days: 7 })}`,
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
    refresh();
    window.addEventListener("nextreport:connections-changed", refresh);
    return () =>
      window.removeEventListener("nextreport:connections-changed", refresh);
  }, [load]);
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
      if (
        await action(client.id, "performance-monitor", {
          action: "settings",
          enabled: true,
          emailEnabled,
        })
      )
        await action(client.id, "performance-monitor", { action: "check" });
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
  const date = (s: string, c: OverviewRow) =>
    new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: c.timezone,
    }).format(new Date(s));

  return (
    <div className="nre-performance-page nre-meta-performance mx-auto w-full min-w-0 text-dash-ink">
      {expanded && <PerformanceBackLink view="meta" />}
      <h1 className="nre-performance-page-title">
        Meta Ads Performance Comparisons
      </h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        See what’s improving, what’s declining, and what needs attention
        compared with the previous period.
      </p>
      <OverviewNavigation current="meta" clientId={expanded} />
      {clients?.length &&
      !expanded &&
      !clients.some((c) => c.performanceEnabled || c.budgetEnabled) ? (
        <section className="mt-5 rounded-2xl border border-dash-border bg-dash-card p-5">
          <h2 className="text-lg font-semibold">
            Load your client accounts to get started
          </h2>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            {clients.filter((c) => c.linked).length} of {clients.length} clients
            have an ad account selected. Choose a client below, select its ad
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
                  className={`rounded-full border px-3 py-2 text-sm ${filter === f.key ? "border-dash-accent bg-dash-accent text-[#102033]" : "border-dash-border text-dash-ink-secondary"}`}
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
        <p role="alert" className="mt-3 text-sm text-amber-400">
          {error}
        </p>
      )}
      {!clients && !error && <p className="mt-5">Loading accounts…</p>}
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
                <a
                  href={`#meta-budget-${c.id}`}
                  className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
                >
                  Budget &amp; pacing ↓
                </a>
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
            {c.performance?.checkedAt && (
              <p className="mt-3 text-xs text-dash-ink-secondary">
                {c.performanceFresh ? "Last refreshed" : "Saved snapshot"}:{" "}
                {date(c.performance.checkedAt, c)}
              </p>
            )}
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
                            // Reload only after the complete operation: the intermediate comparison
                            // save invalidates the snapshot and must not unmount campaign selections.
                            for (const payload of [
                              body,
                              ...(c.performanceEnabled
                                ? [{ action: "check" }]
                                : []),
                            ]) {
                              const response = await fetch(
                                `/api/clients/${encodeURIComponent(c.id)}/performance-monitor`,
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify(payload),
                                },
                              );
                              const result = await response.json();
                              if (!response.ok || result.snapshot?.error)
                                throw Error(
                                  result.error ??
                                    result.snapshot?.error ??
                                    "Performance could not load.",
                                );
                            }
                            await loadMetaBudget(cache.owner, c.id).catch(
                              () => {},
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
