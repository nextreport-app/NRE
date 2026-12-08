import { MetricComparisonBars } from "./metric-comparison-bars";
import { DashboardMetricHeading } from "./dashboard-metric-heading";
import { metricChange } from "@/lib/performance-monitor/metric-change";
import type { DashboardMetric } from "@/lib/performance-monitor/dashboard-metrics";
export function formatted(
  n: DashboardMetric["current"],
  unit: DashboardMetric["unit"],
  currency: string,
) {
  if (n == null) return "—";
  return (
    new Intl.NumberFormat(
      "en-US",
      unit === "money"
        ? {
            style: "currency",
            currency,
            maximumFractionDigits: n > 0 && n < 0.1 ? 4 : 2,
          }
        : {
            maximumFractionDigits:
              unit === "percent" || unit === "multiple" ? 2 : 1,
          },
    ).format(n) + (unit === "percent" ? "%" : unit === "multiple" ? "×" : "")
  );
}
export function Change({
  metric,
  fresh,
}: {
  metric: DashboardMetric;
  fresh: boolean;
}) {
  const delta = metricChange(
    metric.current,
    metric.previous,
    metric.key.split(":")[0],
    metric.label,
    fresh && metric.comparable !== false,
  );
  const tone =
    metric.key === "spend" &&
    fresh &&
    metric.current != null &&
    metric.previous != null &&
    metric.previous > 0
      ? metric.current > metric.previous
        ? "positive"
        : metric.current < metric.previous
          ? "negative"
          : "neutral"
      : delta.tone;
  return (
    <span
      title={
        metric.key === "spend"
          ? "Spend change, not a performance rating"
          : undefined
      }
      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-1 text-sm font-semibold ${tone === "positive" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400" : tone === "negative" ? "border-red-400/30 bg-red-400/10 text-red-400" : "border-dash-border text-dash-ink-secondary"}`}
    >
      {fresh && metric.comparable !== false && metric.current != null && metric.previous != null && metric.current !== metric.previous && <span aria-hidden="true">{metric.current > metric.previous ? "↑ " : "↓ "}</span>}{delta.label}
    </span>
  );
}
export function MetricsTable({
  metrics,
  currency,
  fresh,
  selectedOnly = false,
}: {
  metrics: DashboardMetric[];
  currency: string;
  fresh: boolean;
  selectedOnly?: boolean;
}) {
  if (!metrics.length) return null;
  if (selectedOnly)
    return (
      <table
        className="mt-3 w-full text-left text-sm"
        aria-label="Selected-period metrics"
      >
        <thead>
          <tr className="border-b border-dash-border text-dash-ink-secondary">
            <th className="py-2 pr-3 font-medium">Metric</th>
            <th className="py-2 text-right font-medium">Selected period</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => (
            <tr
              key={metric.key}
              className="border-b border-dash-border last:border-0"
            >
              <th className="py-2 pr-3 font-normal">{metric.label}</th>
              <td className="py-2 text-right font-semibold tabular-nums">
                {formatted(metric.current, metric.unit, currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <>
      <div className="mt-3 space-y-3 sm:hidden" aria-label="Metric comparisons">
        {metrics.map((metric) => (
          <div
            key={metric.key}
            className="rounded-lg border border-dash-border bg-dash-card p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{metric.label}</p>
              <Change metric={metric} fresh={fresh} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <p>
                <span className="block text-sm text-dash-ink-secondary">
                  Selected period
                </span>
                <strong className="mt-1 block text-base tabular-nums">
                  {formatted(metric.current, metric.unit, currency)}
                </strong>
              </p>
              <p>
                <span className="block text-sm text-dash-ink-secondary">
                  Previous period
                </span>
                <span className="mt-1 block text-base tabular-nums">
                  {formatted(metric.previous, metric.unit, currency)}
                </span>
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="nre-meta-metrics-table mt-3 hidden max-w-full overflow-x-auto sm:block">
        <table className="w-full min-w-[560px] text-left text-[15px]">
          <thead>
            <tr className="text-sm text-dash-ink-secondary">
              <th className="py-3 pr-3 font-medium">Metric</th>
              <th className="px-3 font-medium">Selected period</th>
              <th className="px-3 font-medium">Previous period</th>
              <th className="pl-3 font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((metric) => (
              <tr key={metric.key} className="border-t border-dash-border">
                <th
                  className={`py-3 pr-3 ${metric.key === "results" || metric.key === "cpr" ? "font-semibold" : "font-normal"}`}
                >
                  {metric.label}
                </th>
                <td className="px-3 font-semibold tabular-nums">
                  {formatted(metric.current, metric.unit, currency)}
                </td>
                <td className="px-3 tabular-nums text-dash-ink-secondary">
                  {formatted(metric.previous, metric.unit, currency)}
                </td>
                <td className="pl-3">
                  <Change metric={metric} fresh={fresh} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
export function MetricHighlights({
  metrics,
  currency,
  fresh,
  selectedOnly = false,
}: {
  metrics: DashboardMetric[];
  currency: string;
  fresh: boolean;
  selectedOnly?: boolean;
}) {
  if (!metrics.length) return null;
  return (
    <dl
      className={`grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 ${metrics.length % 3 === 0 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}
    >
      {metrics.map((metric) => (
        <div
          key={metric.key}
          className="nre-ga4-metric-card relative min-w-0 rounded-xl border border-dash-border bg-dash-card p-4"
        >
          <dt>
            <DashboardMetricHeading metric={metric.key} label={metric.label} />
          </dt>
          <dd className="mt-2 break-words text-2xl font-semibold tabular-nums">
            {formatted(metric.current, metric.unit, currency)}
          </dd>
          {!selectedOnly && (
            <>
              <dd className="mt-2">
                <Change metric={metric} fresh={fresh} />
              </dd>
              <dd><MetricComparisonBars current={metric.current} previous={metric.previous} currentLabel={formatted(metric.current, metric.unit, currency)} previousLabel={formatted(metric.previous, metric.unit, currency)} comparable={fresh && metric.comparable !== false} /></dd>
{(!fresh || metric.comparable === false) && (              <dd className="mt-2 text-sm text-dash-ink-secondary">
                Previous {formatted(metric.previous, metric.unit, currency)}
              </dd>)}
            </>
          )}
        </div>
      ))}
    </dl>
  );
}
