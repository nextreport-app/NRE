"use client";
import { formatClientCalendarRange } from "@/lib/client-date-format";
import { useState } from "react";
import { csvReportingCalendar } from "@/lib/nre/csv-reporting-calendar";
import { useWizardContext } from "../wizard-context";
import { WizardDateRangeFields } from "./wizard-date-picker";
import { comparisonPeriodDescription } from "@/lib/nre/comparison-period-description";
import { reportCalendarYesterday } from "@/lib/nre/report-period-selection";
function formatIsoRange(range: { startIso: string; endIso: string }, currency?: string) {
  if (currency) return formatClientCalendarRange(range.startIso, range.endIso, currency);
  if (range.startIso > range.endIso) return `${range.startIso} – ${range.endIso}`;
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).formatRange(new Date(range.startIso + "T12:00:00Z"), new Date(range.endIso + "T12:00:00Z"));
}

export function ComparisonPeriodControls({ stage }: { stage: "import" | "generate" }) {
  const w = useWizardContext();
  const [datesExpanded, setDatesExpanded] = useState(false);
  const editing = stage === "import" || datesExpanded;
  const a = w.comparisonPeriodA, b = w.comparisonPeriodB;
  const now = csvReportingCalendar(w.dataSourceMode === "api" && w.step === 1 ? null : w.dateBounds, new Date(), w.clientTimezone).now;
  const max = reportCalendarYesterday(now, w.clientTimezone);
  const complete = !!(a?.startIso && a.endIso && b?.startIso && b.endIso);
  const invalid = complete && (a!.startIso > a!.endIso || b!.startIso > b!.endIso || a!.endIso > max || b!.endIso > max);
  const description = complete && !invalid ? comparisonPeriodDescription(a!, b!, now, w.clientTimezone) : null;
  const first = complete ? [a!.startIso, b!.startIso].sort()[0] : "";
  const last = complete ? [a!.endIso, b!.endIso].sort().at(-1)! : "";
  return <section className="space-y-4 rounded-xl border border-dash-border bg-dash-card p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold text-dash-ink">{stage === "import" ? "Which periods would you like to compare?" : "Comparison periods"}</h3><p className="mt-1 text-xs text-dash-ink-secondary">{description?.comparisonLabel ?? "Period A is compared with Period B using the same metrics."}</p></div>{stage === "generate" && <button type="button" aria-expanded={datesExpanded} onClick={() => setDatesExpanded(value => !value)} className="text-sm font-medium text-dash-accent hover:underline">{datesExpanded ? "Hide date options" : "Change dates"}</button>}</div>
    {editing && <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">{([{ value: "thisWeek", days: 7 }, { value: "last15", days: 15 }, { value: "last30", days: 30 }] as const).map(option => <button key={option.value} type="button" aria-label={`Last ${option.days} days vs previous ${option.days} days`} aria-pressed={w.comparisonPreset === option.value} onClick={() => w.handleComparisonPresetSelect(option.value)} className={`min-w-0 rounded-lg border px-2 py-2.5 text-xs font-medium sm:px-3 sm:text-sm ${w.comparisonPreset === option.value ? "border-dash-accent bg-dash-accent text-[#0b1728]" : "border-dash-border text-dash-ink hover:bg-dash-bg"}`}>Last {option.days} days</button>)}</div>
      <button type="button" aria-pressed={w.comparisonPreset === "custom"} onClick={() => w.handleComparisonPresetSelect("custom")} className={`rounded-lg border px-3 py-2 text-xs font-medium ${w.comparisonPreset === "custom" ? "border-dash-accent bg-dash-accent text-[#0b1728]" : "border-dash-border text-dash-ink hover:bg-dash-bg"}`}>Custom date range</button>
    </div>}
    <div className="grid gap-4 sm:grid-cols-2">{([{ label: "Period A", range: a, update: w.updateComparisonPeriodA }, { label: "Period B", range: b, update: w.updateComparisonPeriodB }]).map(item => <div key={item.label} className="space-y-2 rounded-lg border border-dash-border bg-dash-bg/40 p-3"><p className="text-xs font-semibold text-dash-ink-secondary">{item.label}</p>{editing && w.comparisonPreset === "custom" ? <WizardDateRangeFields timezone={w.clientTimezone} minIso={w.dataSourceMode==="api"&&w.step===1?undefined:w.dateBounds?.minIso} currency={w.clientCurrency} startIso={item.range?.startIso ?? ""} endIso={item.range?.endIso ?? ""} maxIso={max} onStartChange={iso => item.update("startIso", iso)} onEndChange={iso => item.update("endIso", iso)} /> : <p className="text-sm text-dash-ink">{item.range?.startIso && item.range.endIso ? formatIsoRange(item.range, w.clientCurrency) : "Choose dates on Import"}</p>}</div>)}</div>
    {invalid && <p role="alert" className="text-sm text-red-400">Choose valid date ranges ending no later than the latest available reporting day.</p>}
    {editing && complete && !invalid && <p className="text-xs leading-relaxed text-dash-ink-secondary">{w.dataSourceMode === "api" ? "Meta data needed:" : "CSV coverage needed:"} {formatIsoRange({ startIso: first, endIso: last }, w.clientCurrency)}. {w.dataSourceMode === "api" ? "Daily data will be fetched for both periods." : "Export one CSV with Day-wise breakdown covering both periods."}</p>}
  </section>;
}
