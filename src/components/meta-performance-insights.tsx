"use client";
import { loadMetaAnalysis } from "@/lib/meta-section-preparation";
import { usePerformanceCache } from "./performance-cache-provider";
import { useEffect, useRef, useState } from "react";
import type { MetaAnalysisKind } from "@/lib/meta-api";
import type { AnalysisResponse } from "@/lib/performance-monitor/analysis";
import { searchDateRange } from "@/lib/search-console/presentation";
import { CustomizationIcon } from "./meta-customization-summary";
import { MetaInsightDateRange } from "./meta-insight-date-range";
import {
  insightPreset,
  type InsightDateRange,
} from "@/lib/performance-monitor/insight-periods";
import { MetaDailyExplorer } from "./meta-daily-explorer";
import { MetaPlacementComparison } from "./meta-placement-comparison";
import { MetaInsightStories } from "./meta-insight-stories";
import { trendStory } from "@/lib/performance-monitor/insight-stories";
import { MetaCreativeExplorer } from "./meta-creative-explorer";
import { ComparisonChangedError } from "@/lib/performance-monitor/analysis-response";
const button =
  "nre-meta-insight-action min-h-11 cursor-pointer rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent disabled:cursor-not-allowed disabled:opacity-50";
const names: Record<
  MetaAnalysisKind,
  { title: string; description: string; icon: "metrics" | "adset" | "ad" }
