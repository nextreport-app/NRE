import type {MetaReportSelection} from "./meta-report-content/selection";
import { computeMtdRangeIso } from "./date-range";
import type { DateSelection } from "../validators/report-wizard";
import type { DateRangeIso } from "./date-range";
import { computeWeeklyRangeOptions } from "./date-range";
import { computeLastNDaysIsoRange } from "./api-date-range";
import { historicalPeriods, previousCompleteMonth, reportCalendarYesterday, reportPeriodAnchor, selectedSinglePeriod } from "./report-period-selection";
import { comparisonPresetPeriods } from "./comparison-period-selection";
export interface MetaApiReportSelection {
  reportSelection?: MetaReportSelection;
  reportType?: string;
  includePreviousMonthComparison?: boolean;
  anchorToSelection?: boolean;
  dateSelection?: DateSelection;
  comparisonPeriodA?: DateRangeIso;
  comparisonPeriodB?: DateRangeIso;
  historicalMonthCount?: number;
}
/** Same account calendar/period rules as CSV; weekly additionally needs its rolling chart window. */
export function metaApiImportRange(selection: MetaApiReportSelection, now: Date, timezone: string): { sinceIso: string; untilIso: string } {
  const type = selection.reportType ?? "WEEKLY";
  const yesterday = reportCalendarYesterday(now, timezone);
  const custom = selection.dateSelection?.mode === "custom" ? { startIso: selection.dateSelection.customStart ?? "", endIso: selection.dateSelection.customEnd ?? "" } : undefined;
  let ranges: DateRangeIso[];
  if(selection.reportSelection){
    if(!custom)throw Error("Choose the reporting period for this report.");
    ranges=[custom];
  } else if (type === "WEEKLY") {
    // A dashboard import must never pull in activity after the selected end.
    // The API coverage end also drives the calendar used by preview, verification and generation.
    // Validate against real yesterday below, before any call to Meta.
    const clock = selection.anchorToSelection && custom && Number.isFinite(Date.parse(custom.endIso + "T12:00:00Z"))
      ? reportPeriodAnchor(custom.endIso, timezone) : now;
    const rolling = computeLastNDaysIsoRange(clock, timezone, 30);
    const weekly = computeWeeklyRangeOptions([], now, timezone);
    const range = custom ?? (selection.dateSelection?.mode === "prev7" ? weekly.prev7 : selection.dateSelection?.mode === "last14" ? weekly.last14 : weekly.last7);
    ranges = [{ startIso: rolling.sinceIso, endIso: rolling.untilIso }, range, computeMtdRangeIso([], clock, timezone)];
    if (selection.includePreviousMonthComparison) ranges.push(previousCompleteMonth(clock, timezone));
  } else if (type === "MONTHLY" || type === "DAILY") {
    ranges = [selectedSinglePeriod(type, selection.dateSelection, now, timezone)!];
  } else if (type === "HISTORICAL") {
    ranges = historicalPeriods(selection.historicalMonthCount ?? 3, custom?.endIso.slice(0, 7), !!custom, now, timezone);
  } else if (type === "COMPARISON") {
    const defaults = comparisonPresetPeriods("thisWeek", now, timezone);
    ranges = [selection.comparisonPeriodA ?? defaults.periodA, selection.comparisonPeriodB ?? defaults.periodB];
  } else if (type === "DAY_BREAKDOWN") {
    ranges = [custom ?? computeWeeklyRangeOptions([], now, timezone).last7];
  } else throw new Error("Choose a supported Meta report type.");
  for (const range of ranges) {
    const valid = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(Date.parse(iso + "T00:00:00Z")) && new Date(iso + "T00:00:00Z").toISOString().slice(0, 10) === iso;
    if (!valid(range.startIso) || !valid(range.endIso) || range.startIso > range.endIso || range.endIso > yesterday) throw new Error("Choose valid reporting dates ending yesterday or earlier in the ad account timezone.");
  }
  const sinceIso = ranges.map(range => range.startIso).sort()[0];
  const untilIso = ranges.map(range => range.endIso).sort().at(-1)!;
  if ((Date.parse(untilIso) - Date.parse(sinceIso)) / 86400000 > 366) throw new Error("API imports support a maximum span of 12 months. Choose a shorter range.");
  return { sinceIso, untilIso };
}
