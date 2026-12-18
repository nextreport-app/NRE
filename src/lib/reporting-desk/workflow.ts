import { isLaunchReportTypeEnabled } from "../meta-launch-scope";
import { normalizedTaskReportType } from "../report-reminders/completion-matching";
import type { MetaReportSelection } from "../nre/meta-report-content/selection";
export const ROUTINE_SOURCES = [
  { value: "META", label: "Meta Ads" },
  { value: "GA4", label: "Website · GA4" },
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
    : [{ value: "WEBSITE", label: "Website report" }];
}
export function routineWizardSetup(type: string): {
  reportType:
    "WEEKLY" | "MONTHLY" | "COMPARISON" | "DAY_BREAKDOWN" | "HISTORICAL";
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
          "WEEKLY" | "MONTHLY" | "COMPARISON" | "DAY_BREAKDOWN" | "HISTORICAL",
        reportSelection: null,
      }
    : null;
}
export function routinePrepareHref(
  clientId: string,
  source: string,
  type: string,
) {
  if (!routineAvailable(source, type)) return null;
  if (source !== "META")
    return `/performance/${source === "GA4" ? "google-analytics" : "search-console"}?${new URLSearchParams({ client: clientId })}`;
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
  routine: { reportPlatform: string; reportType: string },
  schedules: T[],
): T[] {
  if (routine.reportPlatform !== "META") return [];
  const matches = schedules.filter((s) => {
    if (s.clientId !== clientId || !s.enabled) return false;
    try {
      const settings = JSON.parse(s.settingsJson);
      const type =
        settings.reportType ??
        (["DAILY", "FORTNIGHTLY"].includes(s.cadence)
          ? "DAY_BREAKDOWN"
          : s.cadence);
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
  routine: { reportPlatform: string; reportType: string },
  schedules: T[],
): T | undefined {
  const matches = matchingRoutineSchedules(clientId, routine, schedules);
  return matches.length === 1 ? matches[0] : undefined;
}