> = {
  trends: {
    title: "Daily performance trends",
    description: "See when performance changed.",
    icon: "metrics",
  },
  placements: {
    title: "Platforms & placements",
    description: "See where your ads delivered results.",
    icon: "adset",
  },
  creatives: {
    title: "Creative explorer",
    description: "Explore ad copy and creative performance.",
    icon: "ad",
  },
};
export function MetaPerformanceInsights({
  clientId,
  currency,
  timezone,
  checkedAt,
  campaignIds,
  metricKeys,
  sourceCurrent,
  campaigns = [],
  period,
  onRefreshComparison,
  kinds = ["trends", "placements", "creatives"],
}: {
  clientId: string;
  currency: string;
  timezone: string;
  checkedAt: string | undefined;
  campaignIds: string[] | null;
  metricKeys: string[] | null;
  sourceCurrent: boolean;
  kinds?: MetaAnalysisKind[];
  campaigns?: { id: string; name: string }[];
  period?: { startIso: string; endIso: string };
  onRefreshComparison?: () => Promise<void>;
}) {
  const scope =
    campaignIds === null
      ? "All campaigns"
      : `${campaignIds.length} selected ${campaignIds.length === 1 ? "campaign" : "campaigns"}`;
  return (
    <div className="space-y-3">
      {kinds.map((kind) => (
        <AnalysisPanel
          key={`${clientId}:${JSON.stringify(campaignIds)}:${kind}`}
          kind={kind}
          onRefreshComparison={onRefreshComparison}
          clientId={clientId}
          checkedAt={checkedAt}
          campaignIds={campaignIds}
          currency={currency}
          timezone={timezone}
          metricKeys={metricKeys}
          scope={scope}
          defaultPeriod={period}
          campaigns={campaigns}
          enabled={sourceCurrent && !!checkedAt}
        />
      ))}
    </div>
  );
}
function AnalysisPanel({
  kind,
  clientId,
  checkedAt,
  campaignIds,
  currency,
  timezone,
  metricKeys,
  scope,
  campaigns,
  defaultPeriod,
  enabled,
  onRefreshComparison,
}: {
  kind: MetaAnalysisKind;
  clientId: string;
  checkedAt: string | undefined;
  campaignIds: string[] | null;
  currency: string;
  timezone: string;
  metricKeys: string[] | null;
  scope: string;
  defaultPeriod?: { startIso: string; endIso: string };
  campaigns: { id: string; name: string }[];
  enabled: boolean;
  onRefreshComparison?: () => Promise<void>;
}) {
  const [open, setOpen] = useState(kind === "trends"),
    [page, setPage] = useState(0),
    [metricKey, setMetricKey] = useState(""),
    [attempt, setAttempt] = useState(0),
    [trendCampaignId, setTrendCampaignId] = useState(""),
    [draftTrendCampaignId, setDraftTrendCampaignId] = useState(""),
    [dateRange, setDateRange] = useState<InsightDateRange | null>(() =>
      insightPreset(timezone, 7),
    );
  const [refreshing, setRefreshing] = useState(false);
  const cache = useRef(new Map<string, AnalysisResponse>());
  const forceRequest = useRef(false);
  const sessionCache = usePerformanceCache();
  const trendCampaign =
    kind === "trends"
      ? campaigns.find((campaign) => campaign.id === trendCampaignId)
      : undefined;
  const body = JSON.stringify({
    kind,
    campaignIds: trendCampaign ? [trendCampaign.id] : campaignIds,
    checkedAt,
    selectedPeriodOnly: true,
    ...(dateRange ? { dateRange } : {}),
    ...(kind === "creatives" ? { page } : {}),
  });
  const [state, setState] = useState<{
    key: string;
    data: AnalysisResponse | null;
    busy: boolean;
    error: string;
    requiresRefresh: boolean;
  }>(() => {
    const cached = sessionCache.peek<AnalysisResponse>(
      `insights:${clientId}:${body}`,
    );
    return {
      key: body,
      data: cached ?? null,
      busy: !cached,
      error: "",
      requiresRefresh: false,
    };
  });
  const data = state.key === body ? state.data : null,
    busy = enabled && (state.key !== body || state.busy),
    error = state.key === body ? state.error : "";
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    async function load() {
      const ready =
        !forceRequest.current &&
        (cache.current.get(body) ??
          sessionCache.peek<AnalysisResponse>(`insights:${clientId}:${body}`));
      if (ready) {
        setState({
          key: body,
          data: ready,
          busy: false,
          error: "",
          requiresRefresh: false,
        });
        return;
      }

      setState({
        key: body,
        data: null,
        busy: true,
        error: "",
        requiresRefresh: false,
      });
      try {
        const force = forceRequest.current;
        let result = force
          ? undefined
          : (cache.current.get(body) ??
            sessionCache.peek<AnalysisResponse>(
              `insights:${clientId}:${body}`,
            ));
        forceRequest.current = false;
        if (!result) {
          result = await loadMetaAnalysis(
            sessionCache.owner,
            clientId,
            body,
            force,
          );
          cache.current.set(body, result);
          if (active)
            sessionCache.store(`insights:${clientId}:${body}`, result);
        }
        if (active)
          setState({
            key: body,
            data: result,
            busy: false,
            error: "",
            requiresRefresh: false,
          });
      } catch (e) {
        if (active)
          setState({
            key: body,
            data: null,
            busy: false,
            error:
              e instanceof Error ? e.message : "This analysis could not load.",
            requiresRefresh: e instanceof ComparisonChangedError,
          });
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [enabled, body, clientId, kind, checkedAt, attempt, sessionCache]);
  const catalog = (data?.metrics ?? []).filter(
      (metric) => metricKeys === null || metricKeys.includes(metric.family),
    ),
    metric =
      catalog.find((metric) => metric.key === metricKey) ??
      catalog.find(
        (metric) =>
          metric.family === "results" &&
          (kind !== "placements" ||
            data?.platforms?.some((row) => row.current[metric.key] != null)),
      ) ??
      catalog[0],
    copy = names[kind];
  async function refresh() {
    forceRequest.current = true;
    cache.current.clear();
    sessionCache.remove(`insights:${clientId}:${body}`);
    if (state.requiresRefresh) {
      if (!onRefreshComparison) {
        window.location.reload();
        return;
      }
      setRefreshing(true);
      try {
        await onRefreshComparison();
        setAttempt((value) => value + 1);
      } catch {
        setState((previous) => ({
          ...previous,
          error:
            "The dashboard could not refresh. Check your connection and try again.",
          requiresRefresh: true,
        }));
      } finally {
        setRefreshing(false);
      }
    } else setAttempt((value) => value + 1);
  }
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="nre-meta-section nre-meta-insights rounded-2xl border border-dash-border bg-dash-bg p-3 sm:p-4"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="nre-meta-section-icon">
          <CustomizationIcon kind={copy.icon} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold sm:text-xl">
            {copy.title}
          </span>
          <span className="mt-1 block text-sm text-dash-ink-secondary">
            {copy.description}
          </span>
        </span>
        <span aria-hidden="true" className="text-lg">
          {open ? "▾" : "▸"}
        </span>
      </summary>
      {open && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-dash-ink-secondary">
              {kind === "trends"
                ? trendCampaign
                  ? `Campaign: ${trendCampaign.name}`
                  : `Combined daily totals · ${scope}`
                : scope}
            </p>
          </div>
          {kind === "trends" && (
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm font-medium">
              Trend campaign
              <select
                aria-label="Trend campaign"
                disabled={!enabled}
                value={draftTrendCampaignId}
                onChange={(event) => setDraftTrendCampaignId(event.target.value)}
                className="w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 sm:max-w-lg"
              >
                <option value="">
                  {campaignIds === null
                    ? "All campaigns (combined)"
                    : "All selected campaigns (combined)"}
                </option>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <MetaInsightDateRange
            busy={busy}
            dirty={draftTrendCampaignId!==trendCampaignId}
            checkedAt={data?.fetchedAt}
            timezone={timezone}
            value={dateRange}
            defaultPeriod={defaultPeriod}
            disabled={!enabled}
            onChange={(range) => {
              forceRequest.current = true;
              setTrendCampaignId(draftTrendCampaignId);
              if (draftTrendCampaignId === trendCampaignId && JSON.stringify(range) === JSON.stringify(dateRange)) {
                void refresh();
                return;
              }
              setPage(0);
              setDateRange(range);
            }}
          />
          {!enabled && (
            <p className="mt-3 text-sm">
              Update the dashboard comparison before loading these insights.
            </p>
          )}
          {busy && (
            <p role="status" className="mt-4 text-sm">
              Loading {copy.title.toLowerCase()}…
            </p>
          )}
          {error && (
            <div role="alert" className="mt-4 text-sm text-dash-error">
              {error}{" "}
              <button
                type="button"
                className={`${button} ml-2`}
                onClick={() => void refresh()}
                disabled={refreshing}
              >
                {refreshing
                  ? "Refreshing…"
                  : state.requiresRefresh
                    ? "Refresh & retry"
                    : "Retry"}
              </button>
            </div>
          )}
          {data && (
            <>
              <div className="my-3 flex flex-wrap gap-x-6 gap-y-2 text-dash-ink-secondary">
                <p className="text-sm">
                  <span className="mr-2 text-dash-ink-secondary">
                    Selected period
                  </span>
                  <strong className="text-sm font-semibold">
                    {searchDateRange(data.periodA)}
                  </strong>
                </p>
              </div>
              {kind !== "creatives" && catalog.length > 0 && (
                <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  Metric
                  <select
                    aria-label={`${copy.title} metric`}
                    value={metric.key}
                    onChange={(event) => setMetricKey(event.target.value)}
                    className="w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 sm:w-64"
                  >
                    {catalog.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind !== "creatives" && !catalog.length && (
                <p className="mt-3 text-sm">
                  No chart metrics match your customization. Choose spend,
                  impressions, link clicks or objective results above.
                </p>
              )}
              {kind === "trends" && metric && (
                <>
                  <MetaInsightStories
                    stories={[
                      trendStory(
                        data.current ?? [],
                        metric,
                        currency,
                        data.metrics,
                      ),
                    ]}
                  />
                  <MetaDailyExplorer
                    data={data}
                    metric={metric}
                    currency={currency}
                    metrics={catalog}
                  />
                </>
              )}
              {kind === "placements" && metric && (
                <MetaPlacementComparison
                  data={data}
                  metric={metric}
                  currency={currency}
                  metrics={catalog}
                  selectedOnly
                />
              )}
              {kind === "creatives" && (
                <>
                  <MetaInsightStories
                    stories={data.stories ?? []}
                    title="What’s working"
                    scope={`All ${data.total ?? 0} spending ads · selected period`}
                  />
                  <MetaCreativeExplorer
                    data={data}
                    currency={currency}
                    metricKeys={metricKeys}
                  />
                  <nav
                    aria-label="Creative explorer pages"
                    className="mt-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <span className="text-sm">
                      Page {(data.page ?? 0) + 1} of {data.pages} · {data.total}{" "}
                      spending ads
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={button}
                        disabled={(data.page ?? 0) === 0}
                        onClick={() => setPage((data.page ?? 0) - 1)}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className={button}
                        disabled={(data.page ?? 0) + 1 >= (data.pages ?? 1)}
                        onClick={() => setPage((data.page ?? 0) + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </nav>
                </>
              )}
              {data.warnings.map((warning) => (
                <p key={warning} className="mt-3 text-sm text-amber-400">
                  {warning}
                </p>
              ))}
              <p className="mt-4 text-xs text-dash-ink-secondary">
                {timezone} · Live data fetched{" "}
                {new Intl.DateTimeFormat("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: timezone,
                }).format(new Date(data.fetchedAt))}
              </p>
            </>
          )}
        </div>
      )}
    </details>
  );
}
