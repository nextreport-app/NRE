"use client";
import { MetaInvestigationWorkspace } from "./meta-investigation-workspace";
import { CampaignPerformanceSummary } from "./campaign-performance-summary";
import { searchDateRange } from "@/lib/search-console/presentation";
import { hasComparisonActivity } from "@/lib/performance-monitor/campaign-activity";
import type { OverviewRow } from "@/lib/agency-overview";
import type {ReactNode} from "react";
import { evaluatePerformanceFacts } from "@/lib/performance-monitor/decision";
import {
  budgetAlertPresentation,
  budgetWindow,
} from "@/lib/budget-monitor-facts";
import {
  remainingAccountMetrics,
  accountHighlightMetrics,
  campaignComparisonMetrics,
  campaignHighlightMetrics,
  duplicateAccountTotals,
  comparisonCampaignState,
} from "@/lib/performance-monitor/dashboard-metrics";
import {MetricHighlights,MetricsTable} from "./meta-comparison-metrics";
import { PortfolioBadge } from "./portfolio-board";
import {MetaDashboardExplorer,type MetaDateControls} from "./meta-dashboard-explorer";
import {MetaPerformanceInsights} from "./meta-performance-insights";
import {includeMetric} from "@/lib/performance-monitor/explorer";
import type {PerformanceFacts} from "@/lib/performance-monitor/facts";


function SectionIcon({ kind }: {kind: "account" | "campaigns"}) {
  return <span aria-hidden="true" className="nre-meta-section-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{kind === "account" ? <><path d="M3 21h18M5 21V8h14v13M3 8l9-5 9 5M9 12v5m6-5v5"/></> : <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><path d="M6 14v6h12v-6M12 10v10"/></>}</svg></span>;
}

function SectionComparisonDates({ current, previous, timezone, custom = false }: { current: { startIso: string; endIso: string }; previous: { startIso: string; endIso: string }; timezone: string; custom?: boolean }) {
  const days = Math.round((Date.parse(current.endIso)-Date.parse(current.startIso))/86400000)+1;
  return <div className="nre-meta-dates my-3 rounded-lg border border-dash-border p-3"><p className="text-base font-semibold">{custom ? "Selected" : "Last"} {days} {days === 1 ? "day" : "days"} vs previous {days} {days === 1 ? "day" : "days"}</p><div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm"><p><span className="mr-2 text-dash-ink-secondary">Selected</span><strong>{searchDateRange(current)}</strong></p><p><span className="mr-2 text-dash-ink-secondary">Previous</span><strong>{searchDateRange(previous)}</strong></p><p className="text-xs text-dash-ink-secondary">{timezone}</p></div></div>;
}

