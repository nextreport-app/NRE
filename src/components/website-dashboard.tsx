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

import { isWebsiteRangeFailure } from "@/lib/website-dashboard/refresh-messages";
import {
  performancePortfolioCard,
  performancePortfolioAction,
} from "./performance-portfolio-styles";
import {
  ComparisonPeriod,
  BreakdownTotals,
  CountryLabel,
  DeviceLabel,
  ExternalDashboardLink,
  sumReported,
} from "./performance-presentation";
import { PerformanceBackLink } from "./performance-back-link";
import { PerformancePageHeader } from "./performance-page-header";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
import { reportCalendarYesterday } from "@/lib/nre/report-period-selection";
import { WebsiteMetricChange } from "./website-metric-change";
import {
  WebsiteDetailTable,
  formatWebsiteMetric,
} from "./website-detail-table";
import {
  customWebsiteRangeSchema,
  customWebsitePeriods,
} from "@/lib/website-dashboard/range";
import { WebsiteChannelComparison } from "./website-changes";
import { WebsiteSessionsTrend } from "./website-sessions-trend";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type WebsiteSnapshot,
  type WebsiteMetric,
  websitePeriods,
} from "@/lib/website-dashboard/model";
const deviceColumns: Array<[WebsiteMetric, string]> = [
  ["sessions", "Sessions"],
  ["activeUsers", "Active users"],
  ["totalUsers", "Users"],
  ["newUsers", "New users"],
  ["screenPageViews", "Page views"],
  ["engagedSessions", "Engaged sessions"],
  ["engagementRate", "Engagement rate"],
  ["bounceRate", "Bounce rate"],
  ["eventCount", "Event count"],
  ["keyEvents", "Key events"],
  ["sessionKeyEventRate", "Key event rate"],
  ["averageSessionDuration", "Avg. session"],
];
interface Client {
  connected?: boolean;
  id: string;
  name: string;
  propertyId: string | null;
  propertyName: string | null;
}
interface View {
  clients: Client[];
  selectedClientId: string | null;
  connected: boolean;
  connectedEmail: string | null;
  snapshots: Array<{
    days: 0 | 7 | 30;
    rangeStart?: string | null;
    rangeEnd?: string | null;
    data: WebsiteSnapshot | null;
    error: string | null;
    fresh: boolean;
    refreshing: boolean;
  }>;
}
const periodButton =
  "min-h-11 cursor-pointer whitespace-nowrap rounded-lg border border-dash-border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-dash-accent disabled:opacity-50";
