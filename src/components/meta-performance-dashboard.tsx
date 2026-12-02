"use client";
import { searchDateRange } from "@/lib/search-console/presentation";
import { hasComparisonActivity } from "@/lib/performance-monitor/campaign-activity";
import type { OverviewRow } from "@/lib/agency-overview";
import { campaignRank } from "@/lib/performance-monitor/portfolio";
import { evaluatePerformanceFacts } from "@/lib/performance-monitor/decision";
import {
  budgetAlertPresentation,
  budgetWindow,
} from "@/lib/budget-monitor-facts";
import { metricChange } from "@/lib/performance-monitor/metric-change";
import {
  remainingAccountMetrics,
  accountHighlightMetrics,
  campaignComparisonMetrics,
  campaignHighlightMetrics,
  duplicateAccountTotals,
  comparisonCampaignState,
  type DashboardMetric,
} from "@/lib/performance-monitor/dashboard-metrics";
import { PortfolioBadge } from "./portfolio-board";
import {MetaDashboardExplorer} from "./meta-dashboard-explorer";
import {includeMetric} from "@/lib/performance-monitor/explorer";
import type {PerformanceFacts} from "@/lib/performance-monitor/facts";


function SectionIcon({ kind }: {kind: "account" | "campaigns"}) {
  return <span aria-hidden="true" className="nre-meta-section-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{kind === "account" ? <><path d="M3 21h18M5 21V8h14v13M3 8l9-5 9 5M9 12v5m6-5v5"/></> : <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><path d="M6 14v6h12v-6M12 10v10"/></>}</svg></span>;
}

