import { storedReportDateToIso } from "../client-date-format";
import {
  previousCompleteMonth,
  reportCalendarYesterday,
} from "../nre/report-period-selection";
import { gscDateBounds, shift } from "../search-console/model";
import { isLaunchReportTypeEnabled } from "../meta-launch-scope";
import { normalizedTaskReportType } from "../report-reminders/completion-matching";
import type { MetaReportSelection } from "../nre/meta-report-content/selection";
export const ROUTINE_SOURCES = [
  { value: "META", label: "Meta Ads" },
  { value: "GA4", label: "Google Analytics 4" },
  { value: "SEARCH_CONSOLE", label: "Google Search Console" },
] as const;
export const META_ROUTINE_TYPES = [
  { value: "WEEKLY", label: "Weekly overview" },
  { value: "MONTHLY", label: "Monthly report" },
  { value: "COMPARISON", label: "Compare two periods" },
  { value: "DAY_BREAKDOWN", label: "Daily report" },
  { value: "BREAKDOWN", label: "Audience breakdown" },
  { value: "CREATIVE", label: "Creative performance" },
] as const;
export function routineAvailable(source: string, type: string) {
  if (source === "GA4" || source === "SEARCH_CONSOLE")
    return type === "WEBSITE";
  if (source !== "META") return false;
  return (
    source === "META" &&
    (isLaunchReportTypeEnabled(type) ||
      type === "BREAKDOWN" ||
      type === "CREATIVE")
  );
}
export function routineTypes(source: string) {
  return source === "META"
    ? META_ROUTINE_TYPES
    : [
        {
          value: "WEBSITE",
          label:
            source === "SEARCH_CONSOLE"
              ? "Search performance"
              : "Website analytics",
        },
      ];
}
export function routineWizardSetup(type: string): {
  reportType:
    | "WEEKLY"
    | "MONTHLY"
    | "COMPARISON"
    | "DAY_BREAKDOWN"
    | "HISTORICAL";
  reportSelection: MetaReportSelection | null;
} | null {
  if (type === "CREATIVE")
    return { reportType: "WEEKLY", reportSelection: { kind: "CREATIVE" } };
  if (type === "BREAKDOWN")
    return {
      reportType: "WEEKLY",
      reportSelection: { kind: "BREAKDOWN", dimension: "age" },
    };
  const normalized = type === "DAILY" ? "DAY_BREAKDOWN" : type;
  return [
    "WEEKLY",
    "MONTHLY",
    "COMPARISON",
    "DAY_BREAKDOWN",
    "HISTORICAL",
  ].includes(normalized)
    ? {
        reportType: normalized as
          | "WEEKLY"
          | "MONTHLY"
          | "COMPARISON"
          | "DAY_BREAKDOWN"
          | "HISTORICAL",
        reportSelection: null,
      }
    : null;
}
type DueWindow = {
  cadence: string;
  nextDueAt: Date | string;
  timezone: string;
  intervalDays: number;
};
export function dashboardWindow(
  source: string,
  task: DueWindow,
  now = new Date(),
) {
  if (source !== "GA4" && source !== "SEARCH_CONSOLE") return null;
  const due = new Date(task.nextDueAt);
  const end = reportCalendarYesterday(due, task.timezone);
  const days =
    task.cadence === "FORTNIGHTLY"
      ? 14
      : task.cadence === "CUSTOM"
        ? task.intervalDays
        : 7;
  const range = ["MONTHLY", "MONTHLY_FIXED"].includes(task.cadence)
    ? previousCompleteMonth(due, task.timezone)
    : { startIso: shift(end, 1 - days), endIso: end };
  const bounds = source === "SEARCH_CONSOLE" ? gscDateBounds(now) : null;
  const latest = bounds?.maxDate ?? reportCalendarYesterday(now, task.timezone);
  const size =
    Math.round(
      (Date.parse(range.endIso) - Date.parse(range.startIso)) / 86400000,
    ) + 1;
  const notice =
    size > 90 || (bounds && shift(range.startIso, -size) < bounds.minDate)
      ? "Outside the dashboard range. Choose a shorter or more recent period."
      : range.endIso > latest
        ? (bounds
            ? "Search data is delayed. Latest available day is "
            : "This period is still in progress. Latest complete day is ") +
          latest +
          "."
        : "";
  return { ...range, notice };
}
/** A saved Google report can only satisfy the exact period on the task. */
export function matchesDashboardPeriod(
  range: { startIso: string; endIso: string } | null | undefined,
  report: { weekStart?: string | null; weekEnd?: string | null },
) {
  if (!range) return true;
  const iso = (value?: string | null) =>
    value ? (storedReportDateToIso(value) ?? value) : null;
  return (
    iso(report.weekStart) === range.startIso &&
    iso(report.weekEnd) === range.endIso
  );
}
export function routinePrepareHref(
  clientId: string,
  source: string,
  type: string,
  task?: DueWindow,
  now = new Date(),
) {
  if (!routineAvailable(source, type)) return null;
  if (source !== "META") {
    const range = task && dashboardWindow(source, task, now);
    if (range?.notice) return null;
    const query = new URLSearchParams({
      client: clientId,
      ...(range
        ? { period: "custom", start: range.startIso, end: range.endIso }
        : {}),
    });
    return `/performance/${source === "GA4" ? "google-analytics" : "search-console"}?${query}`;
  }
  return `/clients/${encodeURIComponent(clientId)}/reports/new?routine=1`;
}
/** Frequency is not report layout: a fortnightly task can prepare a weekly-style report. */
export function matchingRoutineSchedules<
  T extends {
    clientId: string;
    enabled: boolean;
    cadence: string;
    settingsJson: string;
  },
>(
  clientId: string,
  routine: { reportPlatform: string; reportType: string; cadence?: string },
  schedules: T[],
): T[] {
  const matches = schedules.filter((s) => {
    if (s.clientId !== clientId || !s.enabled) return false;
    try {
      const settings = JSON.parse(s.settingsJson);
      if (settings.monthly) {
        const { ga4PropertyId, gscSiteUrl, metaAdAccountId } = settings.monthly;
        // A monthly Google draft cannot satisfy a weekly task or a different month.
        if (
          !["MONTHLY", "MONTHLY_FIXED"].includes(routine.cadence ?? "") ||
          settings.monthsBack === 2 ||
          metaAdAccountId ||
          !!ga4PropertyId === !!gscSiteUrl
        )
          return false;
        return (
          settings.cadence === "MONTHLY" &&
          routine.reportType === "WEBSITE" &&
          routine.reportPlatform === (ga4PropertyId ? "GA4" : "SEARCH_CONSOLE")
        );
      }
      if (routine.reportPlatform !== "META") return false;
      const type =
        settings.reportType ??
        (["DAILY", "FORTNIGHTLY"].includes(settings.cadence ?? s.cadence)
          ? "DAY_BREAKDOWN"
          : (settings.cadence ?? s.cadence));
      return (
        normalizedTaskReportType(type) ===
        normalizedTaskReportType(routine.reportType)
      );
    } catch {
      return false;
    }
  });
  return matches;
}

export function matchingRoutineSchedule<
  T extends {
    clientId: string;
    enabled: boolean;
    cadence: string;
    settingsJson: string;
  },
>(
  clientId: string,
  routine: { reportPlatform: string; reportType: string; cadence?: string },
  schedules: T[],
): T | undefined {
  const matches = matchingRoutineSchedules(clientId, routine, schedules);
  return matches.length === 1 ? matches[0] : undefined;
}
