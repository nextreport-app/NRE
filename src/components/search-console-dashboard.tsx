"use client";
import { dashboardReportHref } from "@/lib/performance-reports/model";
import { PerformanceUpdateControl } from "./performance-update-control";
import { readPerformancePeriod } from "@/lib/performance-navigation";
import type { PerformancePeriod } from "@/lib/performance-navigation";
import {
  loadPerformanceRange,
  performanceRangeReady,
  PERFORMANCE_DATA_EVENT,
} from "@/lib/performance-jobs";
import { usePerformanceCache } from "./performance-cache-provider";
import { useEffectEvent } from "react";
import {
  usePerformancePeriodContext,
  publishPerformancePeriod,
} from "@/hooks/use-performance-navigation";
import { MetricComparisonBars } from "./metric-comparison-bars";
import { DashboardMetricHeading } from "./dashboard-metric-heading";
import { PerformanceEmptyState } from "./performance-empty-state";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CountryLabel,
  DeviceLabel,
  ComparisonPeriod,
} from "./performance-presentation";
import { SearchConsoleTrend } from "./search-console-trend";
import { searchClickShare } from "@/lib/search-console/presentation";
import { searchConsoleSiteLabel } from "@/lib/search-console/site-label";
import {
  performancePortfolioCard,
  performancePortfolioAction,
} from "./performance-portfolio-styles";
import { PerformanceBackLink } from "./performance-back-link";
import { PerformancePageHeader } from "./performance-page-header";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
import {
  GSC_LABELS,
  formatGscMetric,
  gscPeriods,
  type GscSnapshot,
  type GscMetric,
} from "@/lib/search-console/model";
interface Client {
  id: string;
  name: string;
  siteUrl: string | null;
  connected: boolean;
}
interface View {
  clients: Client[];
  selectedClientId: string | null;
  minDate: string;
  maxDate: string;
  snapshots: Array<{
    days: number;
    rangeKey?: string;
    data: GscSnapshot | null;
    error: string | null;
    fresh: boolean;
    refreshing: boolean;
  }>;
}
const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-dash-border px-4 py-2 text-sm font-medium hover:border-dash-accent focus-visible:outline-2 focus-visible:outline-dash-accent disabled:opacity-50";
const metrics: GscMetric[] = ["clicks", "impressions", "ctr", "position"];
export function GscMetricChange({
  metric,
  current,
  previous,
}: {
  metric: GscMetric;
  current: number | null;
  previous: number | null;
}) {
  if (current === null || previous === null)
    return (
      <span className="text-xs text-dash-ink-secondary">
        No comparable data
      </span>
    );
  const delta = current - previous,
    rate = metric === "ctr";
  const text =
    delta === 0
      ? "No change"
      : metric === "position"
        ? `${delta > 0 ? "+" : ""}${delta.toFixed(2)} positions`
        : rate
          ? `${delta > 0 ? "+" : ""}${(delta * 100).toFixed(2)} percentage points`
          : previous === 0
            ? "From zero"
            : `${delta > 0 ? "+" : ""}${((delta / previous) * 100).toFixed(1)}%`;
  return (
    <span
      title="Compared with the previous equal-length period. Lower average position is better."
      className={`inline-flex rounded-full border border-current px-2 py-1 text-xs font-semibold ${delta === 0 ? "text-dash-ink-secondary" : (metric === "position" ? delta < 0 : delta > 0) ? "text-emerald-400" : "text-red-400"}`}
    >
      {delta !== 0 && <span aria-hidden="true">{delta > 0 ? "↑ " : "↓ "}</span>}
      {text}
    </span>
  );
}
export function SearchConsoleTable({
  title,
  description,
  rows,
  kind,
  totalClicks,
}: {
  title: string;
  description: string;
  rows: GscSnapshot["queries"];
  kind: "query" | "page" | "country" | "device";
  totalClicks: number;
}) {
  return (
    <section className="mt-5 min-w-0 rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-dash-ink-secondary">{description}</p>
      {(kind === "query" || kind === "page") && rows.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-3 text-xs">
          <span className="rounded-lg border border-dash-border bg-dash-bg px-3 py-2">
            <strong>{rows.length}</strong>{" "}
            {kind === "query" ? "queries" : "pages"} shown
          </span>
          <span className="rounded-lg border border-dash-border bg-dash-bg px-3 py-2">
            <strong>
              {formatGscMetric(
                "clicks",
                rows.reduce((sum, row) => sum + row.clicks, 0),
              )}
            </strong>{" "}
            clicks in listed rows
          </span>
          <span className="rounded-lg border border-dash-border bg-dash-bg px-3 py-2">
            <strong>
              {formatGscMetric(
                "impressions",
                rows.reduce((sum, row) => sum + row.impressions, 0),
              )}
            </strong>{" "}
            impressions in listed rows
          </span>
        </div>
      )}
      {!rows.length ? (
        <p className="mt-4 text-sm text-dash-ink-secondary">
          No rows reported for these dates.
        </p>
      ) : (
        <div className="mt-4 hidden max-h-[480px] max-w-full overflow-auto sm:block">
          <table
            className="w-full text-left text-sm"
            style={{
              minWidth: kind === "country" || kind === "device" ? 440 : 680,
            }}
          >
            <thead className="sticky top-0 bg-dash-card">
              <tr>
                {[
                  kind === "query"
                    ? "Search query"
                    : kind === "page"
                      ? "Page"
                      : kind === "country"
                        ? "Country"
                        : "Device",
                  "Clicks",
                  "Impressions",
                  "CTR",
                  "Avg. position",
                  ...(kind === "query" || kind === "page"
                    ? ["Share of site clicks"]
                    : []),
                ].map((label) => (
                  <th
                    key={label}
                    className="whitespace-nowrap pb-3 pr-4 text-xs text-dash-ink-secondary"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name} className="border-t border-dash-border">
                  <th
                    scope="row"
                    className={`max-w-md py-3 pr-4 font-medium ${kind === "page" ? "break-all" : "break-words"}`}
                  >
                    {kind === "country" ? (
                      <CountryLabel country={row.name} />
                    ) : kind === "device" ? (
                      <DeviceLabel device={row.name} />
                    ) : (
                      row.name
                    )}
                  </th>
                  {metrics.map((key) => (
                    <td key={key} className="whitespace-nowrap py-3 pr-4">
                      {formatGscMetric(key, row[key])}
                    </td>
                  ))}
                  {(kind === "query" || kind === "page") && (
                    <td className="whitespace-nowrap py-3 pr-4">
                      {searchClickShare(row.clicks, totalClicks)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && (
        <div className="mt-3 max-h-[480px] space-y-2 overflow-y-auto sm:hidden">
          {rows.map((row) => (
            <article
              key={row.name}
              className="rounded-xl border border-dash-border bg-dash-bg p-3"
            >
              <h3
                className={`text-sm font-semibold ${kind === "page" ? "break-all" : "break-words"}`}
              >
                {kind === "country" ? (
                  <CountryLabel country={row.name} />
                ) : kind === "device" ? (
                  <DeviceLabel device={row.name} />
                ) : (
                  row.name
                )}
              </h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                {metrics.map((key) => (
                  <div key={key} className="min-w-0">
                    <dt className="text-xs text-dash-ink-secondary">
                      {GSC_LABELS[key]}
                    </dt>
                    <dd className="mt-0.5 break-words text-sm font-semibold tabular-nums">
                      {formatGscMetric(key, row[key])}
                    </dd>
                  </div>
                ))}
              </dl>
              {(kind === "query" || kind === "page") && (
                <p className="mt-2 text-xs text-dash-ink-secondary">
                  {searchClickShare(row.clicks, totalClicks)} of site clicks
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
export function SearchConsoleDashboard({
  initialClientId = "",
}: {
  initialClientId?: string;
}) {
  return (
    <SearchConsoleView
      key={initialClientId || "portfolio"}
      initialClientId={initialClientId}
    />
  );
}
function SearchConsoleView({ initialClientId }: { initialClientId: string }) {
  const cache = usePerformanceCache();
  const [calendarRequest, setCalendarRequest] = useState(0);
  const [applied, setApplied] = useState<PerformancePeriod>({ days: 30 });
  const [storedView, setView] = useState<View | null>(()=>cache.peekRead<View>(`/api/search-console-overview${initialClientId ? `?clientId=${encodeURIComponent(initialClientId)}` : ""}`)??null),
    [days, setDays] = useState<7 | 30 | "custom">(30),
    [search, setSearch] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  usePerformancePeriodContext(
    days === "custom" ? { days: "custom", start, end } : { days },
    (value) => {
      setApplied(value);
      setDays(value.days);
      if (value.days === "custom") {
        setStart(value.start);
        setEnd(value.end);
      }
    },
    { draft: true },
  );
  const view =
    storedView?.selectedClientId === (initialClientId || null)
      ? storedView
      : null;
  const version = useRef(0),
    refreshVersion = useRef(0);
  const invalidate = useCallback(() => {
    version.current++;
    refreshVersion.current++;
  }, []);
  const load = useCallback(
    async (force = false) => {
      const request = ++version.current;
      try {
        const result = await cache.read<View>(
          `/api/search-console-overview${initialClientId ? `?clientId=${encodeURIComponent(initialClientId)}` : ""}`,
          force,
        );
        if (request !== version.current) return null;
        if (
          result.selectedClientId !== (initialClientId || null) ||
          !Array.isArray(result.clients) ||
          !Array.isArray(result.snapshots)
        )
          throw Error(
            "The selected search property changed. Reload and try again.",
          );
        setView(result);
        return result as View;
      } catch (error) {
        if (request === version.current) throw error;
        return null;
      }
    },
    [initialClientId, cache],
  );
  useEffect(() => {
    const refresh = () => {
      void load(true).catch((e) => setError(e.message));
    };
    const timer = window.setTimeout(
      () => void load().catch((e) => setError(e.message)),
      0,
    );
    window.addEventListener("nextreport:connections-changed", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("nextreport:connections-changed", refresh);
      invalidate();
    };
  }, [load, invalidate]);
  const selected = view?.clients.find((c) => c.id === initialClientId),
    entry = view?.snapshots.find((s) =>
      applied.days === "custom"
        ? s.days === 0 &&
          (s.rangeKey ===
            `${applied.days === "custom" ? applied.start : ""}:${applied.days === "custom" ? applied.end : ""}` ||
            (s.data?.currentPeriod.startIso ===
              (applied.days === "custom" ? applied.start : "") &&
              s.data?.currentPeriod.endIso ===
                (applied.days === "custom" ? applied.end : "")))
        : s.days === applied.days,
    ),
    data =
      selected?.connected &&
      selected.siteUrl &&
      entry?.data?.siteUrl === selected.siteUrl &&
      ((applied.days === "custom" &&
        entry.data.rangeKey ===
          `${applied.days === "custom" ? applied.start : ""}:${applied.days === "custom" ? applied.end : ""}`) ||
        (applied.days !== "custom" && entry.data.rangeKey === String(applied.days)))
        ? entry.data
        : undefined;
  useEffect(() => {
    if (!entry?.refreshing || busy) return;
    const timer = window.setTimeout(() => {
      void load(true).catch((e) => setError(e.message));
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [entry?.refreshing, entry, busy, load]);
  async function refresh(
    force = true,
    requested: PerformancePeriod = days === "custom"
      ? { days: "custom", start: start, end: end }
      : { days },
  ) {
    if (!selected || busy) return;
    if(!force&&performanceRangeReady(cache.owner,"search",initialClientId,requested)){setApplied(requested);return;}
    if (requested.days === "custom") {
      try {
        gscPeriods({
          startIso: requested.days === "custom" ? requested.start : "",
          endIso: requested.days === "custom" ? requested.end : "",
        });
      } catch (error) {
        setError(
          error instanceof Error ? error.message : "Choose valid dates.",
        );
        return;
      }
    }
    const sequence = ++refreshVersion.current,
      current = () => sequence === refreshVersion.current;
    publishPerformancePeriod(requested);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await loadPerformanceRange(
        cache.owner,
        "search",
        initialClientId,
        requested,
        force,
      );
      if (!current()) return;
      const updated = await load(force);
      if (!current() || !updated) return;
      setApplied(requested);
      if (
        updated.clients.find((c) => c.id === selected.id)?.siteUrl !==
        selected.siteUrl
      ) {
        setNotice("Site selection changed. Update to load this site.");
        return;
      }
      setNotice("Search data updated.");
    } catch (e) {
      if (current())
        setError(
          e instanceof Error ? e.message : "Search Console could not refresh.",
        );
    } finally {
      if (current()) setBusy(false);
    }
  }
  const failure = error || entry?.error || "";
  const needsSetup =
    /authorization|credentials|permission|Connect Search Console|Choose this client|GSC_HTTP_(401|404)/i.test(
      failure,
    ) ||
    (failure.includes("GSC_HTTP_403") && !failure.includes("disabled"));
  const chooseDays = (value: typeof days) => {
    if (value === "custom" && !start && !end) {
      const range =
        data?.currentPeriod ??
        gscPeriods(days === "custom" ? 30 : days).current;
      setStart(range.startIso);
      setEnd(range.endIso);
    }
    setDays(value);
    if (value === "custom") setCalendarRequest((v) => v + 1);
    setError("");
    setNotice("");
  };
  const autoLoad = useEffectEvent(refresh);
  const initialRange = useRef<PerformancePeriod | null>(
    typeof window !== "undefined"
      ? (readPerformancePeriod(window.location.search) ?? { days: 30 })
      : { days: 30 },
  );
  useEffect(() => {
    const timer = window.setTimeout(
      () => void autoLoad(false, initialRange.current ?? { days: 30 }),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [initialClientId, selected?.siteUrl, selected?.connected]);
  useEffect(() => {
    const update = (event: Event) => {
      if ((event as CustomEvent).detail?.owner === cache.owner)
        void load().catch((e) => setError(e.message));
    };
    window.addEventListener(PERFORMANCE_DATA_EVENT, update);
    return () => window.removeEventListener(PERFORMANCE_DATA_EVENT, update);
  }, [cache, load]);
  const refreshControl =
    selected?.connected && selected.siteUrl ? (
      <PerformanceUpdateControl
        busy={busy || !!entry?.refreshing}
        dirty={
          JSON.stringify(
            days === "custom"
              ? { days: "custom", start: start, end: end }
              : { days },
          ) !== JSON.stringify(applied)
        }
        valid={!!data && !!entry?.fresh && !error && !entry?.error}
        checkedAt={data?.checkedAt}
        onClick={() => void refresh()}
      />
    ) : null;
  return (
    <div className="nre-performance-page nre-search-console mx-auto w-full min-w-0 text-dash-ink">
      {initialClientId && <PerformanceBackLink view="seo" />}
      <PerformancePageHeader view="seo" clientId={initialClientId || undefined} />
      {!view && !error && (
        <p className="mt-5 text-sm">Loading Search Console…</p>
      )}
      {view && !initialClientId && !!view.clients.length && (
        <section aria-label="All Search Console clients" className="mt-5">
          <div className="rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5">
            <h2 className="text-lg font-semibold">
              Across your search properties
            </h2>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              {view.clients.length} clients ·{" "}
              {view.clients.filter((c) => c.siteUrl).length} with a linked
              Search Console site
            </p>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              Choose a client to see how its website appears in Google Search.
            </p>
          </div>
          {view.clients.length > 0 && (
            <input
              aria-label="Find a Search Console client"
              placeholder="Find a client"
              className="mt-5 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-4 text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {view.clients
              .filter((c) =>
                c.name
                  .toLocaleLowerCase()
                  .includes(search.trim().toLocaleLowerCase()),
              )
              .sort(
                (a, b) =>
                  Number(!!b.siteUrl) - Number(!!a.siteUrl) ||
                  a.name.localeCompare(b.name),
              )
              .map((c) => (
                <article
                  key={c.id}
                  className={`${performancePortfolioCard} ${c.connected && c.siteUrl ? "nre-performance-card-ready" : "border-dash-border"}`}
                >
                  <div className="nre-performance-card-header flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words font-semibold">
                      {c.name}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-1 text-xs ${c.connected && c.siteUrl ? "nre-performance-linked-badge" : "border-dash-border text-dash-ink-secondary"}`}
                    >
                      {!c.connected
                        ? "Connect Search Console"
                        : c.siteUrl
                          ? "✓ Site linked"
                          : "Needs setup"}
                    </span>
                  </div>
                  <p className="mt-3 flex-1 break-all text-sm text-dash-ink-secondary">
                    {c.siteUrl
                      ? searchConsoleSiteLabel(c.siteUrl)
                      : "No Search Console site linked yet."}
                  </p>
                  <Link
                    href={
                      c.connected && c.siteUrl
                        ? `/performance/search-console?client=${encodeURIComponent(c.id)}`
                        : `/clients/${c.id}#search-console`
                    }
                    className={`${performancePortfolioAction} ${c.connected && c.siteUrl ? "nre-performance-action-ready" : ""}`}
                  >
                    {!c.connected
                      ? "Connect Search Console →"
                      : c.siteUrl
                        ? "View SEO performance →"
                        : "Choose Search Console site →"}
                  </Link>
                </article>
              ))}
          </div>
          {!view.clients.some((c) =>
            c.name
              .toLocaleLowerCase()
              .includes(search.trim().toLocaleLowerCase()),
          ) && <p className="mt-4 text-sm">No clients match your search.</p>}
        </section>
      )}
      {view && !view.clients.length && (
        <PerformanceEmptyState
          title="See how your website performs in Google Search"
          description="Add a client, then link their Search Console site to track search clicks, visibility and rankings."
          href="/clients/new?task=search-console"
        />
      )}
      {selected && (
        <>
          <section
            aria-label="Search Console controls"
            className="mt-5 rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-dash-ink-secondary">
                  Website / client
                </p>
                <h2 className="nre-performance-account-name mt-1 break-words">
                  {selected.name}
                </h2>
              </div>
              {data && !busy && !entry?.refreshing && !error && !entry?.error &&
                (days === "custom"
                  ? applied.days === "custom" && applied.start === start && applied.end === end
                  : applied.days === days) && (
                  <Link
                    className="nre-report-action-primary nre-dashboard-report-cta w-fit sm:self-end"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={dashboardReportHref(selected.id, "search-console", data)}
                  >
                    Generate Search Report ↗
                  </Link>
                )}
              {selected.connected && selected.siteUrl && (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label="Search Console period"
                  >
                    {([7, 30] as const).map((n) => (
                      <button
                        key={n}
                        disabled={busy}
                        aria-pressed={days === n}
                        className={`nre-search-period ${button} ${days === n ? "bg-blue-600 text-white" : ""}`}
                        onClick={() => chooseDays(n)}
                      >
                        Last {n} days
                      </button>
                    ))}
                    <button
                      disabled={busy}
                      aria-pressed={days === "custom"}
                      className={`nre-search-period ${button} ${days === "custom" ? "bg-blue-600 text-white" : ""}`}
                      onClick={() => chooseDays("custom")}
                    >
                      Custom dates
                    </button>
                  </div>
                  {days !== "custom" && (
                    <div className="mt-3 w-full">{refreshControl}</div>
                  )}
                </div>
              )}
            </div>
            {selected.connected && selected.siteUrl && days === "custom" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <WizardDatePicker
                  openRequest={calendarRequest}
                  label="From"
                  showYear
                  placeholder="Choose start date"
                  value={start}
                  minIso={view?.minDate}
                  maxIso={view?.maxDate}
                  disabled={busy}
                  onChange={(value) => {
                    setStart(value);
                    setError("");
                    setNotice("");
                  }}
                />
                <WizardDatePicker
                  label="To"
                  showYear
                  placeholder="Choose end date"
                  value={end}
                  minIso={start || view?.minDate}
                  maxIso={view?.maxDate}
                  disabled={busy}
                  onChange={(value) => {
                    setEnd(value);
                    setError("");
                    setNotice("");
                  }}
                />
              </div>
            )}
            {days === "custom" && (
              <div className="mt-3">{refreshControl}</div>
            )}
            {selected.connected && selected.siteUrl && (
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-dash-border pt-3 text-xs text-dash-ink-secondary">
                <span className="break-all">
                  {searchConsoleSiteLabel(selected.siteUrl)}
                </span>
                <Link
                  href={`/clients/${selected.id}#search-console`}
                  className="nre-dashboard-connection-link font-medium text-dash-accent hover:underline"
                >
                  Change site
                </Link>
                {data && (
                  <span className="sm:ml-auto">
                    Updated{" "}
                    {new Intl.DateTimeFormat("en-US", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "America/Los_Angeles",
                    }).format(new Date(data.checkedAt))}{" "}
                    PT
                  </span>
                )}
                <p className="w-full leading-5">
                  Reporting cutoff:{" "}
                  {view &&
                    new Date(view.maxDate + "T12:00Z").toLocaleDateString(
                      "en-US",
                      { dateStyle: "medium", timeZone: "UTC" },
                    )}
                  . Pacific time · 3-day reporting lag.
                </p>
              </div>
            )}
          </section>
          {(!selected.connected || !selected.siteUrl) && (
            <section className="mt-5 rounded-xl border border-dash-border bg-dash-card p-5">
              <h2 className="font-semibold">
                {!selected.connected
                  ? "Connect Search Console for this client"
                  : "Choose this client’s Search Console site"}
              </h2>
              <p className="mt-2 text-sm text-dash-ink-secondary">
                Use Connections in Client settings to select the right Google
                login and domain or URL-prefix property.
              </p>
              <Link
                href={`/clients/${selected.id}#search-console`}
                className={`${button} mt-3`}
              >
                Set up Search Console →
              </Link>
            </section>
          )}
        </>
      )}
      {(error || entry?.error) && (
        <section
          role="alert"
          className="mt-4 rounded-xl border border-amber-500/30 bg-dash-card p-4"
        >
          <h2 className="font-semibold">
            {error
              ? "Search Console could not load"
              : "Last Search Console refresh failed"}
          </h2>
          <p className="mt-2 text-sm text-dash-ink-secondary">{failure}</p>
          {!selected && (
            <button
              type="button"
              className={`${button} mt-3`}
              onClick={() => {
                setError("");
                void load().catch((e) => setError(e.message));
              }}
            >
              Retry
            </button>
          )}
          {selected?.siteUrl && (
            <p className="mt-2 text-xs text-dash-ink-secondary">
              Your site selection is saved. A failed refresh does not unlink the
              site.
            </p>
          )}
          {selected && needsSetup && (
            <Link
              href={`/clients/${selected.id}#search-console`}
              className={`${button} mt-3`}
            >
              Review Search Console connection →
            </Link>
          )}
        </section>
      )}
      {selected && notice && (
        <p
          role="status"
          className="mt-3 flex-1 text-sm text-dash-ink-secondary"
        >
          {notice}
        </p>
      )}
      {entry?.refreshing && !busy && (
        <p role="status" className="mt-3 text-sm">
          An update is running. This report will update when it finishes.
        </p>
      )}
      {selected?.connected &&
        selected.siteUrl &&
        !data &&
        !busy &&
        !entry?.refreshing &&
        !error &&
        !entry?.error && (
          <p className="mt-5 text-sm text-dash-ink-secondary">
            No saved report for these dates. Click Update to load the selected
            range.
          </p>
        )}
      {selected && data && (
        <>
          <ComparisonPeriod
            current={data.currentPeriod}
            previous={data.previousPeriod}
            custom={data.rangeKey.includes(":") || !entry?.fresh}
          />
          {!entry?.fresh && !busy && !entry?.refreshing && (
            <p className="mt-2 text-sm text-amber-400">
              Saved data is older or the last refresh failed. Update before
              acting.
            </p>
          )}
          <section
            aria-label="Search Console summary"
            className="mt-5 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4"
          >
            {metrics.map((key) => (
              <article
                key={key}
                className="nre-ga4-metric-card relative rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5"
              >
                <h2>
                  <DashboardMetricHeading
                    metric={`gsc:${key}`}
                    label={GSC_LABELS[key]}
                  />
                </h2>
                <p className="mt-2 break-words text-2xl font-bold tabular-nums sm:text-3xl">
                  {formatGscMetric(key, data.current[key])}
                </p>
                {!entry?.fresh && !busy && !entry?.refreshing && (
                  <p className="mt-1 text-xs text-dash-ink-secondary">
                    Previous: {formatGscMetric(key, data.previous[key])}
                  </p>
                )}
                <MetricComparisonBars
                  current={data.current[key]}
                  previous={data.previous[key]}
                  currentLabel={formatGscMetric(key, data.current[key])}
                  previousLabel={formatGscMetric(key, data.previous[key])}
                  comparable={!!entry?.fresh}
                />
                <div className="mt-3">
                  {entry?.fresh ? (
                    <GscMetricChange
                      metric={key}
                      current={data.current[key]}
                      previous={data.previous[key]}
                    />
                  ) : (
                    <span className="text-xs text-dash-ink-secondary">
                      Update for a current comparison
                    </span>
                  )}
                </div>
              </article>
            ))}
          </section>
          {data.empty && (
            <section className="mt-5 rounded-xl border border-dash-border bg-dash-card p-5">
              <h2 className="font-semibold">
                No Google Search impressions reported for these dates
              </h2>
              <p className="mt-2 text-sm text-dash-ink-secondary">
                The request succeeded and your site remains linked. Try another
                date range; a new or low-traffic site may not have search data
                yet.
              </p>
              <button
                className={`${button} mt-3`}
                onClick={() => chooseDays("custom")}
              >
                Choose custom dates
              </button>
            </section>
          )}

          <SearchConsoleTrend
            key={`${data.rangeKey}:${data.checkedAt}`}
            data={data}
          />
          <p className="mt-4 text-xs leading-relaxed text-dash-ink-secondary">
            Search Console clicks are not GA4 sessions.
          </p>
          <SearchConsoleTable
            totalClicks={data.current.clicks}
            title="Top 20 search queries"
            description="Search terms returned by Google, ranked by clicks. Anonymized queries are omitted by Google."
            rows={data.queries}
            kind="query"
          />
          <SearchConsoleTable
            totalClicks={data.current.clicks}
            title="Top 20 pages in search"
            description="Your search landing pages, ranked by Google Search clicks."
            rows={data.pages}
            kind="page"
          />
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <SearchConsoleTable
              totalClicks={data.current.clicks}
              title="Top 10 countries"
              description="Countries ranked by Google Search clicks."
              rows={data.countries}
              kind="country"
            />
            <SearchConsoleTable
              totalClicks={data.current.clicks}
              title="Devices"
              description="Search clicks and visibility across device types."
              rows={data.devices}
              kind="device"
            />
          </div>
          <a
            href={`https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(data.siteUrl)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`${button} mt-5`}
          >
            Open this site in Search Console ↗
          </a>
        </>
      )}
    </div>
  );
}
