"use client";

import { computeWeeklyRangeOptions } from "@/lib/nre/date-range";
import { csvReportingCalendar } from "@/lib/nre/csv-reporting-calendar";
import { reportCalendarYesterday } from "@/lib/nre/report-period-selection";
import { useWizardContext } from "../wizard-context";
import { normalizeSavedDateSelection } from "./normalize-date-selection";
import { DateRangePicker } from "@/components/date-range-picker";

export function WeeklyPeriodControls() {
  const w = useWizardContext();
  const importingApi = w.dataSourceMode === "api" && w.step === 1;
  const calendar = csvReportingCalendar(importingApi ? null : w.dateBounds, new Date(), w.clientTimezone);
  const options = importingApi || !w.weeklyOptions
    ? computeWeeklyRangeOptions([], calendar.now, w.clientTimezone)
    : w.weeklyOptions;
  // Older saved presets remain visible as their equivalent custom range.
  const selection = normalizeSavedDateSelection({ mode: w.dateMode, customStart: w.customStart, customEnd: w.customEnd }, options);
  const custom = selection.mode === "custom";
  const range = custom
    ? { startIso: selection.customStart ?? "", endIso: selection.customEnd ?? "" }
    : options.last7;

  const selectedDays = Math.round((Date.parse(`${range.endIso}T00:00:00Z`) - Date.parse(`${range.startIso}T00:00:00Z`)) / 86_400_000) + 1;
  const periodLabel = Number.isFinite(selectedDays) && selectedDays > 0
    ? range.endIso === calendar.yesterday
      ? `Last ${selectedDays} ${selectedDays === 1 ? "Day" : "Days"}`
      : `${selectedDays} ${selectedDays === 1 ? "day" : "days"} selected`
    : "Choose reporting dates";

  return <section aria-label="Weekly report period" className="nre-weekly-period-panel space-y-3 rounded-lg border border-dash-border bg-dash-card p-4">
    <div className="rounded-md text-sm font-semibold text-dash-ink">
      <span className="min-w-0">Weekly report period
      <span aria-live="polite" className="mt-1 block font-normal text-dash-ink-secondary">{periodLabel}</span>
      </span>
    </div>
    <DateRangePicker label="Reporting date range" timezone={w.clientTimezone} value={range}
      minIso={importingApi ? undefined : w.dateBounds?.minIso}
      maxIso={importingApi ? reportCalendarYesterday(new Date(), w.clientTimezone) : calendar.endIso}
      maxDays={366} applyLabel="Apply dates"
      note={importingApi?"Completed reporting days · up to 366 days per range.":"Choose dates covered by your uploaded CSV."}
      onApply={next=>{w.editDateMode("custom");w.editCustomStart(next.startIso);w.editCustomEnd(next.endIso);}} />
    {w.customRangeError && <p role="alert" className="text-sm text-red-400">{w.customRangeError}</p>}
    {w.needsLongRangeConfirm && <div className="rounded-lg border border-dash-border p-3">
      <p className="text-sm text-dash-ink-secondary">This report covers more than seven days. Use this reporting period?</p>
      <button type="button" onClick={() => w.setLongRangeConfirmed(true)} className="mt-3 rounded-md bg-dash-accent px-3 py-2 text-sm font-semibold text-[#0b1728]">Confirm reporting period</button>
    </div>}
  </section>;
}
