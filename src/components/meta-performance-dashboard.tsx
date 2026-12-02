"use client";
import { useState } from "react";
import { searchDateRange } from "@/lib/search-console/presentation";
import { isMeaningfulImprovement } from "@/lib/performance-monitor/meaningful-improvement";
import { hasComparisonActivity } from "@/lib/performance-monitor/campaign-activity";
import type { OverviewRow } from "@/lib/agency-overview";
import type {
  CampaignPerformance,
  PerformanceSignal,
} from "@/lib/performance-monitor/facts";
import {
  campaignRank,
  signalObservation,
} from "@/lib/performance-monitor/portfolio";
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
import { signalSummaryLine } from "@/lib/performance-monitor/summary-line";


function SectionIcon({ kind }: {kind: "summary" | "account" | "campaigns"}) {
  return <span aria-hidden="true" className="nre-meta-section-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{kind === "summary" ? <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></> : kind === "account" ? <><path d="M3 21h18M5 21V8h14v13M3 8l9-5 9 5M9 12v5m6-5v5"/></> : <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><path d="M6 14v6h12v-6M12 10v10"/></>}</svg></span>;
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
  return (
    <>
    <div className="mt-3 space-y-3 sm:hidden" aria-label="Metric comparisons">
      {metrics.map(metric => <div key={metric.key} className="rounded-lg border border-dash-border bg-dash-card p-3">
        <p className="text-base font-semibold">{metric.label}</p>
        <div className="mt-2 grid grid-cols-2 gap-3"><p><span className="block text-sm text-dash-ink-secondary">Selected period</span><strong className="mt-1 block text-base tabular-nums">{formatted(metric.current,metric.unit,currency)}</strong></p><p><span className="block text-sm text-dash-ink-secondary">Previous period</span><span className="mt-1 block text-base tabular-nums">{formatted(metric.previous,metric.unit,currency)}</span></p></div>
        <div className="mt-2"><Change metric={metric} fresh={fresh}/></div>
      </div>)}
    </div>
    <div className="mt-3 hidden max-w-full overflow-x-auto sm:block">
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
function Issue({
  campaign,
  signal,
  href,
  fresh,
}: {
  campaign: CampaignPerformance;
  signal: PerformanceSignal;
  href: string;
  fresh: boolean;
}) {
  const observation = signalObservation(campaign, signal);
  const delta = observation
    ? metricChange(
        observation.current,
        observation.previous,
        signal.key.startsWith("cpr") || signal.key === "cost-above-target"
          ? "cpr"
          : signal.key.startsWith("cpc")
            ? "cpc_all"
            : signal.key.startsWith("ctr")
              ? "ctr"
              : signal.key.startsWith("roas")
                ? "roas"
                : "results",
        signal.metric,
        fresh,
      )
    : null;
  return (
    <a
      href={href}
      className="block rounded-xl border border-dash-border bg-dash-bg p-4 hover:bg-dash-card"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{signal.metric}</span>
          {delta && (
            <span className="text-sm font-semibold text-dash-ink-secondary">
              {delta.label}
              {observation?.reference === "target" ? " vs target" : ""}
            </span>
          )}
          <span className="text-xs text-dash-ink-secondary">
            {signal.key === "results-stopped-7d"
              ? "Last 7 days vs previous 7 days"
              : observation?.reference === "target"
                ? "Compared to saved target"
                : "Compared to previous period"}
          </span>
        </div>
        <span
          className={`ml-auto shrink-0 rounded-full border px-2 py-1 text-xs font-semibold ${!fresh ? "border-dash-border text-dash-ink-secondary" : signal.tone === "critical" ? "border-red-400/40 text-red-400" : signal.tone === "warning" ? "border-amber-400/40 text-amber-400" : "border-emerald-400/40 text-emerald-400"}`}
        >
          {!fresh
            ? "Saved change"
            : signal.tone === "critical"
              ? "Critical"
              : signal.tone === "warning"
                ? "Review"
                : "Strong performance"}
        </span>
      </div>
      <p className="mt-2 break-words text-sm font-semibold text-dash-ink">
        <span className="nre-meta-campaign-label">[Campaign]</span> {campaign.name}
      </p>
      <p className="mt-1 text-sm text-dash-ink-secondary">
        {signalSummaryLine(campaign, signal)}
      </p>
      <span className="mt-2 block text-xs font-medium underline underline-offset-4">
        Review campaign ↓
      </span>
    </a>
  );
}
function RecentGains({ items, clientId, currency }: { items: { campaign: CampaignPerformance; signal: PerformanceSignal; index: number }[]; clientId: string; currency: string }) {
  const groups = new Map<number, typeof items>();
  for (const item of items) groups.set(item.index, [...(groups.get(item.index) ?? []), item]);
  return <section aria-label="Recent performance gains" className="nre-meta-gains mt-5 border-t border-dash-border pt-4">


    <div className={`mt-3 grid gap-3 ${groups.size > 1 ? "lg:grid-cols-2" : ""}`}>
      {[...groups].map(([index, entries]) => <article key={index} className="rounded-xl border border-dash-border bg-dash-card p-4">
        <a href={`#meta-campaign-${clientId}-${index}`} className="block break-words text-base font-semibold hover:underline"><span className="nre-meta-campaign-label">[Campaign]</span> {entries[0].campaign.name}</a>
        <ul className={`mt-3 divide-y divide-dash-border ${groups.size === 1 ? "grid gap-x-5 sm:grid-cols-2" : ""}`}>{entries.map(({campaign, signal}) => {
          const observation = signalObservation(campaign, signal);
          return <li key={signal.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div><p className="text-base font-medium">{signal.metric}</p>{observation && <p className="mt-1 text-sm text-dash-ink-secondary"><span className="sr-only">Previous: </span>{formatted(observation.previous, observation.unit === "number" ? undefined : observation.unit, currency)} <span aria-hidden="true">→</span><span className="sr-only"> Selected: </span> {formatted(observation.current, observation.unit === "number" ? undefined : observation.unit, currency)}</p>}</div>
            <span className="nre-meta-gain-change inline-flex rounded-lg border px-2.5 py-1 text-base font-bold tabular-nums">{signal.change! > 0 ? "+" : "−"}{Math.abs(signal.change!).toLocaleString("en-US", { maximumFractionDigits: 1 })}%</span>
          </li>;
        })}</ul>
      </article>)}
    </div>
  </section>;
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

export function MetaPerformanceDashboard({
  client: c,
}: {
  client: OverviewRow;
}) {
  const [showAll, setShowAll] = useState(false);
  const facts = c.performance?.facts
    ? evaluatePerformanceFacts({
        ...c.performance.facts,
        empty: !c.performance.facts.campaigns.some(hasComparisonActivity),
        campaigns: c.performance.facts.campaigns.filter(hasComparisonActivity),
      })
    : undefined;
  if (!facts) return null;
  const highlights = accountHighlightMetrics(facts);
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
  const changes = campaigns.flatMap((campaign, index) =>
    campaign.signals.map((signal) => ({ campaign, signal, index })),
  );
  const issues = changes
    .filter((s) => s.signal.tone !== "positive")
    .sort(
      (a, b) =>
        Number(b.signal.tone === "critical") -
        Number(a.signal.tone === "critical"),
    );
  const improvements = c.performanceFresh
    ? changes.filter(({ campaign, signal }) =>
        isMeaningfulImprovement(campaign, signal),
      )
    : [];
  const urgent = new Set(
    issues.filter((s) => s.signal.tone === "critical").map((s) => s.index),
  ).size;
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
  const unassessed = campaigns.some((c) =>
    ["insufficient", "no-delivery"].includes(comparisonCampaignState(c)),
  );
  const issueCard = ({ campaign, signal, index }: (typeof changes)[number]) => (
    <Issue
      key={`${index}-${signal.key}`}
      campaign={campaign}
      signal={signal}
      href={`#meta-campaign-${c.id}-${index}`}
      fresh={c.performanceFresh}
    />
  );
  return (
    <div className="mt-5 space-y-6">

      <section
        aria-label="Performance summary"
        className={`nre-meta-section rounded-2xl border p-4 sm:p-5 ${budgetCritical || (urgent && c.performanceFresh) ? "border-dash-border border-l-4 border-l-red-400 bg-dash-bg" : (issues.length && c.performanceFresh) || budgetAlert?.tone === "warning" ? "border-dash-border border-l-4 border-l-amber-400 bg-dash-bg" : "border-dash-border bg-dash-bg"}`}
      >
        <h3 className="nre-meta-section-heading"><SectionIcon kind="summary"/>Comparison summary</h3>
        <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
        <p className="mt-3 text-lg font-semibold">
          {budgetAlert &&
          budgetAlert.tone !== "neutral" &&
          (!c.performanceFresh || (budgetCritical ? !urgent : !issues.length))
            ? budgetAlert!.title
            : !c.performanceFresh
              ? "Refresh to review current changes"
              : urgent
                ? `${urgent} campaign${urgent === 1 ? " needs" : "s need"} urgent review${budgetCritical ? " · budget alert" : ""}`
                : issues.length
                  ? `${issues.length} change${issues.length === 1 ? "" : "s"} need${issues.length === 1 ? "s" : ""} review`
                  : !campaigns.length
                    ? "No spend in the selected period"
                    : unassessed
                      ? "Results and efficiency overview"
                      : improvements.length
                        ? `${improvements.length} performance gain${improvements.length === 1 ? "" : "s"}`
                        : "No material changes detected"}
        </p>
        {!c.performanceFresh && (
          <p className="mt-2 text-sm text-dash-ink-secondary">
            These are saved figures. Refresh before making decisions.
          </p>
        )}
        {budgetAlert && budgetAlert.tone !== "neutral" && (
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
        {!!issues.length && (
          <div className="mt-4 space-y-3">
            {(showAll ? issues : issues.slice(0, 3)).map(issueCard)}
          </div>
        )}
        {issues.length > 3 && (
          <button
            type="button"
            className="mt-3 text-sm underline"
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? "Show fewer issues" : `Show all ${issues.length} issues`}
          </button>
        )}
        {!!improvements.length && (
          <RecentGains items={improvements} clientId={c.id} currency={c.currency}/>
        )}
      </section>
      <details
        key={`${c.id}:${campaigns.length === 1}`}
        open={campaigns.length !== 1}
        aria-label="Account metrics"
        className="nre-meta-section rounded-2xl border border-blue-400/25 bg-dash-bg p-4 sm:p-5"
      >
        <summary className="nre-meta-section-heading cursor-pointer list-none [&::-webkit-details-marker]:hidden"><SectionIcon kind="account"/><h3>Account totals</h3><span aria-hidden="true" className="ml-auto text-base">⌄</span></summary>
        <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
        {duplicateAccountTotals(facts) && (
          <p className="mt-2 text-xs text-dash-ink-secondary">
            These totals match the single campaign below.
          </p>
        )}
        <div className="mt-4">
          <MetricHighlights
            metrics={highlights}
            currency={c.currency}
            fresh={c.performanceFresh}
          />
          <div className="mt-4">
            <MetricsTable
              metrics={remainingAccountMetrics(facts)}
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
        {campaigns.map((campaign, index) => {
          const state = comparisonCampaignState(campaign);
          const cards = campaignHighlightMetrics(campaign);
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
              <div className="mt-4">
                <MetricHighlights
                  metrics={cards}
                  currency={c.currency}
                  fresh={c.performanceFresh}
                />
              </div>
              <MetricsTable
                metrics={campaignComparisonMetrics(campaign).filter(
                  (m) => !cardKeys.has(m.key),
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