function formatted(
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
function Change({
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
  const tone = metric.key === "spend" && fresh && metric.current != null && metric.previous != null && metric.previous > 0 ? metric.current > metric.previous ? "positive" : metric.current < metric.previous ? "negative" : "neutral" : delta.tone;
  return (
    <span
      title={metric.key === "spend" ? "Spend change, not a performance rating" : undefined}
      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-1 text-sm font-semibold ${tone === "positive" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400" : tone === "negative" ? "border-red-400/30 bg-red-400/10 text-red-400" : "border-dash-border text-dash-ink-secondary"}`}
    >
      {delta.label}
    </span>
  );
}
function MetricsTable({
  metrics,
  currency,
  fresh,
}: {
  metrics: DashboardMetric[];
  currency: string;
  fresh: boolean;
}) {
  if(!metrics.length)return null;
  return (
    <>
    <div className="mt-3 space-y-3 sm:hidden" aria-label="Metric comparisons">
      {metrics.map(metric => <div key={metric.key} className="rounded-lg border border-dash-border bg-dash-card p-3">
        <p className="text-base font-semibold">{metric.label}</p>
        <div className="mt-2 grid grid-cols-2 gap-3"><p><span className="block text-sm text-dash-ink-secondary">Selected period</span><strong className="mt-1 block text-base tabular-nums">{formatted(metric.current,metric.unit,currency)}</strong></p><p><span className="block text-sm text-dash-ink-secondary">Previous period</span><span className="mt-1 block text-base tabular-nums">{formatted(metric.previous,metric.unit,currency)}</span></p></div>
        <div className="mt-2"><Change metric={metric} fresh={fresh}/></div>
      </div>)}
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
function SectionComparisonDates({ current, previous, timezone, custom = false }: { current: { startIso: string; endIso: string }; previous: { startIso: string; endIso: string }; timezone: string; custom?: boolean }) {
  const days = Math.round((Date.parse(current.endIso)-Date.parse(current.startIso))/86400000)+1;
  return <div className="nre-meta-dates my-4 rounded-xl border border-dash-border p-4"><p className="text-base font-bold sm:text-lg">{custom ? "Selected" : "Last"} {days} {days === 1 ? "day" : "days"} vs previous {days} {days === 1 ? "day" : "days"}</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><p><span className="block text-sm font-medium text-dash-ink-secondary">Selected period</span><strong className="mt-1 block text-base">{searchDateRange(current)}</strong></p><p><span className="block text-sm font-medium text-dash-ink-secondary">Previous period</span><strong className="mt-1 block text-base">{searchDateRange(previous)}</strong></p></div><p className="mt-3 text-sm text-dash-ink-secondary">{timezone}</p></div>;
}

function MetricHighlights({
  metrics,
  currency,
  fresh,
}: {
  metrics: DashboardMetric[];
  currency: string;
  fresh: boolean;
}) {
  if(!metrics.length)return null;
  return (
    <dl
      className={`grid grid-cols-2 gap-3 ${metrics.length % 3 === 0 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}
    >
      {metrics.map((metric) => (
        <div
          key={metric.key}
          className="nre-ga4-metric-card relative min-w-0 overflow-hidden rounded-xl border border-dash-border bg-dash-card p-4"
        >
          <dt className="text-sm text-dash-ink-secondary">{metric.label}</dt>
          <dd className="mt-2 break-words text-2xl font-semibold tabular-nums">
            {formatted(metric.current, metric.unit, currency)}
          </dd>
          <dd className="mt-2">
            <Change metric={metric} fresh={fresh} />
          </dd>
          <dd className="mt-2 text-sm text-dash-ink-secondary">
            Previous {formatted(metric.previous, metric.unit, currency)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function MetaPerformanceDashboard({client}:{client:OverviewRow}) {
  if(!client.performance?.facts)return null;
  return <MetaDashboardExplorer key={client.id} client={client}>{(facts,metricKeys,scope)=><MetaPerformanceContent client={client} sourceFacts={facts} metricKeys={metricKeys} scope={scope}/>}</MetaDashboardExplorer>;
}
function MetaPerformanceContent({client:c,sourceFacts,metricKeys,scope}:{client:OverviewRow;sourceFacts:PerformanceFacts;metricKeys:string[]|null;scope:string}) {
  const facts = sourceFacts
    ? evaluatePerformanceFacts({
        ...sourceFacts,
        empty: !sourceFacts.campaigns.some(hasComparisonActivity),
        campaigns: sourceFacts.campaigns.filter(hasComparisonActivity),
      })
    : undefined;
  if (!facts) return null;
  const highlights = accountHighlightMetrics(facts).filter(m=>includeMetric(m,metricKeys));
  const accountRows = remainingAccountMetrics(facts).filter(m=>includeMetric(m,metricKeys));
  const campaigns = facts.campaigns.filter(campaign => campaign.current.spend > 0).sort(
    (a, b) =>
      ({
        critical: 0,
        review: 1,
        positive: 2,
        neutral: 3,
        insufficient: 4,
        "no-delivery": 5,
      })[comparisonCampaignState(a)] -
        {
          critical: 0,
          review: 1,
          positive: 2,
          neutral: 3,
          insufficient: 4,
          "no-delivery": 5,
        }[comparisonCampaignState(b)] || campaignRank(a) - campaignRank(b),
  );
  const budgetWindowNow = budgetWindow(c.timezone);
  const budgetAlert =
    c.budgetFresh && c.budget?.facts && c.budget.config.monthlyBudget
      ? budgetAlertPresentation(
          c.budget.facts,
          c.budget.config.monthlyBudget,
          c.currency,
          budgetWindowNow.days - budgetWindowNow.completedDays,
        )
      : null;
  const budgetCritical = budgetAlert?.tone === "critical";
  return (
    <div className="mt-5 space-y-6">

      <details
        key={c.id}
        open
        aria-label="Account metrics"
        className="nre-meta-section rounded-2xl border border-blue-400/25 bg-dash-bg p-4 sm:p-5"
      >
        <summary className="nre-meta-section-heading cursor-pointer list-none [&::-webkit-details-marker]:hidden"><SectionIcon kind="account"/><h3>{scope}</h3><span aria-hidden="true" className="ml-auto text-base">⌄</span></summary>
        <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
        {!c.performanceFresh && (
          <p className="mt-2 text-sm text-dash-ink-secondary">
            These are saved figures. Refresh before making decisions.
          </p>
        )}
        {scope === "Account totals" && budgetAlert && budgetAlert.tone !== "neutral" && (
          <a
            href={`/clients/${c.id}#budget-monitor`}
            role="alert"
            className={`mt-4 block rounded-xl border p-4 ${budgetCritical ? "border-red-400/30 border-l-4 border-l-red-400 bg-dash-bg" : "border-amber-400/30 border-l-4 border-l-amber-400 bg-dash-bg"}`}
          >
            <p
              className={`font-semibold ${budgetCritical ? "text-red-400" : "text-amber-400"}`}
            >
              {budgetCritical
                ? "Critical budget alert"
                : c.budgetAttention
                  ? "Budget warning"
                  : "Budget notice"}{" "}
              · {budgetAlert.title}
            </p>
            <p className="mt-2 text-sm">{budgetAlert.description}</p>
            <span className="mt-2 block text-xs underline">
              Manage budget settings →
            </span>
          </a>
        )}
        {duplicateAccountTotals(facts) && (
          <p className="mt-2 text-xs text-dash-ink-secondary">
            These totals match the single campaign below.
          </p>
        )}
        {!highlights.length&&!accountRows.length&&<p className="mt-4 text-sm text-dash-ink-secondary">No selected metrics apply to these campaigns. Adjust the metric or campaign selection.</p>}
        <div className="mt-4">
          <MetricHighlights
            metrics={highlights}
            currency={c.currency}
            fresh={c.performanceFresh}
          />
          <div className="mt-4">
            <MetricsTable
              metrics={accountRows}
              currency={c.currency}
              fresh={c.performanceFresh}
            />
          </div>
        </div>
      </details>
      <section
        aria-label="Campaign results"
        className="nre-meta-section rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"
      >
        <h3 className="nre-meta-section-heading"><SectionIcon kind="campaigns"/>Campaign comparisons</h3>
        <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
        {(facts.valueWarning || facts.metricsWarning) && (
          <p className="mt-3 text-sm text-dash-ink-secondary">
            Some metrics are unavailable. Refresh to retry; missing data is
            shown as —.
          </p>
        )}
        {!campaigns.length && <p className="mt-4 text-sm text-dash-ink-secondary">No campaigns had spend in the selected period.</p>}
        {campaigns.map((campaign, index) => {
          const state = comparisonCampaignState(campaign);
          const cards = campaignHighlightMetrics(campaign).filter(m=>includeMetric(m,metricKeys));
          const cardKeys = new Set(cards.map((m) => m.key));
          return (
            <article
              id={`meta-campaign-${c.id}-${index}`}
              key={campaign.id ?? campaign.name}
              className="mt-4 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="break-words text-lg font-semibold text-blue-400">
                    <span className="nre-meta-campaign-label">[Campaign]</span> {campaign.name}
                  </h4>
                  <p className="mt-1 text-xs text-dash-ink-secondary">
                    Goal: {campaign.objective.toLowerCase()}
                  </p>
                </div>
                <PortfolioBadge state={c.performanceFresh ? state : "check"} />
              </div>
              <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
              {!campaign.comparableResults && (
                <p className="mt-3 text-sm text-dash-ink-secondary">
                  The goal or result evidence differs across periods. Results
                  are shown without a favorable/unfavorable rating.
                </p>
              )}
              {metricKeys!==null&&!campaignComparisonMetrics(campaign).some(m=>includeMetric(m,metricKeys))&&<p className="mt-4 text-sm text-dash-ink-secondary">None of the selected metrics apply to this campaign’s objective.</p>}
              <div className="mt-4">
                <MetricHighlights
                  metrics={cards}
                  currency={c.currency}
                  fresh={c.performanceFresh}
                />
              </div>
              <MetricsTable
                metrics={campaignComparisonMetrics(campaign).filter(
                  (m) => !cardKeys.has(m.key) && includeMetric(m,metricKeys),
                )}
                currency={c.currency}
                fresh={c.performanceFresh}
              />

            </article>
          );
        })}
      </section>
    </div>
  );
}