export function MetaPerformanceDashboard({client,dateControls,onRefreshComparison}:{client:OverviewRow;dateControls?:MetaDateControls;onRefreshComparison?:()=>Promise<void>}) {
  if(!client.performance?.facts)return <>{typeof dateControls==='function'?dateControls({beforeSave:async()=>true,busy:false,disabled:false,dirty:false,resetControl:null}):dateControls}</>;
  return <MetaDashboardExplorer key={`${client.id}:${client.adsManagerUrl??""}`} client={client} dateControls={dateControls}>{(facts,metricKeys,scope,sourceCheckedAt,details)=><MetaPerformanceContent onRefreshComparison={onRefreshComparison} client={client} sourceFacts={facts} metricKeys={metricKeys} scope={scope} sourceCheckedAt={sourceCheckedAt} renderCampaignDetails={details}/>}</MetaDashboardExplorer>;
}
export function MetaPerformanceContent({client:c,sourceFacts,metricKeys,scope,sourceCheckedAt,renderCampaignDetails,onRefreshComparison}:{client:OverviewRow;sourceFacts:PerformanceFacts;metricKeys:string[]|null;scope:string;sourceCheckedAt?:string;renderCampaignDetails?:(id:string)=>ReactNode;onRefreshComparison?:()=>Promise<void>}) {
  const facts = sourceFacts
    ? evaluatePerformanceFacts({
        ...sourceFacts,
        empty: !sourceFacts.campaigns.some(hasComparisonActivity),
        campaigns: sourceFacts.campaigns.filter(hasComparisonActivity),
      })
    : undefined;
  if (!facts) return null;
  const fresh = c.performanceFresh && sourceCheckedAt===c.performance?.checkedAt;
  const highlights = accountHighlightMetrics(facts).filter(m=>includeMetric(m,metricKeys));
  const accountRows = remainingAccountMetrics(facts).filter(m=>includeMetric(m,metricKeys));
  const campaigns = facts.campaigns.filter(campaign => campaign.current.spend > 0).sort((a,b)=>b.current.spend-a.current.spend||(a.id??a.name).localeCompare(b.id??b.name));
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
    <div className="mt-4 space-y-4">

      <details
        key={c.id}
        open
        aria-label="Account metrics"
        className="nre-meta-section rounded-2xl border border-blue-400/25 bg-dash-bg p-3 sm:p-4"
      >
        <summary className="nre-meta-section-heading cursor-pointer list-none [&::-webkit-details-marker]:hidden"><SectionIcon kind="account"/><h3>{scope}</h3><span aria-hidden="true" className="ml-auto text-base">⌄</span></summary>
        <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
        {!fresh && (
          <p className="mt-2 text-sm text-dash-ink-secondary">
            These are saved figures. Update before making decisions.
          </p>
        )}
        {scope === "Account totals" && budgetAlert && budgetAlert.tone !== "neutral" && (
          <a
            href={`#meta-budget-${c.id}`}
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
              Review budget & pacing →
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
            fresh={fresh}
          />
          <div className="mt-4">
            <MetricsTable
              metrics={accountRows}
              currency={c.currency}
              fresh={fresh}
            />
          </div>
        </div>
      </details>


      {c.performance?.config.metaAdAccountId && (
        <MetaInvestigationWorkspace
          key={`${c.id}:${c.performance.config.metaAdAccountId}`}
          clientId={c.id}
          sourceKey={c.performance.config.metaAdAccountId.replace(/^act_/, "")}
          facts={sourceFacts}
          checkedAt={sourceCheckedAt}
          currency={c.currency}
          timezone={c.timezone}
          fresh={fresh}
          onRefreshComparison={onRefreshComparison}
        />
      )}

      <section
        aria-label="Campaign results"
        className="nre-meta-section rounded-2xl border border-dash-border bg-dash-bg p-3 sm:p-4"
      >
        <h3 className="nre-meta-section-heading"><SectionIcon kind="campaigns"/>Campaign comparisons</h3>
        {(facts.valueWarning || facts.metricsWarning) && (
          <p className="mt-3 text-sm text-dash-ink-secondary">
            Some metrics are unavailable. Update to retry; missing data is
            shown as —.
          </p>
        )}
        {!campaigns.length && <p className="mt-4 text-sm text-dash-ink-secondary">No campaigns had spend in the selected period. Change the Meta Ads date range above to compare another period.</p>}
        {campaigns.map((campaign, index) => {
          const state = comparisonCampaignState(campaign);
          const cards = campaignHighlightMetrics(campaign).filter(m=>includeMetric(m,metricKeys));
          const cardKeys = new Set(cards.map((m) => m.key));
          return (
            <article
              id={`meta-campaign-${c.id}-${index}`}
              key={campaign.id ?? campaign.name}
              className="mt-4 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-bg p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 basis-full [overflow-wrap:anywhere] sm:flex-1">
                  <h4 className="text-lg font-semibold text-blue-400">
                    <span className="nre-meta-campaign-label">[Campaign]</span> {campaign.name}
                  </h4>
                  <p className="mt-1 text-xs text-dash-ink-secondary">
                    Goal: {campaign.objective.toLowerCase()}
                  </p>
                </div>
                <PortfolioBadge state={fresh ? state : "check"} />
              </div>
              <SectionComparisonDates current={facts.periodA} previous={facts.periodB} timezone={c.timezone} custom={!!c.performance?.config?.performanceCustomStart}/>
              {metricKeys!==null&&!campaignComparisonMetrics(campaign).some(m=>includeMetric(m,metricKeys))&&<p className="mt-4 text-sm text-dash-ink-secondary">None of the selected metrics apply to this campaign’s objective.</p>}
              <div className="mt-4">
                <MetricHighlights
                  metrics={cards}
                  currency={c.currency}
                  fresh={fresh}
                />
              </div>
              <MetricsTable
                metrics={campaignComparisonMetrics(campaign).filter(
                  (m) => !cardKeys.has(m.key) && includeMetric(m,metricKeys),
                )}
                currency={c.currency}
                fresh={fresh}
              />

              <CampaignPerformanceSummary facts={facts} campaign={campaign} currency={c.currency} fresh={fresh} checkedAt={sourceCheckedAt}/>
              {campaign.id&&renderCampaignDetails?.(campaign.id)}
            </article>
          );
        })}
      </section>
      {campaigns.length > 0 && <MetaPerformanceInsights onRefreshComparison={onRefreshComparison} clientId={c.id} currency={c.currency} timezone={c.timezone} checkedAt={sourceCheckedAt} campaignIds={scope==="Account totals"?null:sourceFacts.campaigns.map(row=>row.id!).filter(Boolean)} metricKeys={metricKeys} sourceCurrent={c.performanceFresh&&sourceCheckedAt===c.performance?.checkedAt} period={facts.periodA} kinds={["trends","placements","creatives"]} campaigns={campaigns.flatMap(row=>row.id&&/^\d+$/.test(row.id)?[{id:row.id,name:row.name}]:[])}/>}
    </div>
  );
}
