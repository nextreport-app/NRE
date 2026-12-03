"use client";
/* eslint-disable @next/next/no-img-element -- Signed Meta CDN previews load directly, without server image optimization. */
import type {DrilldownResponse} from '@/lib/performance-monitor/drilldown';
import {campaignComparisonMetrics,campaignHighlightMetrics} from '@/lib/performance-monitor/dashboard-metrics';
import {includeMetric} from '@/lib/performance-monitor/explorer';
import {MetricHighlights,MetricsTable} from './meta-comparison-metrics';
export function MetaSelectedEntities({data,keys,currency}:{data:DrilldownResponse;keys:string[]|null;currency:string}) {
 return (<div className="mt-4 space-y-4">{data.entities.map(entity=>{const all=campaignComparisonMetrics(entity.comparison).filter(metric=>includeMetric(metric,keys)),cards=campaignHighlightMetrics(entity.comparison).filter(metric=>includeMetric(metric,keys)),cardKeys=new Set(cards.map(metric=>metric.key)),remaining=all.filter(metric=>!cardKeys.has(metric.key));return <div key={entity.id} className="nre-meta-entity rounded-xl border border-dash-border bg-dash-bg p-3 sm:p-4">
     <div className="nre-meta-entity-header flex flex-wrap items-start gap-3">{data.level==='ad'&&(entity.thumbnailUrl?<a href={entity.thumbnailUrl} target="_blank" rel="noopener noreferrer" className="shrink-0" aria-label={`Open creative preview for ${entity.name}`}><img src={entity.thumbnailUrl} alt={`Creative for ${entity.name}`} width={72} height={72} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-[72px] w-[72px] rounded-lg border border-dash-border object-cover"/></a>:<div aria-label="Creative preview unavailable" className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-lg border border-dash-border text-xs text-dash-ink-secondary">No preview</div>)}
      <div className="nre-meta-entity-heading min-w-0 flex-1"><p className="break-words text-base font-bold">[{data.level==='ad'?'Ad':'Ad set'}] {entity.name}</p>{entity.previousName&&<p className="mt-1 break-words text-sm text-dash-ink-secondary">Previous-period label: {entity.previousName}</p>}<p className="mt-1 text-sm text-dash-ink-secondary">Result type: {entity.comparison.objective==='RESULTS'?'Unavailable':entity.comparison.objective.toLowerCase()}</p><p className="mt-1 text-xs text-dash-ink-secondary">{data.level==='ad'?'Ad':'Ad set'} ID: {entity.id}</p>{entity.status&&<p className="mt-1 text-sm">Current status: <strong>{entity.status.toLowerCase().replaceAll('_',' ')}</strong></p>}{entity.comparison.current.spend===0&&<p className="mt-1 text-sm text-dash-ink-secondary">No spend in selected period</p>}</div>
     </div>
     <div className="mt-3"><MetricHighlights metrics={cards} currency={currency} fresh={true}/></div>
     {remaining.length>0&&<details className="mt-3"><summary className="min-h-8 cursor-pointer text-sm font-semibold">More comparison metrics</summary><MetricsTable metrics={remaining} currency={currency} fresh={true}/></details>}
     {!all.length&&<p className="mt-3 text-sm text-dash-ink-secondary">No selected metrics apply to this goal. Adjust the metrics in customization to see other metrics.</p>}
    </div>;})}</div>);
}
