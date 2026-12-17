"use client";
import { MetricComparisonBars } from "../metric-comparison-bars";
import {
  visibleSocialMetrics,
  metricStage,
  socialBrief,
} from "@/lib/social/presentation";
import { useState, type ReactNode } from "react";
import { MetaDailyTrend } from "../meta-daily-trend";
import type {
  AnalysisResponse,
  AnalysisMetric,
} from "@/lib/performance-monitor/analysis";
import {
  shiftDay,
  type SocialOverview,
  type SocialMode,
  type SocialGoal,
} from "@/lib/social/model";
import {
  SocialSectionIcon,
  SocialMetricIcon,
  SocialChangeBadge,
  number,
  range,
  date,
} from "./shared";
export function SocialOverviewPanel({
  data,
  mode,
  goal,
}: {
  data: SocialOverview;
  mode: SocialMode;
  goal: SocialGoal;
}) {
  const [metricKey, setMetricKey] = useState("views"),
    ordered = visibleSocialMetrics(data.metrics, mode),
    graphs = data.metrics.filter((metric) =>
      metric.current[mode]?.series.some((point) => point.value !== null),
    ),
    metric = graphs.find((metric) => metric.key === metricKey) ?? graphs[0];
  const brief = socialBrief(data, mode);
  let chart: AnalysisResponse | undefined,
    chartMetric: AnalysisMetric | undefined;
  if (metric) {
    const fill = (
      period: SocialOverview["range"]["current"],
      side: "current" | "previous",
    ) =>
      Array.from({ length: data.range.days }, (_, index) => {
        const day = shiftDay(period.start, index);
        return {
          date: day,
          values: {
            results:
              metric[side][mode]?.series.find((point) => point.date === day)
                ?.value ?? null,
          },
        };
      });
    chartMetric = { key: "results", family: "results", label: metric.label };
    chart = {
      kind: "trends",
      metrics: [chartMetric],
      sourceCheckedAt: data.fetchedAt,
      fetchedAt: data.fetchedAt,
      periodA: {
        startIso: data.range.current.start,
        endIso: data.range.current.end,
      },
      periodB: {
        startIso: data.range.previous.start,
        endIso: data.range.previous.end,
      },
      current: fill(data.range.current, "current"),
      previous: fill(data.range.previous, "previous"),
      warnings: [],
    };
  }
  return (
    <section
      aria-label="Social performance overview"
      className="nre-social-section rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <div className="flex items-center gap-3">
        <SocialSectionIcon kind="overview" />
        <div>
          <h2 className="text-xl font-bold">Performance overview</h2>
          <p className="mt-1 text-sm text-dash-ink-secondary">
            {mode === "all"
              ? "All activity"
              : `${mode === "paid" ? "Paid" : "Organic"} activity`}
          </p>
        </div>
      </div>
      <div className="my-4 grid gap-3 rounded-xl border border-dash-border bg-dash-bg p-3 sm:grid-cols-2">
        <p className="text-sm">
          <span className="block text-dash-ink-secondary">Selected period</span>
          <strong className="mt-1 block text-base">
            {range(data.range.current)}
          </strong>
        </p>
        <p className="text-sm">
          <span className="block text-dash-ink-secondary">Previous period</span>
          <strong className="mt-1 block text-base">
            {range(data.range.previous)}
          </strong>
        </p>
      </div>
      {brief && (
        <div className="nre-social-brief mb-4 rounded-xl p-4">
          <p className="font-semibold">{brief.title}</p>
          <p className="mt-1 text-sm text-dash-ink-secondary">{brief.action}</p>
          <a
            href="#social-content"
            className="mt-2 inline-flex min-h-8 items-center text-sm font-semibold text-dash-accent"
          >
            {mode === "all" ? "See what’s working →" : "Explore posts →"}
          </a>
        </div>
      )}
      {goal === "enquiries" && (
        <p className="mb-3 text-sm text-dash-ink-secondary">
          Page actions and visits can show interest; they are not verified
          enquiries or sales.
        </p>
      )}
      <div className="nre-social-metrics grid gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4">
        {ordered.slice(0, 4).map((metric) => {
          const current = metric.current[mode],
            previous = metric.previous[mode];
          return (
            <article
              key={metric.key}
              className="nre-ga4-metric-card relative min-w-0 rounded-xl border border-dash-border bg-dash-bg p-3 sm:p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <SocialMetricIcon kind={metricStage(metric.key)} />
                <span className="nre-social-stage text-xs font-semibold">
                  {metricStage(metric.key)}
                </span>
              </div>
              <p title={metric.definition} className="text-sm font-medium">
                {graphs.some((item) => item.key === metric.key) ? (
                  <button
                    type="button"
                    className="nre-social-metric-trigger"
                    aria-pressed={metricKey === metric.key}
                    onClick={() => setMetricKey(metric.key)}
                  >
                    {metric.label}{" "}
                    <svg
                      aria-hidden="true"
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path d="M4 19V5m0 14h16M8 15l4-5 3 2 5-7" />
                    </svg>
                  </button>
                ) : (
                  metric.label
                )}
              </p>
              <strong className="mt-2 block break-words text-3xl tabular-nums">
                {number(current?.value)}
              </strong>
              <div className="mt-2">
                <SocialChangeBadge
                  current={current?.value}
                  previous={previous?.value}
                />
              </div>
              <MetricComparisonBars
                current={current?.value}
                previous={previous?.value}
                currentLabel={number(current?.value)}
                previousLabel={number(previous?.value)}
              />
            </article>
          );
        })}
      </div>
      {!ordered.length && (
        <p className="py-4 text-sm text-dash-ink-secondary">
          No page metrics returned for this period.
        </p>
      )}
      {ordered.length > 4 && (
        <dl className="nre-social-supporting mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {ordered.slice(4).map((metric) => (
            <div
              key={metric.key}
              className="rounded-xl border border-dash-border p-3"
            >
              <dt className="text-sm text-dash-ink-secondary">
                {metric.label}
              </dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2">
                <strong className="text-xl">
                  {number(metric.current[mode]?.value)}
                </strong>
                <SocialChangeBadge
                  current={metric.current[mode]?.value}
                  previous={metric.previous[mode]?.value}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {chart && chartMetric && (
        <div className="mt-5 border-t border-dash-border pt-4">
          <h3 className="text-lg font-semibold">Daily activity</h3>
          <label className="mt-3 flex flex-col gap-2 text-sm sm:flex-row sm:items-center">
            Trend metric
            <select
              className="w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 sm:max-w-sm"
              value={metric.key}
              onChange={(event) => setMetricKey(event.target.value)}
            >
              {graphs.map((metric) => (
                <option key={metric.key} value={metric.key}>
                  {metric.label}
                </option>
              ))}
            </select>
          </label>
          <MetaDailyTrend
            data={chart}
            metric={chartMetric}
            currency="USD"
            compact
            shade
          />
        </div>
      )}
      <p className="mt-4 text-xs text-dash-ink-secondary">
        Updated{" "}
        {new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(data.fetchedAt))}
        .
      </p>
      {data.warnings.slice(0, 1).map((warning) => (
        <p key={warning} className="mt-3 text-sm text-dash-ink-secondary">
          {warning}
        </p>
      ))}
    </section>
  );
}
export function SocialAudiencePanel({
  data,
  breakdown,
}: {
  data: SocialOverview;
  breakdown?: ReactNode;
}) {
  const history = data.audienceHistory.filter(
      (point) =>
        point.day >= data.range.current.start &&
        point.day <= data.range.current.end,
    ),
    first = history[0],
    last = history.at(-1);
  const observed = first && last && first.day !== last.day;
  if (
    data.followers === null &&
    data.pageLikes === null &&
    !observed &&
    !breakdown
  )
    return null;
  return (
    <section className="nre-social-section rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <SocialSectionIcon kind="audience" />
        <h2 className="text-xl font-bold">Audience snapshot</h2>
      </div>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Current followers and available growth observations.
      </p>
      <div
        className={`mt-4 grid gap-3 sm:grid-cols-2 ${data.platform === "facebook" && observed ? "lg:grid-cols-3" : ""}`}
      >
        {data.followers !== null && (
          <div className="rounded-xl border border-dash-border bg-dash-bg p-4">
            <p className="text-sm text-dash-ink-secondary">Followers now</p>
            <strong className="mt-2 block text-3xl tabular-nums">
              {number(data.followers)}
            </strong>
            <p className="mt-2 text-xs text-dash-ink-secondary">
              Current total, not the selected date range.
            </p>
          </div>
        )}
        {data.platform === "facebook" && data.pageLikes !== null && (
          <div className="rounded-xl border border-dash-border bg-dash-bg p-4">
            <p className="text-sm text-dash-ink-secondary">Page likes now</p>
            <strong className="mt-2 block text-3xl tabular-nums">
              {number(data.pageLikes)}
            </strong>
            <p className="mt-2 text-xs text-dash-ink-secondary">
              Page likes are separate from followers.
            </p>
          </div>
        )}
        {observed && (
          <div className="rounded-xl border border-dash-border bg-dash-bg p-4">
            <p className="text-sm text-dash-ink-secondary">
              Observed follower growth
            </p>
            <>
              <div className="nre-social-follower-change mt-3">
                <SocialChangeBadge
                  current={last.followers}
                  previous={first.followers}
                />
              </div>
              <p className="mt-2 text-xs text-dash-ink-secondary">
                {date(first.day)} – {date(last.day)}
              </p>
            </>
          </div>
        )}
      </div>
      {breakdown}
    </section>
  );
}