const labels: Record<WebsiteMetric, string> = {
  activeUsers: "Active users",
  eventCount: "Event count",
  sessions: "Sessions",
  totalUsers: "Total users",
  newUsers: "New users",
  engagedSessions: "Engaged sessions",
  engagementRate: "Engagement rate",
  bounceRate: "Bounce rate",
  screenPageViews: "Page views",
  keyEvents: "Key events",
  sessionKeyEventRate: "Key event rate",
  averageSessionDuration: "Avg. session duration",
};
const primaryMetrics: WebsiteMetric[] = [
  "sessions",
  "totalUsers",
  "activeUsers",
  "newUsers",
  "screenPageViews",
  "engagementRate",
  "bounceRate",
  "eventCount",
  "keyEvents",
  "averageSessionDuration",
];
const rates = new Set(["engagementRate", "bounceRate", "sessionKeyEventRate"]);
export function WebsiteDashboard({
  initialClientId = "",
}: {
  initialClientId?: string;
}) {
  return (
    <WebsiteDashboardView
      key={initialClientId || "portfolio"}
      initialClientId={initialClientId}
    />
  );
}
function WebsiteDashboardView({
  initialClientId,
}: {
  initialClientId: string;
}) {
  const clientId = initialClientId;
  const cache = usePerformanceCache();
  const [calendarRequest, setCalendarRequest] = useState(0);
  const [applied, setApplied] = useState<PerformancePeriod>({ days: 30 });
  const [storedView, setView] = useState<View | null>(()=>cache.peekRead<View>(`/api/website-overview${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ""}`)??null),
    [search, setSearch] = useState(""),
    [days, setDays] = useState<7 | 30 | "custom">(30),
    [customStart, setCustomStart] = useState(""),
    [customEnd, setCustomEnd] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  usePerformancePeriodContext(
    days === "custom"
      ? { days: "custom", start: customStart, end: customEnd }
      : { days },
    (value) => {
      setApplied(value);
      setDays(value.days);
      if (value.days === "custom") {
        setCustomStart(value.start);
        setCustomEnd(value.end);
      }
    },
    { draft: true },
  );
  const view =
    storedView?.selectedClientId === (clientId || null) ? storedView : null;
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
          `/api/website-overview${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ""}`,
          force,
        );
        const data = result;
        if (request !== version.current) return null;
        if (
          data.selectedClientId !== (clientId || null) ||
          !Array.isArray(data.clients) ||
          !Array.isArray(data.snapshots)
        )
          throw Error("The selected website changed. Reload and try again.");
        setView(data);
        return data as View;
      } catch (error) {
        if (request === version.current) throw error;
        return null;
      }
    },
    [clientId, cache],
  );
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void load(true).catch((e) => {
        if (active) setError(e.message);
      });
    const timer = window.setTimeout(
      () => void load().catch((e) => setError(e.message)),
      0,
    );
    window.addEventListener("nextreport:connections-changed", refresh);
    return () => {
      active = false;
      window.clearTimeout(timer);
      invalidate();
      window.removeEventListener("nextreport:connections-changed", refresh);
    };
  }, [load, invalidate]);
  const selected = view?.clients.find((c) => !!clientId && c.id === clientId),
    connected = selected?.connected ?? view?.connected ?? false,
    entry =
      view?.selectedClientId === (clientId || view?.selectedClientId)
        ? view?.snapshots.find((s) =>
            applied.days !== "custom"
              ? s.days === applied.days
              : s.days === 0 &&
                ((s.rangeStart ===
                  (applied.days === "custom" ? applied.start : "") &&
                  s.rangeEnd ===
                    (applied.days === "custom" ? applied.end : "")) ||
                  (s.data?.currentPeriod.startIso ===
                    (applied.days === "custom" ? applied.start : "") &&
                    s.data?.currentPeriod.endIso ===
                      (applied.days === "custom" ? applied.end : ""))),
          )
        : undefined,
    data =
      connected &&
      selected?.propertyId &&
      entry?.data?.property.propertyId === selected.propertyId &&
      (applied.days === "custom"
        ? entry.data.rangeMode === "custom" &&
          entry.data.currentPeriod.startIso ===
            (applied.days === "custom" ? applied.start : "") &&
          entry.data.currentPeriod.endIso ===
            (applied.days === "custom" ? applied.end : "")
        : entry.data.days === applied.days && !entry.data.rangeMode)
        ? entry.data
        : undefined;
  useEffect(() => {
    if (!entry?.refreshing || busy) return;
    const timer = window.setTimeout(() => {
      void load(true).catch((e) => setError(e.message));
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [entry, entry?.refreshing, busy, load]);
  const timeframeLabel = data
    ? `${data.rangeMode === "custom" ? "Custom period · " : "Last "}${data.days} ${data.days === 1 ? "day" : "days"}`
    : "";
  const rangeFailure = isWebsiteRangeFailure(error || entry?.error);
  const connectionFailure =
    /connect|authorization|credentials|permission|viewer|access denied|link a GA4|PROPERTY_UNAVAILABLE|ACCESS_DENIED|RECONNECT|OAUTH_/i.test(
      error || entry?.error || "",
    );
  const propertyTimezone = view?.snapshots.find(
    (s) => s.data?.property.propertyId === selected?.propertyId,
  )?.data?.property.timezone;
  const latestCompletedDate = propertyTimezone
    ? reportCalendarYesterday(new Date(), propertyTimezone)
    : undefined;
  async function refresh(
    force = true,
    requested: PerformancePeriod = days === "custom"
      ? { days: "custom", start: customStart, end: customEnd }
      : { days },
  ) {
    if (!selected || busy) return;
    if(!force&&performanceRangeReady(cache.owner,"website",clientId,requested)){setApplied(requested);return;}
    if (
      requested.days === "custom" &&
      !customWebsiteRangeSchema.safeParse({
        startIso: requested.days === "custom" ? requested.start : "",
        endIso: requested.days === "custom" ? requested.end : "",
      }).success
    ) {
      setError("Choose a valid custom range of 1–90 completed days.");
      return;
    }
    if (requested.days === "custom" && propertyTimezone) {
      try {
        customWebsitePeriods(
          {
            startIso: requested.days === "custom" ? requested.start : "",
            endIso: requested.days === "custom" ? requested.end : "",
          },
          propertyTimezone,
        );
      } catch {
        setError(
          "Choose 1–90 completed days before today in the property timezone.",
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
        "website",
        clientId,
        requested,
        force,
      );
      if (!current()) return;
      const updated = await load(force);
      if (!current() || !updated) return;
      setApplied(requested);
      if (
        updated.clients.find((c) => c.id === selected.id)?.propertyId !==
        selected.propertyId
      ) {
        setNotice("Property selection changed. Update to load this property.");
        return;
      }
      setNotice("Website data updated.");
    } catch (e) {
      if (current())
        setError(e instanceof Error ? e.message : "GA4 refresh failed.");
    } finally {
      if (current()) setBusy(false);
    }
  }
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
  }, [clientId, selected?.propertyId, connected]);
  useEffect(() => {
    const update = (event: Event) => {
      if ((event as CustomEvent).detail?.owner === cache.owner)
        void load().catch((e) => setError(e.message));
    };
    window.addEventListener(PERFORMANCE_DATA_EVENT, update);
    return () => window.removeEventListener(PERFORMANCE_DATA_EVENT, update);
  }, [cache, load]);
  const refreshControl =
    connected && selected?.propertyId ? (
      <PerformanceUpdateControl
        busy={busy || !!entry?.refreshing}
        dirty={
          JSON.stringify(
            days === "custom"
              ? { days: "custom", start: customStart, end: customEnd }
              : { days },
          ) !== JSON.stringify(applied)
        }
        valid={!!data && !!entry?.fresh && !error && !entry?.error}
        checkedAt={data?.checkedAt}
        onClick={() => void refresh()}
      />
    ) : null;
  const num = (n: number | null | undefined) =>
    n === null || n === undefined
      ? "—"
      : new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(n);
  const metric = (key: WebsiteMetric, value: number | null | undefined) =>
    value == null
      ? "—"
      : rates.has(key)
        ? `${num(value * 100)}%`
        : key === "averageSessionDuration"
          ? formatWebsiteMetric(key, value)
          : num(value);
  return (
    <div className="nre-performance-page nre-website-performance mx-auto w-full min-w-0 text-dash-ink">
      {clientId && <PerformanceBackLink view="website" />}
      <PerformancePageHeader view="website" clientId={clientId || undefined} badge={<span className="rounded-full border border-dash-border px-2 py-0.5 text-xs font-medium text-dash-ink-secondary">Beta</span>} />
      {view && !clientId && !!view.clients.length && (
        <section aria-label="All website clients" className="mt-5">
          <div className="rounded-2xl border border-dash-border bg-dash-card p-5">
            <h2 className="text-lg font-semibold">Across your websites</h2>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              {view.clients.length} clients ·{" "}
              {view.clients.filter((c) => c.propertyId).length} with a linked
              GA4 property
            </p>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              Choose a client to compare website traffic and engagement.
            </p>
          </div>
          {!!view.clients.length && (
            <label className="mt-5 block">
              <span className="sr-only">Find a website client</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find a client"
                className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-4 py-3 text-sm"
              />
            </label>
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
                  Number(!!b.propertyId) - Number(!!a.propertyId) ||
                  a.name.localeCompare(b.name),
              )
              .map((c) => {
                const connected = c.connected ?? view.connected;
                const linked = connected && !!c.propertyId;
                return (
                  <article
                    key={c.id}
                    className={`${performancePortfolioCard} ${linked ? "nre-performance-card-ready" : "border-dash-border"}`}
                  >
                    <div className="nre-performance-card-header flex flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 break-words font-semibold">
                        {c.name}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${linked ? "nre-performance-linked-badge" : "border-dash-border text-dash-ink-secondary"}`}
                      >
                        {linked && (
                          <svg
                            aria-hidden="true"
                            width="12"
                            height="12"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="m3 8 3 3 7-7" />
                          </svg>
                        )}
                        {!connected
                          ? "Connect GA4"
                          : linked
                            ? "Property linked"
                            : "Needs setup"}
                      </span>
                    </div>
                    <p className="mt-3 flex-1 text-sm text-dash-ink-secondary">
                      {c.propertyId
                        ? c.propertyName || `GA4 property ${c.propertyId}`
                        : "No GA4 property linked yet."}
                    </p>
                    <Link
                      href={
                        linked
                          ? `/performance/google-analytics?client=${encodeURIComponent(c.id)}`
                          : `/clients/${c.id}#website-analytics`
                      }
                      className={`${performancePortfolioAction} ${linked ? "nre-performance-action-ready" : ""}`}
                    >
                      {!connected
                        ? "Connect GA4 →"
                        : linked
                          ? "View website performance →"
                          : "Choose GA4 property →"}
                    </Link>
                  </article>
                );
              })}
          </div>
          {!!view.clients.length &&
            !view.clients.some((c) =>
              c.name
                .toLocaleLowerCase()
                .includes(search.trim().toLocaleLowerCase()),
            ) && (
              <p className="mt-4 text-sm text-dash-ink-secondary">
                No clients match your search.
              </p>
            )}
        </section>
      )}
      {view && clientId && (
        <section
          aria-label="Website filters"
          className="mt-5 rounded-2xl border border-dash-border bg-dash-card p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="w-full min-w-0 lg:w-auto lg:flex-1">
              <p className="text-xs font-medium text-dash-ink-secondary">
                Website / client
              </p>
              <h2 className="nre-performance-account-name mt-2 break-words">
                {selected?.name ?? "Loading client…"}
              </h2>
            </div>
            {selected && data && !busy && !entry?.refreshing && !error && !entry?.error &&
              (days === "custom"
                ? applied.days === "custom" && applied.start === customStart && applied.end === customEnd
                : applied.days === days) && (
                <Link
                  className="nre-report-action-primary nre-dashboard-report-cta w-fit sm:self-end"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={dashboardReportHref(selected.id, "ga4", data)}
                >
                  Generate Analytics Report ↗
                </Link>
              )}
            <div className="flex w-full flex-wrap items-center gap-2">
              <div
                className="flex max-w-full flex-wrap gap-2"
                role="group"
                aria-label="Website period"
              >
                {([7, 30] as const).map((n) => (
                  <button
                    key={n}
                    className={`nre-website-period ${periodButton} ${days === n ? "bg-blue-600 text-white" : "text-dash-ink-secondary hover:text-dash-ink"}`}
                    aria-pressed={days === n}
                    disabled={busy}
                    onClick={() => {
                      setNotice("");
                      setError("");
                      setDays(n);
                    }}
                  >
                    Last {n} days
                  </button>
                ))}
                <button
                  className={`nre-website-period ${periodButton} ${days === "custom" ? "bg-blue-600 text-white" : "text-dash-ink-secondary hover:text-dash-ink"}`}
                  aria-pressed={days === "custom"}
                  disabled={busy}
                  onClick={() => {
                    setDays("custom");
                    setCalendarRequest((v) => v + 1);
                    setError("");
                    setNotice("");
                    if (!customStart) {
                      const range =
                        data?.currentPeriod ??
                        (propertyTimezone
                          ? websitePeriods(
                              days === "custom" ? 30 : days,
                              propertyTimezone,
                            ).currentPeriod
                          : null);
                      setCustomStart(range?.startIso ?? "");
                      setCustomEnd(range?.endIso ?? "");
                    }
                  }}
                >
                  Custom dates
                </button>
              </div>
              {days !== "custom" && <div className="mt-3 w-full">{refreshControl}</div>}
            </div>
          </div>
          {days === "custom" && (
            <div
              role="group"
              aria-label="Custom website dates"
              className="mt-4 border-t border-dash-border pt-4"
            >
              <div className="grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
                <WizardDatePicker
                  showYear
                  openRequest={calendarRequest}
                  label="From"
                  placeholder="Select start date"
                  disabled={busy}
                  value={customStart}
                  maxIso={latestCompletedDate}
                  onChange={(value) => {
                    setCustomStart(value);
                    setError("");
                    setNotice("");
                  }}
                />
                <WizardDatePicker
                  showYear
                  label="To"
                  placeholder="Select end date"
                  disabled={busy}
                  value={customEnd}
                  minIso={customStart || undefined}
                  maxIso={latestCompletedDate}
                  onChange={(value) => {
                    setCustomEnd(value);
                    setError("");
                    setNotice("");
                  }}
                />
              </div>
              <p className="mt-3 text-xs text-dash-ink-secondary">
                Up to 90 completed days · compared with the preceding
                equal-length period.
              </p>
            </div>
          )}
          {days === "custom" && (
            <div className="mt-3">{refreshControl}</div>
          )}
          {selected?.propertyId && connected && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-dash-border pt-3 text-xs text-dash-ink-secondary">
              <span>
                {data?.property.displayName ??
                  selected.propertyName ??
                  "GA4 property"}{" "}
                · {selected.propertyId}
              </span>
              <Link
                className="nre-dashboard-connection-link font-medium text-dash-accent hover:underline"
                href={`/clients/${selected.id}#website-analytics`}
              >
                Change property
              </Link>
              {data && (
                <span className="sm:ml-auto">
                  Updated{" "}
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: data.property.timezone,
                  }).format(new Date(data.checkedAt))}{" "}
                  · {data.property.timezone}
                </span>
              )}
            </div>
          )}
        </section>
      )}
      {!view && !error && (
        <p className="mt-5 text-sm">Loading website dashboard…</p>
      )}
      {selected && notice && (
        <p role="status" className="mt-3 text-sm text-dash-ink-secondary">
          {notice}
        </p>
      )}
      {(error || entry?.error) && (
        <section
          role="alert"
          className="mt-4 rounded-xl border border-amber-500/30 bg-dash-card p-4 text-sm"
        >
          <p className="font-semibold text-dash-ink">
            {rangeFailure
              ? "Couldn’t load website data for these dates"
              : error
                ? "Website data could not be refreshed"
                : "Last GA4 refresh failed"}
          </p>
          {!selected && (
            <button
              type="button"
              className="mt-3 min-h-11 rounded-lg border border-dash-border px-3"
              onClick={() => {
                setError("");
                void load().catch((e) => setError(e.message));
              }}
            >
              Retry
            </button>
          )}
          {rangeFailure ? (
            <>
              <p className="mt-2 text-dash-ink-secondary">
                Try{" "}
                {days === 30 ? "Custom dates" : "Last 30 days or Custom dates"}{" "}
                to check a different period, then click Update. Your property
                link is saved.
              </p>
              {data && (
                <p className="mt-2 text-dash-ink-secondary">
                  Prior figures are not a fresh check.
                </p>
              )}
            </>
          ) : (
            <>
              {selected?.propertyId && (
                <p className="mt-2 text-dash-ink-secondary">
                  Your property link is saved. You do not need to save the
                  property again.
                </p>
              )}
              <p className="mt-2 text-dash-ink-secondary">
                {error || entry?.error}
              </p>
              {selected && connectionFailure && (
                <Link
                  href={`/clients/${selected.id}#website-analytics`}
                  className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-dash-border px-3 font-medium hover:border-dash-accent"
                >
                  Review GA4 connection &amp; property →
                </Link>
              )}
            </>
          )}
        </section>
      )}
      {view && clientId && !connected && (
        <section className="mt-5 rounded-xl border border-dash-border bg-dash-card p-5">
          <p className="text-sm">
            Connect Google Analytics, then link the website property to the
            right client.
          </p>
          <Link
            className="mt-3 inline-block text-sm text-dash-accent"
            href={
              selected
                ? `/clients/${selected.id}#website-analytics`
                : "/account#ga4"
            }
          >
            Connect GA4 →
          </Link>
        </section>
      )}
      {view && !view.clients.length && (
        <PerformanceEmptyState
          title="Understand your website visitors"
          description="Add a client, then link their GA4 property to track traffic, engagement and key events."
        />
      )}
      {selected && connected && !selected.propertyId && (
        <section className="mt-5 rounded-xl border border-dash-border p-5">
          <p className="text-sm">
            Link the GA4 property that belongs to {selected.name}.
          </p>
          <Link
            href={`/clients/${selected.id}#website-analytics`}
            className="mt-3 inline-block text-sm text-dash-accent"
          >
            Choose website property →
          </Link>
        </section>
      )}
      {selected?.propertyId && connected && (
        <>
          {!data && !busy && !entry?.refreshing && !error && !entry?.error && (
            <p className="mt-5 text-sm">
              Click Update to load{" "}
              {days === "custom"
                ? "your selected dates"
                : `the last ${days} completed days`}{" "}
              and compare with the previous equal-length period.
            </p>
          )}
          {entry?.refreshing && !busy && (
            <p role="status" className="mt-3 text-sm">
              An update is running. This report will update when it finishes.
            </p>
          )}
          {data && (
            <>
              <ComparisonPeriod
                current={data.currentPeriod}
                previous={data.previousPeriod}
                custom={data.rangeMode === "custom" || !entry?.fresh}
              />
              <p className="mt-2 text-xs text-dash-ink-secondary">
                GA4 can take 24–48 hours to settle.
              </p>
              {!entry?.fresh &&
                !busy &&
                !entry?.refreshing &&
                !error &&
                !entry?.error && (
                  <p className="mt-2 text-xs text-amber-400">
                    Saved data is older, use Update before analyzing.
                  </p>
                )}
              {data.warnings.map((w) => (
                <p key={w} className="mt-2 text-sm text-amber-400">
                  {w}
                </p>
              ))}
              {data.empty ? (
                <section className="mt-5 rounded-xl border border-dash-border bg-dash-card p-5">
                  <h2 className="font-semibold">
                    No website data reported for these dates
                  </h2>
                  <p className="mt-2 text-sm text-dash-ink-secondary">
                    Your property is linked, but GA4 reported no website
                    activity for these {data.days} completed days. Try{" "}
                    {days === 30
                      ? "Custom dates"
                      : "Last 30 days or Custom dates"}{" "}
                    to check a different period.
                  </p>
                </section>
              ) : (
                <>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="nre-ga4-eyebrow text-xs font-medium uppercase tracking-wider text-dash-accent">
                        Website overview
                      </p>
                      <h2 className="mt-1 text-xl font-semibold">
                        Audience &amp; engagement
                      </h2>
                    </div>
                  </div>
                  <section
                    aria-label="Website summary"
                    className="nre-ga4-summary mt-5 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5"
                  >
                    {primaryMetrics.map((key) => (
                      <div
                        key={key}
                        className="nre-ga4-summary-card nre-ga4-metric-card relative min-w-0 rounded-2xl border border-dash-border bg-dash-card p-4 shadow-sm"
                      >
                        <DashboardMetricHeading
                          metric={key}
                          label={labels[key]}
                        />
                        <p className="mt-2 break-words text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">
                          {metric(key, data.current[key])}
                        </p>
                        {(!entry?.fresh || !!data.warnings.length) && (
                          <p className="mt-1 text-xs text-dash-ink-secondary">
                            Previous: {metric(key, data.previous[key])}
                          </p>
                        )}
                        <MetricComparisonBars
                          current={data.current[key]}
                          previous={data.previous[key]}
                          currentLabel={metric(key, data.current[key])}
                          previousLabel={metric(key, data.previous[key])}
                          comparable={!!entry?.fresh && !data.warnings.length}
                        />
                        <div className="mt-3">
                          <WebsiteMetricChange
                            metric={key}
                            current={data.current[key]}
                            previous={data.previous[key]}
                            comparable={!!entry?.fresh && !data.warnings.length}
                          />
                        </div>
                      </div>
                    ))}
                  </section>
                  {(data.current.activeUsers === undefined ||
                    data.current.eventCount === undefined) && (
                    <p className="mt-3 text-xs text-dash-ink-secondary">
                      Update to add active users and event count to this saved
                      report.
                    </p>
                  )}
                  <p className="mt-3 text-xs text-dash-ink-secondary">
                    Key events are actions marked as important in GA4. Event
                    count includes all recorded events.
                  </p>
                  <WebsiteSessionsTrend data={data} />
                  <WebsiteChannelComparison
                    key={`${selected.id}:${days}:${data.property.propertyId}`}
                    data={data}
                    fresh={!!entry?.fresh}
                  />

                  <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-2">
                    <section
                      aria-label="Top countries"
                      className="min-w-0 rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5"
                    >
                      <h2 className="text-lg font-semibold">
                        Where your visitors are
                      </h2>
                      <p className="mt-1 text-xs text-dash-ink-secondary">
                        Top 10 countries by active users · {timeframeLabel}
                      </p>
                      {data.countries?.length ? (
                        <>
                          <BreakdownTotals
                            items={[
                              <>
                                <strong>{data.countries.length}</strong>{" "}
                                countries shown
                              </>,
                              <>
                                <strong>{num(data.current.activeUsers)}</strong>{" "}
                                active users across site
                              </>,
                            ]}
                          />
                          <ol className="mt-4 space-y-3">
                            {data.countries.map((row) => (
                              <li key={row.name}>
                                <div className="flex justify-between gap-3 text-sm">
                                  <span className="break-words">
                                    <CountryLabel country={row.name} />
                                  </span>
                                  <strong>{num(row.activeUsers)}</strong>
                                </div>
                                <div className="mt-2 h-1.5 rounded-full bg-dash-bg">
                                  <div
                                    className="h-full rounded-full bg-dash-accent"
                                    style={{
                                      width: `${row.activeUsers == null ? 0 : (row.activeUsers / Math.max(1, ...data.countries!.map((r) => r.activeUsers ?? 0))) * 100}%`,
                                    }}
                                  />
                                </div>
                              </li>
                            ))}
                          </ol>
                        </>
                      ) : (
                        <p className="mt-4 text-sm text-dash-ink-secondary">
                          {data.countries
                            ? "No country rows reported for these dates."
                            : "Update to load countries for this saved report."}
                        </p>
                      )}
                    </section>
                    <section
                      aria-label="Top page titles"
                      className="min-w-0 rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5"
                    >
                      <h2 className="text-lg font-semibold">
                        Most viewed pages
                      </h2>
                      <p className="mt-1 text-xs text-dash-ink-secondary">
                        Top 10 page titles by views · includes repeat views ·{" "}
                        {timeframeLabel}
                      </p>
                      {data.pageTitles?.length ? (
                        <>
                          <BreakdownTotals
                            items={[
                              <>
                                <strong>{data.pageTitles.length}</strong> pages
                                shown
                              </>,
                              <>
                                <strong>
                                  {num(
                                    sumReported(
                                      data.pageTitles.map(
                                        (row) => row.screenPageViews,
                                      ),
                                    ),
                                  )}
                                </strong>{" "}
                                views in listed pages
                              </>,
                            ]}
                          />
                          <ol className="mt-4 divide-y divide-dash-border">
                            {data.pageTitles.map((row) => (
                              <li
                                key={row.name}
                                className="flex items-start justify-between gap-3 py-3 text-sm"
                              >
                                <span className="min-w-0 break-words">
                                  {row.name || "(not set)"}
                                </span>
                                <strong className="shrink-0">
                                  {num(row.screenPageViews)}
                                </strong>
                              </li>
                            ))}
                          </ol>
                        </>
                      ) : (
                        <p className="mt-4 text-sm text-dash-ink-secondary">
                          {data.pageTitles
                            ? "No page views reported for these dates."
                            : "Update to load page titles for this saved report."}
                        </p>
                      )}
                    </section>
                  </div>

                  <section
                    aria-label="Devices"
                    className="mt-5 min-w-0 rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-5"
                  >
                    <h2 className="text-lg font-semibold">Devices</h2>
                    <p className="mt-1 text-xs text-dash-ink-secondary">
                      Website activity by device · {timeframeLabel}
                    </p>
                    {data.devices?.some(
                      (row) => row.eventCount === undefined,
                    ) && (
                      <p className="mt-3 text-xs text-dash-ink-secondary">
                        Update to load the additional device metrics. Missing
                        values appear as —.
                      </p>
                    )}
                    {data.devices?.length ? (
                      <>
                        <BreakdownTotals
                          items={[
                            <>
                              <strong>{data.devices.length}</strong> device
                              types shown
                            </>,
                            <>
                              <strong>
                                {num(
                                  sumReported(
                                    data.devices.map((row) => row.sessions),
                                  ),
                                )}
                              </strong>{" "}
                              sessions in listed devices
                            </>,
                          ]}
                        />
                        <div className="mt-4 hidden max-w-full overflow-x-auto sm:block">
                          <table
                            className="w-full text-left text-sm"
                            style={{ minWidth: 1400 }}
                          >
                            <thead>
                              <tr>
                                {[
                                  "Device",
                                  ...deviceColumns.map(([, label]) => label),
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
                              {data.devices.map((row) => (
                                <tr
                                  key={row.name}
                                  className="border-t border-dash-border"
                                >
                                  <th className="py-3 pr-4 font-normal">
                                    <DeviceLabel device={row.name} />
                                  </th>
                                  {deviceColumns.map(([key]) => (
                                    <td
                                      key={key}
                                      className="whitespace-nowrap py-3 pr-4"
                                    >
                                      {formatWebsiteMetric(key, row[key])}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="mt-3 space-y-2 sm:hidden">
                          {data.devices.map((row) => (
                            <article
                              key={row.name}
                              className="rounded-xl border border-dash-border bg-dash-bg p-3"
                            >
                              <h3 className="font-semibold">
                                <DeviceLabel device={row.name} />
                              </h3>
                              <dl className="mt-3 grid grid-cols-2 gap-3">
                                {deviceColumns
                                  .slice(0, 4)
                                  .map(([key, label]) => (
                                    <div key={key} className="min-w-0">
                                      <dt className="text-xs text-dash-ink-secondary">
                                        {label}
                                      </dt>
                                      <dd className="break-words text-sm font-semibold tabular-nums">
                                        {formatWebsiteMetric(key, row[key])}
                                      </dd>
                                    </div>
                                  ))}
                              </dl>
                              <details className="mt-3 border-t border-dash-border pt-2">
                                <summary className="cursor-pointer text-sm font-medium text-dash-accent">
                                  More metrics
                                </summary>
                                <dl className="mt-3 grid grid-cols-2 gap-3">
                                  {deviceColumns
                                    .slice(4)
                                    .map(([key, label]) => (
                                      <div key={key} className="min-w-0">
                                        <dt className="text-xs text-dash-ink-secondary">
                                          {label}
                                        </dt>
                                        <dd className="break-words text-sm font-semibold tabular-nums">
                                          {formatWebsiteMetric(key, row[key])}
                                        </dd>
                                      </div>
                                    ))}
                                </dl>
                              </details>
                            </article>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="mt-4 text-sm text-dash-ink-secondary">
                        {data.devices
                          ? "No device rows reported for these dates."
                          : "Update to load devices for this saved report."}
                      </p>
                    )}
                  </section>

                  <section className="mt-5 min-w-0 rounded-xl border border-dash-border bg-dash-card p-4">
                    <h2 className="font-semibold">Daily data</h2>
                    <p className="mt-2 text-xs text-dash-ink-secondary">
                      Daily users are unique per day; adding them does not give
                      unique period users.
                    </p>
                    {data.trend.some((row) => row.bounceRate === undefined) && (
                      <p className="mt-2 text-xs text-dash-ink-secondary">
                        Update to load the additional daily metrics.
                      </p>
                    )}
                    <BreakdownTotals
                      items={[
                        <>
                          <strong>{data.trend.length}</strong> daily rows shown
                        </>,
                        <>
                          <strong>
                            {num(
                              sumReported(
                                data.trend.map((row) => row.sessions),
                              ),
                            )}
                          </strong>{" "}
                          sessions in listed days
                        </>,
                        <>
                          <strong>
                            {num(
                              sumReported(
                                data.trend.map((row) => row.keyEvents),
                              ),
                            )}
                          </strong>{" "}
                          key events in listed days
                        </>,
                      ]}
                    />
                    <WebsiteDetailTable rows={data.trend} kind="date" />
                  </section>
                </>
              )}
              <ExternalDashboardLink
                href={`https://analytics.google.com/analytics/web/#/p${data.property.propertyId}/reports/intelligenthome`}
              >
                Open this property in Google Analytics
              </ExternalDashboardLink>
            </>
          )}
        </>
      )}
    </div>
  );
}
