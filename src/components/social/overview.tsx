"use client";
import { useState } from "react";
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
  SocialChangeBadge,
  number,
  range,
  date,
} from "./shared";
const priorities: Record<SocialGoal, string[]> = {
  discovery: ["views", "reach", "viewers", "interactions"],
  engagement: ["interactions", "shares", "saves", "newLikes", "views"],
  enquiries: ["visits", "actions", "interactions", "views"],
};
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
    ordered = [...data.metrics].sort((a, b) => {
      const keys = priorities[goal],
        index = (key: string) => (keys.includes(key) ? keys.indexOf(key) : 100);
      return index(a.key) - index(b.key);
    }),
    graphs = data.metrics.filter((metric) =>
      metric.current[mode]?.series.some((point) => point.value !== null),
    ),
    metric = graphs.find((metric) => metric.key === metricKey) ?? graphs[0];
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
              ? "Combined activity"
              : `${mode === "paid" ? "Paid" : "Organic"} activity where provided by Meta`}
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
      {goal === "enquiries" && (
        <p className="mb-3 text-sm text-dash-ink-secondary">
          Page actions and visits can show interest; they are not verified
          enquiries or sales.
        </p>
      )}
      <div className="grid gap-3 min-[380px]:grid-cols-2 lg:grid-cols-3">
        {ordered.map((metric) => {
          const current = metric.current[mode],
            previous = metric.previous[mode];
          return (
            <article
              key={metric.key}
              className="min-w-0 rounded-xl border border-dash-border bg-dash-bg p-4"
            >
              <p title={metric.definition} className="text-sm font-medium">
                {metric.label}
              </p>
              <strong className="mt-2 block break-words text-2xl tabular-nums sm:text-3xl">
                {number(current?.value)}
              </strong>
              <div className="mt-3">
                <SocialChangeBadge
                  current={current?.value}
                  previous={previous?.value}
                />
              </div>
              <p className="mt-2 text-sm text-dash-ink-secondary">
                Previous {number(previous?.value)}
              </p>
              {current?.value == null && (
                <p
                  title={
                    current?.reason ??
                    "Meta does not provide this split for this metric."
                  }
                  className="mt-2 text-xs text-dash-ink-secondary"
                >
                  {mode === "all"
                    ? "Not available"
                    : "Not available for this activity filter"}
                </p>
              )}
            </article>
          );
        })}
      </div>
      {chart && chartMetric && (
        <div className="mt-5 border-t border-dash-border pt-4">
          <h3 className="text-lg font-semibold">Daily activity</h3>
          <label className="mt-3 block text-sm">
            Trend metric
            <select
              className="mt-2 w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 sm:max-w-sm"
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
          <MetaDailyTrend data={chart} metric={chartMetric} currency="USD" />
        </div>
      )}
      {!graphs.length && (
        <p className="mt-4 text-sm text-dash-ink-secondary">
          Meta has not returned a daily series for this view. Available range
          totals are shown above.
        </p>
      )}
      <p className="mt-4 text-xs text-dash-ink-secondary">
        Meta reporting days · Pacific Time. Reporting can be delayed. Fetched{" "}
        {new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(data.fetchedAt))}
        .
      </p>
      {data.warnings.map((warning) => (
        <p key={warning} className="mt-3 text-sm text-dash-ink-secondary">
          {warning}
        </p>
      ))}
    </section>
  );
}
export function SocialAudiencePanel({ data }: { data: SocialOverview }) {
  const history = data.audienceHistory,
    first = history[0],
    last = history.at(-1);
  return (
    <section className="nre-social-section rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <SocialSectionIcon kind="audience" />
        <h2 className="text-xl font-bold">Audience snapshot</h2>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-dash-border bg-dash-bg p-4">
          <p className="text-sm text-dash-ink-secondary">Followers now</p>
          <strong className="mt-2 block text-3xl">
            {number(data.followers)}
          </strong>
          <p className="mt-2 text-xs text-dash-ink-secondary">
            A current total, separate from the date comparison.
          </p>
        </div>
        {data.platform === "facebook" && (
          <div className="rounded-xl border border-dash-border bg-dash-bg p-4">
            <p className="text-sm text-dash-ink-secondary">Page likes now</p>
            <strong className="mt-2 block text-3xl">
              {number(data.pageLikes)}
            </strong>
            <p className="mt-2 text-xs text-dash-ink-secondary">
              Page likes and followers are different measures.
            </p>
          </div>
        )}
      </div>
      <h3 className="mt-4 text-base font-semibold">
        Follower tracking history
      </h3>
      {first && last && first.day !== last.day ? (
        <div className="mt-3 rounded-lg border border-dash-border p-3">
          <p className="text-sm">
            {date(first.day)}: <strong>{number(first.followers)}</strong> →{" "}
            {date(last.day)}: <strong>{number(last.followers)}</strong>
          </p>
          <div className="mt-2">
            <SocialChangeBadge
              current={last.followers}
              previous={first.followers}
            />
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-dash-ink-secondary">
          History starts when you connect and refresh. Come back on another day
          to compare observed follower totals.
        </p>
      )}
      <p className="mt-3 text-xs text-dash-ink-secondary">
        Tracking history is not a backfilled follower count for the selected
        dates.
      </p>
    </section>
  );
}
