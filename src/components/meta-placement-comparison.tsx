"use client";
import { useState } from "react";
import type {
  AnalysisMetric,
  AnalysisResponse,
  AnalysisBucket,
} from "@/lib/performance-monitor/analysis";
import { Change, formatted } from "./meta-comparison-metrics";
import {
  visiblePlatform,
  visiblePlacement,
  platformName,
  placementName,
} from "@/lib/performance-monitor/platforms";
import {
  entityStories,
  metricStory,
} from "@/lib/performance-monitor/insight-stories";
import { MetaInsightStories } from "./meta-insight-stories";
import { MetaPlatformIcon } from "./meta-platform-icon";
export function MetaPlacementComparison({
  data,
  metric,
  currency,
  metrics = data.metrics,
  selectedOnly = false,
}: {
  data: AnalysisResponse;
  metric: AnalysisMetric;
  currency: string;
  metrics?: AnalysisMetric[];
  selectedOnly?: boolean;
}) {
  const [mode, setMode] = useState<"platform" | "placement">("platform"),
    rows =
      mode === "platform"
        ? (data.platforms ?? []).filter((row) => visiblePlatform(row.platform))
        : (data.buckets ?? []).filter(visiblePlacement);
  const cost =
    metric.family === "results"
      ? metrics.find(
          (item) => item.family === "cpr" && item.goal === metric.goal,
        )
      : undefined;
  const name = (row: AnalysisBucket) =>
    mode === "placement" ? placementName(row) : platformName(row.platform);
  const storyGoal = metric.goal;
  const stories = storyGoal
    ? entityStories(
        rows.map((row) => ({
          id: row.id,
          name: name(row),
          goal: storyGoal,
          metrics: {
            spend: row.current.spend ?? 0,
            results: row.current[`results:${storyGoal}`] ?? null,
            cpr: row.current[`cpr:${storyGoal}`] ?? null,
            roas: row.current[`roas:${storyGoal}`] ?? null,
            purchaseValue:
              storyGoal === "PURCHASES" ? row.current.purchase_value : null,
          },
        })),
        mode === "platform" ? "Platform" : "Placement",
        currency,
      )
    : metricStory(
        rows.map((row) => ({
          name: name(row),
          value: row.current[metric.key] ?? null,
        })),
        metric,
        currency,
        mode === "platform" ? "Platform" : "Placement",
      );
  const change = (row: AnalysisBucket) => (
    <Change
      metric={{
        key: metric.key,
        label: metric.label,
        current: row.current[metric.key],
        previous: row.previous[metric.key],
        unit: metric.unit,
      }}
      fresh={true}
    />
  );
  const spend = (row: AnalysisBucket) => (
    <>
      <strong className="block tabular-nums">
        {formatted(row.current.spend, "money", currency)}
      </strong>
      <span className="mt-1 block text-xs text-dash-ink-secondary">
        {row.spendShare.toFixed(1)}% of spend
      </span>
    </>
  );
  const unavailable =
    rows.length > 0 && rows.every((row) => row.current[metric.key] == null);
  return (
    <>
      <div
        role="group"
        aria-label="Placement grouping"
        className="mt-3 inline-flex rounded-lg border border-dash-border p-1"
      >
        {(["platform", "placement"] as const).map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={mode === value}
            className={`nre-meta-grouping-button min-h-11 cursor-pointer rounded-md px-3 text-sm font-semibold ${mode === value ? "bg-blue-600 text-white" : "text-dash-ink-secondary"}`}
            onClick={() => setMode(value)}
          >
            {value === "platform" ? "Platforms" : "Placements"}
          </button>
        ))}
      </div>
      <MetaInsightStories
        stories={stories}
        scope={
          mode === "platform"
            ? "Visible platforms · selected period"
            : "Feed, Stories & Reels · selected period"
        }
      />
      {unavailable && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-dash-border bg-dash-card p-3 text-sm"
        >
          Meta did not return a confirmed {metric.label.toLowerCase()} breakdown
          for this selection. Missing values are not estimated.
        </p>
      )}
      {!rows.length && (
        <p className="mt-3 text-sm">
          No data for the displayed{" "}
          {mode === "platform" ? "platforms" : "placements"} in this date range.
        </p>
      )}
      {rows.length > 0 && (
        <>
          <div className="mt-3 hidden max-w-full overflow-x-auto sm:block">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">
                {metric.label} by {mode},{" "}
                {selectedOnly
                  ? "selected period"
                  : "selected and previous periods"}
                . Ordered by selected-period spend.
              </caption>
              <thead>
                <tr className="border-b border-dash-border text-dash-ink-secondary">
                  <th className="p-3 pl-0 font-medium">
                    {mode === "platform" ? "Platform" : "Placement"}
                  </th>
                  {metric.family !== "spend" && (
                    <th className="p-3 font-medium">Amount spent</th>
                  )}
                  <th className="p-3 font-medium">{metric.label}</th>
                  {!selectedOnly && (
                    <>
                      <th className="p-3 font-medium">Previous</th>
                      <th className="p-3 font-medium">Change</th>
                    </>
                  )}
                  {cost && (
                    <th className="p-3 pr-0 font-medium">{cost.label}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-dash-border last:border-0"
                  >
                    <th scope="row" className="p-3 pl-0 font-semibold">
                      <span className="inline-flex items-center gap-2">
                        <MetaPlatformIcon platform={row.platform} />
                        <span>{name(row)}</span>
                      </span>
                    </th>
                    {metric.family !== "spend" && (
                      <td className="p-3">{spend(row)}</td>
                    )}
                    <td className="p-3 text-base font-semibold tabular-nums">
                      {formatted(
                        row.current[metric.key],
                        metric.unit,
                        currency,
                      )}
                      {metric.family === "spend" && (
                        <span className="mt-1 block text-xs font-normal text-dash-ink-secondary">
                          {row.spendShare.toFixed(1)}% of spend
                        </span>
                      )}
                    </td>
                    {!selectedOnly && (
                      <>
                        {" "}
                        <td className="p-3 tabular-nums">
                          {formatted(
                            row.previous[metric.key],
                            metric.unit,
                            currency,
                          )}
                        </td>
                        <td className="p-3">{change(row)}</td>
                      </>
                    )}
                    {cost && (
                      <td className="p-3 pr-0 font-semibold tabular-nums">
                        {formatted(row.current[cost.key], cost.unit, currency)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-3 sm:hidden">
            {rows.map((row) => (
              <article
                key={row.id}
                className="rounded-lg border border-dash-border bg-dash-card p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-base font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <MetaPlatformIcon platform={row.platform} />
                      <span>{name(row)}</span>
                    </span>
                  </h4>
                  {!selectedOnly && change(row)}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-dash-ink-secondary">{metric.label}</dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums">
                      {formatted(
                        row.current[metric.key],
                        metric.unit,
                        currency,
                      )}
                    </dd>
                  </div>
                  {!selectedOnly && (
                    <div>
                      <dt className="text-dash-ink-secondary">Previous</dt>
                      <dd className="mt-1 text-lg tabular-nums">
                        {formatted(
                          row.previous[metric.key],
                          metric.unit,
                          currency,
                        )}
                      </dd>
                    </div>
                  )}
                  {metric.family !== "spend" && (
                    <div>
                      <dt className="text-dash-ink-secondary">Amount spent</dt>
                      <dd className="mt-1">{spend(row)}</dd>
                    </div>
                  )}
                  {cost && (
                    <div>
                      <dt className="text-dash-ink-secondary">{cost.label}</dt>
                      <dd className="mt-1 font-semibold tabular-nums">
                        {formatted(row.current[cost.key], cost.unit, currency)}
                      </dd>
                    </div>
                  )}
                </dl>
                {metric.family === "spend" && (
                  <p className="mt-2 text-xs text-dash-ink-secondary">
                    {row.spendShare.toFixed(1)}% of spend
                  </p>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {metric.goal &&
        data.metrics.filter((item) => item.family === "results").length > 1 && (
          <p className="mt-3 text-xs text-dash-ink-secondary">
            Results and their costs use campaigns with the selected objective.
            Spend covers all selected campaigns.
          </p>
        )}
    </>
  );
}
