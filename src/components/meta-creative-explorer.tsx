"use client";
/* eslint-disable @next/next/no-img-element -- Signed Meta CDN thumbnails are loaded directly without an image optimizer. */
import type { AnalysisResponse } from "@/lib/performance-monitor/analysis";
import {
  campaignHighlightMetrics,
  campaignComparisonMetrics,
} from "@/lib/performance-monitor/dashboard-metrics";
import { includeMetric } from "@/lib/performance-monitor/explorer";
import { formatted } from "./meta-comparison-metrics";
export function MetaCreativeExplorer({
  data,
  currency,
  metricKeys,
}: {
  data: AnalysisResponse;
  currency: string;
  metricKeys: string[] | null;
}) {
  return (
    <div className="mt-4 space-y-3">
      {(data.creatives ?? []).map(
        ({ entity, details, campaignName }, index) => {
          const metrics = (
            metricKeys === null
              ? campaignHighlightMetrics(entity.comparison)
              : campaignComparisonMetrics(entity.comparison)
          ).filter((metric) => includeMetric(metric, metricKeys));
          const headline = details?.headline?.includes("{{")
            ? "Dynamic product headline"
            : details?.headline;
          return (
            <article
              key={entity.id}
              className="overflow-hidden rounded-xl border border-dash-border bg-dash-card p-3 sm:p-4"
            >
              <div className="flex items-start gap-3">
                {details?.thumbnailUrl ? (
                  <a
                    className="shrink-0"
                    href={details.thumbnailUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View current thumbnail for ${entity.name}`}
                  >
                    <img
                      src={details.thumbnailUrl}
                      alt={`Creative thumbnail for ${entity.name}`}
                      width={64}
                      height={64}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-lg border border-dash-border object-cover"
                    />
                  </a>
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-dash-bg text-xl font-bold text-dash-accent"
                  >
                    {(data.page ?? 0) * 8 + index + 1}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h4 className="break-words text-base font-bold">
                    {entity.name}
                  </h4>
                  <p className="mt-1 break-words text-sm text-dash-ink-secondary">
                    {campaignName}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-dash-bg px-2 py-1 font-medium">
                      {entity.comparison.objective === "RESULTS"
                        ? "Goal unavailable"
                        : entity.comparison.objective
                            .replaceAll("_", " ")
                            .toLowerCase()}
                    </span>
                    {details?.status && (
                      <span className="py-1 text-dash-ink-secondary">
                        Current status: {details.status.toLowerCase().replaceAll("_", " ")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {!metrics.length && (
                <p className="mt-3 text-sm text-dash-ink-secondary">
                  No selected metrics apply to this ad’s goal.
                </p>
              )}
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-dash-border pt-3 lg:grid-cols-4">
                {metrics.map((metric) => (
                  <div key={metric.key} className="min-w-0">
                    <dt className="break-words text-xs text-dash-ink-secondary">
                      {metric.label}
                    </dt>
                    <dd className="mt-1 break-words text-xl font-bold tabular-nums">
                      {formatted(metric.current, metric.unit, currency)}
                    </dd>
                  </div>
                ))}
              </dl>
              <details className="mt-3 border-t border-dash-border pt-2">
                <summary className="nre-meta-insight-link cursor-pointer text-sm font-semibold text-dash-accent">
                  View current copy & details
                </summary>
                <div className="mt-3 space-y-2 break-words text-sm">
                  <p className="text-dash-ink-secondary">
                    Ad set: {entity.adsetName}
                  </p>
                  {headline && <p className="font-semibold">{headline}</p>}
                  {details?.body && (
                    <p className="whitespace-pre-wrap leading-6">
                      {details.body}
                    </p>
                  )}
                  {details?.multipleAssets && (
                    <p className="text-xs text-dash-ink-secondary">
                      Multiple assets; preview and copy are examples. Metrics
                      cover the whole ad.
                    </p>
                  )}
                  {details?.destinationUrl && (
                    <a
                      href={details.destinationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nre-meta-insight-link inline-flex min-h-10 items-center break-all font-medium text-dash-accent"
                    >
                      Visit ad destination ↗
                    </a>
                  )}
                  {!details && (
                    <p className="text-dash-ink-secondary">
                      Copy and preview unavailable.
                    </p>
                  )}
                </div>
              </details>
            </article>
          );
        },
      )}
      {!data.creatives?.length && (
        <p className="text-sm">
          No spending ads were returned for this selection.
        </p>
      )}
    </div>
  );
}
